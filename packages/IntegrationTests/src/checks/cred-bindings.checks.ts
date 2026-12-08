import { randomUUID } from 'node:crypto';
import type { BaseEntity, RemoteOpResult, UserInfo } from '@memberjunction/core';
import type { MJFileEntity, MJQueryEntity } from '@memberjunction/core-entities';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    CloneVersionToDraftOperation,
    ConfirmResponseOperation,
    CredentialingEntity,
    DryRunBindingOperation,
    GetApplicationWorkspaceOperation,
    GetBindingsOperation,
    ListBindableQueriesOperation,
    NOT_FOUND_REASON,
    ReorderBindingsOperation,
    SaveBindingOperation,
    SaveResponseOperation,
    SaveResponseSourcesOperation,
    SetBindingStatusOperation,
    StandardAuthoringRules,
} from '@mj-biz-apps/credentialing-core';
import {
    CredentialingServices,
    PrefillRunner,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingExtractionEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingResponseSourceEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave, View } from '../wire.js';
import { EnsureWorldSubject, GetApplicantWorldWriter } from '../world/applicant-world.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree, type StandardSpec } from '../world/program-tree.js';
import type { CredentialingWorld } from '../world/world.js';
import { UUIDsEqual } from '@memberjunction/global';

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const QUERIES_ENTITY = 'MJ: Queries';
const QUERY_CATEGORIES_ENTITY = 'MJ: Query Categories';
const QUERY_FIELDS_ENTITY = 'MJ: Query Fields';
const QUERY_PARAMS_ENTITY = 'MJ: Query Parameters';
const AUDIT_LOGS_ENTITY = 'MJ: Audit Logs';

function runHex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function expectSuccess<T>(res: RemoteOpResult<T>, label: string): T {
    Assert(res.Success && res.Output != null, `${label} failed (${res.ResultCode ?? ''}): ${res.ErrorMessage ?? ''}`);
    return res.Output;
}

function expectRefused<T>(res: RemoteOpResult<T>, expectedFragment: string, label: string): void {
    Assert(!res.Success, `${label}: expected refusal containing "${expectedFragment}", but succeeded`);
    Assert(
        (res.ErrorMessage ?? '').includes(expectedFragment),
        `${label}: expected "${expectedFragment}", got "${res.ErrorMessage ?? ''}"`,
    );
}

async function waitUntil(predicate: () => Promise<boolean>, timeoutMs = 10_000, intervalMs = 100): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (await predicate()) return true;
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    return false;
}

async function createScratchProgram(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    tag: string,
    options: { Activate?: boolean; Standards?: StandardSpec[] } = {},
): Promise<ProgramTree> {
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: {
                Name: `Bindings Test ${tag}`,
                ProgramType: 'Certification',
                SubjectType: 'Person',
                SubjectNoun: 'professional',
                CredentialPrefix: `B${tag.slice(0, 4).toUpperCase()}`,
            },
            Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
            Sections: [
                {
                    Number: '1',
                    Name: 'Profile',
                    Sequence: 1,
                    Standards: options.Standards ?? [
                        { Code: '1.1', Statement: 'The applicant records their first name.', ResponseType: 'Narrative', IntakeMode: 'Prefill', Sequence: 1 },
                        { Code: '1.2', Statement: 'The applicant confirms their email.', ResponseType: 'Narrative', IntakeMode: 'Prefill', Sequence: 2 },
                    ],
                },
            ],
            DocumentRequirements: [{ Name: 'Profile Record', Sequence: 1 }],
        },
        ctx.User,
    );
    if (options.Activate !== false) {
        const version = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionEntity>(
            CredentialingEntity.ProgramVersion,
            ctx.User,
        );
        Assert(await version.Load(tree.Version.ID), 'load scratch version');
        version.Status = 'Active';
        await RequireSave(version, `activate scratch version ${tag}`);
        tree.Version = version;
    }
    return tree;
}

async function createScratchSubject(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    tree: ProgramTree,
    tag: string,
    overrides: { FirstName?: string; LastName?: string; PartyRecordID?: string } = {},
): Promise<{ SubjectID: string; ApplicationID: string; Contact: UserInfo; PartyRecordID: string }> {
    const email = `bind.${tag}@example.test`;
    const contact = await EnsureUser(ctx, email, `Bind${tag}`, [APPLICANT_ROLE], overrides.FirstName ?? `First${tag}`);
    const subj = await EnsureWorldSubject(ctx, {
        AccreditingOrganizationID: world.OrgA.ID,
        DisplayName: `Binding Subject ${tag}`,
        FirstName: overrides.FirstName ?? `First${tag}`,
        LastName: overrides.LastName ?? `Last${tag}`,
        PrimaryEmail: email,
        Contacts: [contact],
        InvitedBy: world.StaffA,
        Program: tree,
    });
    const rows = await FindRows<{ PartyRecordID: string }>(
        ctx,
        CredentialingEntity.Subject,
        `ID = '${Quote(subj.ID)}'`,
        ['PartyRecordID'],
    );
    let partyRecordID = rows[0]?.PartyRecordID ?? '';
    if (overrides.PartyRecordID != null) {
        const writer = GetApplicantWorldWriter()!;
        await writer.Run(ctx.Provider, async (scope) => {
            await writer.LockSubject(subj.ID, ctx.Provider);
            const entity = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(
                CredentialingEntity.Subject,
                writer.WriterUser(),
            );
            Assert(await entity.Load(subj.ID), 'load scratch subject');
            entity.PartyRecordID = overrides.PartyRecordID!;
            await scope.Save(entity);
        });
        partyRecordID = overrides.PartyRecordID;
    }
    return { SubjectID: subj.ID, ApplicationID: subj.ApplicationID, Contact: contact, PartyRecordID: partyRecordID };
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-bindings.1',
        Name: 'ListBindableQueries returns queries in Credentialing Bindings for OrgA staff, and no credentialing role can read MJ: Queries',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const listRes = await new ListBindableQueriesOperation().Execute(
                { ProgramID: world.ApplicantProgram.Program.ID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            const out = expectSuccess(listRes, 'ListBindableQueries as StaffA');
            const found = out.Queries.find((q) => UUIDsEqual(q.QueryID, world.BindableQuery.QueryID));
            Assert(found != null, 'world bindable query is returned');
            Assert(found!.Fields.includes('FirstName'), 'bindable query includes FirstName field');
            Assert(found!.Parameters.includes(world.BindableQuery.PartyParameter), 'bindable query includes PartyID parameter');

            for (const actor of [world.StaffB, world.ApplicantA, world.Review.ReviewerA, world.Review.CommitteeMemberA]) {
                const denied = await new ListBindableQueriesOperation().Execute(
                    { ProgramID: world.ApplicantProgram.Program.ID },
                    { provider: ctx.Provider, user: actor },
                );
                Assert(!denied.Success, `${actor.Email} cannot call ListBindableQueries on OrgA program`);
            }

            // No credentialing role can read MJ: Queries, Query Categories, Query Fields, or Query Parameters
            const queryEntities = [QUERIES_ENTITY, QUERY_CATEGORIES_ENTITY, QUERY_FIELDS_ENTITY, QUERY_PARAMS_ENTITY];
            for (const actor of [world.StaffA, world.StaffB, world.Admin, world.ApplicantA, world.Review.ReviewerA, world.Review.CommitteeMemberA]) {
                for (const entityName of queryEntities) {
                    const rv = await View(ctx).RunView<{ ID: string }>(
                        { EntityName: entityName, Fields: ['ID'], ResultType: 'simple', MaxRows: 5 },
                        actor,
                    );
                    Assert(
                        !rv.Success || rv.Results.length === 0,
                        `${actor.Email} must not read ${entityName} (got Success=${rv.Success}, count=${rv.Results?.length ?? 0})`,
                    );
                }
            }
        },
    },
    {
        Id: 'cred-bindings.2',
        Name: 'SaveBinding lands on Proposed for Host Query and Prior Response, and refuses Verify Only on Prior Response',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = runHex();
            const tree = await createScratchProgram(ctx, world, tag);
            const std1 = tree.Sections[0].Standards[0];
            const std2 = tree.Sections[0].Standards[1];

            const savedHost = expectSuccess(
                await new SaveBindingOperation().Execute(
                    {
                        StandardID: std1.ID,
                        SourceType: 'Host Query',
                        QueryID: world.BindableQuery.QueryID,
                        ResultField: 'FirstName',
                        PartyParameter: world.BindableQuery.PartyParameter,
                        Mode: 'Prefill Only',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'SaveBinding Host Query',
            );
            AssertEqual(savedHost.Status, 'Proposed', 'Host Query binding lands on Proposed');
            AssertEqual(savedHost.CanActivate, true, 'valid Host Query binding can be activated');
            Assert(
                savedHost.Sentence.includes(`Reads FirstName from ${world.BindableQuery.Name}`),
                `expected Host Query sentence, got: ${savedHost.Sentence}`,
            );

            const badPrior = await new SaveBindingOperation().Execute(
                { StandardID: std2.ID, SourceType: 'Prior Response', Mode: 'Verify Only' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            expectRefused(badPrior, 'Prior responses can be used only for prefill', 'Prior Response Verify Only refused');

            const savedPrior = expectSuccess(
                await new SaveBindingOperation().Execute(
                    { StandardID: std2.ID, SourceType: 'Prior Response', Mode: 'Prefill Only' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'SaveBinding Prior Response',
            );
            AssertEqual(savedPrior.Status, 'Proposed', 'Prior Response binding lands on Proposed');
            AssertEqual(savedPrior.Sentence, "1. Carries forward the applicant's last confirmed answer.", 'Prior Response sentence');
        },
    },
    {
        Id: 'cred-bindings.3',
        Name: 'Activating a Host Query binding whose field is not in the query is refused with the exact sentence',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = runHex();
            const tree = await createScratchProgram(ctx, world, tag);
            const std = tree.Sections[0].Standards[0];

            const saved = expectSuccess(
                await new SaveBindingOperation().Execute(
                    {
                        StandardID: std.ID,
                        SourceType: 'Host Query',
                        QueryID: world.BindableQuery.QueryID,
                        ResultField: 'NonexistentField',
                        PartyParameter: world.BindableQuery.PartyParameter,
                        Mode: 'Prefill Only',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'SaveBinding missing field',
            );
            AssertEqual(saved.Status, 'Proposed', 'lands on Proposed');
            AssertEqual(saved.CanActivate, false, 'cannot activate missing field');
            AssertEqual(saved.CannotActivateReason, 'This binding names a field the query does not return.', 'CannotActivateReason');

            const activate = await new SetBindingStatusOperation().Execute(
                { ResponseSourceID: saved.ResponseSourceID, To: 'Active' },
                { provider: ctx.Provider, user: world.StaffA },
            );
            expectRefused(activate, 'This binding names a field the query does not return.', 'SetBindingStatus Active on missing field');
        },
    },
    {
        Id: 'cred-bindings.4',
        Name: 'DryRunBinding records Value Found, Nothing Found, and Failed after query field rename',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = runHex();
            const qEntity = await ctx.Provider.GetEntityObject<MJQueryEntity>(QUERIES_ENTITY, ctx.User);
            qEntity.NewRecord();
            qEntity.Name = `Scratch DryRun Query ${tag}`;
            qEntity.CategoryID = world.BindableQuery.CategoryID;
            qEntity.SQL = `SELECT ID, FirstName FROM [__mj_BizAppsCommon].[vwPeople] WHERE ID = {{ PartyID | sqlString }}`;
            qEntity.UsesTemplate = true;
            qEntity.Status = 'Approved';
            await RequireSave(qEntity, `create scratch bindable query ${tag}`);

            try {
                const tree = await createScratchProgram(ctx, world, tag);
                const std = tree.Sections[0].Standards[0];
                const subj = await createScratchSubject(ctx, world, tree, tag, { FirstName: `Ada${tag}` });

                // Subject without application on this version is refused
                const dryOther = await new DryRunBindingOperation().Execute(
                    { ResponseSourceID: '', SubjectID: world.Applicants.SubjectOne.ID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(!dryOther.Success, 'invalid binding ID refused');

                const saved = expectSuccess(
                    await new SaveBindingOperation().Execute(
                        {
                            StandardID: std.ID,
                            SourceType: 'Host Query',
                            QueryID: qEntity.ID,
                            ResultField: 'FirstName',
                            PartyParameter: 'PartyID',
                            Mode: 'Prefill Only',
                        },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'save binding for dry run',
                );

                // Subject holding no application on this version is refused
                const wrongSubj = await new DryRunBindingOperation().Execute(
                    { ResponseSourceID: saved.ResponseSourceID, SubjectID: world.Applicants.SubjectOne.ID },
                    { provider: ctx.Provider, user: world.StaffA },
                );
                Assert(!wrongSubj.Success, 'subject not on version refused');

                // Value Found
                const dryOk = expectSuccess(
                    await new DryRunBindingOperation().Execute(
                        { ResponseSourceID: saved.ResponseSourceID, SubjectID: subj.SubjectID },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'dry run Value Found',
                );
                AssertEqual(dryOk.Outcome, 'Value Found', 'dry run finds value');
                AssertEqual(dryOk.Value, `Ada${tag}`, 'dry run returns FirstName');

                const viewOk = expectSuccess(
                    await new GetBindingsOperation().Execute(
                        { ProgramVersionID: tree.Version.ID },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'GetBindings after dry run',
                );
                const bindingAfterOk = viewOk.Standards[0].Bindings[0];
                AssertEqual(bindingAfterOk.LastDryRun?.Outcome, 'Value Found', 'LastDryRun recorded Value Found');

                // Rename field on query -> Failed with note
                qEntity.SQL = `SELECT ID, FirstName AS GivenName FROM [__mj_BizAppsCommon].[vwPeople] WHERE ID = {{ PartyID | sqlString }}`;
                await RequireSave(qEntity, `rename field on scratch query ${tag}`);

                const dryFail = expectSuccess(
                    await new DryRunBindingOperation().Execute(
                        { ResponseSourceID: saved.ResponseSourceID, SubjectID: subj.SubjectID },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'dry run Failed after field rename',
                );
                AssertEqual(dryFail.Outcome, 'Failed', 'dry run fails after rename');
                AssertEqual(dryFail.Value, null, 'failed dry run returns null value');
                Assert(
                    dryFail.Note.includes('does not return'),
                    `expected missing-field note, got: ${dryFail.Note}`,
                );

                const viewFail = expectSuccess(
                    await new GetBindingsOperation().Execute(
                        { ProgramVersionID: tree.Version.ID },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'GetBindings after failed dry run',
                );
                const bindingAfterFail = viewFail.Standards[0].Bindings[0];
                AssertEqual(bindingAfterFail.LastDryRun?.Outcome, 'Failed', 'LastDryRun recorded Failed');
                AssertEqual(bindingAfterFail.LastDryRun?.Note, dryFail.Note, 'LastDryRun note recorded');
                AssertEqual(bindingAfterFail.CanActivate, false, 'CanActivate is false after field rename');

                // Subject whose party record does not match any Common person -> Nothing Found
                qEntity.SQL = `SELECT ID, FirstName FROM [__mj_BizAppsCommon].[vwPeople] WHERE ID = {{ PartyID | sqlString }}`;
                await RequireSave(qEntity, `restore field on scratch query ${tag}`);
                const missingPartySubj = await createScratchSubject(ctx, world, tree, `${tag}m`, {
                    PartyRecordID: randomUUID().toUpperCase(),
                });
                const dryMissing = expectSuccess(
                    await new DryRunBindingOperation().Execute(
                        { ResponseSourceID: saved.ResponseSourceID, SubjectID: missingPartySubj.SubjectID },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'dry run Nothing Found',
                );
                AssertEqual(dryMissing.Outcome, 'Nothing Found', 'missing party yields Nothing Found');
            } finally {
                await qEntity.Delete();
            }
        },
    },
    {
        Id: 'cred-bindings.5',
        Name: 'PrefillRunner uses rank order across Document Extraction and Host Query sources and writes the winning SourceType',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = runHex();
            const tree = await createScratchProgram(ctx, world, tag, { Activate: false });
            const std = tree.Sections[0].Standards[0];
            const req = tree.DocumentRequirements[0];

            // Add Document Extraction source (Draft)
            const docSrcOut = expectSuccess(
                await new SaveResponseSourcesOperation().Execute(
                    { StandardID: std.ID, Sources: [{ DocumentRequirementID: req.ID, Mode: 'Prefill Only' }] },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'SaveResponseSources',
            );
            const docSourceID = docSrcOut.Sources[0].ID;

            // Add Host Query source (lands Proposed, rank 2)
            const hostSrc = expectSuccess(
                await new SaveBindingOperation().Execute(
                    {
                        StandardID: std.ID,
                        SourceType: 'Host Query',
                        QueryID: world.BindableQuery.QueryID,
                        ResultField: 'FirstName',
                        PartyParameter: world.BindableQuery.PartyParameter,
                        Mode: 'Prefill Only',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'SaveBinding Host Query',
            );
            expectSuccess(
                await new SetBindingStatusOperation().Execute(
                    { ResponseSourceID: hostSrc.ResponseSourceID, To: 'Active' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'activate Host Query binding',
            );

            // Activate version and create subject + extraction
            const version = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionEntity>(
                CredentialingEntity.ProgramVersion,
                ctx.User,
            );
            Assert(await version.Load(tree.Version.ID), 'load version');
            version.Status = 'Active';
            await RequireSave(version, 'activate version');
            tree.Version = version;

            const subj = await createScratchSubject(ctx, world, tree, tag, { FirstName: `HostWin${tag}` });
            const providers = await FindRows<{ ID: string }>(
                ctx,
                'MJ: File Storage Providers',
                `Name = 'External URL'`,
                ['ID'],
            );
            Assert(providers.length > 0, 'External URL storage provider exists');
            const file = await ctx.Provider.GetEntityObject<MJFileEntity>('MJ: Files', ctx.User);
            file.NewRecord();
            file.Name = `bindings-profile-${tag}.pdf`;
            file.ContentType = 'application/pdf';
            file.ProviderID = providers[0].ID;
            file.ProviderKey = `credentialing-evidence/bindings/${tag}/profile.pdf`;
            file.Status = 'Uploaded';
            await RequireSave(file, `save fixture MJ: Files ${tag}`);

            const writer = GetApplicantWorldWriter()!;
            await writer.Run(ctx.Provider, async (scope) => {
                const doc = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingEvidenceDocumentEntity>(
                    CredentialingEntity.EvidenceDocument,
                    writer.WriterUser(),
                );
                doc.NewRecord();
                doc.SubjectID = subj.SubjectID;
                doc.DocumentRequirementID = req.ID;
                doc.FileID = file.ID;
                doc.FileName = 'profile.pdf';
                doc.ContentType = 'application/pdf';
                doc.SizeBytes = 100;
                doc.ContentHash = randomUUID().replace(/-/g, '').padEnd(64, '0');
                doc.Status = 'Current';
                doc.UploadedByUserID = subj.Contact.ID;
                doc.UploadedAt = new Date();
                doc.TextStatus = 'Extracted';
                doc.ReadingStatus = 'Complete';
                doc.ExtractedText = `Document answer DocWin${tag}.`;
                await scope.Save(doc);

                const ext = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingExtractionEntity>(
                    CredentialingEntity.Extraction,
                    writer.WriterUser(),
                );
                ext.NewRecord();
                ext.SubjectID = subj.SubjectID;
                ext.EvidenceDocumentID = doc.ID;
                ext.StandardID = std.ID;
                ext.Value = `DocWin${tag}`;
                ext.Excerpt = `Document answer DocWin${tag}.`;
                ext.StartOffset = 0;
                ext.EndOffset = 20;
                ext.Confidence = 0.9;
                ext.Status = 'Accepted';
                ext.IsSuperseded = false;
                await scope.Save(ext);
            });

            // A dry run of the document binding reads the subject's current extraction (IsSuperseded = 0, not Rejected).
            const docDry = expectSuccess(
                await new DryRunBindingOperation().Execute(
                    { ResponseSourceID: docSourceID, SubjectID: subj.SubjectID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'dry run of the Document Extraction binding',
            );
            AssertEqual(docDry.Outcome, 'Value Found', `dry run of the document binding finds the extraction (note: ${docDry.Note ?? 'none'})`);
            AssertEqual(docDry.Value, `DocWin${tag}`, 'dry run returns the extraction value');

            // Initially Document Extraction is rank 1 -> wins
            await PrefillRunner.RunForApplication(subj.ApplicationID, ctx.Provider, world.StaffA);
            let ws = expectSuccess(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: subj.ApplicationID },
                    { provider: ctx.Provider, user: subj.Contact },
                ),
                'workspace when doc extraction wins',
            );
            let resp = ws.Sections[0].Standards[0].Response;
            AssertEqual(resp.ResponseText, `DocWin${tag}`, 'rank 1 Document Extraction wins');
            AssertEqual(resp.SourceType, 'Document Extraction', 'SourceType is Document Extraction');

            // Reorder so Host Query is rank 1, Document Extraction is rank 2
            expectSuccess(
                await new ReorderBindingsOperation().Execute(
                    { StandardID: std.ID, ResponseSourceIDs: [hostSrc.ResponseSourceID, docSourceID] },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'reorder Host Query ahead of Document Extraction',
            );

            await PrefillRunner.RunForApplication(subj.ApplicationID, ctx.Provider, world.StaffA);
            ws = expectSuccess(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: subj.ApplicationID },
                    { provider: ctx.Provider, user: subj.Contact },
                ),
                'workspace when host query wins',
            );
            resp = ws.Sections[0].Standards[0].Response;
            AssertEqual(resp.ResponseText, `HostWin${tag}`, 'rank 1 Host Query wins');
            AssertEqual(resp.SourceType, 'Host Query', 'SourceType is Host Query');
        },
    },
    {
        Id: 'cred-bindings.6',
        Name: 'A Proposed or Retired binding is never evaluated by PrefillRunner',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = runHex();
            const tree = await createScratchProgram(ctx, world, tag);
            const std = tree.Sections[0].Standards[0];
            const subj = await createScratchSubject(ctx, world, tree, tag, { FirstName: `Hidden${tag}` });

            const saved = expectSuccess(
                await new SaveBindingOperation().Execute(
                    {
                        StandardID: std.ID,
                        SourceType: 'Host Query',
                        QueryID: world.BindableQuery.QueryID,
                        ResultField: 'FirstName',
                        PartyParameter: world.BindableQuery.PartyParameter,
                        Mode: 'Prefill Only',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save Proposed binding',
            );

            // Proposed -> never evaluated
            await PrefillRunner.RunForApplication(subj.ApplicationID, ctx.Provider, world.StaffA);
            let rows = await FindRows<{ Status: string; ResponseText: string | null }>(
                ctx,
                CredentialingEntity.StandardResponse,
                `ApplicationID = '${Quote(subj.ApplicationID)}' AND StandardID = '${Quote(std.ID)}'`,
                ['Status', 'ResponseText'],
            );
            AssertEqual(rows[0].Status, 'Empty', 'Proposed binding is not evaluated');

            // Reject (Proposed -> Retired) -> still never evaluated
            expectSuccess(
                await new SetBindingStatusOperation().Execute(
                    { ResponseSourceID: saved.ResponseSourceID, To: 'Retired' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'retire Proposed binding',
            );
            await PrefillRunner.RunForApplication(subj.ApplicationID, ctx.Provider, world.StaffA);
            rows = await FindRows<{ Status: string; ResponseText: string | null }>(
                ctx,
                CredentialingEntity.StandardResponse,
                `ApplicationID = '${Quote(subj.ApplicationID)}' AND StandardID = '${Quote(std.ID)}'`,
                ['Status', 'ResponseText'],
            );
            AssertEqual(rows[0].Status, 'Empty', 'Retired binding is not evaluated');
        },
    },
    {
        Id: 'cred-bindings.7',
        Name: 'Prior Response evaluates the most recent confirmed answer on the same lineage in another application, historical included',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = runHex();
            const v1 = await createScratchProgram(ctx, world, tag);
            const stdV1 = v1.Sections[0].Standards[0];

            // Clone v1 -> v2 (keeps LineageKey), add Active Prior Response binding on v2, activate v2
            const cloned = expectSuccess(
                await new CloneVersionToDraftOperation().Execute(
                    { SourceVersionID: v1.Version.ID, NewLabel: '2027' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'clone v1 to v2',
            );
            const v2Standards = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.Standard,
                `ProgramVersionID = '${Quote(cloned.VersionID)}' AND Code = '1.1'`,
                ['ID'],
            );
            const stdV2ID = v2Standards[0].ID;
            const priorBinding = expectSuccess(
                await new SaveBindingOperation().Execute(
                    { StandardID: stdV2ID, SourceType: 'Prior Response', Mode: 'Prefill Only' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'add Prior Response binding to v2',
            );
            expectSuccess(
                await new SetBindingStatusOperation().Execute(
                    { ResponseSourceID: priorBinding.ResponseSourceID, To: 'Active' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'activate Prior Response binding on v2',
            );
            const v2Entity = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionEntity>(
                CredentialingEntity.ProgramVersion,
                ctx.User,
            );
            Assert(await v2Entity.Load(cloned.VersionID), 'load v2');
            v2Entity.Status = 'Active';
            await RequireSave(v2Entity, 'activate v2');

            // Create subject with a historical application on v1 holding a confirmed answer
            const subj = await createScratchSubject(ctx, world, v1, tag);
            const writer = GetApplicantWorldWriter()!;
            const histUser = writer.WriterUser();
            await writer.Run(ctx.Provider, async (scope) => {
                // Historical application on v1
                const histApp = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    histUser,
                );
                histApp.NewRecord();
                histApp.SubjectID = subj.SubjectID;
                histApp.ProgramVersionID = v1.Version.ID;
                histApp.Status = 'Closed';
                histApp.IsHistorical = true;
                histApp.DecidedAt = new Date('2024-06-01T00:00:00Z');
                await scope.Save(histApp);

                const histResp = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingStandardResponseEntity>(
                    CredentialingEntity.StandardResponse,
                    histUser,
                );
                histResp.NewRecord();
                histResp.ApplicationID = histApp.ID;
                histResp.StandardID = stdV1.ID;
                histResp.SubjectID = subj.SubjectID;
                histResp.Status = 'Confirmed';
                histResp.AuthorType = 'Human';
                histResp.ResponseText = `Prior historical answer ${tag}.`;
                histResp.ConfirmedAt = new Date('2024-05-15T00:00:00Z');
                await scope.Save(histResp);

                // New Draft application on v2
                const v2App = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    histUser,
                );
                v2App.NewRecord();
                v2App.SubjectID = subj.SubjectID;
                v2App.ProgramVersionID = cloned.VersionID;
                v2App.Status = 'Draft';
                v2App.IsHistorical = false;
                await scope.Save(v2App);

                const v2Resp = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingStandardResponseEntity>(
                    CredentialingEntity.StandardResponse,
                    histUser,
                );
                v2Resp.NewRecord();
                v2Resp.ApplicationID = v2App.ID;
                v2Resp.StandardID = stdV2ID;
                v2Resp.SubjectID = subj.SubjectID;
                v2Resp.Status = 'Empty';
                v2Resp.AuthorType = 'Human';
                await scope.Save(v2Resp);
            });

            const v2Apps = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.Application,
                `SubjectID = '${Quote(subj.SubjectID)}' AND ProgramVersionID = '${Quote(cloned.VersionID)}'`,
                ['ID'],
            );
            await PrefillRunner.RunForApplication(v2Apps[0].ID, ctx.Provider, world.StaffA);

            const ws = expectSuccess(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: v2Apps[0].ID },
                    { provider: ctx.Provider, user: subj.Contact },
                ),
                'workspace on v2 after Prior Response prefill',
            );
            AssertEqual(ws.Sections[0].Standards[0].Response.ResponseText, `Prior historical answer ${tag}.`, 'Prior Response carried forward');
            AssertEqual(ws.Sections[0].Standards[0].Response.SourceType, 'Prior Response', 'SourceType is Prior Response');
        },
    },
    {
        Id: 'cred-bindings.8',
        Name: 'CloneVersionToDraft copies the four new version settings and every ResponseSource column keeping status',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = runHex();
            const tree = await createScratchProgram(ctx, world, tag, { Activate: false });
            const version = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionEntity>(
                CredentialingEntity.ProgramVersion,
                ctx.User,
            );
            Assert(await version.Load(tree.Version.ID), 'load draft version');
            version.CredentialTermMonths = 24;
            version.RenewalLeadDays = 120;
            version.ExpiryReminderLeadDays = '60,14';
            version.CommunicationMode = 'Staff Mediated';
            await RequireSave(version, 'set custom version settings');

            const std1 = tree.Sections[0].Standards[0];
            const std2 = tree.Sections[0].Standards[1];
            const b1 = expectSuccess(
                await new SaveBindingOperation().Execute(
                    {
                        StandardID: std1.ID,
                        SourceType: 'Host Query',
                        QueryID: world.BindableQuery.QueryID,
                        ResultField: 'FirstName',
                        PartyParameter: world.BindableQuery.PartyParameter,
                        Mode: 'Both',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'create active-bound binding',
            );
            expectSuccess(
                await new SetBindingStatusOperation().Execute(
                    { ResponseSourceID: b1.ResponseSourceID, To: 'Active' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'activate b1',
            );
            const b2 = expectSuccess(
                await new SaveBindingOperation().Execute(
                    {
                        StandardID: std2.ID,
                        SourceType: 'Prior Response',
                        Mode: 'Prefill Only',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'create proposed binding',
            );

            version.Status = 'Active';
            await RequireSave(version, 'activate version for clone');

            const subj = await createScratchSubject(ctx, world, { ...tree, Version: version }, tag);
            expectSuccess(
                await new DryRunBindingOperation().Execute(
                    { ResponseSourceID: b1.ResponseSourceID, SubjectID: subj.SubjectID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'dry run b1 before clone',
            );

            const cloned = expectSuccess(
                await new CloneVersionToDraftOperation().Execute(
                    { SourceVersionID: version.ID, NewLabel: '2027' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'clone version',
            );

            const clonedVersion = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionEntity>(
                CredentialingEntity.ProgramVersion,
                ctx.User,
            );
            Assert(await clonedVersion.Load(cloned.VersionID), 'load cloned version');
            AssertEqual(clonedVersion.CredentialTermMonths, 24, 'CredentialTermMonths copied');
            AssertEqual(clonedVersion.RenewalLeadDays, 120, 'RenewalLeadDays copied');
            AssertEqual(clonedVersion.ExpiryReminderLeadDays, '60,14', 'ExpiryReminderLeadDays copied');
            AssertEqual(clonedVersion.CommunicationMode, 'Staff Mediated', 'CommunicationMode copied');

            const clonedBindings = expectSuccess(
                await new GetBindingsOperation().Execute(
                    { ProgramVersionID: cloned.VersionID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'GetBindings on cloned version',
            );
            const cb1 = clonedBindings.Standards.find((s) => s.Code === '1.1')?.Bindings[0];
            const cb2 = clonedBindings.Standards.find((s) => s.Code === '1.2')?.Bindings[0];
            Assert(cb1 != null && cb2 != null, 'both bindings cloned');
            AssertEqual(cb1!.Status, 'Active', 'cloned Active binding kept Status Active');
            AssertEqual(cb1!.QueryID, world.BindableQuery.QueryID, 'QueryID copied');
            AssertEqual(cb1!.ResultField, 'FirstName', 'ResultField copied');
            AssertEqual(cb1!.PartyParameter, world.BindableQuery.PartyParameter, 'PartyParameter copied');
            AssertEqual(cb1!.LastDryRun?.Outcome, 'Value Found', 'LastDryRunOutcome copied');
            AssertEqual(cb2!.Status, 'Proposed', 'cloned Proposed binding kept Status Proposed');
            AssertEqual(b2.Status, 'Proposed', 'source b2 still Proposed');
        },
    },
    {
        Id: 'cred-bindings.9',
        Name: 'A party value containing a quote is refused before the query runs and the query log shows no run',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = runHex();
            const tree = await createScratchProgram(ctx, world, tag);
            const std = tree.Sections[0].Standards[0];
            const quotedParty = `11111111-1111-4111-8111-111111111111' OR '1'='1`;
            const subj = await createScratchSubject(ctx, world, tree, tag, { PartyRecordID: quotedParty });

            const binding = expectSuccess(
                await new SaveBindingOperation().Execute(
                    {
                        StandardID: std.ID,
                        SourceType: 'Host Query',
                        QueryID: world.BindableQuery.QueryID,
                        ResultField: 'FirstName',
                        PartyParameter: world.BindableQuery.PartyParameter,
                        Mode: 'Prefill Only',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save binding for injection check',
            );

            const beforeLogs = await FindRows<{ ID: string }>(
                ctx,
                AUDIT_LOGS_ENTITY,
                `RecordID = '${Quote(world.BindableQuery.QueryID)}'`,
                ['ID'],
            );

            const dryRes = expectSuccess(
                await new DryRunBindingOperation().Execute(
                    { ResponseSourceID: binding.ResponseSourceID, SubjectID: subj.SubjectID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'dry run with quoted party value',
            );
            AssertEqual(dryRes.Outcome, 'Failed', 'quoted party value fails');
            AssertEqual(dryRes.Note, 'The subject party identifier must be a valid UUID.', 'UUID validation sentence');

            // Give any async fire-and-forget audit log a brief window, then assert count unchanged
            await new Promise((resolve) => setTimeout(resolve, 250));
            const afterLogs = await FindRows<{ ID: string }>(
                ctx,
                AUDIT_LOGS_ENTITY,
                `RecordID = '${Quote(world.BindableQuery.QueryID)}'`,
                ['ID'],
            );
            AssertEqual(afterLogs.length, beforeLogs.length, 'query log shows no run when party value has a quote');
        },
    },
    {
        Id: 'cred-bindings.10',
        Name: 'Isolation and status machine: staff-b gets Record not found., applicant refused, Retired -> Proposed -> Active, entity guard intact',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = runHex();
            const tree = await createScratchProgram(ctx, world, tag);
            const std = tree.Sections[0].Standards[0];
            const subj = await createScratchSubject(ctx, world, tree, tag);

            const saved = expectSuccess(
                await new SaveBindingOperation().Execute(
                    {
                        StandardID: std.ID,
                        SourceType: 'Host Query',
                        QueryID: world.BindableQuery.QueryID,
                        ResultField: 'FirstName',
                        PartyParameter: world.BindableQuery.PartyParameter,
                        Mode: 'Prefill Only',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save binding for isolation check',
            );

            // StaffB gets Record not found. across every binding operation
            expectRefused(
                await new GetBindingsOperation().Execute({ ProgramVersionID: tree.Version.ID }, { provider: ctx.Provider, user: world.StaffB }),
                NOT_FOUND_REASON,
                'StaffB GetBindings',
            );
            expectRefused(
                await new SaveBindingOperation().Execute(
                    { StandardID: std.ID, SourceType: 'Prior Response', Mode: 'Prefill Only' },
                    { provider: ctx.Provider, user: world.StaffB },
                ),
                NOT_FOUND_REASON,
                'StaffB SaveBinding',
            );
            expectRefused(
                await new SetBindingStatusOperation().Execute(
                    { ResponseSourceID: saved.ResponseSourceID, To: 'Active' },
                    { provider: ctx.Provider, user: world.StaffB },
                ),
                NOT_FOUND_REASON,
                'StaffB SetBindingStatus',
            );
            expectRefused(
                await new ReorderBindingsOperation().Execute(
                    { StandardID: std.ID, ResponseSourceIDs: [saved.ResponseSourceID] },
                    { provider: ctx.Provider, user: world.StaffB },
                ),
                NOT_FOUND_REASON,
                'StaffB ReorderBindings',
            );
            expectRefused(
                await new DryRunBindingOperation().Execute(
                    { ResponseSourceID: saved.ResponseSourceID, SubjectID: subj.SubjectID },
                    { provider: ctx.Provider, user: world.StaffB },
                ),
                NOT_FOUND_REASON,
                'StaffB DryRunBinding',
            );

            // Applicant refused on every binding operation
            for (const op of [
                new GetBindingsOperation().Execute({ ProgramVersionID: tree.Version.ID }, { provider: ctx.Provider, user: world.ApplicantA }),
                new SaveBindingOperation().Execute({ StandardID: std.ID, SourceType: 'Prior Response', Mode: 'Prefill Only' }, { provider: ctx.Provider, user: world.ApplicantA }),
                new SetBindingStatusOperation().Execute({ ResponseSourceID: saved.ResponseSourceID, To: 'Active' }, { provider: ctx.Provider, user: world.ApplicantA }),
                new ReorderBindingsOperation().Execute({ StandardID: std.ID, ResponseSourceIDs: [saved.ResponseSourceID] }, { provider: ctx.Provider, user: world.ApplicantA }),
                new DryRunBindingOperation().Execute({ ResponseSourceID: saved.ResponseSourceID, SubjectID: subj.SubjectID }, { provider: ctx.Provider, user: world.ApplicantA }),
            ]) {
                const res = await op;
                Assert(!res.Success, 'applicant refused on binding operation');
            }

            // Status machine: Proposed -> Active -> Retired -> Proposed (Retired -> Active refused)
            expectSuccess(
                await new SetBindingStatusOperation().Execute(
                    { ResponseSourceID: saved.ResponseSourceID, To: 'Active' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Proposed -> Active',
            );
            expectSuccess(
                await new SetBindingStatusOperation().Execute(
                    { ResponseSourceID: saved.ResponseSourceID, To: 'Retired' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Active -> Retired',
            );
            expectRefused(
                await new SetBindingStatusOperation().Execute(
                    { ResponseSourceID: saved.ResponseSourceID, To: 'Active' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'must be reactivated to Proposed',
                'Retired -> Active refused',
            );
            const reactivated = expectSuccess(
                await new SetBindingStatusOperation().Execute(
                    { ResponseSourceID: saved.ResponseSourceID, To: 'Proposed' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Retired -> Proposed',
            );
            AssertEqual(reactivated.Status, 'Proposed', 'Reactivate lands on Proposed');

            // Direct ResponseSource entity save on an Active version is still refused with B2 tree-edit sentence
            const directSrc = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingResponseSourceEntity>(
                CredentialingEntity.ResponseSource,
                world.StaffA,
            );
            Assert(await directSrc.Load(saved.ResponseSourceID), 'load ResponseSource as StaffA');
            directSrc.Status = 'Active';
            const directSaved = await directSrc.Save();
            Assert(!directSaved, 'direct entity save on Active version still refused');
            const expectedTree = StandardAuthoringRules.CanEditTree('Active');
            if (!('Reason' in expectedTree)) {
                throw new Error('Expected Active version tree edit rule to be disallowed');
            }
            Assert((directSrc.LatestResult?.CompleteMessage ?? '').includes(expectedTree.Reason), 'B2 refusal preserved');
        },
    },
    {
        Id: 'cred-bindings.11',
        Name: 'Activating a binding on an Active version drafts answers on its Draft applications and never touches confirmed or human-drafted ones',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = runHex();
            const tree = await createScratchProgram(ctx, world, tag);
            const std1 = tree.Sections[0].Standards[0];
            const std2 = tree.Sections[0].Standards[1];

            // Two Draft applications on the Active version:
            // - subjAuto: std1 Empty, std2 human-Drafted
            // - subjConfirmed: std1 Confirmed
            const subjAuto = await createScratchSubject(ctx, world, tree, `${tag}a`, { FirstName: `Auto${tag}` });
            const subjConfirmed = await createScratchSubject(ctx, world, tree, `${tag}c`, { FirstName: `Conf${tag}` });

            const wsAutoBefore = expectSuccess(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: subjAuto.ApplicationID },
                    { provider: ctx.Provider, user: subjAuto.Contact },
                ),
                'workspace subjAuto before save',
            );
            const autoStd2Resp = wsAutoBefore.Sections[0].Standards.find((s) => s.StandardID.toLowerCase() === std2.ID.toLowerCase())!.Response;
            expectSuccess(
                await new SaveResponseOperation().Execute(
                    {
                        ResponseID: autoStd2Resp.ResponseID,
                        ResponseText: 'Human drafted answer.',
                        SelfAssessment: 'Met',
                        ExpectedUpdatedAt: autoStd2Resp.UpdatedAt,
                    },
                    { provider: ctx.Provider, user: subjAuto.Contact },
                ),
                'human draft on std2',
            );

            const wsConfBefore = expectSuccess(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: subjConfirmed.ApplicationID },
                    { provider: ctx.Provider, user: subjConfirmed.Contact },
                ),
                'workspace subjConfirmed before save',
            );
            const confStd1Resp = wsConfBefore.Sections[0].Standards.find((s) => s.StandardID.toLowerCase() === std1.ID.toLowerCase())!.Response;
            const saved1 = expectSuccess(
                await new SaveResponseOperation().Execute(
                    {
                        ResponseID: confStd1Resp.ResponseID,
                        ResponseText: 'Confirmed human answer.',
                        SelfAssessment: 'Met',
                        ExpectedUpdatedAt: confStd1Resp.UpdatedAt,
                    },
                    { provider: ctx.Provider, user: subjConfirmed.Contact },
                ),
                'save before confirm on subjConfirmed',
            );
            expectSuccess(
                await new ConfirmResponseOperation().Execute(
                    { ResponseID: saved1.Response.ResponseID, ExpectedUpdatedAt: saved1.Response.UpdatedAt },
                    { provider: ctx.Provider, user: subjConfirmed.Contact },
                ),
                'confirm on subjConfirmed',
            );

            // Save Host Query binding on std1 and std2 (Proposed)
            const b1 = expectSuccess(
                await new SaveBindingOperation().Execute(
                    {
                        StandardID: std1.ID,
                        SourceType: 'Host Query',
                        QueryID: world.BindableQuery.QueryID,
                        ResultField: 'FirstName',
                        PartyParameter: world.BindableQuery.PartyParameter,
                        Mode: 'Prefill Only',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save b1',
            );
            const b2 = expectSuccess(
                await new SaveBindingOperation().Execute(
                    {
                        StandardID: std2.ID,
                        SourceType: 'Host Query',
                        QueryID: world.BindableQuery.QueryID,
                        ResultField: 'FirstName',
                        PartyParameter: world.BindableQuery.PartyParameter,
                        Mode: 'Prefill Only',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'save b2',
            );

            // Activate both bindings -> background prefill runs for Draft applications of this version
            expectSuccess(
                await new SetBindingStatusOperation().Execute(
                    { ResponseSourceID: b1.ResponseSourceID, To: 'Active' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'activate b1',
            );
            expectSuccess(
                await new SetBindingStatusOperation().Execute(
                    { ResponseSourceID: b2.ResponseSourceID, To: 'Active' },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'activate b2',
            );
            // Allow background TriggerForVersion for b1 & b2 to complete cleanly before teardown.
            const settled = await waitUntil(async () => {
                const r = await FindRows<{ Status: string }>(
                    ctx,
                    CredentialingEntity.StandardResponse,
                    `ApplicationID = '${Quote(subjAuto.ApplicationID)}' AND StandardID = '${Quote(std1.ID)}'`,
                    ['Status'],
                );
                return r[0]?.Status === 'Prefilled';
            });
            Assert(settled, 'background prefill drafted std1 on subjAuto after activation');

            const autoRows = await FindRows<{ StandardID: string; Status: string; ResponseText: string | null; SourceType: string | null }>(
                ctx,
                CredentialingEntity.StandardResponse,
                `ApplicationID = '${Quote(subjAuto.ApplicationID)}'`,
                ['StandardID', 'Status', 'ResponseText', 'SourceType'],
            );
            const autoStd1 = autoRows.find((r) => r.StandardID.toLowerCase() === std1.ID.toLowerCase())!;
            const autoStd2 = autoRows.find((r) => r.StandardID.toLowerCase() === std2.ID.toLowerCase())!;
            AssertEqual(autoStd1.ResponseText, `Auto${tag}`, 'std1 drafted from Host Query');
            AssertEqual(autoStd1.SourceType, 'Host Query', 'std1 SourceType is Host Query');
            AssertEqual(autoStd2.Status, 'Drafted', 'human-drafted std2 untouched');
            AssertEqual(autoStd2.ResponseText, 'Human drafted answer.', 'human-drafted text preserved');

            const confRows = await FindRows<{ Status: string; ResponseText: string | null }>(
                ctx,
                CredentialingEntity.StandardResponse,
                `ApplicationID = '${Quote(subjConfirmed.ApplicationID)}' AND StandardID = '${Quote(std1.ID)}'`,
                ['Status', 'ResponseText'],
            );
            AssertEqual(confRows[0].Status, 'Confirmed', 'Confirmed answer untouched');
            AssertEqual(confRows[0].ResponseText, 'Confirmed human answer.', 'Confirmed text preserved');
            await new Promise((resolve) => setTimeout(resolve, 400));
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
