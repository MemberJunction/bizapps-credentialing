import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    EvidenceFileRules,
    HANDBOOK_SELECTABLE_TEXT_REASON,
    NOT_FOUND_REASON,
    ProposeFromHandbookOperation,
    StandardAuthoringRules,
    type ProposeFromHandbookInput,
    type ProposeFromHandbookOutput,
    type ProposedSection,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { OperationSupport } from './OperationSupport.js';

const MAX_BASE64_CHARS = Math.ceil(EvidenceFileRules.MaxBytes / 3) * 4;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

interface VersionRow {
    ID: string;
    ProgramID: string;
}

interface ProgramRow {
    ID: string;
    Name: string;
    ProgramType: string;
    SubjectNoun: string;
    AccreditingOrganization: string | null;
}

interface ExistingCodeRow {
    Code: string;
}

/**
 * Server body of `Credentialing.ProposeFromHandbook` (FRD FR-2.8): validates the upload with B2's
 * limits (capping base64 length before decoding), extracts selectable text (refusing scans/images),
 * invokes `Credentialing: Handbook Reader` as the system user, and flags codes that already exist
 * in the version. Writes nothing to credentialing tables.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ProposeFromHandbook)
export class ProposeFromHandbookServerOperation extends ProposeFromHandbookOperation {
    protected override async Authorize(_input: ProposeFromHandbookInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ProposeFromHandbookInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ProposeFromHandbookOutput> {
        if (input.ProgramVersionID == null || !IsValidUUID(input.ProgramVersionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const { program, existingCodes } = await this.loadVersionContext(input.ProgramVersionID, provider, user);
        const { fileName, kind, bytes } = ProposeFromHandbookServerOperation.decodeAndValidateFile(input.FileName, input.Base64);

        if (kind === 'Image') {
            OperationSupport.Refuse(HANDBOOK_SELECTABLE_TEXT_REASON);
        }
        if (!CredentialingServices.IsRegistered('Text')) {
            OperationSupport.Refuse('Text extraction is not set up on this server.');
        }

        const extracted = await CredentialingServices.Text.Extract(kind, bytes);
        if (extracted.Status === 'Awaiting Recognition' || extracted.Status === 'No Text Found' || extracted.Text == null) {
            OperationSupport.Refuse(HANDBOOK_SELECTABLE_TEXT_REASON);
        }
        if (extracted.Status === 'Could Not Read') {
            OperationSupport.Refuse('This file could not be opened.');
        }

        if (!CredentialingServices.IsRegistered('HandbookReader')) {
            OperationSupport.Refuse('The handbook reader is not set up on this server.');
        }

        const proposal = await CredentialingServices.HandbookReader.Read(
            {
                Program: {
                    Name: program.Name,
                    OrganizationName: program.AccreditingOrganization ?? '',
                    SubjectNoun: program.SubjectNoun,
                    ProgramType: program.ProgramType,
                },
                FileName: fileName,
                Text: extracted.Text,
            },
            SystemUser.Get('Reading a handbook proposal with the stored AI prompt'),
        );
        if (proposal.Kind !== 'Proposed') {
            OperationSupport.Refuse(proposal.Reason);
        }

        const sections: ProposedSection[] = proposal.Sections.map((sec) => ({
            Number: sec.Number,
            Name: sec.Name,
            Standards: sec.Standards.map((std) => ({
                Code: std.Code,
                Statement: std.Statement,
                Guidance: std.Guidance,
                ResponseType: std.ResponseType,
                IntakeMode: std.IntakeMode,
                EvidenceHint: std.EvidenceHint,
                AlreadyExists: existingCodes.has(StandardAuthoringRules.NormalizeCode(std.Code).toLowerCase()),
            })),
        }));

        return { Sections: sections, NotUsed: proposal.NotUsed };
    }

    private async loadVersionContext(
        versionID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<{ program: ProgramRow; existingCodes: Set<string> }> {
        const rv = RunView.FromMetadataProvider(provider);
        const [verRes, stdRes] = await rv.RunViews<VersionRow | ExistingCodeRow>(
            [
                {
                    EntityName: CredentialingEntity.ProgramVersion,
                    ExtraFilter: `ID = '${EscapeSQLString(versionID)}'`,
                    Fields: ['ID', 'ProgramID'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID = '${EscapeSQLString(versionID)}'`,
                    Fields: ['Code'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            user,
        );
        if (!verRes.Success || !stdRes.Success) {
            throw new Error(`Reading program version failed: ${verRes.ErrorMessage ?? stdRes.ErrorMessage ?? 'unknown error'}`);
        }
        const version = (verRes.Results as VersionRow[])[0];
        if (version == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const progRes = await rv.RunView<ProgramRow>(
            {
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `ID = '${EscapeSQLString(version.ProgramID)}'`,
                Fields: ['ID', 'Name', 'ProgramType', 'SubjectNoun', 'AccreditingOrganization'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!progRes.Success) {
            throw new Error(`Reading program failed: ${progRes.ErrorMessage ?? 'unknown error'}`);
        }
        const program = progRes.Results[0];
        if (program == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const existingCodes = new Set(
            (stdRes.Results as ExistingCodeRow[]).map((s) => StandardAuthoringRules.NormalizeCode(s.Code).toLowerCase()),
        );
        return { program, existingCodes };
    }

    private static decodeAndValidateFile(
        rawName: string,
        rawBase64: string,
    ): { fileName: string; kind: 'Pdf' | 'Word' | 'Spreadsheet' | 'Text' | 'Image'; bytes: Buffer } {
        if (typeof rawBase64 !== 'string') {
            OperationSupport.Refuse('This file is empty.');
        }
        const compact = rawBase64.replace(/\s+/g, '');
        if (compact.length === 0) {
            OperationSupport.Refuse('This file is empty.');
        }
        if (compact.length > MAX_BASE64_CHARS) {
            OperationSupport.Refuse('This file is larger than 25 MB.');
        }
        if (compact.length % 4 !== 0 || !BASE64_PATTERN.test(compact)) {
            OperationSupport.Refuse('This file could not be read.');
        }
        const bytes = Buffer.from(compact, 'base64');
        const fileName = EvidenceFileRules.SanitizeName(typeof rawName === 'string' ? rawName : '');
        const check = EvidenceFileRules.Validate({
            FileName: fileName,
            SizeBytes: bytes.length,
            FirstBytes: bytes.subarray(0, 8192),
        });
        if (!check.Allowed || check.Kind == null) {
            OperationSupport.Refuse('Reason' in check ? check.Reason : 'This file could not be read.');
        }
        return { fileName, kind: check.Kind, bytes };
    }
}
