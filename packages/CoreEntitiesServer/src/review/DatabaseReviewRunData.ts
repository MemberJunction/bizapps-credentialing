import { CompositeKey, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity, FollowUpRules, STANDARDS_REVIEWER_AGENT, type ApplicationKind } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingReviewRunEntity,
    mjBizAppsCredentialingReviewRunStandardEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { Notifications } from '../notify/Notifications.js';
import { ApplicationScopeSupport } from '../operations/ApplicationScopeSupport.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { QuoteSql, RunSimpleViews } from '../operations/WorkspaceSupport.js';
import { CredentialingServices, type EquivalenceJudge, type ReplyPacket, type ReviewerAnswer } from '../services/CredentialingServices.js';
import { Verifier, type VerifierEvaluation } from '../bindings/Verifier.js';
import { ContextPacketBuilder, type ContextPacket } from './ContextPacket.js';
import { ObservationWriter, type DiscrepancyDraft } from './ObservationWriter.js';
import { MESSAGE_BODY_LIMIT, MessageWriter } from '../conversation/MessageWriter.js';
import { ReplyPacketBuilder } from '../conversation/ReplyPacket.js';
import { REVIEW_RUN_QUEUE_SWITCH, SwitchMarkers } from '../queue/SwitchMarker.js';
import { PublishReviewRuns } from './ReviewRunMessages.js';
import { CREDENTIALING_TOPICS } from '../queue/CredentialingWorkQueue.js';
import { LiveWork } from '../queue/LiveWork.js';
import type {
    NewReviewRun,
    DrainCandidate,
    ReviewRunData,
    ReviewRunPatch,
    ReviewRunRecord,
    RunApplicationState,
    RunCandidate,
    RunCheckpoint,
    RunLockScope,
    RunRequeueQuery,
    RunStandard,
} from './ReviewRunData.js';

type ReviewRunEntity = mjBizAppsCredentialingReviewRunEntity;
type ReviewRunStandardEntity = mjBizAppsCredentialingReviewRunStandardEntity;

const PURPOSE = 'Running the AI review queue';

/** The run columns every read of runs selects. */
const RUN_FIELDS = [
    'ID',
    'ApplicationID',
    'SubjectID',
    'Kind',
    'SectionID',
    'TriggerObservationID',
    'TriggerMessageID',
    'IsSubmissionRun',
    'EvaluationRunID',
    'RequestedByUserID',
    'Status',
    'ClaimID',
    'ClaimedAt',
    'Attempts',
    'StandardsRead',
    'RowsWritten',
    'RowsRefused',
    'Note',
    'Summary',
    'StartedAt',
    'FinishedAt',
    '__mj_CreatedAt',
];

/** A run as a simple view returns it. */
interface RunRow extends Omit<ReviewRunRecord, 'CreatedAt' | 'IsSubmissionRun' | 'ClaimedAt' | 'StartedAt' | 'FinishedAt'> {
    IsSubmissionRun: boolean | number;
    ClaimedAt: Date | string | null;
    StartedAt: Date | string | null;
    FinishedAt: Date | string | null;
    __mj_CreatedAt: Date | string;
}

function toDate(value: Date | string | null): Date | null {
    if (value == null) return null;
    return value instanceof Date ? value : new Date(value);
}

function toRecord(row: RunRow): ReviewRunRecord {
    return {
        ID: row.ID,
        ApplicationID: row.ApplicationID,
        SubjectID: row.SubjectID,
        Kind: row.Kind,
        SectionID: row.SectionID ?? null,
        TriggerObservationID: row.TriggerObservationID ?? null,
        TriggerMessageID: row.TriggerMessageID ?? null,
        IsSubmissionRun: row.IsSubmissionRun === true || row.IsSubmissionRun === 1,
        EvaluationRunID: row.EvaluationRunID ?? null,
        RequestedByUserID: row.RequestedByUserID ?? null,
        Status: row.Status,
        ClaimID: row.ClaimID ?? null,
        ClaimedAt: toDate(row.ClaimedAt),
        Attempts: row.Attempts,
        StandardsRead: row.StandardsRead,
        RowsWritten: row.RowsWritten,
        RowsRefused: row.RowsRefused,
        Note: row.Note ?? null,
        Summary: row.Summary ?? null,
        StartedAt: toDate(row.StartedAt),
        FinishedAt: toDate(row.FinishedAt),
        CreatedAt: toDate(row.__mj_CreatedAt) ?? new Date(0),
    };
}

function fromEntity(entity: ReviewRunEntity): ReviewRunRecord {
    return {
        ID: entity.ID,
        ApplicationID: entity.ApplicationID,
        SubjectID: entity.SubjectID,
        Kind: entity.Kind,
        SectionID: entity.SectionID,
        TriggerObservationID: entity.TriggerObservationID,
        TriggerMessageID: entity.TriggerMessageID,
        IsSubmissionRun: entity.IsSubmissionRun,
        EvaluationRunID: entity.EvaluationRunID,
        RequestedByUserID: entity.RequestedByUserID,
        Status: entity.Status,
        ClaimID: entity.ClaimID,
        ClaimedAt: entity.ClaimedAt,
        Attempts: entity.Attempts,
        StandardsRead: entity.StandardsRead,
        RowsWritten: entity.RowsWritten,
        RowsRefused: entity.RowsRefused,
        Note: entity.Note,
        Summary: entity.Summary,
        StartedAt: entity.StartedAt,
        FinishedAt: entity.FinishedAt,
        CreatedAt: entity.__mj_CreatedAt,
    };
}

/** A comma-separated list of quoted UUIDs; throws on anything that is not a UUID. */
function uuidList(ids: readonly string[]): string {
    for (const id of ids) {
        if (!IsValidUUID(id)) throw new Error(`Not a UUID: ${id}`);
    }
    return ids.map((id) => `'${id}'`).join(', ');
}

function applicationClause(applicationIDs: readonly string[] | null): string {
    return applicationIDs == null ? '' : applicationIDs.length === 0 ? ' AND 1 = 0' : ` AND ApplicationID IN (${uuidList(applicationIDs)})`;
}

/** Drain-only: the runs created before `DrainCutoff` (a server-made ISO time), or every run. */
function createdBeforeClause(createdBefore: Date | null): string {
    return createdBefore == null ? '' : ` AND __mj_CreatedAt < '${createdBefore.toISOString()}'`;
}

async function readRows<T extends object>(provider: IMetadataProvider, user: UserInfo, params: RunViewParams): Promise<T[]> {
    const result = await RunView.FromMetadataProvider(provider).RunView<T>({ ...params, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true }, user);
    if (!result.Success) {
        throw new Error(`Reading ${params.EntityName} failed: ${result.ErrorMessage ?? 'unknown error'}`);
    }
    return result.Results;
}

/**
 * The {@link RunLockScope} of one transaction on `provider` that already holds the subject's and the
 * application's locks. Every write is an entity save through the operation's `scope`, as the system
 * user, after a re-read inside the locks. Used by the queue (each unit of work on its own isolated
 * provider) and by `ReviewRunQueue.Enqueue` inside an operation's transaction.
 */
export class LockedRunScope implements RunLockScope {
    private readonly loaded = new Map<string, ReviewRunEntity>();

    public constructor(
        private readonly applicationID: string,
        private readonly scope: OperationWriteScope,
        private readonly provider: IMetadataProvider,
        private readonly system: UserInfo,
    ) {}

    /** Takes the subject's lock, then the application's, and returns the scope; the subject is read first, outside the locks (it never changes). */
    public static async Open(applicationID: string, scope: OperationWriteScope, provider: IMetadataProvider, system: UserInfo): Promise<LockedRunScope> {
        const [application] = await readRows<{ SubjectID: string }>(provider, system, { EntityName: CredentialingEntity.Application, ExtraFilter: `ID = '${QuoteSql(applicationID)}'`, Fields: ['SubjectID'] });
        if (application != null) {
            await AuthoringLock.ForSubject(application.SubjectID, provider, system);
        }
        await AuthoringLock.ForApplication(applicationID, provider, system);
        return new LockedRunScope(applicationID, scope, provider, system);
    }

    public async Application(): Promise<RunApplicationState | null> {
        const [row] = await readRows<Omit<RunApplicationState, 'IsHistorical'> & { IsHistorical: boolean | number }>(this.provider, this.system, {
            EntityName: CredentialingEntity.Application,
            ExtraFilter: `ID = '${QuoteSql(this.applicationID)}'`,
            Fields: ['ID', 'SubjectID', 'Status', 'IsHistorical'],
        });
        return row == null ? null : { ID: row.ID, SubjectID: row.SubjectID, Status: row.Status, IsHistorical: row.IsHistorical === true || row.IsHistorical === 1 };
    }

    public async Runs(): Promise<ReviewRunRecord[]> {
        const result = await RunView.FromMetadataProvider(this.provider).RunView<ReviewRunEntity>(
            { EntityName: CredentialingEntity.ReviewRun, ExtraFilter: `ApplicationID = '${QuoteSql(this.applicationID)}'`, OrderBy: '__mj_CreatedAt ASC', ResultType: 'entity_object', IgnoreMaxRows: true },
            this.system,
        );
        if (!result.Success) {
            throw new Error(`Reading the review runs failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        this.loaded.clear();
        return result.Results.map((entity) => {
            this.loaded.set(entity.ID.toLowerCase(), entity);
            return fromEntity(entity);
        });
    }

    public async SaveRun(runID: string, patch: ReviewRunPatch): Promise<void> {
        const entity = await this.entity(runID);
        if (patch.Status !== undefined) entity.Status = patch.Status;
        if (patch.ClaimID !== undefined) entity.ClaimID = patch.ClaimID;
        if (patch.ClaimedAt !== undefined) entity.ClaimedAt = patch.ClaimedAt;
        if (patch.Attempts !== undefined) entity.Attempts = patch.Attempts;
        if (patch.StandardsRead !== undefined) entity.StandardsRead = patch.StandardsRead;
        if (patch.RowsWritten !== undefined) entity.RowsWritten = patch.RowsWritten;
        if (patch.RowsRefused !== undefined) entity.RowsRefused = patch.RowsRefused;
        if (patch.Note !== undefined) entity.Note = patch.Note;
        if (patch.Summary !== undefined) entity.Summary = patch.Summary;
        if (patch.StartedAt !== undefined) entity.StartedAt = patch.StartedAt;
        if (patch.FinishedAt !== undefined) entity.FinishedAt = patch.FinishedAt;
        if (patch.IsSubmissionRun !== undefined) entity.IsSubmissionRun = patch.IsSubmissionRun;
        await this.scope.Save(entity);
    }

    public async InsertRun(run: NewReviewRun): Promise<string> {
        const entity = await OperationSupport.NewRecord<ReviewRunEntity>(this.provider, CredentialingEntity.ReviewRun, this.system);
        entity.ApplicationID = run.ApplicationID;
        entity.Kind = run.Kind;
        entity.SectionID = run.SectionID;
        entity.RequestedByUserID = run.RequestedByUserID;
        entity.TriggerObservationID = run.TriggerObservationID;
        entity.TriggerMessageID = run.TriggerMessageID;
        entity.EvaluationRunID = run.EvaluationRunID;
        entity.IsSubmissionRun = run.IsSubmissionRun;
        entity.Status = 'Pending';
        entity.Attempts = 0;
        entity.StandardsRead = 0;
        entity.RowsWritten = 0;
        entity.RowsRefused = 0;
        await this.scope.Save(entity);
        this.loaded.set(entity.ID.toLowerCase(), entity);
        // The run's message, in this transaction: the run and its message commit (or roll back) together.
        await PublishReviewRuns(this.scope.Provider, this.system, [{ ReviewRunID: entity.ID, ApplicationID: entity.ApplicationID }], true);
        return entity.ID;
    }

    public async Wake(runs: readonly ReviewRunRecord[]): Promise<void> {
        await PublishReviewRuns(this.scope.Provider, this.system, runs.map((r) => ({ ReviewRunID: r.ID, ApplicationID: r.ApplicationID })), false);
    }

    public async WriteStandard(run: ReviewRunRecord, standard: RunStandard, answer: ReviewerAnswer): Promise<{ Written: number; Refused: number }> {
        return ObservationWriter.WriteAgentRows(run, standard.StandardID, answer, standard.Mode, this.scope);
    }

    public async CommitVerify(
        run: ReviewRunRecord,
        updates: ReadonlyArray<{ StandardID: string; Drafts: readonly DiscrepancyDraft[] }>,
    ): Promise<void> {
        await Verifier.WriteUpdates(
            {
                ID: run.ID,
                ApplicationID: run.ApplicationID,
                SubjectID: run.SubjectID,
                SectionID: run.SectionID,
                EvaluationRunID: run.EvaluationRunID,
            },
            updates,
            this.scope,
        );
    }

    public async InsertCheckpoint(run: ReviewRunRecord, standardID: string, outcome: RunCheckpoint['Outcome']): Promise<void> {
        const checkpoint = await OperationSupport.NewRecord<ReviewRunStandardEntity>(this.provider, CredentialingEntity.ReviewRunStandard, this.system);
        checkpoint.ReviewRunID = run.ID;
        checkpoint.StandardID = standardID;
        checkpoint.Outcome = outcome;
        this.scope.CacheParentSubject(CredentialingEntity.ReviewRun, run.ID, run.SubjectID);
        await this.scope.Save(checkpoint);
    }

    public Checkpoints(runID: string): Promise<RunCheckpoint[]> {
        return DatabaseReviewRunData.checkpointsOn(this.provider, this.system, runID);
    }

    public async CountRows(runID: string): Promise<number> {
        const rows = await readRows<{ ID: string }>(this.provider, this.system, { EntityName: CredentialingEntity.ReviewObservation, ExtraFilter: `ReviewRunID = '${QuoteSql(runID)}'`, Fields: ['ID'] });
        return rows.length;
    }

    public async Notify(run: ReviewRunRecord, kind: 'Agent run completed' | 'Agent run failed', note: string | null): Promise<void> {
        if (run.Kind === 'Replay') {
            // An evaluation's runs notify no one: the evaluation reports on the Trust screen only.
            return;
        }
        if (run.Kind === 'Reply') {
            // A reply that answered raises its message's own notifications (WriteReply); one that could
            // not answer tells only the person who asked, in words for their audience.
            if (kind === 'Agent run failed' && run.RequestedByUserID != null) {
                const [trigger] =
                    run.TriggerMessageID != null
                        ? await readRows<{ AuthorType: string }>(this.provider, this.system, {
                              EntityName: CredentialingEntity.ReviewMessage,
                              ExtraFilter: `ID = '${QuoteSql(run.TriggerMessageID)}'`,
                              Fields: ['AuthorType'],
                          })
                        : [];
                const [assignment] = await readRows<{ ID: string }>(this.provider, this.system, {
                    EntityName: CredentialingEntity.ReviewAssignment,
                    ExtraFilter: `ApplicationID = '${QuoteSql(run.ApplicationID)}' AND ReviewerUserID = '${QuoteSql(run.RequestedByUserID)}'`,
                    Fields: ['ID'],
                });
                const audience = trigger?.AuthorType === 'Applicant' ? 'Applicant' : trigger?.AuthorType === 'Committee' ? 'Committee' : assignment != null ? 'Reviewer' : 'Staff';
                await Notifications.Queue(this.scope, {
                    Kind: 'Agent reply failed',
                    ApplicationID: run.ApplicationID,
                    ActorUserID: this.system.ID,
                    ReviewRunID: run.ID,
                    RequesterUserID: run.RequestedByUserID,
                    RequesterAudience: audience,
                });
            }
            return;
        }
        await Notifications.Queue(this.scope, {
            Kind: kind,
            ApplicationID: run.ApplicationID,
            ActorUserID: this.system.ID,
            ReviewRunID: run.ID,
            Note: note,
        });
    }

    public async WriteReply(run: ReviewRunRecord, text: string, promptRunID: string | null): Promise<boolean> {
        if (run.TriggerObservationID != null) {
            return ObservationWriter.WriteAgentReply(run, run.TriggerObservationID, STANDARDS_REVIEWER_AGENT, text.slice(0, MESSAGE_BODY_LIMIT), promptRunID, this.scope);
        }
        if (run.TriggerMessageID == null) {
            return false;
        }
        const [trigger] = await readRows<{ ID: string; ApplicationID: string; SubjectID: string; StandardID: string | null; Lane: 'Internal' | 'With Applicant' }>(this.provider, this.system, {
            EntityName: CredentialingEntity.ReviewMessage,
            ExtraFilter: `ID = '${QuoteSql(run.TriggerMessageID)}' AND ApplicationID = '${QuoteSql(run.ApplicationID)}'`,
            Fields: ['ID', 'ApplicationID', 'SubjectID', 'StandardID', 'Lane'],
        });
        if (trigger == null) {
            return false;
        }
        const reply = await MessageWriter.WriteMessage(
            this.scope,
            {
                ApplicationID: trigger.ApplicationID,
                SubjectID: trigger.SubjectID,
                StandardID: trigger.StandardID,
                AuthorType: 'Agent',
                AuthorUserID: null,
                Lane: trigger.Lane,
                Channel: 'Everyone',
                IsForCommittee: false,
                Body: text.slice(0, MESSAGE_BODY_LIMIT),
                ReleaseState: 'Not Required',
                ReviewRunID: run.ID,
                AIPromptRunID: promptRunID,
            },
            this.system,
            this.provider,
        );
        if (trigger.Lane === 'With Applicant') {
            await Notifications.Queue(this.scope, {
                Kind: 'Message for applicant',
                ApplicationID: trigger.ApplicationID,
                ActorUserID: this.system.ID,
                MessageID: reply.ID,
                StandardID: reply.StandardID,
                AuthorRole: 'Assistant',
            });
        }
        return true;
    }

    private async entity(runID: string): Promise<ReviewRunEntity> {
        const known = this.loaded.get(runID.toLowerCase());
        if (known != null) {
            return known;
        }
        const entity = await this.provider.GetEntityObject<ReviewRunEntity>(CredentialingEntity.ReviewRun, this.system);
        if (!(await entity.InnerLoad(CompositeKey.FromID(runID)))) {
            throw new Error(`Review run ${runID} was not found.`);
        }
        this.loaded.set(runID.toLowerCase(), entity);
        return entity;
    }
}

/**
 * The server's {@link ReviewRunData}. Background work has no caller, so every read and write is made as
 * the system user (listed in `docs/isolation-read-paths.md`); every unit of work runs on its own
 * isolated provider (`CredentialingServices.InBackground`), and every write is an entity save inside
 * `OperationWrite` under the subject's and the application's locks after a re-read — no raw DML.
 */
export class DatabaseReviewRunData implements ReviewRunData {
    public FindCandidates(staleBefore: Date, applicationIDs: readonly string[] | null, createdBefore: Date | null): Promise<DrainCandidate[]> {
        const filter =
            `(Status = 'Pending' OR (Status = 'Running' AND (ClaimedAt IS NULL OR ClaimedAt < '${staleBefore.toISOString()}')))` +
            applicationClause(applicationIDs) +
            createdBeforeClause(createdBefore);
        return DatabaseReviewRunData.candidates(filter);
    }

    public FindRequeueable(query: RunRequeueQuery, applicationIDs: readonly string[] | null): Promise<DrainCandidate[]> {
        return DatabaseReviewRunData.candidates(RunRequeueFilter(query) + applicationClause(applicationIDs) + createdBeforeClause(query.CreatedBefore));
    }

    public LiveMessages(runIDs: readonly string[]): Promise<Set<string>> {
        return CredentialingServices.InBackground((provider) => LiveWork.Messages(CREDENTIALING_TOPICS.ReviewRuns, 'ReviewRunID', runIDs, provider, SystemUser.Get(PURPOSE)));
    }

    public SwitchedAt(): Promise<Date | null> {
        return SwitchMarkers.Read(REVIEW_RUN_QUEUE_SWITCH);
    }

    public UnderApplicationLock<T>(applicationID: string, work: (scope: RunLockScope) => Promise<T>): Promise<T> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => work(await LockedRunScope.Open(applicationID, scope, provider, SystemUser.Get(PURPOSE)))),
        );
    }

    public ReadRun(runID: string): Promise<ReviewRunRecord | null> {
        return CredentialingServices.InBackground(async (provider) => {
            const [row] = await readRows<RunRow>(provider, SystemUser.Get(PURPOSE), { EntityName: CredentialingEntity.ReviewRun, ExtraFilter: `ID = '${QuoteSql(runID)}'`, Fields: RUN_FIELDS });
            return row == null ? null : toRecord(row);
        });
    }

    public Standards(run: ReviewRunRecord): Promise<RunStandard[]> {
        return CredentialingServices.InBackground(async (provider) => {
            const system = SystemUser.Get(PURPOSE);
            const app = `'${QuoteSql(run.ApplicationID)}'`;
            const version = `(SELECT a.ProgramVersionID FROM [__mj_BizAppsCredentialing].[vwApplications] a WHERE a.ID = ${app})`;
            const sectionFilter = run.SectionID != null ? ` AND ID = '${QuoteSql(run.SectionID)}'` : '';
            const [apps, sections, standards] = (await RunSimpleViews(
                provider,
                system,
                [
                    { EntityName: CredentialingEntity.Application, ExtraFilter: `ID = ${app}`, Fields: ['ID', 'Kind'], MaxRows: 1, ResultType: 'simple' },
                    { EntityName: CredentialingEntity.Section, ExtraFilter: `ProgramVersionID IN ${version}${sectionFilter}`, Fields: ['ID', 'Sequence'], OrderBy: 'Sequence ASC, __mj_CreatedAt ASC', ResultType: 'simple', IgnoreMaxRows: true },
                    { EntityName: CredentialingEntity.Standard, ExtraFilter: `ProgramVersionID IN ${version}`, Fields: ['ID', 'SectionID', 'Code', 'EvaluationMode', 'IsInterpretive', 'Sequence'], OrderBy: 'Sequence ASC, __mj_CreatedAt ASC', ResultType: 'simple', IgnoreMaxRows: true },
                ],
                'ReviewRunQueue.Standards',
            )) as [Array<{ ID: string; Kind: ApplicationKind | null }>, { ID: string }[], { ID: string; SectionID: string; Code: string; EvaluationMode: RunStandard['Mode']; IsInterpretive: boolean | number }[]];
            const kind = apps[0]?.Kind ?? 'Initial';
            const scoped = FollowUpRules.IsFollowUpKind(kind)
                ? await ApplicationScopeSupport.LoadScopedStandardIDs(run.ApplicationID, kind, provider)
                : null;
            const ordered: RunStandard[] = [];
            for (const section of sections) {
                for (const standard of standards.filter(
                    (s) =>
                        UUIDsEqual(s.SectionID, section.ID) &&
                        (scoped == null || scoped.has(s.ID.toLowerCase())),
                )) {
                    ordered.push({ StandardID: standard.ID, Code: standard.Code, Mode: standard.EvaluationMode, IsInterpretive: standard.IsInterpretive === true || standard.IsInterpretive === 1 });
                }
            }
            return ordered;
        });
    }

    public Checkpoints(runID: string): Promise<RunCheckpoint[]> {
        return CredentialingServices.InBackground((provider) => DatabaseReviewRunData.checkpointsOn(provider, SystemUser.Get(PURPOSE), runID));
    }

    public BuildPacket(applicationID: string, standardID: string): Promise<ContextPacket> {
        return CredentialingServices.InBackground((provider) => ContextPacketBuilder.Build(applicationID, standardID, provider, SystemUser.Get(PURPOSE)));
    }

    public Findings(runID: string): Promise<string[]> {
        return CredentialingServices.InBackground(async (provider) => {
            const rows = await readRows<{ Body: string }>(provider, SystemUser.Get(PURPOSE), {
                EntityName: CredentialingEntity.ReviewObservation,
                ExtraFilter: `ReviewRunID = '${QuoteSql(runID)}' AND IsSuperseded = 0 AND IsAutomatedResult = 0 AND IsBoardAction = 0 AND AgentName = '${QuoteSql(STANDARDS_REVIEWER_AGENT)}'`,
                Fields: ['Body'],
                OrderBy: '__mj_CreatedAt ASC',
            });
            return rows.map((r) => r.Body);
        });
    }

    public Program(applicationID: string): Promise<ContextPacket['Program']> {
        return CredentialingServices.InBackground(async (provider) => {
            const app = `'${QuoteSql(applicationID)}'`;
            const [program] = await readRows<{ Name: string; AccreditingOrganization: string | null; SubjectNoun: string; ProgramType: ContextPacket['Program']['ProgramType'] }>(provider, SystemUser.Get(PURPOSE), {
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `ID IN (SELECT v.ProgramID FROM [__mj_BizAppsCredentialing].[vwProgramVersions] v INNER JOIN [__mj_BizAppsCredentialing].[vwApplications] a ON a.ProgramVersionID = v.ID WHERE a.ID = ${app})`,
                Fields: ['Name', 'AccreditingOrganization', 'SubjectNoun', 'ProgramType'],
            });
            if (program == null) {
                throw new Error(`The program of application ${applicationID} was not found.`);
            }
            return { Name: program.Name, OrganizationName: program.AccreditingOrganization ?? '', SubjectNoun: program.SubjectNoun, ProgramType: program.ProgramType };
        });
    }

    public BuildReplyPacket(run: ReviewRunRecord): Promise<ReplyPacket | null> {
        return CredentialingServices.InBackground((provider) =>
            run.TriggerObservationID != null
                ? ReplyPacketBuilder.BuildForThread(run.ApplicationID, run.TriggerObservationID, provider, SystemUser.Get(PURPOSE))
                : ReplyPacketBuilder.Build(run.ApplicationID, run.TriggerMessageID, provider, SystemUser.Get(PURPOSE)),
        );
    }

    public EvaluateVerify(
        run: ReviewRunRecord,
        judge: EquivalenceJudge | null,
        contextUser: UserInfo,
    ): Promise<VerifierEvaluation> {
        return CredentialingServices.InBackground((provider) =>
            Verifier.EvaluateForWorker(
                {
                    ID: run.ID,
                    ApplicationID: run.ApplicationID,
                    SubjectID: run.SubjectID,
                    SectionID: run.SectionID,
                    EvaluationRunID: run.EvaluationRunID,
                },
                provider,
                judge,
                contextUser,
            ),
        );
    }

    /** The checkpoints of a run, read on `provider` as `system`. */
    public static async checkpointsOn(provider: IMetadataProvider, system: UserInfo, runID: string): Promise<RunCheckpoint[]> {
        return readRows<RunCheckpoint>(provider, system, { EntityName: CredentialingEntity.ReviewRunStandard, ExtraFilter: `ReviewRunID = '${QuoteSql(runID)}'`, Fields: ['StandardID', 'Outcome'] });
    }

    private static candidates(filter: string): Promise<DrainCandidate[]> {
        return CredentialingServices.InBackground(async (provider) => {
            const rows = await readRows<RunCandidate & { __mj_CreatedAt: Date | string }>(provider, SystemUser.Get(PURPOSE), {
                EntityName: CredentialingEntity.ReviewRun,
                ExtraFilter: filter,
                Fields: ['ID', 'ApplicationID', '__mj_CreatedAt'],
                OrderBy: '__mj_CreatedAt ASC',
            });
            return rows.map((r) => ({ ID: r.ID, ApplicationID: r.ApplicationID, CreatedAt: new Date(r.__mj_CreatedAt) }));
        });
    }
}

/**
 * The view filter of {@link DatabaseReviewRunData.FindRequeueable}. At boot every unfinished `Failed`
 * or `Could Not Run` run; otherwise unfinished `Failed` runs with attempts left whose last write is at
 * least `Attempts * RetrySpacingMinutes` minutes old. Every value is a number or an ISO date the server
 * made, never caller text.
 */
export function RunRequeueFilter(query: RunRequeueQuery): string {
    if (query.AtBoot) {
        return `(FinishedAt IS NULL AND Status IN ('Failed', 'Could Not Run'))`;
    }
    const spacing = Math.max(0, Math.trunc(query.RetrySpacingMinutes));
    const failed = `FinishedAt IS NULL AND Status = 'Failed' AND Attempts < ${Math.trunc(query.MaxAttempts)}`;
    if (spacing === 0) {
        return `(${failed})`;
    }
    return `(${failed} AND DATEADD(minute, Attempts * ${spacing}, __mj_UpdatedAt) <= '${query.Now.toISOString()}')`;
}
