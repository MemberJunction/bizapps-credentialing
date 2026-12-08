/**
 * `cred-workspace` — server-transport checks for Task 7 (`GetReviewWorkspace`, `PostObservation`,
 * `ResolveObservation`, `ReactToObservation`, `GetComparableAnswers`, and `EvidenceRoutes` review
 * download route) (`CRD-21 - Workspace`).
 */
import { createHash, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unlink } from 'node:fs/promises';
import { CompositeKey, type BaseEntity, type IMetadataProvider, type RemoteOpResult, type UserInfo } from '@memberjunction/core';
import type { MJFileEntity } from '@memberjunction/core-entities';
import { GenericDatabaseProvider } from '@memberjunction/generic-database-provider';
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    AssignReviewerOperation,
    AttestNoConflictOperation,
    COMPARABLE_ANSWERS_NOTE,
    CompleteAssignmentOperation,
    CredentialingEntity,
    GetComparableAnswersOperation,
    GetReviewWorkspaceOperation,
    NO_COMPARABLE_ANSWERS_NOTE,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    PostObservationOperation,
    ReactToObservationOperation,
    ResolveObservationOperation,
} from '@mj-biz-apps/credentialing-core';
import {
    CredentialingServices,
    OperationWrite,
    SystemUser,
    WorkspaceSeams,
    type EvidenceStore,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationDocumentEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingEvaluationRunEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingResponseCitationEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { EvidenceRoutes } from '@mj-biz-apps/credentialing-server';
import { FindRows, Quote, RequireSave } from '../wire.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree, type StandardSpec } from '../world/program-tree.js';
import type { CredentialingWorld } from '../world/world.js';
import { LeaksIn } from './anonymity.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type SubjectEntity = mjBizAppsCredentialingSubjectEntity;
type SubjectContactEntity = mjBizAppsCredentialingSubjectContactEntity;
type StandardResponseEntity = mjBizAppsCredentialingStandardResponseEntity;
type ReviewObservationEntity = mjBizAppsCredentialingReviewObservationEntity;
type EvidenceDocumentEntity = mjBizAppsCredentialingEvidenceDocumentEntity;
type ApplicationDocumentEntity = mjBizAppsCredentialingApplicationDocumentEntity;
type ResponseCitationEntity = mjBizAppsCredentialingResponseCitationEntity;

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const FILES_ENTITY = 'MJ: Files';
const STORAGE_ACCOUNT_ENTITY = 'MJ: File Storage Accounts';
const STORAGE_PROVIDER_ENTITY = 'MJ: File Storage Providers';

function runHex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function describe<T>(result: RemoteOpResult<T>): string {
    return `${result.Success ? 'Success' : 'Failure'} ${result.ResultCode ?? ''}: ${result.ErrorMessage ?? ''}`;
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

/** Local recording store for testing `EvidenceRoutes.DownloadForApplication` without touching real disk storage. */
class RecordingEvidenceStore implements EvidenceStore {
    private readonly bytes = new Map<string, Buffer>();

    public constructor(private readonly provider: IMetadataProvider, private readonly providerID: string) {}

    public async Put(bytes: Buffer, fileName: string, contentType: string): Promise<{ FileID: string }> {
        const system = SystemUser.Get('Storing fixture evidence bytes');
        const file = await this.provider.GetEntityObject<MJFileEntity>(FILES_ENTITY, system);
        file.NewRecord();
        file.Name = fileName;
        file.ContentType = contentType;
        file.ProviderID = this.providerID;
        file.ProviderKey = `credentialing-evidence/workspace-test/${randomUUID()}/${fileName}`;
        file.Status = 'Uploaded';
        Assert(await file.Save(), `fixture MJ: Files save: ${file.LatestResult?.CompleteMessage ?? ''}`);
        this.bytes.set(file.ID.toLowerCase(), bytes);
        return { FileID: file.ID };
    }

    public async Get(fileID: string): Promise<Buffer> {
        const buf = this.bytes.get(fileID.toLowerCase());
        Assert(buf != null, `fixture store holds ${fileID}`);
        return buf;
    }

    public async Remove(fileID: string): Promise<void> {
        this.bytes.delete(fileID.toLowerCase());
    }

    public async RemoveOrphans(): Promise<number> {
        return 0;
    }

    public async PutLetter(): Promise<{ FileID: string }> {
        throw new Error('This fixture store keeps no decision letters.');
    }

    public async GetLetter(): Promise<Buffer> {
        throw new Error('This fixture store keeps no decision letters.');
    }

    public async RemoveLetter(): Promise<void> {
        return;
    }

    public async RemoveLetterOrphans(): Promise<number> {
        return 0;
    }
}

async function createScratchTree(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    options?: {
        AgentObservationsVisibleToReviewers?: boolean;
        StandardCountSection1?: number;
        Org?: { ID: string; CommitteeID: string };
        Activate?: boolean;
    },
): Promise<ProgramTree> {
    const suffix = runHex();
    const orgID = options?.Org?.ID ?? world.OrgA.ID;
    const committeeID = options?.Org?.CommitteeID ?? world.CommitteeA.ID;
    const sec1Count = options?.StandardCountSection1 ?? 2;
    const sec1Standards: StandardSpec[] = [];
    for (let i = 1; i <= sec1Count; i++) {
        sec1Standards.push({
            Code: `1.${i}`,
            Statement: `Workspace check standard 1.${i} (${suffix}).`,
            ResponseType: 'Narrative',
            Sequence: i,
        });
    }
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: orgID,
            Program: {
                Name: `Workspace Program ${suffix}`,
                ProgramType: 'Recognition',
                SubjectType: 'Organization',
                SubjectNoun: 'organization',
                CredentialPrefix: `WP${suffix.slice(0, 6).toUpperCase()}`,
            },
            Version: { Label: '2026', CommitteeID: committeeID },
            Sections: [
                {
                    Number: '1',
                    Name: 'Governance',
                    Sequence: 1,
                    Standards: sec1Standards,
                },
                {
                    Number: '2',
                    Name: 'Operations',
                    Sequence: 2,
                    Standards: [
                        { Code: '2.1', Statement: `Workspace check standard 2.1 (${suffix}).`, ResponseType: 'Narrative', Sequence: 1 },
                    ],
                },
            ],
            DocumentRequirements: [{ Name: 'Policy Document', Sequence: 1 }],
        },
        ctx.User,
    );
    if ((options?.Activate ?? true) && tree.Version.Status === 'Draft') {
        tree.Version.AgentObservationsVisibleToReviewers = options?.AgentObservationsVisibleToReviewers ?? true;
        tree.Version.Status = 'Active';
        await RequireSave(tree.Version, 'activating workspace check version');
    }
    return tree;
}

async function createInReviewApplication(
    ctx: IntegrationCheckContext,
    orgID: string,
    tree: ProgramTree,
    options?: {
        ContactUser?: UserInfo;
        DisplayName?: string;
        FirstName?: string;
        LastName?: string;
        PrimaryEmail?: string;
        Status?: ApplicationEntity['Status'];
        IsHistorical?: boolean;
        ConfirmedAt?: Date;
        ResponseText?: string;
    },
): Promise<{ SubjectID: string; ApplicationID: string; ResponseIDsByStandard: Map<string, string>; ContactUser: UserInfo }> {
    const suffix = runHex();
    const system = SystemUser.Get('Creating scratch subject and application for workspace checks');
    const displayName = options?.DisplayName ?? `Workspace Subject ${suffix}`;
    const firstName = options?.FirstName ?? `First${suffix}`;
    const lastName = options?.LastName ?? `Last${suffix}`;
    const email = options?.PrimaryEmail ?? `ws.${suffix}@example.test`;
    const contactUser =
        options?.ContactUser ??
        (await EnsureUser(ctx, `ws.contact.${suffix}@example.test`, `Workspace${suffix}`, [APPLICANT_ROLE], 'Applicant'));

    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
    person.FirstName = firstName;
    person.LastName = lastName;
    person.Email = email;
    await RequireSave(person, 'workspace check person');

    const responseIDsByStandard = new Map<string, string>();
    const result = await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<SubjectEntity>(ctx, CredentialingEntity.Subject, system);
        subject.AccreditingOrganizationID = orgID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = displayName;
        subject.PrimaryEmail = email;
        subject.Status = 'Active';
        subject.PartyEntityID = ctx.Provider.EntityByName(PEOPLE_ENTITY)!.ID;
        subject.PartyRecordID = person.ID;
        await scope.Save(subject);

        const contact = await newRecord<SubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, system);
        contact.SubjectID = subject.ID;
        contact.UserID = contactUser.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = system.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const app = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, system);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = options?.Status ?? 'In Review';
        app.IsHistorical = options?.IsHistorical ?? false;
        app.SubmittedAt = options?.ConfirmedAt ?? new Date();
        app.SubmittedByUserID = contactUser.ID;
        app.StageEnteredAt = new Date();
        await scope.Save(app);

        for (const sec of tree.Sections) {
            for (const st of sec.Standards) {
                const resp = await newRecord<StandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, system);
                resp.ApplicationID = app.ID;
                resp.StandardID = st.ID;
                resp.SubjectID = subject.ID;
                resp.ResponseText = options?.ResponseText ?? `Confirmed answer for ${st.Code}.`;
                resp.SelfAssessment = 'Met';
                resp.Status = 'Confirmed';
                resp.AuthorType = 'Human';
                resp.LastEditedByUserID = contactUser.ID;
                resp.ConfirmedByUserID = contactUser.ID;
                resp.ConfirmedAt = options?.ConfirmedAt ?? new Date();
                await scope.Save(resp);
                responseIDsByStandard.set(st.ID.toLowerCase(), resp.ID);
            }
        }
        return { SubjectID: subject.ID, ApplicationID: app.ID };
    });

    return { ...result, ResponseIDsByStandard: responseIDsByStandard, ContactUser: contactUser };
}

async function seedAgentObservations(
    ctx: IntegrationCheckContext,
    applicationID: string,
    versionID: string,
    std1ID: string,
    std2ID: string,
    staffID: string,
): Promise<{
    FindingID: string;
    CommentID: string;
    SupersededID: string;
    EvalID: string;
    AutomatedID: string;
}> {
    const system = SystemUser.Get('Seeding agent observations for workspace checks');
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const evalRun = await newRecord<mjBizAppsCredentialingEvaluationRunEntity>(ctx, CredentialingEntity.EvaluationRun, system);
        evalRun.ProgramVersionID = versionID;
        evalRun.StartedByUserID = staffID;
        evalRun.Status = 'Complete';
        evalRun.ConfigurationHash = 'a'.repeat(64);
        await scope.Save(evalRun);

        const makeObs = async (
            standardID: string,
            body: string,
            opts: {
                Type?: ReviewObservationEntity['ObservationType'];
                Severity?: ReviewObservationEntity['Severity'];
                Verdict?: ReviewObservationEntity['Verdict'];
                Confidence?: number;
                Reasoning?: string;
                IsSuperseded?: boolean;
                EvaluationRunID?: string | null;
                IsAutomatedResult?: boolean;
                Lane?: ReviewObservationEntity['Lane'];
                AuthorType?: ReviewObservationEntity['AuthorType'];
                AuthorUserID?: string | null;
            } = {},
        ): Promise<string> => {
            const obs = await newRecord<ReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, system);
            obs.ApplicationID = applicationID;
            obs.StandardID = standardID;
            obs.AuthorType = opts.AuthorType ?? 'Agent';
            obs.AuthorUserID = opts.AuthorUserID ?? null;
            obs.AgentName = obs.AuthorType === 'Agent' ? 'Standards Reviewer' : null;
            obs.ObservationType = opts.Type ?? 'Finding';
            obs.Severity = opts.Severity ?? 'Medium';
            obs.Confidence = opts.Confidence ?? 0.88;
            obs.Body = body;
            obs.Reasoning = opts.Reasoning ?? 'Test reasoning.';
            obs.Lane = opts.Lane ?? 'Internal';
            obs.Status = 'Open';
            obs.Verdict = opts.Verdict ?? 'Deficient';
            obs.IsSuperseded = opts.IsSuperseded ?? false;
            obs.EvaluationRunID = opts.EvaluationRunID ?? null;
            obs.IsAutomatedResult = opts.IsAutomatedResult ?? false;
            await scope.Save(obs);
            return obs.ID;
        };

        const FindingID = await makeObs(std1ID, 'Agent finding on standard 1.1.');
        const CommentID = await makeObs(std2ID, 'Agent comment on standard 1.2.', {
            Type: 'Comment',
            Severity: 'Low',
            Verdict: 'Met',
        });
        const SupersededID = await makeObs(std1ID, 'Superseded agent finding.', { IsSuperseded: true });
        const EvalID = await makeObs(std1ID, 'Evaluation lane agent finding.', { EvaluationRunID: evalRun.ID });
        const AutomatedID = await makeObs(std2ID, 'Automated result.', {
            Type: 'Comment',
            Severity: 'Low',
            Verdict: 'Met',
            IsAutomatedResult: true,
        });

        return { FindingID, CommentID, SupersededID, EvalID, AutomatedID };
    });
}

async function withIndependentProvider<T>(ctx: IntegrationCheckContext, work: (provider: IMetadataProvider) => Promise<T>): Promise<T> {
    if (!(ctx.Provider instanceof GenericDatabaseProvider)) {
        throw new Error('server transport provider is not GenericDatabaseProvider');
    }
    const independent = await ctx.Provider.CreateIndependentInstance();
    try {
        return await work(independent);
    } finally {
        await independent.ReleaseIndependentInstance();
    }
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-workspace.1',
        Name: 'scope enforcement, rollout flag gating Agent rows, excluding superseded and eval rows, and stamping LastVisitedAt',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, { AgentObservationsVisibleToReviewers: false });
            const sec1 = tree.Sections[0];
            const sec2 = tree.Sections[1];
            const { ApplicationID } = await createInReviewApplication(ctx, world.OrgA.ID, tree);
            const seeded = await seedAgentObservations(
                ctx,
                ApplicationID,
                tree.Version.ID,
                sec1.Standards[0].ID,
                sec1.Standards[1].ID,
                world.StaffA.ID,
            );

            const assignRes = await new AssignReviewerOperation().Execute(
                { ApplicationID, ReviewerUserID: world.Review.ReviewerA.ID, SectionIDs: [sec1.Section.ID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(assignRes.Success && assignRes.Output != null, `assign reviewerA (${describe(assignRes)})`);

            // Out-of-scope section is refused with Record not found and does not stamp LastVisitedAt.
            const outOfScope = await new GetReviewWorkspaceOperation().Execute(
                { ApplicationID, SectionID: sec2.Section.ID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(!outOfScope.Success, 'out-of-scope section refused');
            AssertEqual(outOfScope.ResultCode, OPERATION_REFUSED, 'refusal code');
            AssertEqual(outOfScope.ErrorMessage, NOT_FOUND_REASON, 'out-of-scope returns Record not found.');

            const beforeVisit = await FindRows<{ LastVisitedAt: Date | null }>(
                ctx,
                CredentialingEntity.ReviewAssignment,
                `ID = '${Quote(assignRes.Output.ReviewAssignmentID)}'`,
                ['LastVisitedAt'],
                SystemUser.Get('Checking LastVisitedAt before workspace open'),
            );
            AssertEqual(beforeVisit[0]?.LastVisitedAt ?? null, null, 'LastVisitedAt not stamped on refused open');

            // Unassigned reviewer, conflicted reviewer, applicant, and orgB staff are refused.
            for (const unauthorized of [world.Review.ReviewerB, world.Review.ReviewerConflicted, world.ApplicantA, world.StaffB]) {
                const blocked = await new GetReviewWorkspaceOperation().Execute(
                    { ApplicationID, SectionID: sec1.Section.ID },
                    { provider: ctx.Provider, user: unauthorized },
                );
                Assert(!blocked.Success, `unauthorized user ${unauthorized.Email} refused`);
            }

            // Rollout flag OFF: reviewer sees ZERO Agent rows; staff sees Agent rows (excluding superseded and eval).
            const revOff = await new GetReviewWorkspaceOperation().Execute(
                { ApplicationID, SectionID: sec1.Section.ID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(revOff.Success && revOff.Output != null, `reviewer workspace loads (${describe(revOff)})`);
            AssertEqual(revOff.Output.Sections.length, 2, '2 sections listed');
            AssertEqual(revOff.Output.Sections[0].InScope, true, 'section 1 in scope');
            AssertEqual(revOff.Output.Sections[1].InScope, false, 'section 2 out of scope');
            const revOffObs = revOff.Output.Standards.flatMap((s) => s.Observations);
            AssertEqual(revOffObs.length, 0, 'reviewer sees 0 Agent observations when rollout flag is off');

            const afterVisit = await FindRows<{ LastVisitedAt: Date | null }>(
                ctx,
                CredentialingEntity.ReviewAssignment,
                `ID = '${Quote(assignRes.Output.ReviewAssignmentID)}'`,
                ['LastVisitedAt'],
                SystemUser.Get('Checking LastVisitedAt after workspace open'),
            );
            Assert(afterVisit[0]?.LastVisitedAt != null, 'LastVisitedAt stamped on valid reviewer open');

            const staffOff = await new GetReviewWorkspaceOperation().Execute(
                { ApplicationID, SectionID: sec1.Section.ID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(staffOff.Success && staffOff.Output != null, `staff workspace loads (${describe(staffOff)})`);
            const staffObsIDs = staffOff.Output.Standards.flatMap((s) => s.Observations.map((o) => o.ObservationID.toLowerCase()));
            Assert(staffObsIDs.includes(seeded.FindingID.toLowerCase()), 'staff sees Agent finding even with flag off');
            Assert(staffObsIDs.includes(seeded.CommentID.toLowerCase()), 'staff sees Agent comment even with flag off');
            Assert(staffObsIDs.includes(seeded.AutomatedID.toLowerCase()), 'staff sees Agent automated result even with flag off');
            Assert(!staffObsIDs.includes(seeded.SupersededID.toLowerCase()), 'superseded observation never appears');
            Assert(!staffObsIDs.includes(seeded.EvalID.toLowerCase()), 'evaluation-lane observation never appears');

            // Flip rollout flag ON on the Active version.
            tree.Version.AgentObservationsVisibleToReviewers = true;
            await RequireSave(tree.Version, 'enabling rollout flag on Active version');

            const revOn = await new GetReviewWorkspaceOperation().Execute(
                { ApplicationID, SectionID: sec1.Section.ID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(revOn.Success && revOn.Output != null, `reviewer workspace loads with flag on (${describe(revOn)})`);
            const revOnObs = revOn.Output.Standards.flatMap((s) => s.Observations);
            const revOnIDs = revOnObs.map((o) => o.ObservationID.toLowerCase());
            Assert(revOnIDs.includes(seeded.FindingID.toLowerCase()), 'reviewer now sees Agent finding');
            Assert(revOnIDs.includes(seeded.CommentID.toLowerCase()), 'reviewer now sees Agent comment');
            Assert(revOnIDs.includes(seeded.AutomatedID.toLowerCase()), 'reviewer now sees automated result');
            Assert(!revOnIDs.includes(seeded.SupersededID.toLowerCase()), 'superseded observation still excluded');
            Assert(!revOnIDs.includes(seeded.EvalID.toLowerCase()), 'eval observation still excluded');

            const autoView = revOnObs.find((o) => UUIDsEqual(o.ObservationID, seeded.AutomatedID));
            AssertEqual(autoView?.CanReact, false, 'automated result is not reactable');
            Assert(
                (autoView?.CannotReactReason ?? '').includes('automatic result'),
                `automated result carries explanation (${autoView?.CannotReactReason ?? ''})`,
            );

            // Anonymity scan: reviewer workspace never contains reviewer-b or staff-a identity strings.
            const leaks = LeaksIn(revOn.Output, [
                world.Review.ReviewerB.Email,
                world.Review.ReviewerB.ID,
                world.StaffA.Email,
                world.StaffA.ID,
            ]);
            AssertEqual(leaks.length, 0, `no identity leaks in reviewer workspace: ${leaks.join('; ')}`);
        },
    },
    {
        Id: 'cred-workspace.2',
        Name: 'post observation, one-level reply inheriting lane, reply-to-reply refused, and reviewer With Applicant reply refused',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, { AgentObservationsVisibleToReviewers: true });
            const sec1 = tree.Sections[0];
            const std1 = sec1.Standards[0];
            const { ApplicationID } = await createInReviewApplication(ctx, world.OrgA.ID, tree);

            await new AssignReviewerOperation().Execute(
                { ApplicationID, ReviewerUserID: world.Review.ReviewerA.ID, SectionIDs: [sec1.Section.ID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffA },
            );

            // Reviewer posts root observation (Internal lane; AuthorUserID derived from caller).
            const posted = await new PostObservationOperation().Execute(
                { ApplicationID, StandardID: std1.ID, Body: 'Reviewer 1 initial note.' },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(posted.Success && posted.Output != null, `post root observation (${describe(posted)})`);
            AssertEqual(posted.Output.Lane, 'Internal', 'root observation is Internal');
            AssertEqual(posted.Output.AuthorType, 'Human', 'AuthorType is Human');
            AssertEqual(posted.Output.AuthorLabel, 'Reviewer 1', 'reviewer sees Reviewer 1');

            // Staff sees author's name in GetReviewWorkspace; reviewer sees Reviewer 1.
            const staffView = await new GetReviewWorkspaceOperation().Execute(
                { ApplicationID, SectionID: sec1.Section.ID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(staffView.Success && staffView.Output != null, 'staff workspace loads');
            const staffObs = staffView.Output.Standards[0].Observations.find((o) => UUIDsEqual(o.ObservationID, posted.Output!.ObservationID));
            Assert(staffObs != null, 'staff sees posted observation');
            AssertEqual(staffObs.AuthorLabel, world.Review.ReviewerA.Name, 'staff sees human author name');

            // Reply to root observation inherits ApplicationID, StandardID, and Lane = Internal.
            const reply = await new PostObservationOperation().Execute(
                { ApplicationID, StandardID: null, Body: 'Staff follow-up reply.', ParentObservationID: posted.Output.ObservationID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(reply.Success && reply.Output != null, `reply succeeds (${describe(reply)})`);
            AssertEqual(reply.Output.Lane, 'Internal', 'reply inherits Internal lane');

            const storedReply = await FindRows<{ ApplicationID: string; StandardID: string | null; Lane: string; ParentObservationID: string | null }>(
                ctx,
                CredentialingEntity.ReviewObservation,
                `ID = '${Quote(reply.Output.ObservationID)}'`,
                ['ApplicationID', 'StandardID', 'Lane', 'ParentObservationID'],
                SystemUser.Get('Inspecting stored reply'),
            );
            AssertEqual(storedReply[0]?.StandardID?.toLowerCase() ?? null, std1.ID.toLowerCase(), 'reply inherits parent StandardID');
            AssertEqual(storedReply[0]?.Lane, 'Internal', 'reply inherits parent Lane');

            // Reply to a reply is refused.
            const nestedReply = await new PostObservationOperation().Execute(
                { ApplicationID, StandardID: std1.ID, Body: 'Nested reply.', ParentObservationID: reply.Output.ObservationID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(!nestedReply.Success, 'reply-to-reply refused');
            AssertEqual(nestedReply.ErrorMessage, 'Replies cannot be nested more than one level.', 'nested reply refusal sentence');

            // Seed a With Applicant root observation: reviewer reply refused; staff reply inherits With Applicant.
            const system = SystemUser.Get('Seeding With Applicant root observation');
            const withApplicantRoot = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const obs = await newRecord<ReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, system);
                obs.ApplicationID = ApplicationID;
                obs.StandardID = std1.ID;
                obs.AuthorType = 'Agent';
                obs.AgentName = 'Standards Reviewer';
                obs.ObservationType = 'Flag';
                obs.Severity = 'Low';
                obs.Body = "This item may need your governing body's attention.";
                obs.Lane = 'With Applicant';
                obs.Status = 'Open';
                obs.IsBoardAction = true;
                await scope.Save(obs);
                return obs.ID;
            });

            const revReplyToApplicant = await new PostObservationOperation().Execute(
                { ApplicationID, StandardID: std1.ID, Body: 'Reviewer trying to write to applicant.', ParentObservationID: withApplicantRoot },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(!revReplyToApplicant.Success, 'reviewer reply to With Applicant parent refused');
            AssertEqual(revReplyToApplicant.ErrorMessage, 'Use the conversation to write to the applicant.', 'With Applicant refusal sentence');

            const staffReplyToApplicant = await new PostObservationOperation().Execute(
                { ApplicationID, StandardID: std1.ID, Body: 'Staff clarifying board flag.', ParentObservationID: withApplicantRoot },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(staffReplyToApplicant.Success && staffReplyToApplicant.Output != null, `staff reply to With Applicant succeeds (${describe(staffReplyToApplicant)})`);
            AssertEqual(staffReplyToApplicant.Output.Lane, 'With Applicant', 'staff reply inherits With Applicant lane');
        },
    },
    {
        Id: 'cred-workspace.3',
        Name: 'resolve observation for assigned reviewer and staff; out-of-scope and automated result refused',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, { AgentObservationsVisibleToReviewers: true });
            const sec1 = tree.Sections[0];
            const sec2 = tree.Sections[1];
            const { ApplicationID } = await createInReviewApplication(ctx, world.OrgA.ID, tree);
            const seeded = await seedAgentObservations(
                ctx,
                ApplicationID,
                tree.Version.ID,
                sec1.Standards[0].ID,
                sec1.Standards[1].ID,
                world.StaffA.ID,
            );
            const outOfScopeSeeded = await seedAgentObservations(
                ctx,
                ApplicationID,
                tree.Version.ID,
                sec2.Standards[0].ID,
                sec2.Standards[0].ID,
                world.StaffA.ID,
            );

            await new AssignReviewerOperation().Execute(
                { ApplicationID, ReviewerUserID: world.Review.ReviewerA.ID, SectionIDs: [sec1.Section.ID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffA },
            );

            // Out-of-scope section observation refused for ReviewerA.
            const outOfScopeResolve = await new ResolveObservationOperation().Execute(
                { ObservationID: outOfScopeSeeded.FindingID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(!outOfScopeResolve.Success, 'out-of-scope resolve refused');
            AssertEqual(outOfScopeResolve.ErrorMessage, NOT_FOUND_REASON, 'out-of-scope resolve returns Record not found.');

            // Automated result refused.
            const autoResolve = await new ResolveObservationOperation().Execute(
                { ObservationID: seeded.AutomatedID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(!autoResolve.Success, 'automated result resolve refused');

            // ReviewerA resolves Finding.
            const revResolve = await new ResolveObservationOperation().Execute(
                { ObservationID: seeded.FindingID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(revResolve.Success && revResolve.Output != null, `reviewer resolves finding (${describe(revResolve)})`);
            AssertEqual(revResolve.Output.Status, 'Resolved', 'status becomes Resolved');

            // StaffA resolves Comment.
            const staffResolve = await new ResolveObservationOperation().Execute(
                { ObservationID: seeded.CommentID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(staffResolve.Success && staffResolve.Output != null, `staff resolves comment (${describe(staffResolve)})`);
            AssertEqual(staffResolve.Output.Status, 'Resolved', 'status becomes Resolved');
        },
    },
    {
        Id: 'cred-workspace.4',
        Name: 'reactions: disagree rationale, change keeps 2 rows with 1 current, second reviewer tally, concurrent reactions, and supersession seam',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, { AgentObservationsVisibleToReviewers: true });
            const sec1 = tree.Sections[0];
            const { ApplicationID } = await createInReviewApplication(ctx, world.OrgA.ID, tree);
            const seeded = await seedAgentObservations(
                ctx,
                ApplicationID,
                tree.Version.ID,
                sec1.Standards[0].ID,
                sec1.Standards[1].ID,
                world.StaffA.ID,
            );

            await new AssignReviewerOperation().Execute(
                { ApplicationID, ReviewerUserID: world.Review.ReviewerA.ID, SectionIDs: [sec1.Section.ID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffA },
            );
            await new AssignReviewerOperation().Execute(
                { ApplicationID, ReviewerUserID: world.Review.ReviewerB.ID, SectionIDs: [sec1.Section.ID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffA },
            );

            // Disagree without rationale refused.
            const noRationale = await new ReactToObservationOperation().Execute(
                { ObservationID: seeded.FindingID, Reaction: 'Disagree', Rationale: '   ' },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(!noRationale.Success, 'disagree without rationale refused');
            AssertEqual(noRationale.ErrorMessage, 'Say in one line why you disagree.', 'disagree rationale sentence');

            // Automated result refused.
            const autoReact = await new ReactToObservationOperation().Execute(
                { ObservationID: seeded.AutomatedID, Reaction: 'Agree' },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(!autoReact.Success, 'automated result reaction refused');
            AssertEqual(
                autoReact.ErrorMessage,
                "This is the automatic result for this standard. It is not open to reactions; ask staff to lower the standard's mode if you disagree.",
                'automated result reaction sentence',
            );

            // ReviewerA reacts Agree, then changes to Disagree -> 2 rows, 1 current.
            const agreeRes = await new ReactToObservationOperation().Execute(
                { ObservationID: seeded.FindingID, Reaction: 'Agree' },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(agreeRes.Success && agreeRes.Output != null, `reviewerA Agree succeeds (${describe(agreeRes)})`);
            AssertEqual(
                JSON.stringify(agreeRes.Output.Tally),
                JSON.stringify({ Agree: 0, Disagree: 0, AgreeWithChanges: 0 }),
                'no other reviewers yet',
            );

            const disagreeRes = await new ReactToObservationOperation().Execute(
                { ObservationID: seeded.FindingID, Reaction: 'Disagree', Rationale: 'Policy effective date is on page 2.' },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(disagreeRes.Success && disagreeRes.Output != null, `reviewerA Disagree succeeds (${describe(disagreeRes)})`);

            const revAReactions = await FindRows<{ ID: string; Reaction: string; IsCurrent: boolean }>(
                ctx,
                CredentialingEntity.ObservationReaction,
                `ReviewObservationID = '${Quote(seeded.FindingID)}' AND ReviewerUserID = '${Quote(world.Review.ReviewerA.ID)}'`,
                ['ID', 'Reaction', 'IsCurrent'],
                SystemUser.Get('Reading reviewer A reaction rows'),
            );
            AssertEqual(revAReactions.length, 2, 'changing reaction keeps 2 rows in history');
            AssertEqual(revAReactions.filter((r) => r.IsCurrent).length, 1, 'exactly 1 current row');
            AssertEqual(revAReactions.find((r) => r.IsCurrent)?.Reaction, 'Disagree', 'Disagree is current');

            // ReviewerB reacts Agree With Changes -> sees ReviewerA's Disagree in tally; ReviewerA sees ReviewerB's Agree With Changes.
            const revBReact = await new ReactToObservationOperation().Execute(
                { ObservationID: seeded.FindingID, Reaction: 'Agree With Changes' },
                { provider: ctx.Provider, user: world.Review.ReviewerB },
            );
            Assert(revBReact.Success && revBReact.Output != null, `reviewerB Agree With Changes succeeds (${describe(revBReact)})`);
            AssertEqual(
                JSON.stringify(revBReact.Output.Tally),
                JSON.stringify({ Agree: 0, Disagree: 1, AgreeWithChanges: 0 }),
                'reviewerB sees reviewerA Disagree',
            );

            const wsA = await new GetReviewWorkspaceOperation().Execute(
                { ApplicationID, SectionID: sec1.Section.ID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(wsA.Success && wsA.Output != null, 'workspace loads for reviewerA');
            const std1 = wsA.Output.Standards[0];
            AssertEqual(std1.MyReactionByObservation[seeded.FindingID], 'Disagree', 'MyReactionByObservation shows Disagree');
            AssertEqual(
                JSON.stringify(std1.Tally[seeded.FindingID]),
                JSON.stringify({ Agree: 0, Disagree: 0, AgreeWithChanges: 1 }),
                'tally shows other reviewer AgreeWithChanges',
            );

            // Concurrent reactions from ReviewerA and ReviewerB on CommentID -> both stored.
            const [cA, cB] = await Promise.all([
                withIndependentProvider(ctx, (p) =>
                    new ReactToObservationOperation().Execute(
                        { ObservationID: seeded.CommentID, Reaction: 'Agree' },
                        { provider: p, user: world.Review.ReviewerA },
                    ),
                ),
                withIndependentProvider(ctx, (p) =>
                    new ReactToObservationOperation().Execute(
                        { ObservationID: seeded.CommentID, Reaction: 'Agree With Changes' },
                        { provider: p, user: world.Review.ReviewerB },
                    ),
                ),
            ]);
            Assert(cA.Success && cB.Success, `both concurrent reactions succeed (${describe(cA)} | ${describe(cB)})`);
            const commentReactions = await FindRows<{ ReviewerUserID: string; IsCurrent: boolean }>(
                ctx,
                CredentialingEntity.ObservationReaction,
                `ReviewObservationID = '${Quote(seeded.CommentID)}' AND IsCurrent = 1`,
                ['ReviewerUserID', 'IsCurrent'],
                SystemUser.Get('Checking concurrent reactions'),
            );
            AssertEqual(commentReactions.length, 2, 'both concurrent reactions stored as current');

            // Seam: observation superseded during ReactToObservation -> exact refusal sentence.
            const system = SystemUser.Get('Superseding finding inside ReactToObservation seam');
            let supersededDuringSeam = false;
            WorkspaceSeams.Seams.BeforeReactLock = async (observationID: string) => {
                if (UUIDsEqual(observationID, seeded.FindingID) && !supersededDuringSeam) {
                    supersededDuringSeam = true;
                    await withIndependentProvider(ctx, async (p) => {
                        await OperationWrite.Run(p, async (scope) => {
                            const row = await p.GetEntityObject<ReviewObservationEntity>(CredentialingEntity.ReviewObservation, system);
                            Assert(await row.InnerLoad(CompositeKey.FromID(seeded.FindingID)), 'load finding in seam');
                            row.IsSuperseded = true;
                            await scope.Save(row);
                        });
                    });
                }
            };
            try {
                const supersededReact = await new ReactToObservationOperation().Execute(
                    { ObservationID: seeded.FindingID, Reaction: 'Agree' },
                    { provider: ctx.Provider, user: world.Review.ReviewerA },
                );
                Assert(!supersededReact.Success, 'reacting to superseded observation refused');
                AssertEqual(
                    supersededReact.ErrorMessage,
                    'This finding was replaced by a newer review. Reload to see it.',
                    'supersession seam refusal sentence',
                );
            } finally {
                WorkspaceSeams.Seams.BeforeReactLock = undefined;
            }
        },
    },
    {
        Id: 'cred-workspace.5',
        Name: 'completed assignment cannot post or react and marks header CanPost false',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, { AgentObservationsVisibleToReviewers: true });
            const sec1 = tree.Sections[0];
            const std1 = sec1.Standards[0];
            const { ApplicationID } = await createInReviewApplication(ctx, world.OrgA.ID, tree);
            const seeded = await seedAgentObservations(
                ctx,
                ApplicationID,
                tree.Version.ID,
                std1.ID,
                sec1.Standards[1].ID,
                world.StaffA.ID,
            );

            const assignRes = await new AssignReviewerOperation().Execute(
                { ApplicationID, ReviewerUserID: world.Review.ReviewerA.ID, SectionIDs: [sec1.Section.ID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffA },
            );
            Assert(assignRes.Success && assignRes.Output != null, 'assign reviewerA');

            const attest = await new AttestNoConflictOperation().Execute(
                { ReviewAssignmentID: assignRes.Output.ReviewAssignmentID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(attest.Success, 'attest no conflict');

            const complete = await new CompleteAssignmentOperation().Execute(
                { ReviewAssignmentID: assignRes.Output.ReviewAssignmentID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(complete.Success, 'complete assignment');

            const ws = await new GetReviewWorkspaceOperation().Execute(
                { ApplicationID, SectionID: sec1.Section.ID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(ws.Success && ws.Output != null, 'completed reviewer can still read workspace');
            AssertEqual(ws.Output.Header.CanPost, false, 'CanPost is false after completion');
            AssertEqual(ws.Output.Header.CannotPostReason, 'Your review of this application is complete.', 'CannotPostReason set');

            const postAfter = await new PostObservationOperation().Execute(
                { ApplicationID, StandardID: std1.ID, Body: 'Late comment.' },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(!postAfter.Success, 'post after completion refused');
            AssertEqual(postAfter.ErrorMessage, 'Your review of this application is complete.', 'completed post refusal sentence');

            const reactAfter = await new ReactToObservationOperation().Execute(
                { ObservationID: seeded.FindingID, Reaction: 'Agree' },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(!reactAfter.Success, 'react after completion refused');
            AssertEqual(reactAfter.ErrorMessage, 'Your review of this application is complete.', 'completed react refusal sentence');
        },
    },
    {
        Id: 'cred-workspace.6',
        Name: 'comparable answers exclude subject, other orgs, and historical apps, sort newest-first up to 3, and redact identifying strings',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const treeA = await createScratchTree(ctx, world);
            const treeB = await createScratchTree(ctx, world, {
                Org: { ID: world.OrgB.ID, CommitteeID: world.CommitteeB.ID },
                Activate: false,
            });
            const sec1 = treeA.Sections[0];
            const std1 = sec1.Standards[0];
            const std2 = sec1.Standards[1];
            const stdB1 = treeB.Sections[0].Standards[0];

            // Align LineageKey on stdB1 with std1 while Draft so an org-boundary leak would appear if org filtering failed.
            stdB1.LineageKey = std1.LineageKey;
            await RequireSave(stdB1, 'setting matching lineage key on OrgB standard for isolation test');
            treeB.Version.Status = 'Active';
            await RequireSave(treeB.Version, 'activating OrgB version');

            const suffix = runHex();
            const selfApp = await createInReviewApplication(ctx, world.OrgA.ID, treeA, {
                DisplayName: `Self Applicant Org ${suffix}`,
                FirstName: `SelfFirst${suffix}`,
                LastName: `SelfLast${suffix}`,
                PrimaryEmail: `self.${suffix}@applicant.test`,
                ResponseText: `Self Applicant Org ${suffix} answer must never appear.`,
            });
            await new AssignReviewerOperation().Execute(
                { ApplicationID: selfApp.ApplicationID, ReviewerUserID: world.Review.ReviewerA.ID, SectionIDs: [sec1.Section.ID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffA },
            );

            // Standard 1.2 has no other subjects' answers -> empty note.
            const emptyComp = await new GetComparableAnswersOperation().Execute(
                { ApplicationID: selfApp.ApplicationID, StandardID: std2.ID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(emptyComp.Success && emptyComp.Output != null, `empty comparable call (${describe(emptyComp)})`);
            AssertEqual(emptyComp.Output.Answers.length, 0, 'no comparable answers yet');
            AssertEqual(emptyComp.Output.Note, NO_COMPARABLE_ANSWERS_NOTE, 'empty comparable answers note');

            // Seed 4 live OrgA peers + 1 historical OrgA + 1 OrgB on std1.
            const peers = [
                { DisplayName: `Peer One ${suffix}`, First: `Alice${suffix}`, Last: `One${suffix}`, Email: `alice.${suffix}@peer.test`, At: new Date('2026-01-10T10:00:00Z'), Tag: 'OLDEST_1' },
                { DisplayName: `Peer Two ${suffix}`, First: `Bob${suffix}`, Last: `Two${suffix}`, Email: `bob.${suffix}@peer.test`, At: new Date('2026-02-10T10:00:00Z'), Tag: 'SECOND_2' },
                { DisplayName: `Peer Three ${suffix}`, First: `Carol${suffix}`, Last: `Three${suffix}`, Email: `carol.${suffix}@peer.test`, At: new Date('2026-03-10T10:00:00Z'), Tag: 'THIRD_3' },
                { DisplayName: `Peer Four ${suffix}`, First: `David${suffix}`, Last: `Four${suffix}`, Email: `david.${suffix}@peer.test`, At: new Date('2026-04-10T10:00:00Z'), Tag: 'NEWEST_4' },
            ];
            for (const p of peers) {
                await createInReviewApplication(ctx, world.OrgA.ID, treeA, {
                    DisplayName: p.DisplayName,
                    FirstName: p.First,
                    LastName: p.Last,
                    PrimaryEmail: p.Email,
                    ConfirmedAt: p.At,
                    ResponseText: `${p.Tag}: ${p.DisplayName} managed by ${p.First} ${p.Last} (${p.Email}) maintains a policy.`,
                });
            }
            // Historical OrgA application with even newer timestamp -> must never appear.
            await createInReviewApplication(ctx, world.OrgA.ID, treeA, {
                DisplayName: `Historical Org ${suffix}`,
                FirstName: `Hist${suffix}`,
                LastName: `User${suffix}`,
                PrimaryEmail: `hist.${suffix}@peer.test`,
                IsHistorical: true,
                ConfirmedAt: new Date('2026-06-01T10:00:00Z'),
                ResponseText: `HISTORICAL_ONLY_${suffix} should never appear.`,
            });
            // OrgB application with matching LineageKey and even newer timestamp -> must never appear.
            await createInReviewApplication(ctx, world.OrgB.ID, treeB, {
                DisplayName: `OrgB Applicant ${suffix}`,
                FirstName: `OrgB${suffix}`,
                LastName: `Contact${suffix}`,
                PrimaryEmail: `orgb.${suffix}@peer.test`,
                ConfirmedAt: new Date('2026-07-01T10:00:00Z'),
                ResponseText: `ORGB_ONLY_${suffix} should never appear.`,
            });

            const comp = await new GetComparableAnswersOperation().Execute(
                { ApplicationID: selfApp.ApplicationID, StandardID: std1.ID },
                { provider: ctx.Provider, user: world.Review.ReviewerA },
            );
            Assert(comp.Success && comp.Output != null, `comparable answers load (${describe(comp)})`);
            AssertEqual(comp.Output.Note, COMPARABLE_ANSWERS_NOTE, 'comparable answers note');
            AssertEqual(comp.Output.Answers.length, 3, 'capped at 3 answers');
            Assert(comp.Output.Answers[0].Text.includes('NEWEST_4'), 'newest first [0]');
            Assert(comp.Output.Answers[1].Text.includes('THIRD_3'), 'second newest [1]');
            Assert(comp.Output.Answers[2].Text.includes('SECOND_2'), 'third newest [2]');
            Assert(!JSON.stringify(comp.Output).includes('OLDEST_1'), 'oldest 4th answer excluded');
            Assert(!JSON.stringify(comp.Output).includes(`Self Applicant Org ${suffix}`), 'self subject excluded');
            Assert(!JSON.stringify(comp.Output).includes(`HISTORICAL_ONLY_${suffix}`), 'historical application excluded');
            Assert(!JSON.stringify(comp.Output).includes(`ORGB_ONLY_${suffix}`), 'other organization excluded');

            const forbiddenStrings = peers.flatMap((p) => [p.DisplayName, `${p.First} ${p.Last}`, p.First, p.Last, p.Email]);
            const leaks = LeaksIn(comp.Output, forbiddenStrings);
            AssertEqual(leaks.length, 0, `comparable answers anonymity scan clean (${leaks.join('; ')})`);
            Assert(comp.Output.Answers[0].Text.includes('[applicant]'), 'redaction inserted [applicant]');
        },
    },
    {
        Id: 'cred-workspace.7',
        Name: 'review document download route returns 200 for frozen document and identical 404 for unfrozen, foreign, or unauthorized callers',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const providers = await FindRows<{ ID: string }>(ctx, STORAGE_PROVIDER_ENTITY, `Name = 'External URL'`, ['ID']);
            Assert(providers.length > 0, 'External URL storage provider exists');
            const accounts = await FindRows<{ Name: string }>(ctx, STORAGE_ACCOUNT_ENTITY, '', ['Name']);
            const accountName = accounts[0]?.Name ?? 'Credentialing Evidence';

            const store = new RecordingEvidenceStore(ctx.Provider, providers[0].ID);
            CredentialingServices.Register({ Store: store });

            const tree = await createScratchTree(ctx, world);
            const sec1 = tree.Sections[0];
            const appA = await createInReviewApplication(ctx, world.OrgA.ID, tree);
            const appOther = await createInReviewApplication(ctx, world.OrgA.ID, tree);

            const frozenBytes = Buffer.from(`%PDF-1.4\n% frozen doc ${runHex()}\n%%EOF\n`, 'latin1');
            const unfrozenBytes = Buffer.from(`%PDF-1.4\n% unfrozen doc ${runHex()}\n%%EOF\n`, 'latin1');
            const otherBytes = Buffer.from(`%PDF-1.4\n% other app doc ${runHex()}\n%%EOF\n`, 'latin1');

            const system = SystemUser.Get('Seeding frozen and unfrozen documents for review download check');
            const createDoc = async (subjectID: string, uploadedByUserID: string, fileName: string, bytes: Buffer, extractedText: string): Promise<string> => {
                const stored = await store.Put(bytes, fileName, 'application/pdf');
                return OperationWrite.Run(ctx.Provider, async (scope) => {
                    const doc = await newRecord<EvidenceDocumentEntity>(ctx, CredentialingEntity.EvidenceDocument, system);
                    doc.SubjectID = subjectID;
                    doc.FileID = stored.FileID;
                    doc.FileName = fileName;
                    doc.ContentType = 'application/pdf';
                    doc.SizeBytes = bytes.length;
                    doc.ContentHash = createHash('sha256').update(bytes).digest('hex');
                    doc.ExtractedText = extractedText;
                    doc.TextStatus = 'Extracted';
                    doc.ReadingStatus = 'Complete';
                    doc.Status = 'Current';
                    doc.UploadedByUserID = uploadedByUserID;
                    doc.UploadedAt = new Date();
                    await scope.Save(doc);
                    return doc.ID;
                });
            };

            const frozenDocID = await createDoc(appA.SubjectID, appA.ContactUser.ID, 'frozen.pdf', frozenBytes, 'Frozen policy text.');
            const unfrozenDocID = await createDoc(appA.SubjectID, appA.ContactUser.ID, 'unfrozen.pdf', unfrozenBytes, 'Unfrozen draft text.');
            const otherDocID = await createDoc(appOther.SubjectID, appOther.ContactUser.ID, 'other.pdf', otherBytes, 'Other application text.');
            // Frozen on the application but cited only by the answer of a section-2 standard: outside reviewer-a's scope (P24).
            const outOfScopeBytes = Buffer.from(`%PDF-1.4\n% section 2 doc ${runHex()}\n%%EOF\n`, 'latin1');
            const outOfScopeDocID = await createDoc(appA.SubjectID, appA.ContactUser.ID, 'section-2.pdf', outOfScopeBytes, 'Section two evidence text.');
            const responses = await FindRows<{ ID: string; StandardID: string }>(ctx, CredentialingEntity.StandardResponse, `ApplicationID = '${Quote(appA.ApplicationID)}'`, ['ID', 'StandardID']);
            const responseOf = (standardID: string): string => {
                const found = responses.find((r) => UUIDsEqual(r.StandardID, standardID));
                Assert(found != null, `the application has a response to standard ${standardID}`);
                return found.ID;
            };

            await OperationWrite.Run(ctx.Provider, async (scope) => {
                for (const docID of [frozenDocID, outOfScopeDocID]) {
                    const link = await newRecord<ApplicationDocumentEntity>(ctx, CredentialingEntity.ApplicationDocument, system);
                    link.ApplicationID = appA.ApplicationID;
                    link.SubjectID = appA.SubjectID;
                    link.EvidenceDocumentID = docID;
                    link.FrozenAt = new Date();
                    await scope.Save(link);
                }
                const cite = async (standardID: string, docID: string, excerpt: string): Promise<void> => {
                    const citation = await newRecord<ResponseCitationEntity>(ctx, CredentialingEntity.ResponseCitation, system);
                    citation.SubjectID = appA.SubjectID;
                    citation.StandardResponseID = responseOf(standardID);
                    citation.EvidenceDocumentID = docID;
                    citation.SourceLabel = 'Applicant citation';
                    citation.Excerpt = excerpt;
                    citation.StartOffset = 0;
                    citation.EndOffset = excerpt.length;
                    await scope.Save(citation);
                };
                await cite(sec1.Standards[0].ID, frozenDocID, 'Frozen policy');
                await cite(tree.Sections[1].Standards[0].ID, outOfScopeDocID, 'Section two');

                const linkOther = await newRecord<ApplicationDocumentEntity>(ctx, CredentialingEntity.ApplicationDocument, system);
                linkOther.ApplicationID = appOther.ApplicationID;
                linkOther.SubjectID = appOther.SubjectID;
                linkOther.EvidenceDocumentID = otherDocID;
                linkOther.FrozenAt = new Date();
                await scope.Save(linkOther);
            });

            await new AssignReviewerOperation().Execute(
                { ApplicationID: appA.ApplicationID, ReviewerUserID: world.Review.ReviewerA.ID, SectionIDs: [sec1.Section.ID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffA },
            );

            const routes = new EvidenceRoutes({ EvidenceStorageAccountName: accountName });

            // 1. Assigned reviewer downloading frozen document -> 200 with exact bytes.
            const revOk = await routes.DownloadForApplication(world.Review.ReviewerA, appA.ApplicationID, frozenDocID, false);
            AssertEqual(revOk.Status, 200, 'assigned reviewer downloads frozen document -> 200');
            Assert(revOk.Kind === 'Bytes' && revOk.Body.equals(frozenBytes), 'downloaded bytes match frozen document');
            AssertEqual(revOk.Headers['Cache-Control'], 'private, no-store', 'no-store header');
            AssertEqual(revOk.Headers['X-Content-Type-Options'], 'nosniff', 'nosniff header');

            // 2. Staff downloading frozen document -> 200, the out-of-scope one included (staff read the whole file).
            const staffOk = await routes.DownloadForApplication(world.StaffA, appA.ApplicationID, frozenDocID, false);
            AssertEqual(staffOk.Status, 200, 'staff downloads frozen document -> 200');
            const staffWhole = await routes.DownloadForApplication(world.StaffA, appA.ApplicationID, outOfScopeDocID, false);
            AssertEqual(staffWhole.Status, 200, 'staff downloads a frozen document cited only outside the reviewer\'s sections -> 200');

            // 3. Unfrozen document on same subject, other app's document, unassigned reviewer, applicant-only, random ID -> identical 404 body.
            const expected404 = JSON.stringify({ Message: NOT_FOUND_REASON });
            const deniedReplies = await Promise.all([
                routes.DownloadForApplication(world.Review.ReviewerA, appA.ApplicationID, unfrozenDocID, false),
                // A frozen document cited only by a section-2 answer is outside reviewer-a's scope (section 1), in content and text.
                routes.DownloadForApplication(world.Review.ReviewerA, appA.ApplicationID, outOfScopeDocID, false),
                routes.GetTextForApplication(world.Review.ReviewerA, appA.ApplicationID, outOfScopeDocID),
                routes.DownloadForApplication(world.Review.ReviewerA, appA.ApplicationID, otherDocID, false),
                routes.DownloadForApplication(world.Review.ReviewerA, appA.ApplicationID, randomUUID(), false),
                routes.DownloadForApplication(world.Review.ReviewerB, appA.ApplicationID, frozenDocID, false),
                routes.DownloadForApplication(world.ApplicantA, appA.ApplicationID, frozenDocID, false),
                routes.DownloadForApplication(world.StaffB, appA.ApplicationID, frozenDocID, false),
            ]);
            for (const reply of deniedReplies) {
                AssertEqual(reply.Status, 404, 'denied review download returns 404');
                AssertEqual(reply.Kind === 'Json' ? JSON.stringify(reply.Body) : '', expected404, '404 body identical');
            }

            // 4. Unauthenticated -> 401.
            const unauth = await routes.DownloadForApplication(null, appA.ApplicationID, frozenDocID, false);
            AssertEqual(unauth.Status, 401, 'unauthenticated review download returns 401');
        },
    },
    {
        Id: 'cred-workspace.8',
        Name: 'workspace for a 150-standard section loads in at most 8 database round trips',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tree = await createScratchTree(ctx, world, { AgentObservationsVisibleToReviewers: true, StandardCountSection1: 150 });
            const sec1 = tree.Sections[0];
            const { ApplicationID } = await createInReviewApplication(ctx, world.OrgA.ID, tree);
            await seedAgentObservations(
                ctx,
                ApplicationID,
                tree.Version.ID,
                sec1.Standards[0].ID,
                sec1.Standards[1].ID,
                world.StaffA.ID,
            );

            await new AssignReviewerOperation().Execute(
                { ApplicationID, ReviewerUserID: world.Review.ReviewerA.ID, SectionIDs: [sec1.Section.ID], DueAt: null },
                { provider: ctx.Provider, user: world.StaffA },
            );

            const provider = ctx.Provider;
            if (!(provider instanceof GenericDatabaseProvider)) {
                throw new Error('server transport provider is not GenericDatabaseProvider');
            }
            const origRunView = provider.RunView;
            const origRunViews = provider.RunViews;
            let providerCalls = 0;
            provider.RunView = ((...args: Parameters<GenericDatabaseProvider['RunView']>) => {
                providerCalls++;
                return origRunView.apply(provider, args);
            }) as GenericDatabaseProvider['RunView'];
            provider.RunViews = ((...args: Parameters<GenericDatabaseProvider['RunViews']>) => {
                providerCalls++;
                return origRunViews.apply(provider, args);
            }) as GenericDatabaseProvider['RunViews'];
            const sqlLogPath = join(tmpdir(), `cred-review-workspace-sql-${randomUUID()}.log`);
            const logger = await provider.CreateSqlLogger(sqlLogPath);
            let res;
            let sqlStatements = 0;
            try {
                res = await new GetReviewWorkspaceOperation().Execute(
                    { ApplicationID, SectionID: sec1.Section.ID },
                    { provider: ctx.Provider, user: world.Review.ReviewerA },
                );
                sqlStatements = logger.statementCount;
            } finally {
                await logger.dispose();
                await unlink(sqlLogPath).catch(() => undefined);
                provider.RunView = origRunView;
                provider.RunViews = origRunViews;
            }

            Assert(res.Success && res.Output != null, `150-standard section workspace loads (${describe(res)})`);
            AssertEqual(res.Output.Standards.length, 150, '150 standards returned');
            Assert(providerCalls <= 8, `workspace loaded in ${providerCalls} RunView/RunViews round trips (limit 8; ${sqlStatements} SQL statements)`);
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
