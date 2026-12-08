/**
 * `cred-studio-more` — server-transport checks for review plan Task 19 (`CRD-34 - Studio`):
 * - Handbook import (`ProposeFromHandbook`, `ApplyHandbookProposal`):
 *   propose writes nothing; scans and oversized inputs are refused; apply on an Active version is
 *   refused; existing codes are skipped and listed; a proposal edited in transit to carry an invalid
 *   response type or a duplicate code is refused; valid apply creates sections and standards with
 *   `Human Only` evaluation mode and new lineage keys in one transaction.
 * - Standard usage (`GetStandardUsage`): cited documents by requirement name, confirmed answers, and
 *   observation counts along lineage across versions; staff of the other org get `Record not found.`.
 * - Change history (`GetRecordHistory`): history for each allowlisted entity (`Application`,
 *   `Decision`, `Standard`, `Credential`); a fifth entity name refused; `staff-b` and an applicant
 *   get `Record not found.`; a committee member gets allowlisted fields (no letter text diffs) and
 *   role labels, never user names or emails.
 */
import { randomUUID } from 'node:crypto';
import type { BaseEntity, RemoteOpResult, UserInfo } from '@memberjunction/core';
import { CompositeKey } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import {
    AdvanceApplicationOperation,
    ApplyHandbookProposalOperation,
    ChangeCredentialStatusOperation,
    CloneVersionToDraftOperation,
    ComposeLetterOperation,
    CREDENTIALING_COMMITTEE_ROLE,
    CredentialingEntity,
    GetRecordHistoryOperation,
    GetStandardUsageOperation,
    HANDBOOK_SELECTABLE_TEXT_REASON,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    ProposeFromHandbookOperation,
    SaveDecisionOperation,
    SendToExecutiveOperation,
    SignDecisionOperation,
    SubmitApplicationOperation,
    type ApplyHandbookProposalInput,
    type RecordHistoryEntity,
    type ResponseType,
} from '@mj-biz-apps/credentialing-core';
import {
    CommitteeWindow,
    CredentialingServices,
    OperationWrite,
    SystemUser,
    type HandbookReader,
    type HandbookReaderResult,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingOrganizationSignatoryEntity,
    mjBizAppsCredentialingResponseCitationEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingSectionEntity,
    mjBizAppsCredentialingStandardEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { PdfRenderer, StorageEvidenceStore, WorkerTextExtractor } from '@mj-biz-apps/credentialing-server';
import { CountRows, FindRows, LoadUserInfo, Quote } from '../wire.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld, STAFF_ROLE } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { EnsureCommitteeMembership } from '../world/review-world.js';
import type { CredentialingWorld } from '../world/world.js';
import { AddScratchStaffMembership, RegisterScratchStaffCleanup } from '../world/scratch-staff.js';
import { LeaksIn } from './anonymity.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type DecisionEntity = mjBizAppsCredentialingDecisionEntity;
type StandardEntity = mjBizAppsCredentialingStandardEntity;

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function system(): UserInfo {
    return SystemUser.Get('cred-studio-more checks');
}

function describe<T>(r: RemoteOpResult<T>): string {
    return `${r.Success ? 'Success' : 'Failure'} ${r.ResultCode ?? ''}: ${r.ErrorMessage ?? ''}`;
}

function expectOk<T>(r: RemoteOpResult<T>, label: string): T {
    Assert(r.Success && r.Output != null, `${label} (${describe(r)})`);
    return r.Output;
}

function expectRefused<T>(r: RemoteOpResult<T>, sentence: string | null, label: string): void {
    Assert(!r.Success, `${label}: expected refusal (${describe(r)})`);
    AssertEqual(r.ResultCode, OPERATION_REFUSED, `${label}: refusal code`);
    if (sentence != null) {
        Assert((r.ErrorMessage ?? '').includes(sentence), `${label}: "${sentence}" (got "${r.ErrorMessage ?? ''}")`);
    }
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

function useStorageAndPdf(): void {
    const account = process.env.CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT?.trim();
    Assert(account != null && account.length > 0, 'CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT is configured');
    CredentialingServices.Register({
        Store: new StorageEvidenceStore(account),
        Documents: new PdfRenderer(),
        Text: new WorkerTextExtractor(),
    });
}

async function scratchStaff(ctx: IntegrationCheckContext, orgID: string, tag: string): Promise<{ User: UserInfo; DisplayName: string }> {
    const h = hex();
    const displayName = `StudioStaff ${tag} ${h}`;
    const user = await EnsureUser(ctx, `studio.staff.${tag}.${h}@example.test`, displayName, [STAFF_ROLE], 'Studio');
    await AddScratchStaffMembership(ctx, orgID, user, `studio staff ${tag}`);
    return { User: await LoadUserInfo(ctx, user.Email), DisplayName: displayName };
}

async function scratchApplicant(ctx: IntegrationCheckContext, tag: string): Promise<{ User: UserInfo; DisplayName: string }> {
    const h = hex();
    const displayName = `StudioApplicant ${tag} ${h}`;
    const user = await EnsureUser(ctx, `studio.app.${tag}.${h}@example.test`, displayName, [APPLICANT_ROLE], 'Studio');
    return { User: await LoadUserInfo(ctx, user.Email), DisplayName: displayName };
}

async function scratchCommitteeMember(
    ctx: IntegrationCheckContext,
    committee: { ID: string; Name: string },
    tag: string,
): Promise<{ User: UserInfo; DisplayName: string }> {
    const h = hex();
    const displayName = `StudioCommittee ${tag} ${h}`;
    const user = await EnsureUser(ctx, `studio.comm.${tag}.${h}@example.test`, displayName, [CREDENTIALING_COMMITTEE_ROLE], `StudioComm${h}`);
    await EnsureCommitteeMembership(ctx, user, committee);
    return { User: await LoadUserInfo(ctx, user.Email), DisplayName: displayName };
}

async function scratchSignatory(ctx: IntegrationCheckContext, orgID: string, tag: string): Promise<{ User: UserInfo; DisplayName: string }> {
    const h = hex();
    const displayName = `StudioSignatory ${tag} ${h}`;
    const user = await EnsureUser(ctx, `studio.sig.${tag}.${h}@example.test`, displayName, [CREDENTIALING_COMMITTEE_ROLE], `StudioSig${h}`);
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const sig = await newRecord<mjBizAppsCredentialingOrganizationSignatoryEntity>(ctx, CredentialingEntity.OrganizationSignatory, system());
        sig.AccreditingOrganizationID = orgID;
        sig.UserID = user.ID;
        sig.Title = 'Executive Director';
        sig.IsActive = true;
        await scope.Save(sig);
    });
    return { User: await LoadUserInfo(ctx, user.Email), DisplayName: displayName };
}

function makeFixtureHandbookReader(calls: { Count: number }): HandbookReader {
    return {
        Read: async (): Promise<HandbookReaderResult> => {
            calls.Count++;
            return {
                Kind: 'Proposed',
                Sections: [
                    {
                        Number: '1',
                        Name: 'Governance',
                        Standards: [
                            {
                                Code: '1.1',
                                Statement: 'Existing code 1.1 from handbook.',
                                Guidance: null,
                                ResponseType: 'Narrative',
                                IntakeMode: 'Manual',
                                EvidenceHint: null,
                            },
                            {
                                Code: '1.2',
                                Statement: 'Adopt an annual conflict-of-interest policy.',
                                Guidance: 'Describe board review frequency.',
                                ResponseType: 'Evidence',
                                IntakeMode: 'Locate',
                                EvidenceHint: 'Board policy manual',
                            },
                        ],
                    },
                    {
                        Number: '2',
                        Name: 'Operations',
                        Standards: [
                            {
                                Code: '2.1',
                                Statement: 'Maintain a documented continuity plan.',
                                Guidance: null,
                                ResponseType: 'Attestation',
                                IntakeMode: 'Manual',
                                EvidenceHint: null,
                            },
                        ],
                    },
                ],
                NotUsed: ['Table of contents and cover page preamble.'],
                PromptRunID: null,
            };
        },
    };
}

/** Minimal 1x1 PNG bytes — valid image signature, no selectable text. */
const PNG_ONE_BY_ONE = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
);

const checks: NamedCheck[] = [
    {
        Id: 'cred-studio-more.1',
        Name: 'ProposeFromHandbook writes nothing, detects existing codes, refuses scans and oversize files',
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const staff = await scratchStaff(ctx, world.OrgA.ID, 'propose');
            const h = hex();
            const tree = await EnsureProgramTree(
                ctx,
                {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Program: {
                        Name: `Handbook Propose ${h}`,
                        ProgramType: 'Recognition',
                        SubjectType: 'Organization',
                        SubjectNoun: 'organization',
                        CredentialPrefix: `HP${h.slice(0, 6).toUpperCase()}`,
                    },
                    Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
                    Sections: [
                        {
                            Number: '1',
                            Name: 'Governance',
                            Sequence: 1,
                            Standards: [{ Code: '1.1', Statement: 'Existing standard 1.1.', ResponseType: 'Narrative', Sequence: 1 }],
                        },
                    ],
                    DocumentRequirements: [],
                },
                staff.User,
            );

            const calls = { Count: 0 };
            CredentialingServices.Register({
                Text: new WorkerTextExtractor(),
                HandbookReader: makeFixtureHandbookReader(calls),
            });

            const beforeSections = await CountRows(ctx, CredentialingEntity.Section, `ProgramVersionID = '${Quote(tree.Version.ID)}'`);
            const beforeStandards = await CountRows(ctx, CredentialingEntity.Standard, `ProgramVersionID = '${Quote(tree.Version.ID)}'`);

            const mdText = '# Standards Handbook\n\n## 1. Governance\n1.2 Conflict policy\n\n## 2. Operations\n2.1 Continuity plan\n';
            const proposal = expectOk(
                await new ProposeFromHandbookOperation().Execute(
                    { ProgramVersionID: tree.Version.ID, FileName: 'handbook.md', Base64: Buffer.from(mdText, 'utf8').toString('base64') },
                    { provider: ctx.Provider, user: staff.User },
                ),
                'ProposeFromHandbook valid markdown',
            );
            AssertEqual(calls.Count, 1, 'reader called once');
            AssertEqual(proposal.Sections.length, 2, 'two proposed sections');
            AssertEqual(proposal.NotUsed.length, 1, 'notUsed preserved');
            const sec1 = proposal.Sections.find((s) => s.Number === '1');
            Assert(sec1 != null, 'section 1 proposed');
            AssertEqual(sec1.Standards.find((s) => s.Code === '1.1')?.AlreadyExists, true, '1.1 flagged AlreadyExists');
            AssertEqual(sec1.Standards.find((s) => s.Code === '1.2')?.AlreadyExists, false, '1.2 not AlreadyExists');

            const afterSections = await CountRows(ctx, CredentialingEntity.Section, `ProgramVersionID = '${Quote(tree.Version.ID)}'`);
            const afterStandards = await CountRows(ctx, CredentialingEntity.Standard, `ProgramVersionID = '${Quote(tree.Version.ID)}'`);
            AssertEqual(afterSections, beforeSections, 'propose writes no sections');
            AssertEqual(afterStandards, beforeStandards, 'propose writes no standards');

            // Scan (image / PDF without selectable text) is refused without calling HandbookReader.
            const callsBeforeScan = calls.Count;
            const scanRes = await new ProposeFromHandbookOperation().Execute(
                { ProgramVersionID: tree.Version.ID, FileName: 'scan.png', Base64: PNG_ONE_BY_ONE.toString('base64') },
                { provider: ctx.Provider, user: staff.User },
            );
            expectRefused(scanRes, HANDBOOK_SELECTABLE_TEXT_REASON, 'scan image refused');
            AssertEqual(calls.Count, callsBeforeScan, 'reader not called for scan');

            // Oversized base64 is refused before decoding with the upload size sentence.
            const oversizeBase64 = 'A'.repeat(35_000_000);
            const bigRes = await new ProposeFromHandbookOperation().Execute(
                { ProgramVersionID: tree.Version.ID, FileName: 'huge.md', Base64: oversizeBase64 },
                { provider: ctx.Provider, user: staff.User },
            );
            expectRefused(bigRes, 'This file is larger than 25 MB.', 'oversize base64 refused');

            // Staff of another organization gets Record not found.
            const foreignRes = await new ProposeFromHandbookOperation().Execute(
                { ProgramVersionID: tree.Version.ID, FileName: 'handbook.md', Base64: Buffer.from(mdText, 'utf8').toString('base64') },
                { provider: ctx.Provider, user: world.StaffB },
            );
            expectRefused(foreignRes, NOT_FOUND_REASON, 'staff-b ProposeFromHandbook refused');
        },
    },
    {
        Id: 'cred-studio-more.2',
        Name: 'ApplyHandbookProposal writes Draft only, skips existing codes, sets Human Only + new lineage, refuses invalid in-transit edits',
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const staff = await scratchStaff(ctx, world.OrgA.ID, 'apply');
            const h = hex();
            const tree = await EnsureProgramTree(
                ctx,
                {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Program: {
                        Name: `Handbook Apply ${h}`,
                        ProgramType: 'Recognition',
                        SubjectType: 'Organization',
                        SubjectNoun: 'organization',
                        CredentialPrefix: `HA${h.slice(0, 6).toUpperCase()}`,
                    },
                    Version: { Label: 'v1', CommitteeID: world.CommitteeA.ID },
                    Sections: [
                        {
                            Number: '1',
                            Name: 'Governance',
                            Sequence: 1,
                            Standards: [{ Code: '1.1', Statement: 'Original 1.1.', ResponseType: 'Narrative', Sequence: 1 }],
                        },
                    ],
                    DocumentRequirements: [],
                },
                staff.User,
            );

            // Activate v1, then verify Apply on Active is refused.
            const verEntity = await ctx.Provider.GetEntityObject<import('@mj-biz-apps/credentialing-entities').mjBizAppsCredentialingProgramVersionEntity>(
                CredentialingEntity.ProgramVersion,
                staff.User,
            );
            Assert(await verEntity.InnerLoad(CompositeKey.FromID(tree.Version.ID)), 'load version');
            verEntity.Status = 'Active';
            Assert(await verEntity.Save(), `activate v1 (${verEntity.LatestResult?.CompleteMessage ?? ''})`);

            const baseSections: ApplyHandbookProposalInput['Sections'] = [
                {
                    Number: '1',
                    Name: 'Governance',
                    Standards: [
                        { Code: '1.1', Statement: 'Should be skipped.', Guidance: null, ResponseType: 'Narrative', IntakeMode: 'Manual', EvidenceHint: null },
                        { Code: '1.2', Statement: 'Added in draft.', Guidance: 'Guidance 1.2', ResponseType: 'Evidence', IntakeMode: 'Locate', EvidenceHint: 'Minutes' },
                    ],
                },
                {
                    Number: '2',
                    Name: 'Operations',
                    Standards: [
                        { Code: '2.1', Statement: 'Continuity plan.', Guidance: null, ResponseType: 'Attestation', IntakeMode: 'Manual', EvidenceHint: null },
                    ],
                },
            ];

            const activeRefused = await new ApplyHandbookProposalOperation().Execute(
                { ProgramVersionID: tree.Version.ID, Sections: baseSections },
                { provider: ctx.Provider, user: staff.User },
            );
            expectRefused(activeRefused, 'Sections and standards can only be edited on a Draft version', 'apply on Active refused');

            // Clone v1 to Draft v2.
            const draftOut = expectOk(
                await new CloneVersionToDraftOperation().Execute(
                    { SourceVersionID: tree.Version.ID, NewLabel: 'v2' },
                    { provider: ctx.Provider, user: staff.User },
                ),
                'clone v1 to draft v2',
            );

            // Proposal edited in transit to carry an invalid response type is refused.
            const badTypeSections: ApplyHandbookProposalInput['Sections'] = [
                {
                    Number: '2',
                    Name: 'Operations',
                    Standards: [
                        {
                            Code: '2.1',
                            Statement: 'Bad type.',
                            Guidance: null,
                            ResponseType: 'InvalidType' as ResponseType,
                            IntakeMode: 'Manual',
                            EvidenceHint: null,
                        },
                    ],
                },
            ];
            expectRefused(
                await new ApplyHandbookProposalOperation().Execute(
                    { ProgramVersionID: draftOut.VersionID, Sections: badTypeSections },
                    { provider: ctx.Provider, user: staff.User },
                ),
                null,
                'invalid response type in transit refused',
            );

            // Proposal edited in transit to carry a duplicate code is refused.
            const dupCodeSections: ApplyHandbookProposalInput['Sections'] = [
                {
                    Number: '2',
                    Name: 'Operations',
                    Standards: [
                        { Code: '2.1', Statement: 'First 2.1.', Guidance: null, ResponseType: 'Narrative', IntakeMode: 'Manual', EvidenceHint: null },
                        { Code: ' 2.1 ', Statement: 'Duplicate 2.1.', Guidance: null, ResponseType: 'Narrative', IntakeMode: 'Manual', EvidenceHint: null },
                    ],
                },
            ];
            expectRefused(
                await new ApplyHandbookProposalOperation().Execute(
                    { ProgramVersionID: draftOut.VersionID, Sections: dupCodeSections },
                    { provider: ctx.Provider, user: staff.User },
                ),
                null,
                'duplicate code in proposal refused',
            );

            // Valid apply on Draft v2: skips 1.1, adds section 2 and standards 1.2 & 2.1.
            const applied = expectOk(
                await new ApplyHandbookProposalOperation().Execute(
                    { ProgramVersionID: draftOut.VersionID, Sections: baseSections },
                    { provider: ctx.Provider, user: staff.User },
                ),
                'apply valid proposal to draft',
            );
            AssertEqual(applied.SectionsAdded, 1, 'SectionsAdded');
            AssertEqual(applied.StandardsAdded, 2, 'StandardsAdded');
            AssertEqual(applied.Skipped.length, 1, 'Skipped count');
            AssertEqual(applied.Skipped[0], '1.1', '1.1 skipped');

            const v2Standards = await FindRows<StandardEntity>(
                ctx,
                CredentialingEntity.Standard,
                `ProgramVersionID = '${Quote(draftOut.VersionID)}'`,
                ['ID', 'Code', 'Statement', 'EvaluationMode', 'LineageKey'],
                staff.User,
            );
            AssertEqual(v2Standards.length, 3, 'v2 now has 3 standards');
            const s11 = v2Standards.find((s) => s.Code === '1.1');
            const s12 = v2Standards.find((s) => s.Code === '1.2');
            const s21 = v2Standards.find((s) => s.Code === '2.1');
            Assert(s11 != null && s12 != null && s21 != null, 'all 3 codes present');
            AssertEqual(s11.Statement, 'Original 1.1.', 'existing 1.1 statement unchanged');
            AssertEqual(s12.EvaluationMode, 'Human Only', '1.2 Human Only');
            AssertEqual(s21.EvaluationMode, 'Human Only', '2.1 Human Only');
            Assert(!UUIDsEqual(s11.LineageKey, s12.LineageKey), '1.2 has distinct LineageKey');
            Assert(!UUIDsEqual(s12.LineageKey, s21.LineageKey), '2.1 has distinct LineageKey');

            const v2Sections = await FindRows<mjBizAppsCredentialingSectionEntity>(
                ctx,
                CredentialingEntity.Section,
                `ProgramVersionID = '${Quote(draftOut.VersionID)}'`,
                ['ID', 'Number', 'Name'],
                staff.User,
            );
            AssertEqual(v2Sections.length, 2, 'v2 now has 2 sections');

            // Staff B cannot apply to OrgA's draft.
            expectRefused(
                await new ApplyHandbookProposalOperation().Execute(
                    { ProgramVersionID: draftOut.VersionID, Sections: baseSections },
                    { provider: ctx.Provider, user: world.StaffB },
                ),
                NOT_FOUND_REASON,
                'staff-b ApplyHandbookProposal refused',
            );
        },
    },
    {
        Id: 'cred-studio-more.3',
        Name: 'GetStandardUsage returns cited documents, confirmed answers, and lineage observations scoped to organization',
        Fn: async (ctx: IntegrationCheckContext) => {
            useStorageAndPdf();
            const world = await GetOrLoadWorld(ctx);
            const staff = await scratchStaff(ctx, world.OrgA.ID, 'usage');
            const h = hex();
            const tree = await EnsureProgramTree(
                ctx,
                {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Program: {
                        Name: `Usage Program ${h}`,
                        ProgramType: 'Recognition',
                        SubjectType: 'Organization',
                        SubjectNoun: 'organization',
                        CredentialPrefix: `US${h.slice(0, 6).toUpperCase()}`,
                    },
                    Version: { Label: 'v1', CommitteeID: world.CommitteeA.ID },
                    Sections: [
                        {
                            Number: '1',
                            Name: 'Governance',
                            Sequence: 1,
                            Standards: [{ Code: '1.1', Statement: `Usage standard ${h}.`, ResponseType: 'Evidence', Sequence: 1 }],
                        },
                    ],
                    DocumentRequirements: [{ Name: 'Bylaws', IsRequired: true, Sequence: 1 }],
                },
                staff.User,
            );
            const ver1 = await ctx.Provider.GetEntityObject<import('@mj-biz-apps/credentialing-entities').mjBizAppsCredentialingProgramVersionEntity>(
                CredentialingEntity.ProgramVersion,
                staff.User,
            );
            Assert(await ver1.InnerLoad(CompositeKey.FromID(tree.Version.ID)), 'load v1');
            ver1.Status = 'Active';
            Assert(await ver1.Save(), 'activate v1');

            const v2Out = expectOk(
                await new CloneVersionToDraftOperation().Execute(
                    { SourceVersionID: tree.Version.ID, NewLabel: 'v2' },
                    { provider: ctx.Provider, user: staff.User },
                ),
                'clone v2',
            );
            const v1Std = tree.Sections[0].Standards[0];
            const v2Standards = await FindRows<StandardEntity>(
                ctx,
                CredentialingEntity.Standard,
                `ProgramVersionID = '${Quote(v2Out.VersionID)}'`,
                ['ID', 'Code'],
                staff.User,
            );
            const v2Std = v2Standards[0];
            const reqID = tree.DocumentRequirements[0].ID;

            const appUser1 = await scratchApplicant(ctx, 'u1');
            const appUser2 = await scratchApplicant(ctx, 'u2');
            const sys = system();
            const uploaded = await CredentialingServices.Store.Put(Buffer.from('Usage evidence text.'), 'bylaws.txt', 'text/plain');

            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const createSubjectAppResp = async (user: UserInfo, docReqID: string | null, verID: string, stdID: string, obsCount: number) => {
                    const subj = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
                    subj.AccreditingOrganizationID = world.OrgA.ID;
                    subj.SubjectType = 'Organization';
                    subj.DisplayName = `Usage Subj ${hex()}`;
                    subj.PrimaryEmail = user.Email;
                    subj.Status = 'Active';
                    await scope.Save(subj);

                    const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, sys);
                    contact.SubjectID = subj.ID;
                    contact.UserID = user.ID;
                    contact.ContactRole = 'Primary';
                    contact.InvitedByUserID = sys.ID;
                    contact.LastInvitedAt = new Date();
                    await scope.Save(contact);

                    const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, sys);
                    app.SubjectID = subj.ID;
                    app.ProgramVersionID = verID;
                    app.Status = 'In Review';
                    await scope.Save(app);

                    const doc = await newRecord<mjBizAppsCredentialingEvidenceDocumentEntity>(ctx, CredentialingEntity.EvidenceDocument, sys);
                    doc.SubjectID = subj.ID;
                    doc.DocumentRequirementID = docReqID;
                    doc.FileID = uploaded.FileID;
                    doc.FileName = 'bylaws.txt';
                    doc.ContentType = 'text/plain';
                    doc.SizeBytes = 20;
                    doc.ContentHash = '0'.repeat(64);
                    doc.TextStatus = 'Extracted';
                    doc.ReadingStatus = 'Complete';
                    doc.Status = 'Current';
                    doc.UploadedByUserID = user.ID;
                    doc.UploadedAt = new Date();
                    await scope.Save(doc);

                    const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, sys);
                    resp.ApplicationID = app.ID;
                    resp.StandardID = stdID;
                    resp.SubjectID = subj.ID;
                    resp.ResponseText = 'Confirmed answer.';
                    resp.SelfAssessment = 'Met';
                    resp.Status = 'Confirmed';
                    resp.AuthorType = 'Human';
                    resp.ConfirmedByUserID = user.ID;
                    resp.ConfirmedAt = new Date();
                    await scope.Save(resp);

                    const cit = await newRecord<mjBizAppsCredentialingResponseCitationEntity>(ctx, CredentialingEntity.ResponseCitation, sys);
                    cit.StandardResponseID = resp.ID;
                    cit.SubjectID = subj.ID;
                    cit.EvidenceDocumentID = doc.ID;
                    cit.SourceLabel = 'bylaws.txt';
                    cit.Excerpt = 'Usage evidence text.';
                    cit.StartOffset = 0;
                    cit.EndOffset = 20;
                    await scope.Save(cit);

                    for (let i = 0; i < obsCount; i++) {
                        const obs = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, sys);
                        obs.ApplicationID = app.ID;
                        obs.SubjectID = subj.ID;
                        obs.StandardID = stdID;
                        obs.AuthorType = 'Human';
                        obs.AuthorUserID = staff.User.ID;
                        obs.ObservationType = 'Comment';
                        obs.Severity = 'Low';
                        obs.Body = `Observation ${i + 1}`;
                        obs.Lane = 'Internal';
                        obs.Status = 'Open';
                        await scope.Save(obs);
                    }
                };

                await createSubjectAppResp(appUser1.User, reqID, tree.Version.ID, v1Std.ID, 2);
                await createSubjectAppResp(appUser2.User, null, tree.Version.ID, v1Std.ID, 0);
                // One observation on v2 (same LineageKey).
                const subj3 = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
                subj3.AccreditingOrganizationID = world.OrgA.ID;
                subj3.SubjectType = 'Organization';
                subj3.DisplayName = `Usage Subj ${hex()}`;
                subj3.PrimaryEmail = `u3.${hex()}@example.test`;
                subj3.Status = 'Active';
                await scope.Save(subj3);
                const app3 = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, sys);
                app3.SubjectID = subj3.ID;
                app3.ProgramVersionID = v2Out.VersionID;
                app3.Status = 'In Review';
                await scope.Save(app3);
                const obsV2 = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, sys);
                obsV2.ApplicationID = app3.ID;
                obsV2.SubjectID = subj3.ID;
                obsV2.StandardID = v2Std.ID;
                obsV2.AuthorType = 'Human';
                obsV2.AuthorUserID = staff.User.ID;
                obsV2.ObservationType = 'Comment';
                obsV2.Severity = 'Low';
                obsV2.Body = 'v2 observation';
                obsV2.Lane = 'Internal';
                obsV2.Status = 'Open';
                await scope.Save(obsV2);
            });

            const usage = expectOk(
                await new GetStandardUsageOperation().Execute({ StandardID: v1Std.ID }, { provider: ctx.Provider, user: staff.User }),
                'GetStandardUsage as staff',
            );
            AssertEqual(usage.ConfirmedAnswers, 2, 'ConfirmedAnswers');
            AssertEqual(usage.CitedDocuments.length, 2, 'two document citation buckets');
            AssertEqual(usage.CitedDocuments.find((c) => c.RequirementName === 'Bylaws')?.Count, 1, 'Bylaws citation count');
            AssertEqual(usage.CitedDocuments.find((c) => c.RequirementName === null)?.Count, 1, 'unlinked citation count');
            AssertEqual(usage.Lineage.length, 2, 'two lineage versions');
            AssertEqual(usage.Lineage.find((l) => l.VersionLabel === 'v1')?.Observations, 2, 'v1 observation count');
            AssertEqual(usage.Lineage.find((l) => l.VersionLabel === 'v2')?.Observations, 1, 'v2 observation count');

            // Staff B gets Record not found.
            expectRefused(
                await new GetStandardUsageOperation().Execute({ StandardID: v1Std.ID }, { provider: ctx.Provider, user: world.StaffB }),
                NOT_FOUND_REASON,
                'staff-b GetStandardUsage refused',
            );
        },
    },
    {
        Id: 'cred-studio-more.4',
        Name: 'GetRecordHistory covers all four allowlisted entities, refuses fifth entity, isolates cross-org/applicants, and anonymizes actors for committee',
        Fn: async (ctx: IntegrationCheckContext) => {
            useStorageAndPdf();
            const world = await GetOrLoadWorld(ctx);
            const staff = await scratchStaff(ctx, world.OrgA.ID, 'hist');
            const applicant = await scratchApplicant(ctx, 'hist');
            const committee = await scratchCommitteeMember(ctx, world.CommitteeA, 'hist');
            const signatory = await scratchSignatory(ctx, world.OrgA.ID, 'hist');
            const h = hex();

            const tree = await EnsureProgramTree(
                ctx,
                {
                    AccreditingOrganizationID: world.OrgA.ID,
                    Program: {
                        Name: `History Program ${h}`,
                        ProgramType: 'Recognition',
                        SubjectType: 'Organization',
                        SubjectNoun: 'organization',
                        CredentialPrefix: `HS${h.slice(0, 6).toUpperCase()}`,
                    },
                    Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
                    Sections: [
                        {
                            Number: '1',
                            Name: 'Governance',
                            Sequence: 1,
                            Standards: [{ Code: '1.1', Statement: 'Initial statement.', ResponseType: 'Narrative', Sequence: 1 }],
                        },
                    ],
                    DocumentRequirements: [],
                },
                staff.User,
            );

            // Edit the standard on Draft so Standard history has Create + Update.
            const stdID = tree.Sections[0].Standards[0].ID;
            const stdEntity = await ctx.Provider.GetEntityObject<StandardEntity>(CredentialingEntity.Standard, staff.User);
            Assert(await stdEntity.InnerLoad(CompositeKey.FromID(stdID)), 'load standard');
            stdEntity.Statement = 'Updated standard statement.';
            Assert(await stdEntity.Save(), `save standard update (${stdEntity.LatestResult?.CompleteMessage ?? ''})`);

            // Activate version with executive approval so we can walk Application -> Decision -> Credential.
            const ver = await ctx.Provider.GetEntityObject<import('@mj-biz-apps/credentialing-entities').mjBizAppsCredentialingProgramVersionEntity>(
                CredentialingEntity.ProgramVersion,
                staff.User,
            );
            Assert(await ver.InnerLoad(CompositeKey.FromID(tree.Version.ID)), 'load version');
            ver.RequiresExecutiveApproval = true;
            ver.RequiresScreening = false;
            ver.Status = 'Active';
            Assert(await ver.Save(), `activate version (${ver.LatestResult?.CompleteMessage ?? ''})`);

            // Create Draft application + confirmed answer for scratch applicant.
            const sys = system();
            const appID = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const subj = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
                subj.AccreditingOrganizationID = world.OrgA.ID;
                subj.SubjectType = 'Organization';
                subj.DisplayName = `History Subject ${h}`;
                subj.PrimaryEmail = applicant.User.Email;
                subj.Status = 'Active';
                await scope.Save(subj);

                const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, sys);
                contact.SubjectID = subj.ID;
                contact.UserID = applicant.User.ID;
                contact.ContactRole = 'Primary';
                contact.InvitedByUserID = sys.ID;
                contact.LastInvitedAt = new Date();
                await scope.Save(contact);

                const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, sys);
                app.SubjectID = subj.ID;
                app.ProgramVersionID = tree.Version.ID;
                app.Status = 'Draft';
                await scope.Save(app);

                const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, sys);
                resp.ApplicationID = app.ID;
                resp.StandardID = stdID;
                resp.SubjectID = subj.ID;
                resp.ResponseText = 'Applicant confirmed narrative.';
                resp.SelfAssessment = 'Met';
                resp.Status = 'Confirmed';
                resp.AuthorType = 'Human';
                resp.ConfirmedByUserID = applicant.User.ID;
                resp.ConfirmedAt = new Date();
                await scope.Save(resp);

                return app.ID;
            });

            // Applicant submits -> Staff advances to In Review -> Committee -> drafts & sends decision -> signatory signs -> staff suspends credential.
            expectOk(await new SubmitApplicationOperation().Execute({ ApplicationID: appID, Attestation: null }, { provider: ctx.Provider, user: applicant.User }), 'submit');
            expectOk(await new AdvanceApplicationOperation().Execute({ ApplicationID: appID, To: 'In Review', ExpectedStatus: 'Submitted' }, { provider: ctx.Provider, user: staff.User }), 'to In Review');
            expectOk(await new AdvanceApplicationOperation().Execute({ ApplicationID: appID, To: 'Committee', ExpectedStatus: 'In Review' }, { provider: ctx.Provider, user: staff.User }), 'to Committee');

            const secretLetterMarker = `SECRET_LETTER_MARKER_${h}`;
            const savedDecision = expectOk(
                await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: appID,
                        Outcome: 'Approved',
                        Conditions: 'Submit annual audit.',
                        EffectiveDate: '2026-12-01',
                        LetterText: null,
                    },
                    { provider: ctx.Provider, user: staff.User },
                ),
                'save decision',
            );
            const composed = expectOk(
                await new ComposeLetterOperation().Execute({ DecisionID: savedDecision.DecisionID }, { provider: ctx.Provider, user: staff.User }),
                'compose letter',
            );
            expectOk(
                await new SaveDecisionOperation().Execute(
                    {
                        ApplicationID: appID,
                        Outcome: 'Approved',
                        Conditions: 'Submit annual audit.',
                        EffectiveDate: '2026-12-01',
                        LetterText: `${composed.LetterText}\n${secretLetterMarker}`,
                    },
                    { provider: ctx.Provider, user: staff.User },
                ),
                'save decision with letter text',
            );
            CommitteeWindow.Seams.Now = () => new Date(Date.now() + 20 * 86_400_000);
            try {
                expectOk(
                    await new SendToExecutiveOperation().Execute({ DecisionID: savedDecision.DecisionID }, { provider: ctx.Provider, user: staff.User }),
                    'send to executive',
                );
            } finally {
                CommitteeWindow.Seams.Now = undefined;
            }
            const signed = expectOk(
                await new SignDecisionOperation().Execute({ DecisionID: savedDecision.DecisionID }, { provider: ctx.Provider, user: signatory.User }),
                'sign decision',
            );
            Assert(signed.CredentialID != null, 'credential issued');
            expectOk(
                await new ChangeCredentialStatusOperation().Execute(
                    { CredentialID: signed.CredentialID, To: 'Suspended', Reason: 'Pending verification' },
                    { provider: ctx.Provider, user: staff.User },
                ),
                'suspend credential',
            );

            // 1. Staff gets history for all 4 allowlisted entities.
            const stdHist = expectOk(
                await new GetRecordHistoryOperation().Execute({ Entity: 'Standard', RecordID: stdID }, { provider: ctx.Provider, user: staff.User }),
                'Standard history as staff',
            );
            Assert(stdHist.Changes.some((c) => c.Fields.some((f) => f.Name === 'Statement' && f.To === 'Updated standard statement.')), 'Standard update present');

            const appHist = expectOk(
                await new GetRecordHistoryOperation().Execute({ Entity: 'Application', RecordID: appID }, { provider: ctx.Provider, user: staff.User }),
                'Application history as staff',
            );
            Assert(appHist.Changes.some((c) => c.Fields.some((f) => f.Name === 'Status' && f.To === 'Decided')), 'Application Decided status present');

            const decHist = expectOk(
                await new GetRecordHistoryOperation().Execute({ Entity: 'Decision', RecordID: savedDecision.DecisionID }, { provider: ctx.Provider, user: staff.User }),
                'Decision history as staff',
            );
            Assert(decHist.Changes.some((c) => c.Fields.some((f) => f.Name === 'Status' && f.To === 'Signed')), 'Decision Signed status present');
            Assert(decHist.Changes.some((c) => c.Fields.some((f) => f.Name === 'LetterText')), 'Staff sees LetterText diff');

            const credHist = expectOk(
                await new GetRecordHistoryOperation().Execute({ Entity: 'Credential', RecordID: signed.CredentialID }, { provider: ctx.Provider, user: staff.User }),
                'Credential history as staff',
            );
            Assert(credHist.Changes.some((c) => c.Fields.some((f) => f.Name === 'Status' && f.From === 'Active' && f.To === 'Suspended')), 'Credential suspend present');

            // 2. Fifth entity name is refused.
            const fifthRes = await new GetRecordHistoryOperation().Execute(
                { Entity: 'Program' as RecordHistoryEntity, RecordID: tree.Program.ID },
                { provider: ctx.Provider, user: staff.User },
            );
            expectRefused(fifthRes, null, 'fifth entity refused');

            // 3. Staff B and Applicant get Record not found. on all four entities.
            const targets: Array<{ Entity: RecordHistoryEntity; ID: string }> = [
                { Entity: 'Standard', ID: stdID },
                { Entity: 'Application', ID: appID },
                { Entity: 'Decision', ID: savedDecision.DecisionID },
                { Entity: 'Credential', ID: signed.CredentialID },
            ];
            for (const actor of [
                { Label: 'staff-b', User: world.StaffB },
                { Label: 'applicant', User: applicant.User },
            ]) {
                for (const t of targets) {
                    const res = await new GetRecordHistoryOperation().Execute({ Entity: t.Entity, RecordID: t.ID }, { provider: ctx.Provider, user: actor.User });
                    expectRefused(res, NOT_FOUND_REASON, `${actor.Label} GetRecordHistory(${t.Entity})`);
                }
            }

            // 4. Committee member: Application and Decision succeed with allowlisted fields & role labels ONLY (never names, never LetterText).
            // Standard and Credential are refused as Record not found.
            expectRefused(
                await new GetRecordHistoryOperation().Execute({ Entity: 'Standard', RecordID: stdID }, { provider: ctx.Provider, user: committee.User }),
                NOT_FOUND_REASON,
                'committee GetRecordHistory(Standard)',
            );
            expectRefused(
                await new GetRecordHistoryOperation().Execute({ Entity: 'Credential', RecordID: signed.CredentialID }, { provider: ctx.Provider, user: committee.User }),
                NOT_FOUND_REASON,
                'committee GetRecordHistory(Credential)',
            );

            const forbiddenActors = [
                staff.DisplayName,
                staff.User.Email,
                staff.User.ID,
                applicant.DisplayName,
                applicant.User.Email,
                applicant.User.ID,
                signatory.DisplayName,
                signatory.User.Email,
                signatory.User.ID,
                committee.DisplayName,
                committee.User.Email,
                committee.User.ID,
                secretLetterMarker,
            ];

            const commAppHist = expectOk(
                await new GetRecordHistoryOperation().Execute({ Entity: 'Application', RecordID: appID }, { provider: ctx.Provider, user: committee.User }),
                'Application history as committee',
            );
            Assert(commAppHist.Changes.length > 0, 'committee sees Application changes');
            const commAppHits = LeaksIn(commAppHist, forbiddenActors);
            AssertEqual(commAppHits.length, 0, `committee Application history contains no user names/emails/IDs (${commAppHits.join(', ')})`);
            for (const entry of commAppHist.Changes) {
                Assert(
                    ['Staff', 'Applicant', 'Committee', 'Signatory', 'Reviewer', 'System'].includes(entry.ChangedBy),
                    `committee Application ChangedBy is role label (got "${entry.ChangedBy}")`,
                );
            }

            const commDecHist = expectOk(
                await new GetRecordHistoryOperation().Execute({ Entity: 'Decision', RecordID: savedDecision.DecisionID }, { provider: ctx.Provider, user: committee.User }),
                'Decision history as committee',
            );
            Assert(commDecHist.Changes.length > 0, 'committee sees Decision changes');
            const commDecHits = LeaksIn(commDecHist, forbiddenActors);
            AssertEqual(commDecHits.length, 0, `committee Decision history contains no user names/emails/IDs/LetterText (${commDecHits.join(', ')})`);
            for (const entry of commDecHist.Changes) {
                Assert(
                    ['Staff', 'Applicant', 'Committee', 'Signatory', 'Reviewer', 'System'].includes(entry.ChangedBy),
                    `committee Decision ChangedBy is role label (got "${entry.ChangedBy}")`,
                );
                for (const field of entry.Fields) {
                    Assert(['Outcome', 'Conditions', 'EffectiveDate', 'Status'].includes(field.Name), `committee Decision field allowlisted (got "${field.Name}")`);
                }
            }
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
// Scratch staff of OrgA leave it when the bundle ends (world/scratch-staff.ts).
RegisterScratchStaffCleanup(['cred-studio-more']);
