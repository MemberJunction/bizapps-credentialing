import { randomUUID } from 'node:crypto';
import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    ApplyHandbookProposalOperation,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    StandardAuthoringRules,
    type ApplyHandbookProposalInput,
    type ApplyHandbookProposalOutput,
    type IntakeMode,
    type ResponseType,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSectionEntity, mjBizAppsCredentialingStandardEntity } from '@mj-biz-apps/credentialing-entities';
import { VersionTree } from '../guards/VersionTree.js';
import { OperationSupport } from './OperationSupport.js';

const VALID_RESPONSE_TYPES: ReadonlySet<ResponseType> = new Set<ResponseType>(['Attestation', 'Narrative', 'Evidence', 'Composite']);
const VALID_INTAKE_MODES: ReadonlySet<IntakeMode> = new Set<IntakeMode>(['Manual', 'Locate', 'Prefill']);

const MAX_SECTION_NUMBER_LENGTH = 20;
const MAX_SECTION_NAME_LENGTH = 255;
const MAX_STANDARD_CODE_LENGTH = 50;

interface ValidatedStandard {
    Code: string;
    Statement: string;
    Guidance: string | null;
    ResponseType: ResponseType;
    IntakeMode: IntakeMode;
    EvidenceHint: string | null;
}

interface ValidatedSection {
    Number: string;
    Name: string;
    Standards: ValidatedStandard[];
}

interface ExistingSectionRow {
    ID: string;
    Number: string;
    Sequence: number;
}

interface ExistingStandardRow {
    ID: string;
    SectionID: string;
    Code: string;
    Sequence: number;
}

/**
 * Server body of `Credentialing.ApplyHandbookProposal` (FRD FR-2.8, BR-1): re-validates every
 * proposed section and standard from the untrusted browser payload, takes the version lock inside
 * one transaction, refuses non-Draft versions, skips codes already in the version (returning them in
 * `Skipped`), and creates new sections and `Human Only` standards with fresh lineage keys through
 * B1's entity guards.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ApplyHandbookProposal)
export class ApplyHandbookProposalServerOperation extends ApplyHandbookProposalOperation {
    protected override async Authorize(_input: ApplyHandbookProposalInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ApplyHandbookProposalInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ApplyHandbookProposalOutput> {
        if (input.ProgramVersionID == null || !IsValidUUID(input.ProgramVersionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const validatedSections = ApplyHandbookProposalServerOperation.validateProposal(input.Sections);

        return OperationSupport.InTransaction(provider, async () => {
            const version = await VersionTree.LockVersion(input.ProgramVersionID, user, provider);
            if (version == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const editRule = StandardAuthoringRules.CanEditTree(version.Status);
            if ('Reason' in editRule) {
                OperationSupport.Refuse(editRule.Reason);
            }

            const { existingSections, existingStandards } = await this.loadExistingTree(version.ID, provider, user);
            const sectionByNumber = new Map<string, ExistingSectionRow>();
            let maxSectionSeq = 0;
            for (const s of existingSections) {
                sectionByNumber.set((s.Number ?? '').trim().toLowerCase(), s);
                if (s.Sequence > maxSectionSeq) maxSectionSeq = s.Sequence;
            }

            const existingCodes = new Set<string>();
            const maxStdSeqBySection = new Map<string, number>();
            for (const std of existingStandards) {
                existingCodes.add(StandardAuthoringRules.NormalizeCode(std.Code).toLowerCase());
                const secKey = std.SectionID.toLowerCase();
                const currentMax = maxStdSeqBySection.get(secKey) ?? 0;
                if (std.Sequence > currentMax) {
                    maxStdSeqBySection.set(secKey, std.Sequence);
                }
            }

            let sectionsAdded = 0;
            let standardsAdded = 0;
            const skipped: string[] = [];

            for (const sec of validatedSections) {
                const toCreate: ValidatedStandard[] = [];
                for (const std of sec.Standards) {
                    const codeKey = std.Code.toLowerCase();
                    if (existingCodes.has(codeKey)) {
                        skipped.push(std.Code);
                    } else {
                        toCreate.push(std);
                    }
                }
                if (toCreate.length === 0) {
                    continue;
                }

                const secKey = sec.Number.toLowerCase();
                let targetSection = sectionByNumber.get(secKey);
                if (targetSection == null) {
                    const newSec = await OperationSupport.NewRecord<mjBizAppsCredentialingSectionEntity>(provider, CredentialingEntity.Section, user);
                    newSec.ProgramVersionID = version.ID;
                    newSec.Number = sec.Number;
                    newSec.Name = sec.Name;
                    newSec.Sequence = ++maxSectionSeq;
                    await OperationSupport.Save(newSec);
                    targetSection = { ID: newSec.ID, Number: sec.Number, Sequence: maxSectionSeq };
                    sectionByNumber.set(secKey, targetSection);
                    sectionsAdded++;
                }

                const secIDKey = targetSection.ID.toLowerCase();
                let nextSeq = maxStdSeqBySection.get(secIDKey) ?? 0;
                for (const std of toCreate) {
                    nextSeq++;
                    const newStd = await OperationSupport.NewRecord<mjBizAppsCredentialingStandardEntity>(provider, CredentialingEntity.Standard, user);
                    newStd.SectionID = targetSection.ID;
                    newStd.ProgramVersionID = version.ID;
                    newStd.Code = std.Code;
                    newStd.Statement = std.Statement;
                    newStd.Guidance = std.Guidance;
                    newStd.ResponseType = std.ResponseType;
                    newStd.IntakeMode = std.IntakeMode;
                    newStd.EvaluationMode = 'Human Only';
                    newStd.IsInterpretive = false;
                    newStd.IsEligibility = false;
                    newStd.IsNewForVersion = version.ClonedFromVersionID != null;
                    newStd.EvidenceHint = std.EvidenceHint;
                    newStd.LineageKey = randomUUID();
                    newStd.Sequence = nextSeq;
                    await OperationSupport.Save(newStd);
                    existingCodes.add(std.Code.toLowerCase());
                    standardsAdded++;
                }
                maxStdSeqBySection.set(secIDKey, nextSeq);
            }

            return { SectionsAdded: sectionsAdded, StandardsAdded: standardsAdded, Skipped: skipped };
        });
    }

    private async loadExistingTree(
        versionID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<{ existingSections: ExistingSectionRow[]; existingStandards: ExistingStandardRow[] }> {
        const filter = `ProgramVersionID = '${EscapeSQLString(versionID)}'`;
        const results = await RunView.FromMetadataProvider(provider).RunViews<ExistingSectionRow | ExistingStandardRow>(
            [
                { EntityName: CredentialingEntity.Section, ExtraFilter: filter, Fields: ['ID', 'Number', 'Sequence'], IgnoreMaxRows: true, SkipTotalRowCount: true, ResultType: 'simple' },
                { EntityName: CredentialingEntity.Standard, ExtraFilter: filter, Fields: ['ID', 'SectionID', 'Code', 'Sequence'], IgnoreMaxRows: true, SkipTotalRowCount: true, ResultType: 'simple' },
            ],
            user,
        );
        if (!results[0].Success || !results[1].Success) {
            throw new Error(`Reading version tree failed: ${results[0].ErrorMessage ?? results[1].ErrorMessage ?? 'unknown error'}`);
        }
        return {
            existingSections: results[0].Results as ExistingSectionRow[],
            existingStandards: results[1].Results as ExistingStandardRow[],
        };
    }

    private static validateProposal(rawSections: ApplyHandbookProposalInput['Sections']): ValidatedSection[] {
        if (!Array.isArray(rawSections)) {
            OperationSupport.Refuse('Provide sections to apply.');
        }
        const seenSections = new Set<string>();
        const seenCodes = new Set<string>();
        const validated: ValidatedSection[] = [];

        for (const sec of rawSections) {
            if (sec == null || typeof sec !== 'object') {
                OperationSupport.Refuse('Each section must include a number and name.');
            }
            const secCheck = StandardAuthoringRules.CheckSectionText({ Number: sec.Number, Name: sec.Name });
            if ('Reason' in secCheck) {
                OperationSupport.Refuse(secCheck.Reason);
            }
            const number = sec.Number.trim();
            const name = sec.Name.trim();
            if (number.length > MAX_SECTION_NUMBER_LENGTH) {
                OperationSupport.Refuse(`Section number "${number}" exceeds ${MAX_SECTION_NUMBER_LENGTH} characters.`);
            }
            if (name.length > MAX_SECTION_NAME_LENGTH) {
                OperationSupport.Refuse(`Section name "${name}" exceeds ${MAX_SECTION_NAME_LENGTH} characters.`);
            }
            const numKey = number.toLowerCase();
            if (seenSections.has(numKey)) {
                OperationSupport.Refuse(`Section number ${number} appears more than once in the proposal.`);
            }
            seenSections.add(numKey);

            if (!Array.isArray(sec.Standards)) {
                OperationSupport.Refuse(`Section ${number} must list its standards.`);
            }
            const standards: ValidatedStandard[] = [];
            for (const std of sec.Standards) {
                if (std == null || typeof std !== 'object') {
                    OperationSupport.Refuse('Each standard must include a code and statement.');
                }
                const stdCheck = StandardAuthoringRules.CheckStandardText({ Code: std.Code, Statement: std.Statement });
                if ('Reason' in stdCheck) {
                    OperationSupport.Refuse(stdCheck.Reason);
                }
                const code = StandardAuthoringRules.NormalizeCode(std.Code);
                if (code.length > MAX_STANDARD_CODE_LENGTH) {
                    OperationSupport.Refuse(`Standard code "${code}" exceeds ${MAX_STANDARD_CODE_LENGTH} characters.`);
                }
                if (typeof std.ResponseType !== 'string' || !VALID_RESPONSE_TYPES.has(std.ResponseType)) {
                    OperationSupport.Refuse(`Choose a valid response type for standard ${code}.`);
                }
                if (typeof std.IntakeMode !== 'string' || !VALID_INTAKE_MODES.has(std.IntakeMode)) {
                    OperationSupport.Refuse(`Choose a valid intake mode for standard ${code}.`);
                }
                const codeKey = code.toLowerCase();
                if (seenCodes.has(codeKey)) {
                    OperationSupport.Refuse(`Standard code ${code} appears more than once in the proposal.`);
                }
                seenCodes.add(codeKey);

                const guidance = typeof std.Guidance === 'string' && std.Guidance.trim().length > 0 ? std.Guidance.trim() : null;
                const evidenceHint = typeof std.EvidenceHint === 'string' && std.EvidenceHint.trim().length > 0 ? std.EvidenceHint.trim() : null;
                standards.push({
                    Code: code,
                    Statement: std.Statement.trim(),
                    Guidance: guidance,
                    ResponseType: std.ResponseType,
                    IntakeMode: std.IntakeMode,
                    EvidenceHint: evidenceHint,
                });
            }

            validated.push({ Number: number, Name: name, Standards: standards });
        }
        return validated;
    }
}
