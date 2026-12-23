/**
 * `cred-review-isolation` — standing, isolation and guards of the review, decision, credential, trust
 * and import tables (plan Task 3, Review Focus 1).
 *
 * External roles read nothing from any of the 26 new tables; staff read only their organization's
 * rows; `ReviewAccess` derives reviewer, committee and signatory standing from the rows that name the
 * caller and answers every other case exactly as a random ID; every new table refuses a save or
 * delete outside `OperationWrite`; inside it, append-only content, signed decisions, credential
 * numbers and imported history are refused with their sentences.
 *
 * Server transport only. Rows a check needs beyond the review world are written inside one
 * `OperationWrite` unit that is rolled back at the end of the check (the append-only rows can never be
 * deleted), and the reads it makes as world users run on the same provider inside that unit, so they
 * see those rows exactly as a committed read would.
 */
import { randomUUID } from 'node:crypto';
import { CompositeKey, type BaseEntity, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import {
    AttestNoConflictOperation,
    CompleteAssignmentOperation,
    ConfirmDocumentCurrentOperation,
    ConfirmResponseOperation,
    CredentialingEntity,
    CredentialingOperation,
    GetApplicationWorkspaceOperation,
    GetComparableAnswersOperation,
    GetConversationOperation,
    GetDocketOperation,
    GetDocketSummaryOperation,
    GetDocumentLibraryOperation,
    GetMyAssignmentsOperation,
    GetMyCredentialsOperation,
    GetMySubjectsOperation,
    GetProvenanceOperation,
    GetRecordHistoryOperation,
    GetReviewWorkspaceOperation,
    GetSubmissionGateOperation,
    GetTeamReportOperation,
    GetTeamSpacesOperation,
    GetVisitInterviewsOperation,
    MarkVisitInterviewReadOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    PostMessageOperation,
    PostObservationOperation,
    RaiseObjectionOperation,
    ReactToObservationOperation,
    RefreshPrefillsOperation,
    RequestReviewRunOperation,
    RequeueReadingOperation,
    ResolveObservationOperation,
    ReturnToStaffOperation,
    SaveResponseOperation,
    SaveTeamReportOperation,
    SignDecisionOperation,
    StartAssessmentOperation,
    SubmitApplicationOperation,
    SubmitReportResponseOperation,
    SubmitOralBoardScoreOperation,
    CloseOralBoardOperation,
    SubmitTeamReportOperation,
    WithdrawApplicationOperation,
    AttestInLieuOperation,
    type CredentialingOperationKey,
    OPERATION_ONLY_REASON,
} from '@mj-biz-apps/credentialing-core';
import {
    APPEND_ONLY_DELETE_REASON,
    APPEND_ONLY_UPDATE_REASON,
    CREDENTIAL_NUMBER_FIXED_REASON,
    IMPORTED_RECORD_REASON,
    OperationWrite,
    ReviewAccess,
    SystemUser,
    type OperationWriteScope,
    type ReviewApplicationAccess,
    type Standing,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingAgreementStatisticEntity,
    mjBizAppsCredentialingApplicationClockPauseEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingApplicationStageChangeEntity,
    mjBizAppsCredentialingCommitteeObjectionEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCredentialStatusChangeEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingEvaluationMatchEntity,
    mjBizAppsCredentialingEvaluationRunEntity,
    mjBizAppsCredentialingImportBatchEntity,
    mjBizAppsCredentialingMessageReleaseEntity,
    mjBizAppsCredentialingModeChangeEntity,
    mjBizAppsCredentialingNotificationLogEntity,
    mjBizAppsCredentialingObservationReactionEntity,
    mjBizAppsCredentialingOrganizationReviewerEntity,
    mjBizAppsCredentialingOrganizationSignatoryEntity,
    mjBizAppsCredentialingOrganizationTemplateEntity,
    mjBizAppsCredentialingRecommendationEntity,
    mjBizAppsCredentialingReviewAssignmentEntity,
    mjBizAppsCredentialingReviewAssignmentSectionEntity,
    mjBizAppsCredentialingReviewMessageEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingReviewRunEntity,
    mjBizAppsCredentialingReviewRunStandardEntity,
    mjBizAppsCredentialingReviewTeamEntity,
    mjBizAppsCredentialingSiteVisitInterviewEntity,
    mjBizAppsCredentialingSweepRunEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, View } from '../wire.js';
import { IdentityNeedles, LeaksIn, OperationsServing, type Identity, type OperationAudience } from './anonymity.js';
import { GetOrLoadWorld } from '../world/load-world.js';
import type { CredentialingWorld } from '../world/world.js';

type ObservationEntity = mjBizAppsCredentialingReviewObservationEntity;
type MessageEntity = mjBizAppsCredentialingReviewMessageEntity;
type DecisionEntity = mjBizAppsCredentialingDecisionEntity;
type CredentialEntity = mjBizAppsCredentialingCredentialEntity;

/** The entities of B1 and B2; every other `CredentialingEntity` value is a table of this plan's Task 1. */
const EARLIER_ENTITIES: ReadonlySet<string> = new Set<string>([
    CredentialingEntity.AccreditingOrganization,
    CredentialingEntity.OrganizationMembership,
    CredentialingEntity.Program,
    CredentialingEntity.ProgramVersion,
    CredentialingEntity.Section,
    CredentialingEntity.Standard,
    CredentialingEntity.DocumentRequirement,
    CredentialingEntity.Subject,
    CredentialingEntity.SubjectContact,
    CredentialingEntity.Application,
    CredentialingEntity.StandardResponse,
    CredentialingEntity.ResponseCitation,
    CredentialingEntity.EvidenceDocument,
    CredentialingEntity.ApplicationDocument,
    CredentialingEntity.Extraction,
    CredentialingEntity.ResponseSource,
    CredentialingEntity.DocumentAttestation,
]);

/** Entities added in later phases (not Task 1 tables); excluded so Task 1 enumeration stays exact at 26. */
const LATER_PHASE_ENTITIES: ReadonlySet<string> = new Set<string>([
    'MJ_BizApps_Credentialing: Program Version Stages',
    'MJ_BizApps_Credentialing: Program Version Hooks',
    'MJ_BizApps_Credentialing: Hook Runs',
    'MJ_BizApps_Credentialing: Application Checks',
    'MJ_BizApps_Credentialing: Staff Tasks',
    'MJ_BizApps_Credentialing: Review Teams',
    'MJ_BizApps_Credentialing: Site Visits',
    'MJ_BizApps_Credentialing: Site Visit Interviews',
    'MJ_BizApps_Credentialing: Team Reports',
    'MJ_BizApps_Credentialing: Team Report Findings',
    'MJ_BizApps_Credentialing: Report Responses',
    'MJ_BizApps_Credentialing: Program Outcomes',
    'MJ_BizApps_Credentialing: Decision Conditions',
    'MJ_BizApps_Credentialing: Decision Condition Standards',
    'MJ_BizApps_Credentialing: Application Standard Scopes',
    'MJ_BizApps_Credentialing: Decision Scopes',
    'MJ_BizApps_Credentialing: Credential Scopes',
    'MJ_BizApps_Credentialing: Accredited Credentials',
    'MJ_BizApps_Credentialing: Panel Votes',
    'MJ_BizApps_Credentialing: Assessment Results',
    'MJ_BizApps_Credentialing: Oral Board Sessions',
]);

/** Every table of Task 1, enumerated from `CredentialingEntity` so a table added later cannot be missed. */
const NEW_ENTITIES: readonly string[] = Object.values(CredentialingEntity).filter(
    (name) => !EARLIER_ENTITIES.has(name) && !LATER_PHASE_ENTITIES.has(name),
);

/** The Task 1 tables that hold a subject's data (each carries `SubjectID`). */
const APPLICANT_DATA_ENTITIES: ReadonlySet<string> = new Set<string>([
    CredentialingEntity.ReviewAssignment,
    CredentialingEntity.ReviewAssignmentSection,
    CredentialingEntity.ReviewRun,
    CredentialingEntity.ReviewRunStandard,
    CredentialingEntity.ReviewObservation,
    CredentialingEntity.ObservationReaction,
    CredentialingEntity.ReviewMessage,
    CredentialingEntity.MessageRelease,
    CredentialingEntity.ApplicationClockPause,
    CredentialingEntity.ApplicationStageChange,
    CredentialingEntity.CommitteeObjection,
    CredentialingEntity.Decision,
    CredentialingEntity.Recommendation,
    CredentialingEntity.Credential,
    CredentialingEntity.CredentialStatusChange,
    CredentialingEntity.Cycle,
]);

/** The Task 1 tables no credentialing role reads: the server's own bookkeeping. */
const NO_ROLE_ENTITIES: ReadonlySet<string> = new Set<string>([CredentialingEntity.SweepRun, CredentialingEntity.NotificationLog]);

/** The external roles: none holds a permission row on any Task 1 table. */
const EXTERNAL_ROLES: readonly string[] = ['Credentialing Applicant', 'Credentialing Reviewer', 'Credentialing Committee'];

/** One row of every Task 1 table, written inside a rolled-back unit. */
type Fixture = Map<string, BaseEntity>;

/** Thrown at the end of a {@link rolledBack} unit so its transaction rolls back. */
class RolledBack extends Error {
    constructor() {
        super('The review isolation check rolls its rows back.');
        this.name = 'RolledBack';
    }
}

/** The options that run an operation as `user` on the context provider. */
function as(ctx: IntegrationCheckContext, user: UserInfo): { provider: IntegrationCheckContext['Provider']; user: UserInfo } {
    return { provider: ctx.Provider, user };
}

/** Runs `work` in one operation write on the context provider and rolls it back. */
async function rolledBack(ctx: IntegrationCheckContext, work: (scope: OperationWriteScope) => Promise<void>): Promise<void> {
    try {
        await OperationWrite.Run(ctx.Provider, async (scope) => {
            await work(scope);
            throw new RolledBack();
        });
    } catch (err: unknown) {
        if (!(err instanceof RolledBack)) {
            throw err;
        }
    }
}

/** A new entity object of `entityName` for `user`. */
async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

/** One row of `entityName` loaded as `user`. */
async function loadAs<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, id: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    Assert(await entity.InnerLoad(CompositeKey.FromID(id)), `${user.Email} loads ${entityName} ${id}`);
    return entity;
}

/** The message a call threw, or null when it returned. */
async function thrownBy(call: () => Promise<unknown>): Promise<string | null> {
    try {
        await call();
        return null;
    } catch (err: unknown) {
        return err instanceof Error ? err.message : String(err);
    }
}

/** Everything observable about a thrown error: its class name, its result code and its message. */
async function errorShape(call: () => Promise<unknown>): Promise<string> {
    try {
        await call();
        return 'no error';
    } catch (err: unknown) {
        if (!(err instanceof Error)) {
            return `non-error ${String(err)}`;
        }
        const code = 'ResultCode' in err && typeof err.ResultCode === 'string' ? err.ResultCode : '';
        return JSON.stringify({ Name: err.name, ResultCode: code, Message: err.message, Keys: Object.keys(err).sort() });
    }
}

/** Asserts that saving `entity` through `scope` is refused with exactly `reason`. */
async function expectScopeSaveRefused(scope: OperationWriteScope, entity: BaseEntity, reason: string, label: string): Promise<void> {
    AssertEqual(await thrownBy(() => scope.Save(entity)), reason, label);
}

/** Asserts that deleting `entity` through `scope` is refused with exactly `reason`. */
async function expectScopeDeleteRefused(scope: OperationWriteScope, entity: BaseEntity, reason: string, label: string): Promise<void> {
    AssertEqual(await thrownBy(() => scope.Delete(entity)), reason, label);
}

/** Asserts a direct (non-operation) save of `entity` is refused with the operation-only sentence. */
async function expectDirectSaveRefused(entity: BaseEntity, label: string): Promise<void> {
    AssertEqual(await entity.Save(), false, `${label}: the direct save is refused`);
    AssertEqual(entity.LatestResult?.CompleteMessage ?? '', OPERATION_ONLY_REASON, `${label}: the refusal`);
}

/** The standing of `audience` among `access`'s standings, or a failed check. */
function standingOf<A extends Standing['Audience']>(access: ReviewApplicationAccess, audience: A): Extract<Standing, { Audience: A }> {
    const standing = access.Standings.find((s): s is Extract<Standing, { Audience: A }> => s.Audience === audience);
    Assert(standing != null, `expected a ${audience} standing, got ${access.Standings.map((s) => s.Audience).join(', ') || 'none'}`);
    return standing;
}

/** The audiences of the standings `user` holds on `applicationID`, or the refusal it got. */
async function audiencesOf(ctx: IntegrationCheckContext, applicationID: string, user: UserInfo): Promise<string> {
    try {
        const access = await ReviewAccess.Application(applicationID, ctx.Provider, user);
        return access.Standings.map((s) => s.Audience).join(',');
    } catch (err: unknown) {
        return err instanceof Error ? err.message : String(err);
    }
}

/**
 * One row of every Task 1 table for OrgA (`Sample Applicant One`'s In Review application and
 * `Sample Applicant Two`'s Committee application on `Sample Review Program`), saved through `scope` as
 * the system user. Keyed by entity name.
 */
async function writeFixture(ctx: IntegrationCheckContext, scope: OperationWriteScope, world: CredentialingWorld): Promise<Fixture> {
    const system = SystemUser.Get('Writing the review isolation fixture');
    const rows: Fixture = new Map();
    const add = async <T extends BaseEntity>(entityName: string, fill: (row: T) => void): Promise<T> => {
        const row = await newRecord<T>(ctx, entityName, system);
        fill(row);
        await scope.Save(row);
        rows.set(entityName, row);
        return row;
    };
    const { Review, ReviewProgram, OrgA, StaffA, StaffNoMembership } = world;
    const hex = randomUUID().replace(/-/g, '');
    const now = new Date();
    const standard = ReviewProgram.Sections[0].Standards[0];
    const inReview = Review.InReviewApplicationID;
    const atCommittee = Review.CommitteeApplicationID;

    await add<mjBizAppsCredentialingOrganizationSignatoryEntity>(CredentialingEntity.OrganizationSignatory, (r) => {
        r.AccreditingOrganizationID = OrgA.ID;
        r.UserID = Review.ReviewerB.ID;
        r.Title = 'Fixture signatory';
        r.IsActive = true;
    });
    await add<mjBizAppsCredentialingOrganizationReviewerEntity>(CredentialingEntity.OrganizationReviewer, (r) => {
        r.AccreditingOrganizationID = OrgA.ID;
        r.UserID = StaffNoMembership.ID;
        r.IsActive = true;
        r.InvitedByUserID = StaffA.ID;
    });
    await add<mjBizAppsCredentialingOrganizationTemplateEntity>(CredentialingEntity.OrganizationTemplate, (r) => {
        r.AccreditingOrganizationID = OrgA.ID;
        r.Kind = 'Certificate';
        r.Body = 'Fixture certificate text.';
    });
    const assignment = await add<mjBizAppsCredentialingReviewAssignmentEntity>(CredentialingEntity.ReviewAssignment, (r) => {
        r.ApplicationID = inReview;
        r.ReviewerUserID = Review.ReviewerB.ID;
        r.ReviewerNumber = 3;
        r.Status = 'Assigned';
        r.AssignedByUserID = StaffA.ID;
    });
    await add<mjBizAppsCredentialingReviewAssignmentSectionEntity>(CredentialingEntity.ReviewAssignmentSection, (r) => {
        r.ReviewAssignmentID = assignment.ID;
        r.SectionID = ReviewProgram.Sections[0].Section.ID;
    });
    const run = await add<mjBizAppsCredentialingReviewRunEntity>(CredentialingEntity.ReviewRun, (r) => {
        r.ApplicationID = inReview;
        r.Kind = 'Review';
        r.Status = 'Running';
        r.IsSubmissionRun = false;
        r.StartedAt = now;
    });
    await add<mjBizAppsCredentialingReviewRunStandardEntity>(CredentialingEntity.ReviewRunStandard, (r) => {
        r.ReviewRunID = run.ID;
        r.StandardID = standard.ID;
        r.Outcome = 'Written';
    });
    const observation = await add<ObservationEntity>(CredentialingEntity.ReviewObservation, (r) => {
        r.ApplicationID = inReview;
        r.StandardID = standard.ID;
        r.AuthorType = 'Agent';
        r.AgentName = 'Standards Reviewer';
        r.ObservationType = 'Finding';
        r.Severity = 'Medium';
        r.Body = 'Fixture finding.';
        r.Lane = 'Internal';
        r.Status = 'Open';
        r.ReviewRunID = run.ID;
    });
    await add<mjBizAppsCredentialingObservationReactionEntity>(CredentialingEntity.ObservationReaction, (r) => {
        r.ReviewObservationID = observation.ID;
        r.ReviewerUserID = Review.ReviewerA.ID;
        r.Reaction = 'Agree';
        r.IsCurrent = true;
    });
    const message = await add<MessageEntity>(CredentialingEntity.ReviewMessage, (r) => {
        r.ApplicationID = inReview;
        r.AuthorType = 'Reviewer';
        r.AuthorUserID = Review.ReviewerA.ID;
        r.Lane = 'With Applicant';
        r.Channel = 'Everyone';
        r.Body = 'Fixture message held for release.';
        r.ReleaseState = 'Held';
    });
    await add<mjBizAppsCredentialingMessageReleaseEntity>(CredentialingEntity.MessageRelease, (r) => {
        r.ReviewMessageID = message.ID;
        r.Decision = 'Released';
        r.DecidedByUserID = StaffA.ID;
        r.DecidedAt = now;
    });
    await add<mjBizAppsCredentialingApplicationClockPauseEntity>(CredentialingEntity.ApplicationClockPause, (r) => {
        r.ApplicationID = inReview;
        r.Reason = 'Fixture information request.';
        r.PausedByUserID = StaffA.ID;
        r.PausedAt = now;
    });
    await add<mjBizAppsCredentialingApplicationStageChangeEntity>(CredentialingEntity.ApplicationStageChange, (r) => {
        r.ApplicationID = inReview;
        r.FromStatus = 'Submitted';
        r.ToStatus = 'In Review';
        r.ChangedByUserID = StaffA.ID;
        r.ChangedAt = now;
    });
    await add<mjBizAppsCredentialingCommitteeObjectionEntity>(CredentialingEntity.CommitteeObjection, (r) => {
        r.ApplicationID = atCommittee;
        r.RaisedByUserID = Review.CommitteeMemberA.ID;
        r.Note = 'Fixture objection.';
        r.Status = 'Open';
    });
    const decision = await add<DecisionEntity>(CredentialingEntity.Decision, (r) => {
        r.ApplicationID = atCommittee;
        r.Outcome = 'Approved';
        r.LetterText = 'Fixture letter.';
        r.EffectiveDate = new Date('2026-12-01T00:00:00Z');
        r.Status = 'Draft';
        r.IsImported = false;
    });
    await add<mjBizAppsCredentialingRecommendationEntity>(CredentialingEntity.Recommendation, (r) => {
        r.DecisionID = decision.ID;
        r.Body = 'Fixture recommendation.';
        r.IsIncluded = true;
        r.Sequence = 0;
    });
    const credential = await add<CredentialEntity>(CredentialingEntity.Credential, (r) => {
        r.SubjectID = world.Applicants.SubjectOne.ID;
        r.ProgramID = ReviewProgram.Program.ID;
        r.CredentialNumber = `FIX-${hex.slice(0, 12)}`;
        r.SequenceNumber = 100000 + Math.floor(Math.random() * 900000);
        r.VersionLabel = '2026';
        r.Status = 'Active';
        r.IssuedOn = new Date('2026-01-01T00:00:00Z');
        r.ExpiresOn = new Date('2029-01-01T00:00:00Z');
        r.IssuingSource = 'Application';
    });
    await add<mjBizAppsCredentialingCredentialStatusChangeEntity>(CredentialingEntity.CredentialStatusChange, (r) => {
        r.CredentialID = credential.ID;
        r.FromStatus = 'Active';
        r.ToStatus = 'Suspended';
        r.Reason = 'Fixture status change.';
        r.ChangedByUserID = StaffA.ID;
        r.ChangedAt = now;
    });
    await add<mjBizAppsCredentialingCycleEntity>(CredentialingEntity.Cycle, (r) => {
        r.CredentialID = credential.ID;
        r.WindowOpensOn = new Date('2028-07-01T00:00:00Z');
        r.WindowClosesOn = new Date('2029-01-01T00:00:00Z');
        r.Status = 'Pending';
    });
    await add<mjBizAppsCredentialingAgreementStatisticEntity>(CredentialingEntity.AgreementStatistic, (r) => {
        r.ProgramID = ReviewProgram.Program.ID;
        r.LineageKey = randomUUID();
        r.Period = 'ALL';
        r.AgreeCount = 1;
        r.DisagreeCount = 0;
        r.ObservationCount = 1;
        r.ReviewerCount = 1;
        r.ComputedAt = now;
    });
    await add<mjBizAppsCredentialingModeChangeEntity>(CredentialingEntity.ModeChange, (r) => {
        r.StandardID = standard.ID;
        r.ProgramVersionID = ReviewProgram.Version.ID;
        r.FromMode = 'Human Only';
        r.ToMode = 'AI Assisted';
        r.ChangedByUserID = StaffA.ID;
        r.ChangedAt = now;
        r.Evidence = '{}';
    });
    const evaluation = await add<mjBizAppsCredentialingEvaluationRunEntity>(CredentialingEntity.EvaluationRun, (r) => {
        r.ProgramVersionID = ReviewProgram.Version.ID;
        r.StartedByUserID = StaffA.ID;
        r.Status = 'Pending';
        r.ConfigurationHash = 'c'.repeat(64);
    });
    await add<mjBizAppsCredentialingEvaluationMatchEntity>(CredentialingEntity.EvaluationMatch, (r) => {
        r.EvaluationRunID = evaluation.ID;
        r.LineageKey = randomUUID();
        r.Verdict = 'No Match';
    });
    await add<mjBizAppsCredentialingSweepRunEntity>(CredentialingEntity.SweepRun, (r) => {
        r.StepName = 'Review isolation fixture';
        r.Slot = hex.slice(0, 20);
        r.ClaimID = randomUUID();
        r.StartedAt = now;
    });
    await add<mjBizAppsCredentialingImportBatchEntity>(CredentialingEntity.ImportBatch, (r) => {
        r.AccreditingOrganizationID = OrgA.ID;
        r.FileName = 'fixture-import.json';
        r.ContentHash = hex.padEnd(64, '0').slice(0, 64);
        r.FormatVersion = '1';
        r.Status = 'Running';
        r.ImportedByUserID = StaffA.ID;
        r.StartedAt = now;
    });
    await add<mjBizAppsCredentialingNotificationLogEntity>(CredentialingEntity.NotificationLog, (r) => {
        r.EventKey = `review-isolation-fixture:${hex}`;
        r.UserID = StaffA.ID;
        r.TypeName = 'Fixture';
        r.Title = 'Fixture notification';
        r.Body = 'Fixture notification body.';
        r.Target = '{}';
    });
    AssertEqual(rows.size, NEW_ENTITIES.length, 'the fixture writes one row of every Task 1 table');
    return rows;
}

/** The fixture row of `entityName`. */
function fixtureRow(fixture: Fixture, entityName: string): BaseEntity {
    const row = fixture.get(entityName);
    Assert(row != null, `the fixture has a row of ${entityName}`);
    return row;
}

/** The ID of the fixture row of `entityName`. */
function fixtureID(fixture: Fixture, entityName: string): string {
    return String(fixtureRow(fixture, entityName).FirstPrimaryKey.Value);
}

/** The rows of `entityName` `user` reads with `filter`, or null when the read is refused. */
async function readAs(ctx: IntegrationCheckContext, entityName: string, filter: string, user: UserInfo): Promise<number | null> {
    const res = await View(ctx).RunView<{ ID: string }>(
        { EntityName: entityName, ExtraFilter: filter, Fields: ['ID'], ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true },
        user,
    );
    return res.Success ? (res.Results ?? []).length : null;
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-review-isolation.1',
        Name: 'the external roles hold no permission on any Task 1 table, and each external persona reads nothing from any of them',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            AssertEqual(NEW_ENTITIES.length, 26, 'Task 1 tables enumerated from CredentialingEntity');
            const quoted = NEW_ENTITIES.map((n) => `'${Quote(n)}'`).join(', ');
            const roles = EXTERNAL_ROLES.map((r) => `'${Quote(r)}'`).join(', ');
            const grants = await FindRows<{ Entity: string; Role: string }>(ctx, 'MJ: Entity Permissions', `RoleName IN (${roles}) AND Entity IN (${quoted})`, ['Entity', 'Role']);
            AssertEqual(grants.length, 0, `external-role permission rows on Task 1 tables: ${grants.map((g) => `${g.Role} on ${g.Entity}`).join('; ')}`);
            const personas: readonly UserInfo[] = [
                world.ApplicantA,
                world.ApplicantTwo,
                world.Review.ReviewerA,
                world.Review.ReviewerB,
                world.Review.ReviewerConflicted,
                world.Review.CommitteeMemberA,
                world.Review.CommitteeMemberOrgB,
                world.Review.SignatoryA,
            ];
            await rolledBack(ctx, async (scope) => {
                await writeFixture(ctx, scope, world);
                for (const persona of personas) {
                    for (const entityName of NEW_ENTITIES) {
                        const seen = await readAs(ctx, entityName, '', persona);
                        Assert(seen === null || seen === 0, `${persona.Email} reads ${seen ?? 0} rows of ${entityName}`);
                    }
                }
            });
        },
    },
    {
        Id: 'cred-review-isolation.2',
        Name: "staff read their organization's rows of every Task 1 table a staff role may read, and none of another organization's",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await rolledBack(ctx, async (scope) => {
                const fixture = await writeFixture(ctx, scope, world);
                for (const entityName of NEW_ENTITIES) {
                    const filter = `ID = '${Quote(fixtureID(fixture, entityName))}'`;
                    const staffA = await readAs(ctx, entityName, filter, world.StaffA);
                    const staffB = await readAs(ctx, entityName, filter, world.StaffB);
                    const none = await readAs(ctx, entityName, filter, world.StaffNoMembership);
                    if (NO_ROLE_ENTITIES.has(entityName)) {
                        AssertEqual(staffA, null, `staff-a's read of ${entityName} is refused (no role holds it)`);
                    } else {
                        AssertEqual(staffA, 1, `staff-a reads OrgA's row of ${entityName}`);
                    }
                    Assert(staffB === null || staffB === 0, `staff-b reads ${staffB ?? 0} of OrgA's rows of ${entityName}`);
                    Assert(none === null || none === 0, `staff with no membership reads ${none ?? 0} rows of ${entityName}`);
                }
            });
        },
    },
    {
        Id: 'cred-review-isolation.3',
        Name: 'ReviewAccess gives reviewer-a Reviewer standing with its sections on its assigned application only, and none to a conflicted reviewer',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const { Review } = world;
            const access = await ReviewAccess.Application(Review.InReviewApplicationID, ctx.Provider, Review.ReviewerA);
            const reviewer = standingOf(access, 'Reviewer');
            Assert(UUIDsEqual(reviewer.Assignment.ID, Review.ReviewerAAssignmentID), "the standing carries reviewer-a's assignment");
            AssertEqual(reviewer.ReviewerNumber, 1, 'reviewer-a is Reviewer 1');
            AssertEqual(
                [...reviewer.SectionIDs].map((id) => id.toLowerCase()).sort().join(','),
                [...Review.ReviewerASectionIDs].map((id) => id.toLowerCase()).sort().join(','),
                "the standing carries the assignment's sections",
            );
            AssertEqual(access.Standings.length, 1, 'reviewer-a holds no other standing');
            Assert(UUIDsEqual(access.Version.ID, world.ReviewProgram.Version.ID), 'the access carries the application version');
            const required = ReviewAccess.Require(access, 'Staff', 'Reviewer');
            AssertEqual(required.Audience, 'Reviewer', 'Require returns the matching standing');
            AssertEqual(await thrownBy(async () => ReviewAccess.Require(access, 'Committee', 'Signatory')), NOT_FOUND_REASON, 'Require without a matching standing');

            AssertEqual(await audiencesOf(ctx, Review.CommitteeApplicationID, Review.ReviewerA), NOT_FOUND_REASON, 'reviewer-a on an application it is not assigned to');
            AssertEqual(await audiencesOf(ctx, world.Applicants.SubjectOne.ApplicationID, Review.ReviewerA), NOT_FOUND_REASON, 'reviewer-a on a Draft application');
            AssertEqual(await audiencesOf(ctx, Review.InReviewApplicationID, Review.ReviewerB), NOT_FOUND_REASON, 'reviewer-b, with no assignment');
            const assigned = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ReviewAssignment, `ID = '${Quote(Review.ConflictedAssignmentID)}' AND Status <> 'Withdrawn'`, ['ID']);
            AssertEqual(assigned.length, 1, 'the world gave reviewer-conflicted a live assignment');
            const conflicted = await ReviewAccess.ConflictedUserIDs(world.Applicants.SubjectOne.ID, ctx.Provider);
            Assert(conflicted.has(Review.ReviewerConflicted.ID.toLowerCase()), 'reviewer-conflicted is a contact of Sample Applicant One');
            AssertEqual(await audiencesOf(ctx, Review.InReviewApplicationID, Review.ReviewerConflicted), NOT_FOUND_REASON, 'reviewer-conflicted, assigned but a contact of the subject');

            AssertEqual(await audiencesOf(ctx, Review.InReviewApplicationID, world.StaffA), 'Staff', 'staff-a on its organization\'s application');
            AssertEqual(await audiencesOf(ctx, Review.InReviewApplicationID, world.StaffB), NOT_FOUND_REASON, "staff-b on another organization's application");
            AssertEqual(await audiencesOf(ctx, Review.InReviewApplicationID, world.ApplicantA), 'Applicant', "applicant-a on its subject's application");
        },
    },
    {
        Id: 'cred-review-isolation.4',
        Name: "committee members of the version's committee have Committee standing at the Committee stage only; a member of another committee has none",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const { Review } = world;
            AssertEqual(await audiencesOf(ctx, Review.CommitteeApplicationID, Review.CommitteeMemberA), 'Committee', 'committee-a at Committee');
            AssertEqual(await audiencesOf(ctx, Review.CommitteeApplicationID, Review.CommitteeMemberB), 'Committee', 'committee-b at Committee');
            AssertEqual(await audiencesOf(ctx, Review.InReviewApplicationID, Review.CommitteeMemberA), NOT_FOUND_REASON, 'committee-a on an application In Review');
            AssertEqual(await audiencesOf(ctx, Review.CommitteeApplicationID, Review.CommitteeMemberOrgB), NOT_FOUND_REASON, 'a member of CommitteeB only');
            Assert(await ReviewAccess.IsCommitteeMember(Review.CommitteeMemberA, world.CommitteeA.ID, ctx.Provider), 'committee-a sits on CommitteeA');
            Assert(!(await ReviewAccess.IsCommitteeMember(Review.CommitteeMemberA, world.CommitteeB.ID, ctx.Provider)), 'committee-a does not sit on CommitteeB');
            Assert(await ReviewAccess.IsCommitteeMember(Review.CommitteeMemberOrgB, world.CommitteeB.ID, ctx.Provider), 'committee-orgb sits on CommitteeB');
            Assert(!(await ReviewAccess.IsCommitteeMember(Review.CommitteeMemberA, null, ctx.Provider)), 'no committee: no membership');
            AssertEqual(await audiencesOf(ctx, Review.CommitteeApplicationID, Review.ReviewerA), NOT_FOUND_REASON, 'a reviewer holding no committee role');
        },
    },
    {
        Id: 'cred-review-isolation.5',
        Name: 'the active signatory has Signatory standing with its title at the Committee stage; a deactivated signatory has none',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const { Review } = world;
            const access = await ReviewAccess.Application(Review.CommitteeApplicationID, ctx.Provider, Review.SignatoryA);
            AssertEqual(standingOf(access, 'Signatory').Title, 'Executive Director', "the signatory's title");
            AssertEqual(access.Standings.length, 1, 'signatory-a holds no committee standing (not a member)');
            AssertEqual(await audiencesOf(ctx, Review.InReviewApplicationID, Review.SignatoryA), NOT_FOUND_REASON, 'signatory-a before the Committee stage');
            AssertEqual((await ReviewAccess.ActiveSignatory(Review.SignatoryA, world.OrgA.ID, ctx.Provider))?.Title ?? null, 'Executive Director', 'ActiveSignatory');
            AssertEqual(await ReviewAccess.ActiveSignatory(Review.SignatoryA, world.OrgB.ID, ctx.Provider), null, 'ActiveSignatory of another organization');
            await rolledBack(ctx, async (scope) => {
                const row = await loadAs<mjBizAppsCredentialingOrganizationSignatoryEntity>(
                    ctx,
                    CredentialingEntity.OrganizationSignatory,
                    Review.SignatoryAID,
                    SystemUser.Get('Deactivating a signatory in a rolled-back check'),
                );
                row.IsActive = false;
                await scope.Save(row);
                AssertEqual(await ReviewAccess.ActiveSignatory(Review.SignatoryA, world.OrgA.ID, ctx.Provider), null, 'a deactivated signatory is not active');
                AssertEqual(await audiencesOf(ctx, Review.CommitteeApplicationID, Review.SignatoryA), NOT_FOUND_REASON, 'a deactivated signatory');
            });
            AssertEqual(await audiencesOf(ctx, Review.CommitteeApplicationID, Review.SignatoryA), 'Signatory', 'the rolled-back deactivation left signatory-a active');
        },
    },
    {
        Id: 'cred-review-isolation.6',
        Name: "a direct save of each Task 1 applicant-data table by staff-a is refused with the operation-only sentence, and an existing row stays unchanged",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const applicantData = NEW_ENTITIES.filter((n) => APPLICANT_DATA_ENTITIES.has(n));
            AssertEqual(applicantData.length, APPLICANT_DATA_ENTITIES.size, 'every applicant-data table is a Task 1 table');
            for (const entityName of applicantData) {
                await expectDirectSaveRefused(await newRecord<BaseEntity>(ctx, entityName, world.StaffA), `new ${entityName}`);
            }
            const assignment = await loadAs<mjBizAppsCredentialingReviewAssignmentEntity>(ctx, CredentialingEntity.ReviewAssignment, world.Review.ReviewerAAssignmentID, world.StaffA);
            const beforeStatus = assignment.Status;
            assignment.Status = 'Withdrawn';
            await expectDirectSaveRefused(assignment, "an update of reviewer-a's assignment");
            AssertEqual(await assignment.Delete(), false, 'a direct delete of the assignment is refused');
            AssertEqual(assignment.LatestResult?.CompleteMessage ?? '', OPERATION_ONLY_REASON, 'the delete refusal');
            const system = await loadAs<mjBizAppsCredentialingReviewAssignmentEntity>(
                ctx,
                CredentialingEntity.ReviewAssignment,
                world.Review.ReviewerAAssignmentID,
                SystemUser.Get('The direct-save check'),
            );
            system.Status = 'Withdrawn';
            await expectDirectSaveRefused(system, 'the system user updating the assignment directly');
            const stored = await FindRows<{ Status: string }>(ctx, CredentialingEntity.ReviewAssignment, `ID = '${Quote(world.Review.ReviewerAAssignmentID)}'`, ['Status']);
            AssertEqual(stored[0]?.Status ?? '', beforeStatus, 'the assignment is unchanged');
        },
    },
    {
        Id: 'cred-review-isolation.7',
        Name: 'a direct save of each non-applicant Task 1 table by staff-a, the path of the generated mutations, is refused',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const others = NEW_ENTITIES.filter((n) => !APPLICANT_DATA_ENTITIES.has(n));
            AssertEqual(others.length, 10, 'non-applicant Task 1 tables');
            for (const entityName of others) {
                await expectDirectSaveRefused(await newRecord<BaseEntity>(ctx, entityName, world.StaffA), `new ${entityName}`);
            }
            const signatory = await loadAs<mjBizAppsCredentialingOrganizationSignatoryEntity>(ctx, CredentialingEntity.OrganizationSignatory, world.Review.SignatoryAID, world.StaffA);
            signatory.Title = 'Changed directly';
            await expectDirectSaveRefused(signatory, "an update of signatory-a's row");
            AssertEqual(await signatory.Delete(), false, 'a direct delete of the signatory is refused');
            AssertEqual(signatory.LatestResult?.CompleteMessage ?? '', OPERATION_ONLY_REASON, 'the delete refusal');
        },
    },
    {
        Id: 'cred-review-isolation.8',
        Name: "ReviewAccess's refusal for a real application without standing is byte-equal to its refusal for a random or malformed ID",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const reviewerB = world.Review.ReviewerB;
            const real = await errorShape(() => ReviewAccess.Application(world.Review.InReviewApplicationID, ctx.Provider, reviewerB));
            const random = await errorShape(() => ReviewAccess.Application(randomUUID(), ctx.Provider, reviewerB));
            const malformed = await errorShape(() => ReviewAccess.Application('not-a-uuid', ctx.Provider, reviewerB));
            const conflicted = await errorShape(() => ReviewAccess.Application(world.Review.InReviewApplicationID, ctx.Provider, world.Review.ReviewerConflicted));
            AssertEqual(real, random, 'a real application without standing vs a random ID');
            AssertEqual(malformed, random, 'a malformed ID vs a random ID');
            AssertEqual(conflicted, random, 'a conflicted assignment vs a random ID');
            const parsed: { ResultCode: string; Message: string } = JSON.parse(random);
            AssertEqual(parsed.ResultCode, OPERATION_REFUSED, 'the refusal code');
            AssertEqual(parsed.Message, NOT_FOUND_REASON, 'the refusal sentence');
        },
    },
    {
        Id: 'cred-review-isolation.9',
        Name: 'inside OperationWrite, append-only content, deletes, signed decisions, credential numbers and imported history are refused with their sentences',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const system = SystemUser.Get('The review guard check');
            await rolledBack(ctx, async (scope) => {
                const fixture = await writeFixture(ctx, scope, world);
                const reload = <T extends BaseEntity>(entityName: string): Promise<T> => loadAs<T>(ctx, entityName, fixtureID(fixture, entityName), system);

                const bodyChange = await reload<ObservationEntity>(CredentialingEntity.ReviewObservation);
                bodyChange.Body = 'Rewritten finding.';
                await expectScopeSaveRefused(scope, bodyChange, APPEND_ONLY_UPDATE_REASON, "changing an observation's Body");
                const resolve = await reload<ObservationEntity>(CredentialingEntity.ReviewObservation);
                resolve.Status = 'Resolved';
                resolve.ResolvedByUserID = world.StaffA.ID;
                resolve.ResolvedAt = new Date();
                await scope.Save(resolve);
                await expectScopeDeleteRefused(scope, await reload<ObservationEntity>(CredentialingEntity.ReviewObservation), APPEND_ONLY_DELETE_REASON, 'deleting an observation');

                await expectScopeDeleteRefused(scope, await reload<MessageEntity>(CredentialingEntity.ReviewMessage), APPEND_ONLY_DELETE_REASON, 'deleting a message');
                const rewritten = await reload<MessageEntity>(CredentialingEntity.ReviewMessage);
                rewritten.Body = 'Rewritten message.';
                await expectScopeSaveRefused(scope, rewritten, APPEND_ONLY_UPDATE_REASON, "changing a message's Body");

                const decision = await reload<DecisionEntity>(CredentialingEntity.Decision);
                decision.ApplicationID = world.Review.InReviewApplicationID;
                decision.Status = 'With Executive';
                await scope.Save(decision);
                const moved = await FindRows<{ ApplicationID: string }>(ctx, CredentialingEntity.Decision, `ID = '${Quote(decision.ID)}'`, ['ApplicationID'], system);
                Assert(UUIDsEqual(moved[0]?.ApplicationID ?? '', world.Review.CommitteeApplicationID), "a decision's application is restored (BR-9)");
                const withExecutive = await reload<DecisionEntity>(CredentialingEntity.Decision);
                withExecutive.LetterText = 'Edited while with the executive.';
                await expectScopeSaveRefused(scope, withExecutive, 'This decision is with the executive for signature. Return it to Draft to edit.', 'editing a decision with the executive');
                const signing = await reload<DecisionEntity>(CredentialingEntity.Decision);
                signing.Status = 'Signed';
                signing.SignedByUserID = world.Review.SignatoryA.ID;
                signing.SignedAt = new Date();
                signing.SignerName = 'Signatory A';
                signing.SignerTitle = 'Executive Director';
                await scope.Save(signing);
                const signed = await reload<DecisionEntity>(CredentialingEntity.Decision);
                signed.LetterText = 'Edited after signature.';
                await expectScopeSaveRefused(scope, signed, 'A signed decision cannot be edited.', 'editing a signed decision');
                const letter = await reload<DecisionEntity>(CredentialingEntity.Decision);
                letter.LetterHash = 'a'.repeat(64);
                await scope.Save(letter);
                const relettered = await reload<DecisionEntity>(CredentialingEntity.Decision);
                relettered.LetterHash = 'b'.repeat(64);
                await expectScopeSaveRefused(scope, relettered, 'A signed decision cannot be edited.', "replacing a signed decision's letter hash");
                await expectScopeDeleteRefused(scope, await reload<DecisionEntity>(CredentialingEntity.Decision), 'A signed decision cannot be edited.', 'deleting a signed decision');
                const recommendation = await reload<mjBizAppsCredentialingRecommendationEntity>(CredentialingEntity.Recommendation);
                recommendation.Body = 'Edited after signature.';
                await expectScopeSaveRefused(scope, recommendation, 'A signed decision cannot be edited.', "editing a signed decision's recommendation");

                const renumbered = await reload<CredentialEntity>(CredentialingEntity.Credential);
                renumbered.CredentialNumber = `${renumbered.CredentialNumber}-X`;
                await expectScopeSaveRefused(scope, renumbered, CREDENTIAL_NUMBER_FIXED_REASON, 'changing a credential number');
                const revoke = await reload<CredentialEntity>(CredentialingEntity.Credential);
                revoke.Status = 'Revoked';
                await scope.Save(revoke);
                const reinstated = await reload<CredentialEntity>(CredentialingEntity.Credential);
                reinstated.Status = 'Active';
                await expectScopeSaveRefused(scope, reinstated, 'A revoked credential cannot be changed.', 'reinstating a revoked credential');

                const imported = await newRecord<ObservationEntity>(ctx, CredentialingEntity.ReviewObservation, system);
                imported.ApplicationID = world.Review.InReviewApplicationID;
                imported.AuthorType = 'Human';
                imported.ObservationType = 'Comment';
                imported.Severity = 'Low';
                imported.Body = 'Imported commentary.';
                imported.Lane = 'Internal';
                imported.Status = 'Open';
                imported.IsImported = true;
                await scope.Save(imported);
                const importedUpdate = await loadAs<ObservationEntity>(ctx, CredentialingEntity.ReviewObservation, imported.ID, system);
                importedUpdate.Status = 'Resolved';
                await expectScopeSaveRefused(scope, importedUpdate, IMPORTED_RECORD_REASON, 'updating an imported observation');

                const historical = await newRecord<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, system);
                historical.SubjectID = world.Applicants.SubjectOne.ID;
                historical.ProgramVersionID = world.ReviewProgram.Version.ID;
                historical.Status = 'Decided';
                historical.IsHistorical = true;
                await scope.Save(historical);
                const historicalComment = await newRecord<ObservationEntity>(ctx, CredentialingEntity.ReviewObservation, system);
                historicalComment.ApplicationID = historical.ID;
                historicalComment.AuthorType = 'Human';
                historicalComment.ObservationType = 'Comment';
                historicalComment.Severity = 'Low';
                historicalComment.Body = 'Commentary on a historical application.';
                historicalComment.Lane = 'Internal';
                historicalComment.Status = 'Open';
                await scope.Save(historicalComment);
                const historicalUpdate = await loadAs<ObservationEntity>(ctx, CredentialingEntity.ReviewObservation, historicalComment.ID, system);
                historicalUpdate.Status = 'Resolved';
                await expectScopeSaveRefused(scope, historicalUpdate, IMPORTED_RECORD_REASON, 'updating an observation of a historical application');
                const historicalApp = await loadAs<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, historical.ID, system);
                historicalApp.Status = 'Closed';
                await expectScopeSaveRefused(scope, historicalApp, IMPORTED_RECORD_REASON, 'updating a historical application');
            });
        },
    },
    {
        Id: 'cred-review-isolation.10',
        Name: 'every operation an applicant, reviewer, committee member or signatory can call returns no identity of anyone else and, to the applicant, no ID of a review row',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const r = world.Review;
            const one = world.Applicants.SubjectOne;
            const inReview = { ApplicationID: r.InReviewApplicationID };
            const atCommittee = { ApplicationID: r.CommitteeApplicationID };
            const standards = await FindRows<{ ID: string; SectionID: string }>(
                ctx,
                CredentialingEntity.Standard,
                `ProgramVersionID IN (SELECT ProgramVersionID FROM [__mj_BizAppsCredentialing].[vwApplications] WHERE ID = '${Quote(r.InReviewApplicationID)}')`,
                ['ID', 'SectionID'],
            );
            const inScopeStandard = standards.find((st) => r.ReviewerASectionIDs.some((id) => UUIDsEqual(id, st.SectionID)));
            Assert(inScopeStandard != null, "a standard of reviewer-a's section");
            const response = await FindRows<{ ID: string; __mj_UpdatedAt: Date }>(ctx, CredentialingEntity.StandardResponse, `ApplicationID = '${Quote(one.ApplicationID)}'`, ['ID', '__mj_UpdatedAt']);
            const documents = await FindRows<{ ID: string }>(ctx, CredentialingEntity.EvidenceDocument, `SubjectID = '${Quote(one.ID)}' AND Status <> 'Superseded'`, ['ID']);
            const requirements = await FindRows<{ ID: string }>(ctx, CredentialingEntity.DocumentRequirement, `ProgramVersionID IN (SELECT ProgramVersionID FROM [__mj_BizAppsCredentialing].[vwApplications] WHERE ID = '${Quote(one.ApplicationID)}')`, ['ID']);
            Assert(response.length > 0 && documents.length > 0 && requirements.length > 0, "Sample Applicant One's Draft application has a response, a document and a requirement");

            type Call = () => Promise<{ Success: boolean; ErrorMessage?: string; Output?: object | null }>;
            /** An AI finding on the Committee application, written inside the rolled-back unit below (the world has none there). */
            let committeeFindingID = '';
            /** A staff interview of the visiting team reviewer-a is put on inside the same unit (the world has none). */
            let visitInterviewID = '';
            /** One driver per operation serving the audience, called as the audience's world persona on its own world records. */
            const drivers: Record<Exclude<OperationAudience, 'Admin' | 'Staff'>, { User: UserInfo; Calls: Partial<Record<CredentialingOperationKey, Call>> }> = {
                Applicant: {
                    User: world.ApplicantA,
                    Calls: {
                        [CredentialingOperation.GetMySubjects]: () => new GetMySubjectsOperation().Execute({}, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.GetApplicationWorkspace]: () => new GetApplicationWorkspaceOperation().Execute(inReview, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.SaveResponse]: () => new SaveResponseOperation().Execute({ ResponseID: response[0].ID, ResponseText: 'Scan answer.', SelfAssessment: 'Met', ExpectedUpdatedAt: new Date(response[0].__mj_UpdatedAt).toISOString() }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.ConfirmResponse]: () => new ConfirmResponseOperation().Execute({ ResponseID: response[0].ID, ExpectedUpdatedAt: new Date(0).toISOString() }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.WithdrawApplication]: () => new WithdrawApplicationOperation().Execute({ ApplicationID: r.InReviewApplicationID, Reason: 'Scan withdrawal.' }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.AttestInLieu]: () => new AttestInLieuOperation().Execute({ SubjectID: one.ID, DocumentRequirementID: requirements[0].ID, Statement: 'Scan attestation.' }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.ConfirmDocumentCurrent]: () => new ConfirmDocumentCurrentOperation().Execute({ EvidenceDocumentID: documents[0].ID }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.GetDocumentLibrary]: () => new GetDocumentLibraryOperation().Execute({ SubjectID: one.ID }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.RequeueReading]: () => new RequeueReadingOperation().Execute({ EvidenceDocumentID: documents[0].ID }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.RefreshPrefills]: () => new RefreshPrefillsOperation().Execute({ ApplicationID: one.ApplicationID }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.GetSubmissionGate]: () => new GetSubmissionGateOperation().Execute(inReview, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.SubmitApplication]: () => new SubmitApplicationOperation().Execute({ ApplicationID: r.InReviewApplicationID, Attestation: null }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.GetConversation]: () => new GetConversationOperation().Execute({ ...inReview, StandardID: null }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.PostMessage]: () => new PostMessageOperation().Execute({ ...inReview, StandardID: null, Lane: 'With Applicant', Channel: 'Staff', Body: 'Scan question.' }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.GetMyCredentials]: () => new GetMyCredentialsOperation().Execute({ SubjectID: one.ID }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.GetTeamSpaces]: () => new GetTeamSpacesOperation().Execute(inReview, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.GetTeamReport]: () => new GetTeamReportOperation().Execute(inReview, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.SubmitReportResponse]: () => new SubmitReportResponseOperation().Execute({ ApplicationID: r.InReviewApplicationID, Body: 'Scan response.', DocumentIDs: [] }, as(ctx, world.ApplicantA)),
                        [CredentialingOperation.StartAssessment]: () => new StartAssessmentOperation().Execute({ ...inReview, StandardID: inScopeStandard.ID, Continue: false }, as(ctx, world.ApplicantA)),
                    },
                },
                Reviewer: {
                    User: r.ReviewerA,
                    Calls: {
                        [CredentialingOperation.GetMyAssignments]: () => new GetMyAssignmentsOperation().Execute({}, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.AttestNoConflict]: () => new AttestNoConflictOperation().Execute({ ReviewAssignmentID: r.ReviewerAAssignmentID }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.CompleteAssignment]: () => new CompleteAssignmentOperation().Execute({ ReviewAssignmentID: r.ReviewerAAssignmentID }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.GetReviewWorkspace]: () => new GetReviewWorkspaceOperation().Execute({ ...inReview, SectionID: r.ReviewerASectionIDs[0] }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.PostObservation]: () => new PostObservationOperation().Execute({ ...inReview, StandardID: inScopeStandard.ID, Body: 'Scan observation.' }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.ResolveObservation]: () => new ResolveObservationOperation().Execute({ ObservationID: r.ReviewFindingID }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.ReactToObservation]: () => new ReactToObservationOperation().Execute({ ObservationID: r.ReviewFindingID, Reaction: 'Agree' }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.GetComparableAnswers]: () => new GetComparableAnswersOperation().Execute({ ...inReview, StandardID: inScopeStandard.ID }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.RequestReviewRun]: () => new RequestReviewRunOperation().Execute({ ...inReview, SectionID: r.ReviewerASectionIDs[0] }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.GetProvenance]: () => new GetProvenanceOperation().Execute({ ObservationID: r.ReviewFindingID }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.GetConversation]: () => new GetConversationOperation().Execute({ ...inReview, StandardID: null }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.PostMessage]: () => new PostMessageOperation().Execute({ ...inReview, StandardID: null, Lane: 'Internal', Channel: 'Reviewers', Body: 'Scan note.' }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.GetTeamSpaces]: () => new GetTeamSpacesOperation().Execute(inReview, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.GetTeamReport]: () => new GetTeamReportOperation().Execute(inReview, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.SaveTeamReport]: () => new SaveTeamReportOperation().Execute({ ApplicationID: r.InReviewApplicationID, ReviewTeamID: randomUUID().toUpperCase(), Body: 'Scan draft.', ObservationIDs: [] }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.SubmitTeamReport]: () => new SubmitTeamReportOperation().Execute({ TeamReportID: randomUUID().toUpperCase() }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.SubmitOralBoardScore]: () => new SubmitOralBoardScoreOperation().Execute({ ...inReview, StandardID: inScopeStandard.ID, Answers: [{ CriterionID: randomUUID().toUpperCase(), ScaleLevelID: randomUUID().toUpperCase(), RawValue: null, Rationale: null }] }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.CloseOralBoard]: () => new CloseOralBoardOperation().Execute({ ...inReview, StandardID: inScopeStandard.ID }, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.GetVisitInterviews]: () => new GetVisitInterviewsOperation().Execute(inReview, as(ctx, r.ReviewerA)),
                        [CredentialingOperation.MarkVisitInterviewRead]: () => new MarkVisitInterviewReadOperation().Execute({ SiteVisitInterviewID: visitInterviewID, AnswersReference: 'scan-reference' }, as(ctx, r.ReviewerA)),
                    },
                },
                Committee: {
                    User: r.CommitteeMemberA,
                    Calls: {
                        [CredentialingOperation.GetReviewWorkspace]: () => new GetReviewWorkspaceOperation().Execute({ ...atCommittee, SectionID: null }, as(ctx, r.CommitteeMemberA)),
                        [CredentialingOperation.GetComparableAnswers]: () => new GetComparableAnswersOperation().Execute({ ...atCommittee, StandardID: inScopeStandard.ID }, as(ctx, r.CommitteeMemberA)),
                        [CredentialingOperation.GetProvenance]: () => new GetProvenanceOperation().Execute({ ObservationID: committeeFindingID }, as(ctx, r.CommitteeMemberA)),
                        [CredentialingOperation.GetConversation]: () => new GetConversationOperation().Execute({ ...atCommittee, StandardID: null }, as(ctx, r.CommitteeMemberA)),
                        [CredentialingOperation.PostMessage]: () => new PostMessageOperation().Execute({ ...atCommittee, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Scan committee note.' }, as(ctx, r.CommitteeMemberA)),
                        [CredentialingOperation.GetDocket]: () => new GetDocketOperation().Execute({}, as(ctx, r.CommitteeMemberA)),
                        [CredentialingOperation.GetDocketSummary]: () => new GetDocketSummaryOperation().Execute(atCommittee, as(ctx, r.CommitteeMemberA)),
                        [CredentialingOperation.RaiseObjection]: () => new RaiseObjectionOperation().Execute({ ...atCommittee, Note: 'Scan objection.' }, as(ctx, r.CommitteeMemberA)),
                        [CredentialingOperation.GetRecordHistory]: () => new GetRecordHistoryOperation().Execute({ Entity: 'Application', RecordID: r.CommitteeApplicationID }, as(ctx, r.CommitteeMemberA)),
                    },
                },
                Signatory: {
                    User: r.SignatoryA,
                    Calls: {
                        [CredentialingOperation.GetReviewWorkspace]: () => new GetReviewWorkspaceOperation().Execute({ ...atCommittee, SectionID: null }, as(ctx, r.SignatoryA)),
                        [CredentialingOperation.GetComparableAnswers]: () => new GetComparableAnswersOperation().Execute({ ...atCommittee, StandardID: inScopeStandard.ID }, as(ctx, r.SignatoryA)),
                        [CredentialingOperation.GetProvenance]: () => new GetProvenanceOperation().Execute({ ObservationID: committeeFindingID }, as(ctx, r.SignatoryA)),
                        [CredentialingOperation.GetConversation]: () => new GetConversationOperation().Execute({ ...atCommittee, StandardID: null }, as(ctx, r.SignatoryA)),
                        [CredentialingOperation.GetDocket]: () => new GetDocketOperation().Execute({}, as(ctx, r.SignatoryA)),
                        [CredentialingOperation.GetDocketSummary]: () => new GetDocketSummaryOperation().Execute({ ApplicationID: r.IssuanceApplicationID }, as(ctx, r.SignatoryA)),
                        [CredentialingOperation.SignDecision]: () => new SignDecisionOperation().Execute({ DecisionID: r.IssuanceDecisionID }, as(ctx, r.SignatoryA)),
                        [CredentialingOperation.ReturnToStaff]: () => new ReturnToStaffOperation().Execute({ DecisionID: r.IssuanceDecisionID, Note: 'Scan return.' }, as(ctx, r.SignatoryA)),
                        [CredentialingOperation.GetRecordHistory]: () => new GetRecordHistoryOperation().Execute({ Entity: 'Decision', RecordID: r.IssuanceDecisionID }, as(ctx, r.SignatoryA)),
                    },
                },
            };

            // Enumerated from CredentialingOperation through the anonymity table: an operation serving an external audience with no driver fails here.
            const audiences = Object.keys(drivers) as (keyof typeof drivers)[];
            const missing = audiences.flatMap((audience) => OperationsServing(audience).filter((key) => drivers[audience].Calls[key] == null).map((key) => `${audience}: ${key}`));
            AssertEqual(missing.length, 0, `every operation serving an external audience has a scan driver (missing: ${missing.join(', ')})`);

            const users = new Map<string, UserInfo>([world.StaffA, r.ReviewerA, r.ReviewerConflicted, r.CommitteeMemberA, r.CommitteeMemberB, r.SignatoryA].map((u) => [u.ID.toLowerCase(), u]));
            const identity = (u: UserInfo): Identity => ({ ID: u.ID, Email: u.Email, Name: u.Name, FirstName: u.FirstName, LastName: u.LastName });
            const others = (self: UserInfo, alsoAllowed: readonly UserInfo[] = []): Identity[] =>
                [...users.values()].filter((u) => !UUIDsEqual(u.ID, self.ID) && !alsoAllowed.some((a) => UUIDsEqual(a.ID, u.ID))).map(identity);
            const reviewRowIDs = async (applicationID: string): Promise<string[]> => {
                const app = `ApplicationID = '${Quote(applicationID)}'`;
                const [observations, runs, assignments] = await Promise.all([
                    FindRows<{ ID: string }>(ctx, CredentialingEntity.ReviewObservation, app, ['ID']),
                    FindRows<{ ID: string }>(ctx, CredentialingEntity.ReviewRun, app, ['ID']),
                    FindRows<{ ID: string }>(ctx, CredentialingEntity.ReviewAssignment, app, ['ID']),
                ]);
                return [...observations, ...runs, ...assignments].map((row) => row.ID);
            };
            // reviewer-conflicted is a contact of Sample Applicant One: a fellow contact, not a reviewer, to that applicant.
            const needles: Record<keyof typeof drivers, string[]> = {
                Applicant: [...IdentityNeedles(...others(world.ApplicantA, [r.ReviewerConflicted])), ...(await reviewRowIDs(r.InReviewApplicationID))],
                Reviewer: IdentityNeedles(...others(r.ReviewerA)),
                Committee: IdentityNeedles(...others(r.CommitteeMemberA)),
                Signatory: IdentityNeedles(...others(r.SignatoryA)),
            };

            const leaks: string[] = [];
            const refusedReads: string[] = [];
            let scanned = 0;
            await rolledBack(ctx, async (scope) => {
                const finding = await newRecord<ObservationEntity>(ctx, CredentialingEntity.ReviewObservation, SystemUser.Get('Writing a scan fixture finding'));
                finding.ApplicationID = r.CommitteeApplicationID;
                finding.StandardID = inScopeStandard.ID;
                finding.AuthorType = 'Agent';
                finding.AgentName = 'Standards Reviewer';
                finding.ObservationType = 'Finding';
                finding.Severity = 'Medium';
                finding.Body = 'Scan fixture finding.';
                finding.Lane = 'Internal';
                finding.Status = 'Open';
                await scope.Save(finding);
                committeeFindingID = finding.ID;

                const system = SystemUser.Get('Writing a scan fixture visiting team');
                const team = await newRecord<mjBizAppsCredentialingReviewTeamEntity>(ctx, CredentialingEntity.ReviewTeam, system);
                team.ApplicationID = r.InReviewApplicationID;
                team.Kind = 'Site Visit';
                team.Name = 'Scan fixture visiting team';
                await scope.Save(team);
                const assignment = await loadAs<mjBizAppsCredentialingReviewAssignmentEntity>(ctx, CredentialingEntity.ReviewAssignment, r.ReviewerAAssignmentID, system);
                assignment.ReviewTeamID = team.ID;
                await scope.Save(assignment);
                const interview = await newRecord<mjBizAppsCredentialingSiteVisitInterviewEntity>(ctx, CredentialingEntity.SiteVisitInterview, system);
                interview.ApplicationID = r.InReviewApplicationID;
                interview.ReviewTeamID = team.ID;
                interview.StandardID = inScopeStandard.ID;
                interview.PersonName = 'Scan Fixture Person';
                interview.PersonEmail = 'scan-fixture-person@example.test';
                interview.DueAt = new Date('2028-01-01T00:00:00Z');
                await scope.Save(interview);
                visitInterviewID = interview.ID;

                for (const audience of audiences) {
                    for (const [key, call] of Object.entries(drivers[audience].Calls)) {
                        const result = await call();
                        scanned += 1;
                        // A read refused would make its scan prove nothing: every read driver is on the persona's own records.
                        if (key.startsWith('Credentialing.Get') && !result.Success) {
                            refusedReads.push(`${audience} ${key}: ${result.ErrorMessage ?? ''}`);
                        }
                        const output = result.Success ? (result.Output ?? null) : (result.ErrorMessage ?? '');
                        const found = LeaksIn(output, needles[audience]);
                        if (found.length > 0) {
                            leaks.push(`${audience} ${key}: ${found.slice(0, 3).join(' | ')}`);
                        }
                    }
                }
            });
            AssertEqual(refusedReads.length, 0, `every read driver reads the persona's own records: ${refusedReads.join('; ')}`);
            AssertEqual(leaks.length, 0, `no output reaching an external audience carries another person's identity or a review row's ID (${scanned} outputs): ${leaks.join('; ')}`);
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
