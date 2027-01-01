/**
 * `cred-import` — server-transport checks for review plan Task 18 (`CRD-33 - Import`; FR-18, BR-16),
 * driving the sample bundle (`world/sample-import/`) retargeted to a scratch program per check:
 *  1. validation problems are reported together; an unknown version label or a credential number
 *     that exists refuses the whole bundle and nothing is written;
 *  2. the import's counts, lineage matching and the skipped list, the shape of every imported row
 *     (no author on commentary; authors only on the batch), and the same bundle twice imports once;
 *  3. a stop after the second of three applications (with the third's files already stored), then
 *     the same command again: three applications, no duplicate subject, application, answer,
 *     observation or credential, and the interrupted application's files removed;
 *  4. an imported `…-00002` followed by two live issues yields distinct numbers;
 *  5. imported rows refuse updates and deletes, while a live application's answer still saves;
 *  6. historical applications are absent from the pipeline, assignments, docket, comparable answers
 *     and statistics, and present for replay;
 *  7. the imported credential's cycle opens with the clock moved, and its renewal carries forward
 *     from the imported answers;
 *  8. staff of the other organization see nothing, and the import names an instance administrator;
 *  9. an imported credential gets a verification token and its page works.
 */
import { createHash, randomUUID } from 'node:crypto';
import { CompositeKey, type BaseEntity, type RemoteOpResult, type UserInfo } from '@memberjunction/core';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import {
    CreateCommitteeOperation,
    CredentialingEntity,
    GetComparableAnswersOperation,
    GetCredentialsOperation,
    GetDocketOperation,
    GetMyAssignmentsOperation,
    GetPipelineOperation,
    PUBLIC_VERIFICATION_KEYS,
    PublicVerificationRules,
    RecordDecisionOperation,
    ReviewerLabels,
    StartEvaluationOperation,
    type ImportBundleV1,
} from '@mj-biz-apps/credentialing-core';
import {
    AgreementStatistics,
    CredentialingServices,
    IMPORT_ADMINISTRATOR_REASON,
    IMPORTED_RECORD_REASON,
    Importer,
    ImportRefusedError,
    OperationWrite,
    ParseImportCounts,
    RenewalSweep,
    SystemUser,
    type ImportCounts,
    type ImporterSeams,
    type OperationWriteScope,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationDocumentEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingImportBatchEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { StorageEvidenceStore, VerificationRoute, WorkerTextExtractor } from '@mj-biz-apps/credentialing-server';
import { FindRows, Quote } from '../wire.js';
import { DrainReplayRuns, ReplayFixtureJudge, ReplayFixtureReviewer, SweepReplay } from './replay-fixtures.js';
import { COMMITTEE_TYPE_NAME, COMMITTEE_TYPES_ENTITY, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { ReadSampleFile, RetargetSample, SampleImportBundle, type SampleCode } from '../world/sample-import.js';
import type { CredentialingWorld } from '../world/world.js';

const FILES_ENTITY = 'MJ: Files';
const DAY_MS = 86_400_000;
/** The sample's answer to a standard no version of the program has. */
const RETIRED_LINEAGE = 'aaaaaaaa-1111-4111-8111-111111111111';
/** The past reviewers the sample names. */
const SAMPLE_AUTHORS = ['Morgan Vance', 'Jordan Hale', 'Taylor Brooks'];

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function system(): UserInfo {
    return SystemUser.Get('cred-import checks');
}

function expectOk<T>(res: RemoteOpResult<T>, label: string): T {
    Assert(res.Success && res.Output != null, `${label}: ${res.ResultCode ?? ''} ${res.ErrorMessage ?? ''}`);
    return res.Output;
}

function sameID(a: string | null | undefined, b: string | null | undefined): boolean {
    return a != null && b != null && a.toLowerCase() === b.toLowerCase();
}

function inList(ids: readonly string[]): string {
    return ids.length === 0 ? 'NULL' : ids.map((id) => `'${Quote(id)}'`).join(', ');
}

function useImportServices(): void {
    const account = process.env.CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT?.trim();
    Assert(account != null && account.length > 0, 'CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT is configured for the check process');
    CredentialingServices.Register({ Store: new StorageEvidenceStore(account), Text: new WorkerTextExtractor() });
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, system());
    entity.NewRecord();
    return entity;
}

async function loadRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, id: string): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, system());
    Assert(await entity.InnerLoad(CompositeKey.FromID(id)), `load ${entityName} ${id}`);
    return entity;
}

async function importCommittee(ctx: IntegrationCheckContext, world: CredentialingWorld, tag: string): Promise<string> {
    const types = await FindRows<{ ID: string }>(ctx, COMMITTEE_TYPES_ENTITY, `Name = '${Quote(COMMITTEE_TYPE_NAME)}'`, ['ID'], system());
    Assert(types.length === 1, `committee type ${COMMITTEE_TYPE_NAME} exists`);
    return expectOk(
        await new CreateCommitteeOperation().Execute(
            { ProgramID: world.ReviewProgram.Program.ID, Name: `Import Check Committee ${tag}`, CommitteeTypeID: types[0].ID },
            { provider: ctx.Provider, user: world.StaffA },
        ),
        'create the import check committee',
    ).CommitteeID;
}

/** A scratch program like the world's replay program (Person subjects, `R.1`–`R.3`), Active, carry-forward on. */
interface Scratch {
    Tag: string;
    Tree: ProgramTree;
    Prefix: string;
    Bundle: ImportBundleV1;
    Hash: string;
}

async function scratch(ctx: IntegrationCheckContext, world: CredentialingWorld): Promise<Scratch> {
    const tag = hex();
    const prefix = `IM${tag.slice(0, 6).toUpperCase()}`;
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: { Name: `Import Check Program ${tag}`, ProgramType: 'Recognition', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: prefix },
            Version: { Label: '2026', CommitteeID: await importCommittee(ctx, world, tag) },
            Sections: [
                {
                    Number: 'R',
                    Name: 'Practice records',
                    Sequence: 1,
                    Standards: [
                        { Code: 'R.1', Statement: `The practice keeps a written incident log reviewed every quarter (${tag}).`, ResponseType: 'Narrative', IntakeMode: 'Prefill', Sequence: 1 },
                        { Code: 'R.2', Statement: `Every staff member completes safety training each year (${tag}).`, ResponseType: 'Narrative', IntakeMode: 'Prefill', Sequence: 2 },
                        { Code: 'R.3', Statement: `The practice publishes its complaints procedure (${tag}).`, ResponseType: 'Narrative', IntakeMode: 'Manual', Sequence: 3 },
                    ],
                },
            ],
            DocumentRequirements: [],
        },
        ctx.User,
    );
    if (tree.Version.Status === 'Draft') {
        tree.Version.RequiresExecutiveApproval = false;
        tree.Version.CredentialTermMonths = 36;
        tree.Version.RenewalLeadDays = 180;
        tree.Version.AutoCarryForwardOnRenewal = true;
        tree.Version.Status = 'Active';
        Assert(await tree.Version.Save(), `activate the import check version (${tree.Version.LatestResult?.CompleteMessage ?? ''})`);
    }
    const standards = tree.Sections.flatMap((s) => s.Standards);
    const lineage = (code: SampleCode): string => {
        const standard = standards.find((s) => s.Code === code);
        Assert(standard != null, `the scratch program has ${code}`);
        return standard.LineageKey;
    };
    const bundle = RetargetSample(await SampleImportBundle(), {
        Tag: tag,
        Organization: world.OrgA.Name,
        Program: tree.Program.Name,
        Lineage: { 'R.1': lineage('R.1'), 'R.2': lineage('R.2'), 'R.3': lineage('R.3') },
        CredentialPrefix: prefix,
    });
    return { Tag: tag, Tree: tree, Prefix: prefix, Bundle: bundle, Hash: createHash('sha256').update(JSON.stringify(bundle)).digest('hex') };
}

function run(ctx: IntegrationCheckContext, world: CredentialingWorld, s: Scratch, seams: ImporterSeams = {}, bundle: ImportBundleV1 = s.Bundle, hash: string = s.Hash): Promise<ImportCounts> {
    return Importer.Run(bundle, ReadSampleFile, world.OrgA.ID, ctx.User, hash, seams, `import-check-${s.Tag}.json`);
}

async function refused(work: () => Promise<unknown>, label: string): Promise<readonly string[]> {
    try {
        await work();
    } catch (err: unknown) {
        if (err instanceof ImportRefusedError) {
            return err.Problems;
        }
        throw err;
    }
    Assert(false, `${label}: expected the bundle to be refused`);
    return [];
}

/** Every row the batch wrote, by kind (system-user reads). */
async function imported(ctx: IntegrationCheckContext, batchID: string): Promise<{
    Subjects: mjBizAppsCredentialingSubjectEntity[];
    Applications: ApplicationEntity[];
    Responses: mjBizAppsCredentialingStandardResponseEntity[];
    Observations: mjBizAppsCredentialingReviewObservationEntity[];
    Decisions: mjBizAppsCredentialingDecisionEntity[];
    Links: mjBizAppsCredentialingApplicationDocumentEntity[];
    Documents: mjBizAppsCredentialingEvidenceDocumentEntity[];
    Credentials: mjBizAppsCredentialingCredentialEntity[];
    Cycles: mjBizAppsCredentialingCycleEntity[];
}> {
    const sys = system();
    const byBatch = `ImportBatchID = '${Quote(batchID)}'`;
    const subjects = await FindRows<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, byBatch, undefined, sys);
    const applications = await FindRows<ApplicationEntity>(ctx, CredentialingEntity.Application, byBatch, undefined, sys);
    const appIDs = inList(applications.map((a) => a.ID));
    const links = await FindRows<mjBizAppsCredentialingApplicationDocumentEntity>(ctx, CredentialingEntity.ApplicationDocument, `ApplicationID IN (${appIDs})`, undefined, sys);
    const credentials = await FindRows<mjBizAppsCredentialingCredentialEntity>(ctx, CredentialingEntity.Credential, byBatch, undefined, sys);
    return {
        Subjects: subjects,
        Applications: applications,
        Responses: await FindRows<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, `ApplicationID IN (${appIDs})`, undefined, sys),
        Observations: await FindRows<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, `ApplicationID IN (${appIDs})`, undefined, sys),
        Decisions: await FindRows<mjBizAppsCredentialingDecisionEntity>(ctx, CredentialingEntity.Decision, `ApplicationID IN (${appIDs})`, undefined, sys),
        Links: links,
        Documents: await FindRows<mjBizAppsCredentialingEvidenceDocumentEntity>(ctx, CredentialingEntity.EvidenceDocument, `ID IN (${inList(links.map((l) => l.EvidenceDocumentID))})`, undefined, sys),
        Credentials: credentials,
        Cycles: await FindRows<mjBizAppsCredentialingCycleEntity>(ctx, CredentialingEntity.Cycle, `CredentialID IN (${inList(credentials.map((c) => c.ID))})`, undefined, sys),
    };
}

/** The sample's counts: 2 subjects, 3 applications, 8 matched answers (1 skipped), 6 comments, 3 decisions, 3 documents, 1 credential with its cycle. */
function assertSampleCounts(counts: ImportCounts, s: Scratch, label: string): void {
    AssertEqual(counts.SubjectsCreated, 2, `${label}: subjects created`);
    AssertEqual(counts.SubjectsMatched, 0, `${label}: subjects matched`);
    AssertEqual(counts.ApplicationsCreated, 3, `${label}: applications`);
    AssertEqual(counts.ResponsesCreated, 8, `${label}: answers`);
    AssertEqual(counts.ResponsesSkipped, 1, `${label}: answers skipped`);
    AssertEqual(JSON.stringify(counts.SkippedResponses), JSON.stringify([{ ApplicationKey: `app-riverstone-2023-${s.Tag}`, LineageKey: RETIRED_LINEAGE }]), `${label}: the skipped list names the unmatched answer`);
    AssertEqual(counts.ObservationsCreated, 6, `${label}: comments`);
    AssertEqual(counts.CommentarySkipped, 0, `${label}: comments skipped`);
    AssertEqual(counts.DecisionsCreated, 3, `${label}: decisions`);
    AssertEqual(counts.DocumentsCreated, 3, `${label}: documents`);
    AssertEqual(counts.CredentialsCreated, 1, `${label}: credentials`);
    AssertEqual(counts.CyclesCreated, 1, `${label}: cycles`);
    AssertEqual(counts.CommentaryAuthors.length, 6, `${label}: one author record per comment`);
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-import.1',
        Name: 'validation problems are reported together; an unknown version label or an existing credential number refuses the whole bundle and nothing is written',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            useImportServices();
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const batchesBefore = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ImportBatch, `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}'`, ['ID'], system());

            const broken: ImportBundleV1 = {
                ...s.Bundle,
                program: '',
                subjects: [{ key: '', displayName: '' }, ...s.Bundle.subjects],
                applications: [{ ...s.Bundle.applications[0], submittedOn: 'last spring', subjectKey: 'nobody' }],
            };
            const shape = await refused(() => run(ctx, world, s, {}, broken, `${s.Hash}-broken`), 'a malformed bundle');
            Assert(shape.length >= 4, `every shape problem is reported together (got ${shape.length}: ${shape.join(' | ')})`);

            const unknownVersion: ImportBundleV1 = { ...s.Bundle, applications: s.Bundle.applications.map((a, i) => (i === 1 ? { ...a, versionLabel: '1999' } : a)) };
            const versionProblems = await refused(() => run(ctx, world, s, {}, unknownVersion, `${s.Hash}-version`), 'an unknown version label');
            Assert(versionProblems.includes(`No version 1999 of ${s.Tree.Program.Name} exists.`), `the unknown label is named (got ${versionProblems.join(' | ')})`);

            // A live credential already holds the bundle's number: the collision refuses everything.
            const taken = s.Bundle.credentials[0].credentialNumber;
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject);
                subject.AccreditingOrganizationID = world.OrgA.ID;
                subject.SubjectType = 'Person';
                subject.DisplayName = `Number Holder ${s.Tag}`;
                subject.PrimaryEmail = `number.holder.${s.Tag}@example.test`;
                subject.Status = 'Active';
                await scope.Save(subject);
                const credential = await newRecord<mjBizAppsCredentialingCredentialEntity>(ctx, CredentialingEntity.Credential);
                credential.SubjectID = subject.ID;
                credential.ProgramID = s.Tree.Program.ID;
                credential.CredentialNumber = taken;
                credential.SequenceNumber = 40;
                credential.VersionLabel = '2026';
                credential.Status = 'Active';
                credential.IssuedOn = new Date('2025-01-01T00:00:00Z');
                credential.ExpiresOn = new Date('2028-01-01T00:00:00Z');
                await scope.Save(credential);
            });
            const collision = await refused(() => run(ctx, world, s), 'a number collision');
            AssertEqual(JSON.stringify(collision), JSON.stringify([`Credential number ${taken} already exists.`]), 'the collision is the problem named');

            const batchesAfter = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ImportBatch, `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}'`, ['ID'], system());
            AssertEqual(batchesAfter.length, batchesBefore.length, 'no refused bundle creates a batch');
            const subjects = await FindRows<{ ID: string }>(ctx, CredentialingEntity.Subject, `DisplayName LIKE '%${Quote(s.Tag)}' AND DisplayName NOT LIKE 'Number Holder%'`, ['ID'], system());
            AssertEqual(subjects.length, 0, 'no refused bundle creates a subject');
        },
    },
    {
        Id: 'cred-import.2',
        Name: 'the import writes the counted rows in their imported shape, lists unmatched lineage, keeps authors off the observations, and the same bundle twice imports once',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            useImportServices();
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const counts = await run(ctx, world, s);
            AssertEqual(counts.Outcome, 'Imported', 'the first run imports');
            assertSampleCounts(counts, s, 'first run');

            const [batch] = await FindRows<mjBizAppsCredentialingImportBatchEntity>(ctx, CredentialingEntity.ImportBatch, `ID = '${Quote(counts.BatchID)}'`, undefined, system());
            AssertEqual(batch.Status, 'Complete', 'the batch is Complete');
            Assert(batch.FinishedAt != null, 'the batch records when it finished');
            Assert(sameID(batch.ImportedByUserID, ctx.User.ID), 'the batch names the administrator who ran it');
            AssertEqual(batch.ContentHash, s.Hash, 'the batch is keyed by the bundle hash');
            const stored = ParseImportCounts(batch.Counts);
            AssertEqual(JSON.stringify(stored), JSON.stringify(ParseImportCounts(JSON.stringify(counts))), 'the batch stores the counts the run reported');
            AssertEqual(JSON.stringify([...new Set(stored.CommentaryAuthors.map((a) => a.Author))].sort()), JSON.stringify([...SAMPLE_AUTHORS].sort()), 'the authors are kept on the batch');

            const rows = await imported(ctx, counts.BatchID);
            const riverstone = rows.Subjects.find((x) => x.ImportKey === `sub-riverstone-${s.Tag}`);
            const crestview = rows.Subjects.find((x) => x.ImportKey === `sub-crestview-${s.Tag}`);
            AssertEqual(riverstone?.Status, 'Active', 'the party with a current credential is Active');
            AssertEqual(crestview?.Status, 'Inactive', 'the party with history only is Inactive');
            AssertEqual(crestview?.PrimaryEmail, `lee.crestview.${s.Tag}@example.com`, 'the bundle email is kept');
            Assert((riverstone?.PrimaryEmail ?? '').endsWith('@example.invalid'), 'a party with no email gets an undeliverable address');

            AssertEqual(rows.Applications.length, 3, 'three applications');
            for (const app of rows.Applications) {
                const spec = s.Bundle.applications.find((a) => a.key === app.ImportKey);
                Assert(spec != null, `application ${app.ImportKey} is from the bundle`);
                AssertEqual(app.IsHistorical, true, `${app.ImportKey} is historical`);
                AssertEqual(app.Status, 'Decided', `${app.ImportKey} is Decided`);
                AssertEqual(new Date(app.SubmittedAt ?? 0).toISOString().slice(0, 10), spec.submittedOn, `${app.ImportKey} keeps its submitted date`);
                const decision = rows.Decisions.find((d) => sameID(d.ApplicationID, app.ID));
                Assert(decision != null, `${app.ImportKey} has its decision`);
                AssertEqual(decision.Outcome, spec.outcome, `${app.ImportKey} decision outcome`);
                AssertEqual(decision.Status, 'Signed', `${app.ImportKey} decision is Signed`);
                AssertEqual(decision.IsImported, true, `${app.ImportKey} decision is imported`);
                AssertEqual(new Date(decision.SignedAt ?? 0).toISOString().slice(0, 10), spec.decidedOn, `${app.ImportKey} decision signed on the decided date`);
                Assert(decision.SignedByUserID == null && decision.SignerName == null && decision.LetterFileID == null && decision.LetterText == null, `${app.ImportKey} decision has no signer and no letter`);
                for (const response of rows.Responses.filter((r) => sameID(r.ApplicationID, app.ID))) {
                    AssertEqual(response.Status, 'Confirmed', 'answers are Confirmed');
                    AssertEqual(new Date(response.ConfirmedAt ?? 0).toISOString().slice(0, 10), spec.submittedOn, 'answers keep their original date');
                }
            }
            AssertEqual(rows.Responses.length, 8, 'eight answers');
            AssertEqual(rows.Observations.length, 6, 'six comments');
            const authorText = SAMPLE_AUTHORS.map((a) => a.toLowerCase());
            for (const o of rows.Observations) {
                Assert(o.AuthorType === 'Human' && o.AuthorUserID == null && o.Lane === 'Internal' && o.IsImported === true, 'imported commentary: Human, no author, Internal, imported');
                Assert(o.StandardID != null, 'every sample comment is on a standard');
                const text = JSON.stringify(o).toLowerCase();
                Assert(!authorText.some((a) => text.includes(a)), 'no author name on an observation row');
            }
            AssertEqual(rows.Documents.length, 3, 'three documents');
            Assert(rows.Documents.every((d) => d.ReadingStatus === 'Not Applicable'), 'imported documents never enter the reading queue');
            Assert(rows.Documents.every((d) => (d.ExtractedText ?? '').length > 0 && d.TextStatus === 'Extracted'), 'imported documents are text-extracted');
            AssertEqual(rows.Credentials.length, 1, 'one credential');
            const credential = rows.Credentials[0];
            AssertEqual(credential.IssuingSource, 'Import', 'the credential is from Import');
            AssertEqual(credential.CredentialNumber, `${s.Prefix}-2026-00002`, 'the credential keeps its number');
            Assert(sameID(credential.IssuingApplicationID, rows.Applications.find((a) => a.ImportKey === `app-riverstone-2025-${s.Tag}`)?.ID), 'the credential names its issuing application');
            AssertEqual(rows.Cycles.length, 1, 'one cycle');
            AssertEqual(rows.Cycles[0].Status, 'Pending', 'the cycle is Pending');

            const again = await run(ctx, world, s);
            AssertEqual(again.Outcome, 'Already Imported', 'the same bundle again is already imported');
            AssertEqual(again.BatchID, counts.BatchID, 'the same batch');
            const after = await imported(ctx, counts.BatchID);
            AssertEqual(
                JSON.stringify([after.Subjects.length, after.Applications.length, after.Responses.length, after.Observations.length, after.Credentials.length, after.Cycles.length]),
                JSON.stringify([2, 3, 8, 6, 1, 1]),
                'nothing is written twice',
            );
        },
    },
    {
        Id: 'cred-import.3',
        Name: 'a stop after the second of three applications, then the same command again: three applications and no duplicate of anything; the interrupted files are removed',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            useImportServices();
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const third = [...s.Bundle.applications].sort((a, b) => a.submittedOn.localeCompare(b.submittedOn))[2];
            const thirdFile = third.documents[0].file.split('/').pop() ?? '';
            const filesBefore = await FindRows<{ ID: string }>(ctx, FILES_ENTITY, `Name = '${Quote(thirdFile)}'`, ['ID'], system());
            const stop = new Error(`server stopped ${s.Tag}`);
            let committed = 0;
            let threw: unknown = null;
            try {
                await run(ctx, world, s, {
                    AfterApplication: async () => {
                        committed++;
                    },
                    AfterApplicationFilesStored: async (key) => {
                        if (key === third.key) {
                            throw stop;
                        }
                    },
                });
            } catch (err: unknown) {
                threw = err;
            }
            AssertEqual(threw, stop, 'the run stopped');
            AssertEqual(committed, 2, 'two applications committed before the stop');
            const [batch] = await FindRows<{ ID: string; Status: string }>(ctx, CredentialingEntity.ImportBatch, `ContentHash = '${Quote(s.Hash)}'`, ['ID', 'Status'], system());
            AssertEqual(batch?.Status, 'Running', 'the batch is left Running');
            const partial = await imported(ctx, batch.ID);
            AssertEqual(partial.Applications.length, 2, 'two applications before the resume');
            AssertEqual(partial.Credentials.length, 0, 'no credential before the resume');
            const filesAfterStop = await FindRows<{ ID: string }>(ctx, FILES_ENTITY, `Name = '${Quote(thirdFile)}'`, ['ID'], system());
            AssertEqual(filesAfterStop.length, filesBefore.length, 'the interrupted application left no stored file');

            const resumed = await run(ctx, world, s);
            AssertEqual(resumed.Outcome, 'Imported', 'the same command completes the import');
            AssertEqual(resumed.BatchID, batch.ID, 'the same batch resumed');
            assertSampleCounts(resumed, s, 'resumed');
            const rows = await imported(ctx, batch.ID);
            AssertEqual(rows.Subjects.length, 2, 'no duplicate subject');
            const byName = await FindRows<{ ID: string }>(ctx, CredentialingEntity.Subject, `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}' AND DisplayName LIKE '%${Quote(s.Tag)}'`, ['ID'], system());
            AssertEqual(byName.length, 2, 'no duplicate subject by name');
            AssertEqual(rows.Applications.length, 3, 'three applications');
            AssertEqual(new Set(rows.Applications.map((a) => a.ImportKey)).size, 3, 'no duplicate application');
            AssertEqual(rows.Responses.length, 8, 'no duplicate answer');
            AssertEqual(rows.Observations.length, 6, 'no duplicate observation');
            AssertEqual(rows.Decisions.length, 3, 'no duplicate decision');
            AssertEqual(rows.Links.length, 3, 'no duplicate document link');
            AssertEqual(rows.Credentials.length, 1, 'no duplicate credential');
            AssertEqual(rows.Cycles.length, 1, 'no duplicate cycle');
        },
    },
    {
        Id: 'cred-import.4',
        Name: 'an imported …-00002 followed by two live issues yields distinct numbers',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            useImportServices();
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            await run(ctx, world, s);
            const issueLive = async (n: number): Promise<string> => {
                const decisionID = await OperationWrite.Run(ctx.Provider, async (scope) => {
                    const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject);
                    subject.AccreditingOrganizationID = world.OrgA.ID;
                    subject.SubjectType = 'Person';
                    subject.DisplayName = `Live Holder ${n} ${s.Tag}`;
                    subject.PrimaryEmail = `live.${n}.${s.Tag}@example.test`;
                    subject.Status = 'Active';
                    await scope.Save(subject);
                    const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application);
                    app.SubjectID = subject.ID;
                    app.ProgramVersionID = s.Tree.Version.ID;
                    app.Status = 'Committee';
                    app.SubmittedAt = new Date(Date.now() - 10 * DAY_MS);
                    app.StageEnteredAt = new Date(Date.now() - 7 * DAY_MS);
                    app.CommitteeWindowClosesAt = new Date(Date.now() - DAY_MS);
                    await scope.Save(app);
                    const decision = await newRecord<mjBizAppsCredentialingDecisionEntity>(ctx, CredentialingEntity.Decision);
                    decision.ApplicationID = app.ID;
                    decision.Status = 'Draft';
                    decision.Outcome = 'Approved';
                    decision.EffectiveDate = new Date('2026-12-15T00:00:00.000Z');
                    decision.LetterText = 'Approved.';
                    await scope.Save(decision);
                    return decision.ID;
                });
                const out = expectOk(await new RecordDecisionOperation().Execute({ DecisionID: decisionID }, { provider: ctx.Provider, user: world.StaffA }), `record live decision ${n}`);
                return out.CredentialNumber ?? '';
            };
            const first = await issueLive(1);
            const second = await issueLive(2);
            const numbers = [`${s.Prefix}-2026-00002`, first, second];
            AssertEqual(new Set(numbers.map((x) => x.toLowerCase())).size, 3, `three distinct numbers (got ${numbers.join(', ')})`);
            // The import took sequence 1 and kept its own string; the allocator steps past the string it holds.
            AssertEqual(first, `${s.Prefix}-2026-00003`, 'the first live issue steps past the imported number');
            AssertEqual(second, `${s.Prefix}-2026-00004`, 'the second live issue takes the next');
        },
    },
    {
        Id: 'cred-import.5',
        Name: 'imported rows refuse updates and deletes (application, decision, observation, answer, document link), while a live answer still saves',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            useImportServices();
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const counts = await run(ctx, world, s);
            const rows = await imported(ctx, counts.BatchID);
            const refusal = async (label: string, work: (scope: OperationWriteScope) => Promise<void>): Promise<void> => {
                let message = '';
                try {
                    await OperationWrite.Run(ctx.Provider, work);
                } catch (err: unknown) {
                    message = err instanceof Error ? err.message : String(err);
                }
                Assert(message.includes(IMPORTED_RECORD_REASON), `${label} is refused with the imported-record sentence (got "${message}")`);
            };
            await refusal('an application update', async (scope) => {
                const row = await loadRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, rows.Applications[0].ID);
                row.Status = 'Closed';
                await scope.Save(row);
            });
            await refusal('a decision update', async (scope) => {
                const row = await loadRecord<mjBizAppsCredentialingDecisionEntity>(ctx, CredentialingEntity.Decision, rows.Decisions[0].ID);
                row.Conditions = 'Changed later.';
                await scope.Save(row);
            });
            await refusal('an observation update', async (scope) => {
                const row = await loadRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, rows.Observations[0].ID);
                row.Status = 'Resolved';
                await scope.Save(row);
            });
            await refusal('an answer update', async (scope) => {
                const row = await loadRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, rows.Responses[0].ID);
                row.ResponseText = 'Changed later.';
                await scope.Save(row);
            });
            await refusal('an answer delete', async (scope) => {
                const row = await loadRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, rows.Responses[0].ID);
                await scope.Delete(row);
            });
            await refusal('a document link delete', async (scope) => {
                const row = await loadRecord<mjBizAppsCredentialingApplicationDocumentEntity>(ctx, CredentialingEntity.ApplicationDocument, rows.Links[0].ID);
                await scope.Delete(row);
            });
            const unchanged = await imported(ctx, counts.BatchID);
            AssertEqual(unchanged.Responses.length, 8, 'no answer was deleted');
            AssertEqual(unchanged.Links.length, 3, 'no document link was deleted');

            // The guard does not reach a live application: its answer saves as before.
            const liveResponseID = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application);
                app.SubjectID = rows.Subjects[0].ID;
                app.ProgramVersionID = s.Tree.Version.ID;
                app.Status = 'Draft';
                await scope.Save(app);
                const response = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse);
                response.ApplicationID = app.ID;
                response.StandardID = s.Tree.Sections[0].Standards[0].ID;
                response.ResponseText = 'A live draft.';
                response.Status = 'Drafted';
                response.AuthorType = 'Human';
                await scope.Save(response);
                return response.ID;
            });
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const response = await loadRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, liveResponseID);
                response.ResponseText = 'A live draft, edited.';
                await scope.Save(response);
            });
            const [edited] = await FindRows<{ ResponseText: string }>(ctx, CredentialingEntity.StandardResponse, `ID = '${Quote(liveResponseID)}'`, ['ResponseText'], system());
            AssertEqual(edited?.ResponseText, 'A live draft, edited.', 'a live answer still saves');
        },
    },
    {
        Id: 'cred-import.6',
        Name: 'historical applications are absent from the pipeline, assignments, docket, comparable answers and statistics, and present for replay',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            useImportServices();
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const counts = await run(ctx, world, s);
            const rows = await imported(ctx, counts.BatchID);
            const ids = new Set(rows.Applications.map((a) => a.ID.toLowerCase()));
            const has = (id: string): boolean => ids.has(id.toLowerCase());

            const pipeline = expectOk(await new GetPipelineOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, ProgramID: s.Tree.Program.ID, Page: 1 }, { provider: ctx.Provider, user: world.StaffA }), 'the pipeline');
            Assert(!pipeline.Rows.some((r) => has(r.ApplicationID)), 'absent from the pipeline');
            const assignments = expectOk(await new GetMyAssignmentsOperation().Execute({}, { provider: ctx.Provider, user: world.Review.ReviewerA }), 'assignments');
            Assert(!assignments.Assignments.some((a) => has(a.ApplicationID)), 'absent from assignments');
            const docket = expectOk(await new GetDocketOperation().Execute({}, { provider: ctx.Provider, user: world.Review.CommitteeMemberA }), 'the docket');
            Assert(!docket.Applications.some((a) => has(a.ApplicationID)), 'absent from the docket');

            const liveID = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject);
                subject.AccreditingOrganizationID = world.OrgA.ID;
                subject.SubjectType = 'Person';
                subject.DisplayName = `Live Peer ${s.Tag}`;
                subject.PrimaryEmail = `live.peer.${s.Tag}@example.test`;
                subject.Status = 'Active';
                await scope.Save(subject);
                const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application);
                app.SubjectID = subject.ID;
                app.ProgramVersionID = s.Tree.Version.ID;
                app.Status = 'In Review';
                app.SubmittedAt = new Date();
                await scope.Save(app);
                return app.ID;
            });
            const importedTexts = rows.Responses.map((r) => r.ResponseText ?? '').filter((t) => t.length > 0);
            for (const standard of s.Tree.Sections[0].Standards) {
                const comparable = expectOk(await new GetComparableAnswersOperation().Execute({ ApplicationID: liveID, StandardID: standard.ID }, { provider: ctx.Provider, user: world.StaffA }), `comparable answers on ${standard.Code}`);
                Assert(!comparable.Answers.some((a) => importedTexts.includes(a.Text)), `no imported answer among comparable answers on ${standard.Code}`);
            }

            const recomputed = await AgreementStatistics.Recompute(s.Tree.Program.ID, new Date());
            AssertEqual(recomputed.Lineages, 0, 'imported commentary yields no agreement statistic');
            const stats = await FindRows<{ ID: string }>(ctx, CredentialingEntity.AgreementStatistic, `ProgramID = '${Quote(s.Tree.Program.ID)}'`, ['ID'], system());
            AssertEqual(stats.length, 0, 'no statistic row for the program');

            const evaluation = expectOk(await new StartEvaluationOperation().Execute({ ProgramVersionID: s.Tree.Version.ID }, { provider: ctx.Provider, user: world.StaffA }), 'start an evaluation over the imported history');
            const runs = await FindRows<{ ApplicationID: string; Kind: string }>(ctx, CredentialingEntity.ReviewRun, `EvaluationRunID = '${Quote(evaluation.EvaluationRunID)}'`, ['ApplicationID', 'Kind'], system());
            AssertEqual(runs.length, 3, 'replay plans one run per imported application with commentary');
            Assert(runs.every((r) => r.Kind === 'Replay' && has(r.ApplicationID)), 'the replay runs are on the imported applications');
            // Finish the evaluation here with the fixtures: left Pending, the runs would be replayed and
            // judged on the live model by a running MJAPI's next sweep.
            CredentialingServices.Register({ Reviewer: new ReplayFixtureReviewer(), ReplayJudge: new ReplayFixtureJudge() });
            await DrainReplayRuns(ctx, runs.map((r) => r.ApplicationID));
            await SweepReplay(ctx, evaluation.EvaluationRunID);
            const [finished] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.EvaluationRun, `ID = '${Quote(evaluation.EvaluationRunID)}'`, ['Status'], system());
            AssertEqual(finished?.Status ?? '', 'Complete', 'the evaluation over the imported history completes');
        },
    },
    {
        Id: 'cred-import.7',
        Name: 'the imported credential gets a cycle and, with the clock moved, a renewal that carries forward from the imported answers',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            useImportServices();
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const counts = await run(ctx, world, s);
            const rows = await imported(ctx, counts.BatchID);
            const credential = rows.Credentials[0];
            const cycle = rows.Cycles[0];
            AssertEqual(cycle?.Status, 'Pending', 'the imported credential has a Pending cycle');
            const opens = new Date(cycle.WindowOpensOn);
            AssertEqual(opens.toISOString().slice(0, 10), new Date(new Date(credential.ExpiresOn).getTime() - 180 * DAY_MS).toISOString().slice(0, 10), 'the window opens the lead time before expiry');

            RenewalSweep.Seams.OnlyCredentialIDs = [credential.ID];
            try {
                const early = await RenewalSweep.Run(new Date(opens.getTime() - DAY_MS));
                AssertEqual(early.CyclesOpened, 0, 'nothing opens the day before the window');
                const due = await RenewalSweep.Run(new Date(opens.getTime() + 12 * 3_600_000));
                AssertEqual(due.CyclesOpened, 1, 'the cycle opens with the clock moved');
                AssertEqual(due.RenewalsCreated, 1, 'its renewal is created');
            } finally {
                RenewalSweep.Seams.OnlyCredentialIDs = undefined;
            }
            const [renewal] = await FindRows<ApplicationEntity>(ctx, CredentialingEntity.Application, `CycleID = '${Quote(cycle.ID)}' AND IsRenewal = 1`, undefined, system());
            Assert(renewal != null && renewal.IsHistorical === false && renewal.Status === 'Draft', 'a live Draft renewal');
            Assert(sameID(renewal.SubjectID, credential.SubjectID), 'for the same subject');
            const issuing = rows.Applications.find((a) => sameID(a.ID, credential.IssuingApplicationID));
            Assert(issuing != null, 'the issuing application was imported');
            const importedAnswers = rows.Responses.filter((r) => sameID(r.ApplicationID, issuing.ID));
            const carried = await FindRows<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, `ApplicationID = '${Quote(renewal.ID)}'`, undefined, system());
            const prefillStandards = s.Tree.Sections[0].Standards.filter((x) => x.IntakeMode === 'Prefill');
            for (const standard of prefillStandards) {
                const response = carried.find((r) => sameID(r.StandardID, standard.ID));
                const source = importedAnswers.find((r) => sameID(r.StandardID, standard.ID));
                Assert(response != null && source != null, `${standard.Code} has a carried-forward answer and an imported source`);
                AssertEqual(response.Status, 'Prefilled', `${standard.Code} arrives Prefilled`);
                AssertEqual(response.SourceType, 'Prior Response', `${standard.Code} carries prior-response provenance`);
                AssertEqual(response.ResponseText, source.ResponseText, `${standard.Code} carries the imported answer`);
            }
        },
    },
    {
        Id: 'cred-import.8',
        Name: 'staff of the other organization see nothing imported, and only an instance administrator may import',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            useImportServices();
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const counts = await run(ctx, world, s);
            const rows = await imported(ctx, counts.BatchID);
            const reads: [string, string][] = [
                [CredentialingEntity.ImportBatch, `ID = '${Quote(counts.BatchID)}'`],
                [CredentialingEntity.Subject, `ImportBatchID = '${Quote(counts.BatchID)}'`],
                [CredentialingEntity.Application, `ImportBatchID = '${Quote(counts.BatchID)}'`],
                [CredentialingEntity.Credential, `ImportBatchID = '${Quote(counts.BatchID)}'`],
                [CredentialingEntity.Cycle, `ID = '${Quote(rows.Cycles[0].ID)}'`],
                [CredentialingEntity.Decision, `ID IN (${inList(rows.Decisions.map((d) => d.ID))})`],
                [CredentialingEntity.ReviewObservation, `ID IN (${inList(rows.Observations.map((o) => o.ID))})`],
                [CredentialingEntity.StandardResponse, `ID IN (${inList(rows.Responses.map((r) => r.ID))})`],
                [CredentialingEntity.EvidenceDocument, `ID IN (${inList(rows.Documents.map((d) => d.ID))})`],
            ];
            for (const [entity, filter] of reads) {
                const own = await FindRows<{ ID: string }>(ctx, entity, filter, ['ID'], world.StaffA);
                Assert(own.length > 0, `staff-a reads the imported ${entity}`);
                const other = await FindRows<{ ID: string }>(ctx, entity, filter, ['ID'], world.StaffB);
                AssertEqual(other.length, 0, `staff-b reads none of the imported ${entity}`);
            }
            const credentials = await new GetCredentialsOperation().Execute({ AccreditingOrganizationID: world.OrgA.ID, Page: 1 }, { provider: ctx.Provider, user: world.StaffB });
            Assert(!credentials.Success, 'staff-b cannot list the organization credentials');

            let refusal = '';
            try {
                Importer.Administrator(world.StaffA.Email);
            } catch (err: unknown) {
                refusal = err instanceof Error ? err.message : String(err);
            }
            AssertEqual(refusal, IMPORT_ADMINISTRATOR_REASON, 'a credentialing staff member is not an instance administrator');
            Assert(sameID(Importer.Administrator(ctx.User.Email).ID, ctx.User.ID), 'the instance owner is');
        },
    },
    {
        Id: 'cred-import.9',
        Name: 'an imported credential gets a verification token and its page works',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            useImportServices();
            const world = await GetOrLoadWorld(ctx);
            const s = await scratch(ctx, world);
            const counts = await run(ctx, world, s);
            const rows = await imported(ctx, counts.BatchID);
            AssertEqual(rows.Credentials.length, 1, 'one imported credential');
            const credential = rows.Credentials[0];
            const token = credential.VerificationToken ?? '';
            Assert(PublicVerificationRules.IsValidTokenFormat(token), `imported credential has a 64-char hex token (got "${token}")`);

            const subject = rows.Subjects.find((sub) => sameID(sub.ID, credential.SubjectID));
            Assert(subject != null, 'imported credential subject exists');

            const route = new VerificationRoute();
            const jsonReply = await route.Verify(token, { WantsJson: true });
            AssertEqual(jsonReply.Status, 200, 'imported verification JSON 200');
            const body = JSON.parse(jsonReply.Body) as Record<string, unknown>;
            AssertEqual(Object.keys(body).sort().join(','), [...PUBLIC_VERIFICATION_KEYS].sort().join(','), 'imported verification JSON matches the FR-12.6 whitelist');
            AssertEqual(body.Valid, true, 'imported Active credential is Valid');
            AssertEqual(body.Status, 'Active', 'imported Status is Active');
            AssertEqual(body.CredentialNumber, credential.CredentialNumber, 'imported CredentialNumber');
            AssertEqual(body.SubjectName, subject.DisplayName, 'imported SubjectName');
            AssertEqual(body.Program, s.Tree.Program.Name, 'imported Program');
            AssertEqual(body.CertificateTitle, 'Certificate of Recognition', 'imported CertificateTitle');
            AssertEqual(body.VersionLabel, credential.VersionLabel, 'imported VersionLabel');
            AssertEqual(body.OrganizationName, world.OrgA.Name, 'imported OrganizationName');

            const htmlReply = await route.Verify(token, { WantsJson: false });
            AssertEqual(htmlReply.Status, 200, 'imported verification HTML 200');
            Assert(htmlReply.Body.includes(world.OrgA.Name), 'imported HTML shows OrganizationName');
            Assert(htmlReply.Body.includes(credential.CredentialNumber), 'imported HTML shows CredentialNumber');
            Assert(htmlReply.Body.includes(subject.DisplayName), 'imported HTML shows SubjectName');
            Assert(htmlReply.Body.includes(s.Tree.Program.Name), 'imported HTML shows Program');
            AssertEqual(ReviewerLabels.Scan(htmlReply.Body, SAMPLE_AUTHORS).length, 0, 'imported HTML never exposes bundle commentary authors');
            AssertEqual(ReviewerLabels.Scan(body, SAMPLE_AUTHORS).length, 0, 'imported JSON never exposes bundle commentary authors');
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
