import { createHash } from 'node:crypto';
import { CompositeKey, LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { BaseSingleton, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    EvaluationAllRunsFailedNote,
    EvaluationSomeRunsFailedNote,
    NO_HISTORICAL_REVIEW_REASON,
    ReplayMath,
    STANDARDS_REVIEWER_AGENT,
    type ReplayLineageFloor,
    type ReplayMatch,
    type ReplayObservation,
    type ReplayVerdict,
    type ReplayWorkItem,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingAgreementStatisticEntity,
    mjBizAppsCredentialingEvaluationMatchEntity,
    mjBizAppsCredentialingEvaluationRunEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { QuoteSql, RunSimpleViews } from '../operations/WorkspaceSupport.js';
import { LockedRunScope } from '../review/DatabaseReviewRunData.js';
import type { ReviewRunStatus } from '../review/ReviewRunData.js';
import { CredentialingServices, type ReplayJudge, type ReviewerConfiguration } from '../services/CredentialingServices.js';

type EvaluationRunEntity = mjBizAppsCredentialingEvaluationRunEntity;
type EvaluationMatchEntity = mjBizAppsCredentialingEvaluationMatchEntity;
type AgreementStatisticEntity = mjBizAppsCredentialingAgreementStatisticEntity;

const PURPOSE = 'Running a replay evaluation';

/** An evaluation's status (its CHECK constraint). */
export type EvaluationStatus = EvaluationRunEntity['Status'];

/** The columns of an evaluation the replay worker reads. */
export interface EvaluationRecord {
    ID: string;
    ProgramVersionID: string;
    ProgramID: string;
    Status: EvaluationStatus;
    ApplicationsPlanned: number;
    ApplicationsDone: number;
}

/** One `Replay` review run of an evaluation. */
export interface ReplayRunRow {
    ID: string;
    ApplicationID: string;
    Status: ReviewRunStatus;
    FinishedAt: Date | null;
}

/** What the judge compares: the evaluation lane's agent rows, the imported human rows, their text and their standards' statements. */
export interface ReplayCorpus {
    Agents: ReplayObservation[];
    Humans: ReplayObservation[];
    /** Body of every observation above, by lower-cased ID. */
    Texts: ReadonlyMap<string, string>;
    /** Statement of the standard each lineage was judged on, by lower-cased lineage key. */
    Statements: ReadonlyMap<string, string>;
}

/** How an evaluation ends. */
export interface EvaluationFinish {
    Status: Extract<EvaluationStatus, 'Complete' | 'Failed' | 'Could Not Run'>;
    Note: string | null;
    /** Written onto the program's `ALL` statistics only when `Status` is `Complete`. */
    Floors: readonly ReplayLineageFloor[];
    Agreement: number | null;
    ApplicationsDone: number;
}

/** Everything the replay worker reads and writes; the database's in {@link DatabaseReplayData}, memory in the unit tests. */
export interface ReplayData {
    /** Evaluations in one of `statuses`, oldest first (`only`: a check's own). */
    ListEvaluations(statuses: readonly EvaluationStatus[], only: readonly string[] | null): Promise<EvaluationRecord[]>;
    /** Plans a `Pending` evaluation's `Replay` runs and sets it `Running` (idempotent); returns how many applications it plans. */
    Plan(evaluationRunID: string): Promise<number>;
    /** The evaluation's `Replay` runs. */
    Runs(evaluationRunID: string): Promise<ReplayRunRow[]>;
    /** Records how many of its runs have finished. */
    SaveProgress(evaluationRunID: string, applicationsDone: number): Promise<void>;
    /** The corpus over the given applications. */
    Corpus(evaluationRunID: string, applicationIDs: readonly string[]): Promise<ReplayCorpus>;
    /** The match rows written so far. */
    Matches(evaluationRunID: string): Promise<ReplayMatch[]>;
    /**
     * Writes one match row under the evaluation's version lock after a re-read; false when a row for the
     * same pair already exists (another worker, or an earlier pass that stopped after writing it).
     */
    InsertMatch(evaluationRunID: string, item: ReplayWorkItem, verdict: ReplayVerdict, judgePromptRunID: string | null): Promise<boolean>;
    /**
     * Ends a `Running` evaluation in one transaction: for `Complete`, the floors onto the program's `ALL`
     * statistics (and none on every other lineage of the program); then its status, note, agreement,
     * counts and `FinishedAt`. Returns the number of floors written; 0 when it was no longer `Running`.
     */
    Finish(evaluationRunID: string, finish: EvaluationFinish): Promise<number>;
}

/** Test seams (all unset in production). */
export interface ReplaySeams {
    /** Awaited before each judge call (a check throws here to stop judging part-way). */
    BeforeJudge?: (evaluationRunID: string, item: ReplayWorkItem) => Promise<void>;
    /** When set, the sweep step advances only these evaluations. */
    OnlyEvaluationIDs?: readonly string[];
}

/** What judging one evaluation did. */
export type JudgeOutcome = { Kind: 'Done' } | { Kind: 'Stopped'; Reason: string } | { Kind: 'CouldNotRun'; Reason: string };

function errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

function lower(id: string): string {
    return id.trim().toLowerCase();
}

/** The pinned configuration of an evaluation: SHA-256 over the reviewer's composed template, its model list and the version (FR-15.6). */
export function EvaluationConfigurationHash(configuration: ReviewerConfiguration, programVersionID: string): string {
    const canonical = JSON.stringify({ Template: configuration.Template, Models: [...configuration.Models], ProgramVersionID: lower(programVersionID) });
    return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * The replay evaluation's background work (review plan Task 17). Each pass advances every evaluation
 * that is not finished: a `Pending` one is planned; a `Running` one records its runs' progress and,
 * once every `Replay` run has finished, is judged pair by pair (each pair a short transaction after a
 * re-read, so a stop part-way resumes where it stopped and never writes a pair twice), then its floors
 * and its end are written in one transaction. Single-flight per process.
 */
export class ReplayWorker {
    private running: Promise<number> | null = null;

    public constructor(
        private readonly data: ReplayData,
        private readonly judge: () => ReplayJudge | null,
        private readonly contextUser: () => UserInfo,
        private readonly seams: ReplaySeams = {},
    ) {}

    /** Advances every unfinished evaluation; returns how many finished in this pass. A call while one runs gets that one. */
    public Advance(): Promise<number> {
        if (this.running != null) {
            return this.running;
        }
        const run = this.advanceAll().finally(() => {
            this.running = null;
        });
        this.running = run;
        return run;
    }

    /** Judges every pair of an evaluation that has no match row yet. */
    public async Judge(evaluationRunID: string, applicationIDs: readonly string[]): Promise<JudgeOutcome> {
        const corpus = await this.data.Corpus(evaluationRunID, applicationIDs);
        const done = new Set((await this.data.Matches(evaluationRunID)).map((m) => ReplayMath.PairKey(m.AgentObservationID, m.HumanObservationID)));
        for (const item of ReplayMath.PlanWork(corpus.Agents, corpus.Humans)) {
            if (done.has(ReplayMath.WorkKey(item))) {
                continue;
            }
            const outcome = await this.judgeItem(evaluationRunID, item, corpus);
            if (outcome != null) {
                return outcome;
            }
        }
        return { Kind: 'Done' };
    }

    /** Writes the floors of a judged evaluation and ends it `Complete`; returns the number of floors. */
    public async WriteFloors(evaluationRunID: string, note: string | null, applicationsDone: number): Promise<number> {
        const floors = ReplayMath.Floors(await this.data.Matches(evaluationRunID));
        return this.data.Finish(evaluationRunID, { Status: 'Complete', Note: note, Floors: floors, Agreement: ReplayMath.Overall(floors), ApplicationsDone: applicationsDone });
    }

    private async advanceAll(): Promise<number> {
        let finished = 0;
        const evaluations = await this.data.ListEvaluations(['Pending', 'Running'], this.seams.OnlyEvaluationIDs ?? null);
        for (const evaluation of evaluations) {
            try {
                if (evaluation.Status === 'Pending') {
                    // Planning inserts the Replay runs, each with its work-queue message.
                    await this.data.Plan(evaluation.ID);
                    continue;
                }
                if (await this.advanceOne(evaluation)) {
                    finished++;
                }
            } catch (err: unknown) {
                LogError(`Replay: advancing evaluation ${evaluation.ID} failed: ${errorText(err)}`);
            }
        }
        return finished;
    }

    /** One running evaluation: progress, then — once every run has finished — judging, floors and its end. True when it finished. */
    private async advanceOne(evaluation: EvaluationRecord): Promise<boolean> {
        const runs = await this.data.Runs(evaluation.ID);
        const finished = runs.filter((r) => r.FinishedAt != null);
        if (finished.length !== evaluation.ApplicationsDone) {
            await this.data.SaveProgress(evaluation.ID, finished.length);
        }
        if (finished.length < runs.length) {
            return false;
        }
        const replayed = runs.filter((r) => r.Status === 'Complete').map((r) => r.ApplicationID);
        if (replayed.length === 0) {
            await this.data.Finish(evaluation.ID, { Status: 'Failed', Note: runs.length === 0 ? NO_HISTORICAL_REVIEW_REASON : EvaluationAllRunsFailedNote(runs.length), Floors: [], Agreement: null, ApplicationsDone: finished.length });
            return true;
        }
        const judged = await this.Judge(evaluation.ID, replayed);
        if (judged.Kind === 'Stopped') {
            LogError(`Replay: judging evaluation ${evaluation.ID} stopped and will resume on the next sweep: ${judged.Reason}`);
            return false;
        }
        if (judged.Kind === 'CouldNotRun') {
            await this.data.Finish(evaluation.ID, { Status: 'Could Not Run', Note: judged.Reason.slice(0, 500), Floors: [], Agreement: null, ApplicationsDone: finished.length });
            return true;
        }
        const failed = runs.length - replayed.length;
        await this.WriteFloors(evaluation.ID, failed > 0 ? EvaluationSomeRunsFailedNote(failed, runs.length) : null, finished.length);
        return true;
    }

    /** Judges and writes one item; returns how judging must stop, or null to go on. */
    private async judgeItem(evaluationRunID: string, item: ReplayWorkItem, corpus: ReplayCorpus): Promise<JudgeOutcome | null> {
        if (item.Kind === 'Unmatched') {
            await this.data.InsertMatch(evaluationRunID, item, 'No Match', null);
            return null;
        }
        const judge = this.judge();
        if (judge == null) {
            return { Kind: 'CouldNotRun', Reason: 'The replay judge is not set up on this server.' };
        }
        await this.seams.BeforeJudge?.(evaluationRunID, item);
        const agent = corpus.Texts.get(lower(item.AgentObservationID)) ?? '';
        const human = corpus.Texts.get(lower(item.HumanObservationID)) ?? '';
        const statement = corpus.Statements.get(lower(item.LineageKey)) ?? '';
        const answer = await judge.Compare(agent, human, { Statement: statement }, this.contextUser());
        if ('Kind' in answer) {
            return answer.Kind === 'CouldNotRun' ? { Kind: 'CouldNotRun', Reason: answer.Reason } : { Kind: 'Stopped', Reason: answer.Reason };
        }
        await this.data.InsertMatch(evaluationRunID, item, answer.Verdict, answer.PromptRunID);
        return null;
    }
}

// ─── Database ──────────────────────────────────────────────────────────────────

interface ObservationRow {
    ID: string;
    ApplicationID: string;
    StandardID: string;
    Body: string;
}

interface StandardLineageRow {
    ID: string;
    LineageKey: string;
    Statement: string;
}

async function readRows<T extends object>(provider: IMetadataProvider, user: UserInfo, entityName: string, filter: string, fields: string[], orderBy?: string): Promise<T[]> {
    const [rows] = await RunSimpleViews(
        provider,
        user,
        [{ EntityName: entityName, ExtraFilter: filter, Fields: fields, OrderBy: orderBy, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true }],
        `Replay.${entityName}`,
    );
    return rows as T[];
}

function idList(ids: readonly string[]): string {
    return ids.map((id) => `'${QuoteSql(id)}'`).join(', ');
}

/**
 * The historical applications of a program that carry imported human commentary on a standard: the
 * corpus an evaluation replays (FR-15.6). Read as the system user after the caller's standing on the
 * version was established (`docs/isolation-read-paths.md`).
 */
export async function ReplayCorpusApplicationIDs(programID: string, provider: IMetadataProvider, system: UserInfo): Promise<string[]> {
    const program = `'${QuoteSql(programID)}'`;
    const rows = await readRows<{ ID: string }>(
        provider,
        system,
        CredentialingEntity.Application,
        `IsHistorical = 1 AND ProgramVersionID IN (SELECT v.ID FROM [__mj_BizAppsCredentialing].[vwProgramVersions] v WHERE v.ProgramID = ${program}) ` +
            `AND ID IN (SELECT o.ApplicationID FROM [__mj_BizAppsCredentialing].[vwReviewObservations] o WHERE o.AuthorType = 'Human' AND o.IsImported = 1 AND o.StandardID IS NOT NULL AND o.ParentObservationID IS NULL AND o.EvaluationRunID IS NULL)`,
        ['ID'],
        '__mj_CreatedAt ASC',
    );
    return rows.map((r) => r.ID);
}

/**
 * Plans an evaluation inside a transaction that already holds the program's and the version's locks:
 * one `Replay` run per corpus application that has none for this evaluation yet (subject, then
 * application lock each), then the evaluation `Running` — or `Could Not Run` when the corpus is empty.
 * Returns how many applications are planned.
 */
export async function PlanEvaluationUnderLock(evaluation: EvaluationRunEntity, programID: string, scope: OperationWriteScope, provider: IMetadataProvider, system: UserInfo, now: Date): Promise<number> {
    const applicationIDs = await ReplayCorpusApplicationIDs(programID, provider, system);
    for (const applicationID of applicationIDs) {
        const locked = await LockedRunScope.Open(applicationID, scope, provider, system);
        const runs = await locked.Runs();
        if (runs.some((r) => r.Kind === 'Replay' && r.EvaluationRunID != null && UUIDsEqual(r.EvaluationRunID, evaluation.ID))) {
            continue;
        }
        await locked.InsertRun({ ApplicationID: applicationID, Kind: 'Replay', SectionID: null, RequestedByUserID: evaluation.StartedByUserID, TriggerObservationID: null, TriggerMessageID: null, EvaluationRunID: evaluation.ID, IsSubmissionRun: false });
    }
    if (applicationIDs.length === 0) {
        evaluation.Status = 'Could Not Run';
        evaluation.Note = NO_HISTORICAL_REVIEW_REASON;
        evaluation.FinishedAt = now;
    } else {
        evaluation.Status = 'Running';
        evaluation.Note = null;
    }
    evaluation.ApplicationsPlanned = applicationIDs.length;
    evaluation.StartedAt = evaluation.StartedAt ?? now;
    await scope.Save(evaluation);
    return applicationIDs.length;
}

/**
 * The server's {@link ReplayData}: every unit on its own isolated provider, every write an entity save
 * inside `OperationWrite` as the system user after a re-read under locks (program → version → subject
 * → application), no raw DML.
 */
export class DatabaseReplayData implements ReplayData {
    public ListEvaluations(statuses: readonly EvaluationStatus[], only: readonly string[] | null): Promise<EvaluationRecord[]> {
        return CredentialingServices.InBackground(async (provider) => {
            const onlyClause = only == null ? '' : only.length === 0 ? ' AND 1 = 0' : ` AND ID IN (${idList(only)})`;
            const rows = await readRows<Omit<EvaluationRecord, 'ProgramID'> & { ProgramID: string }>(
                provider,
                SystemUser.Get(PURPOSE),
                CredentialingEntity.EvaluationRun,
                `Status IN (${statuses.map((s) => `'${QuoteSql(s)}'`).join(', ')})${onlyClause}`,
                ['ID', 'ProgramVersionID', 'Status', 'ApplicationsPlanned', 'ApplicationsDone'],
                '__mj_CreatedAt ASC',
            );
            if (rows.length === 0) return [];
            const versions = await readRows<{ ID: string; ProgramID: string }>(provider, SystemUser.Get(PURPOSE), CredentialingEntity.ProgramVersion, `ID IN (${idList(rows.map((r) => r.ProgramVersionID))})`, ['ID', 'ProgramID']);
            const programOf = new Map(versions.map((v) => [lower(v.ID), v.ProgramID]));
            return rows.map((r) => ({ ID: r.ID, ProgramVersionID: r.ProgramVersionID, ProgramID: programOf.get(lower(r.ProgramVersionID)) ?? '', Status: r.Status, ApplicationsPlanned: r.ApplicationsPlanned, ApplicationsDone: r.ApplicationsDone }));
        });
    }

    public Plan(evaluationRunID: string): Promise<number> {
        return this.underEvaluationLocks(evaluationRunID, true, async (evaluation, programID, scope, provider, system) => {
            if (evaluation.Status !== 'Pending') {
                return evaluation.ApplicationsPlanned;
            }
            return PlanEvaluationUnderLock(evaluation, programID, scope, provider, system, new Date());
        });
    }

    public Runs(evaluationRunID: string): Promise<ReplayRunRow[]> {
        return CredentialingServices.InBackground(async (provider) => {
            const rows = await readRows<{ ID: string; ApplicationID: string; Status: ReplayRunRow['Status']; FinishedAt: Date | string | null }>(
                provider,
                SystemUser.Get(PURPOSE),
                CredentialingEntity.ReviewRun,
                `Kind = 'Replay' AND EvaluationRunID = '${QuoteSql(evaluationRunID)}'`,
                ['ID', 'ApplicationID', 'Status', 'FinishedAt'],
            );
            return rows.map((r) => ({ ID: r.ID, ApplicationID: r.ApplicationID, Status: r.Status, FinishedAt: ParseDateOrNull(r.FinishedAt) }));
        });
    }

    public async SaveProgress(evaluationRunID: string, applicationsDone: number): Promise<void> {
        await this.underEvaluationLocks(evaluationRunID, false, async (evaluation, _programID, scope) => {
            if (evaluation.Status === 'Running' && evaluation.ApplicationsDone !== applicationsDone) {
                evaluation.ApplicationsDone = applicationsDone;
                await scope.Save(evaluation);
            }
            return 0;
        });
    }

    public Corpus(evaluationRunID: string, applicationIDs: readonly string[]): Promise<ReplayCorpus> {
        return CredentialingServices.InBackground(async (provider) => {
            const system = SystemUser.Get(PURPOSE);
            if (applicationIDs.length === 0) {
                return { Agents: [], Humans: [], Texts: new Map(), Statements: new Map() };
            }
            const apps = `ApplicationID IN (${idList(applicationIDs)})`;
            const root = `ParentObservationID IS NULL AND StandardID IS NOT NULL AND IsSuperseded = 0`;
            const [agents, humans] = (await RunSimpleViews(
                provider,
                system,
                [
                    {
                        EntityName: CredentialingEntity.ReviewObservation,
                        ExtraFilter: `${apps} AND ${root} AND EvaluationRunID = '${QuoteSql(evaluationRunID)}' AND AuthorType = 'Agent' AND AgentName = '${QuoteSql(STANDARDS_REVIEWER_AGENT)}' AND IsAutomatedResult = 0 AND IsBoardAction = 0`,
                        Fields: ['ID', 'ApplicationID', 'StandardID', 'Body'],
                        ResultType: 'simple',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                    },
                    {
                        EntityName: CredentialingEntity.ReviewObservation,
                        ExtraFilter: `${apps} AND ${root} AND EvaluationRunID IS NULL AND AuthorType = 'Human' AND IsImported = 1`,
                        Fields: ['ID', 'ApplicationID', 'StandardID', 'Body'],
                        ResultType: 'simple',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                    },
                ],
                'Replay.Corpus',
            )) as [ObservationRow[], ObservationRow[]];
            const standardIDs = [...new Set([...agents, ...humans].map((o) => lower(o.StandardID)))];
            const standards = standardIDs.length === 0 ? [] : await readRows<StandardLineageRow>(provider, system, CredentialingEntity.Standard, `ID IN (${idList(standardIDs)})`, ['ID', 'LineageKey', 'Statement']);
            const byStandard = new Map(standards.map((s) => [lower(s.ID), s]));
            const texts = new Map<string, string>();
            const statements = new Map<string, string>();
            const toObservation = (row: ObservationRow): ReplayObservation | null => {
                const standard = byStandard.get(lower(row.StandardID));
                if (standard == null) return null;
                texts.set(lower(row.ID), row.Body);
                statements.set(lower(standard.LineageKey), standard.Statement);
                return { ID: row.ID, ApplicationID: row.ApplicationID, LineageKey: standard.LineageKey };
            };
            return {
                Agents: agents.map(toObservation).filter((o): o is ReplayObservation => o != null),
                Humans: humans.map(toObservation).filter((o): o is ReplayObservation => o != null),
                Texts: texts,
                Statements: statements,
            };
        });
    }

    public Matches(evaluationRunID: string): Promise<ReplayMatch[]> {
        return CredentialingServices.InBackground((provider) => DatabaseReplayData.matchesOn(provider, SystemUser.Get(PURPOSE), evaluationRunID));
    }

    public InsertMatch(evaluationRunID: string, item: ReplayWorkItem, verdict: ReplayVerdict, judgePromptRunID: string | null): Promise<boolean> {
        return this.underEvaluationLocks(evaluationRunID, false, async (evaluation, _programID, scope, provider, system) => {
            if (evaluation.Status !== 'Running') {
                return false;
            }
            const existing = await DatabaseReplayData.matchesOn(provider, system, evaluationRunID);
            const key = ReplayMath.WorkKey(item);
            if (existing.some((m) => ReplayMath.PairKey(m.AgentObservationID, m.HumanObservationID) === key)) {
                return false;
            }
            const match = await OperationSupport.NewRecord<EvaluationMatchEntity>(provider, CredentialingEntity.EvaluationMatch, system);
            match.EvaluationRunID = evaluationRunID;
            match.LineageKey = item.LineageKey;
            match.AgentObservationID = item.Kind === 'Judge' ? item.AgentObservationID : null;
            match.HumanObservationID = item.HumanObservationID;
            match.Verdict = verdict;
            match.JudgePromptRunID = judgePromptRunID;
            await scope.Save(match);
            const judged = existing.filter((m) => m.AgentObservationID != null).length + (item.Kind === 'Judge' ? 1 : 0);
            if (evaluation.PairsJudged !== judged) {
                evaluation.PairsJudged = judged;
                await scope.Save(evaluation);
            }
            return true;
        });
    }

    public Finish(evaluationRunID: string, finish: EvaluationFinish): Promise<number> {
        return this.underEvaluationLocks(evaluationRunID, true, async (evaluation, programID, scope, provider, system) => {
            if (evaluation.Status !== 'Running') {
                return 0;
            }
            const floors = finish.Status === 'Complete' ? await DatabaseReplayData.writeFloors(programID, finish.Floors, scope, provider, system) : 0;
            const matches = await DatabaseReplayData.matchesOn(provider, system, evaluationRunID);
            evaluation.Status = finish.Status;
            evaluation.Note = finish.Note;
            evaluation.Agreement = finish.Status === 'Complete' ? finish.Agreement : null;
            evaluation.PairsJudged = matches.filter((m) => m.AgentObservationID != null).length;
            evaluation.ApplicationsDone = finish.ApplicationsDone;
            evaluation.FinishedAt = new Date();
            await scope.Save(evaluation);
            return floors;
        });
    }

    /**
     * The floors onto the program's `ALL` statistics (insert or update per lineage); every other `ALL`
     * row of the program loses its floor, since this configuration never measured it (`Not measured`
     * is not zero). Counts and agreement are `AgreementStatistics`' and are left as they are.
     */
    private static async writeFloors(programID: string, floors: readonly ReplayLineageFloor[], scope: OperationWriteScope, provider: IMetadataProvider, system: UserInfo): Promise<number> {
        const result = await RunView.FromMetadataProvider(provider).RunView<AgreementStatisticEntity>(
            { EntityName: CredentialingEntity.AgreementStatistic, ExtraFilter: `ProgramID = '${QuoteSql(programID)}' AND Period = 'ALL'`, ResultType: 'entity_object', IgnoreMaxRows: true, SkipTotalRowCount: true },
            system,
        );
        if (!result.Success) {
            throw new Error(`Reading the agreement statistics failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        const byLineage = new Map(result.Results.map((row) => [lower(row.LineageKey), row]));
        const covered = new Set(floors.map((f) => lower(f.LineageKey)));
        for (const floor of floors) {
            let row = byLineage.get(lower(floor.LineageKey));
            if (row == null) {
                row = await OperationSupport.NewRecord<AgreementStatisticEntity>(provider, CredentialingEntity.AgreementStatistic, system);
                row.ProgramID = programID;
                row.LineageKey = floor.LineageKey;
                row.Period = 'ALL';
                row.AgreeCount = 0;
                row.DisagreeCount = 0;
                row.ObservationCount = 0;
                row.ReviewerCount = 0;
                row.AgreeRate = null;
                row.ComputedAt = new Date();
            }
            row.ReplayFloor = floor.Floor;
            await scope.Save(row);
        }
        for (const row of result.Results) {
            if (!covered.has(lower(row.LineageKey)) && row.ReplayFloor != null) {
                row.ReplayFloor = null;
                await scope.Save(row);
            }
        }
        return floors.length;
    }

    /**
     * Runs `work` in one transaction on a fresh provider holding the evaluation's locks — the program's
     * too when `withProgram` (floors and planning write the program's statistics or its runs) — with the
     * evaluation re-read inside them as an entity.
     */
    private underEvaluationLocks<T>(
        evaluationRunID: string,
        withProgram: boolean,
        work: (evaluation: EvaluationRunEntity, programID: string, scope: OperationWriteScope, provider: IMetadataProvider, system: UserInfo) => Promise<T>,
    ): Promise<T> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                const system = SystemUser.Get(PURPOSE);
                const [head] = await readRows<{ ProgramVersionID: string }>(provider, system, CredentialingEntity.EvaluationRun, `ID = '${QuoteSql(evaluationRunID)}'`, ['ProgramVersionID']);
                if (head == null) {
                    throw new Error(`Evaluation ${evaluationRunID} was not found.`);
                }
                const [version] = await readRows<{ ProgramID: string }>(provider, system, CredentialingEntity.ProgramVersion, `ID = '${QuoteSql(head.ProgramVersionID)}'`, ['ProgramID']);
                if (version == null) {
                    throw new Error(`The version of evaluation ${evaluationRunID} was not found.`);
                }
                if (withProgram) {
                    await AuthoringLock.ForProgram(version.ProgramID, provider, system);
                }
                await AuthoringLock.ForVersion(head.ProgramVersionID, provider, system);
                const evaluation = await provider.GetEntityObject<EvaluationRunEntity>(CredentialingEntity.EvaluationRun, system);
                if (!(await evaluation.InnerLoad(CompositeKey.FromID(evaluationRunID)))) {
                    throw new Error(`Evaluation ${evaluationRunID} was not found.`);
                }
                return work(evaluation, version.ProgramID, scope, provider, system);
            }),
        );
    }

    /** The match rows of an evaluation, read on `provider` as `user`. */
    public static async matchesOn(provider: IMetadataProvider, user: UserInfo, evaluationRunID: string): Promise<ReplayMatch[]> {
        return readRows<ReplayMatch>(provider, user, CredentialingEntity.EvaluationMatch, `EvaluationRunID = '${QuoteSql(evaluationRunID)}'`, ['LineageKey', 'AgentObservationID', 'HumanObservationID', 'Verdict'], '__mj_CreatedAt ASC');
    }
}

/**
 * Replay evaluation (review plan Task 17, FR-15.6): an evaluation pins its configuration, plans one
 * `Replay` review run per historical application of the program that carries human commentary, and —
 * once those runs have finished, with no call from a browser — pairs each agent observation of its
 * lane with the imported human observations on the same lineage, asks the judge, writes the match
 * rows and the replay floors, and ends. The lane is isolated: no review surface, statistic or
 * supersession of production reads a row that carries an `EvaluationRunID`; an evaluation writes no
 * production row, no reaction and no mode.
 */
export class Replay {
    /** Test seams (see {@link ReplaySeams}). */
    public static readonly Seams: ReplaySeams = {};

    /** Plans a `Pending` evaluation (idempotent); returns how many applications it plans. */
    public static Plan(evaluationRunID: string): Promise<number> {
        return new DatabaseReplayData().Plan(evaluationRunID);
    }

    /** The sweep step: advances every unfinished evaluation; returns how many finished. */
    public static Advance(): Promise<number> {
        if (!CredentialingServices.IsRegistered('Providers')) {
            return Promise.resolve(0);
        }
        return Replay.worker().Advance();
    }

    /** Judges every pair of a running evaluation whose runs have finished that has no match row yet. */
    public static async Judge(evaluationRunID: string): Promise<void> {
        const data = new DatabaseReplayData();
        const replayed = (await data.Runs(evaluationRunID)).filter((r) => r.Status === 'Complete').map((r) => r.ApplicationID);
        await Replay.worker().Judge(evaluationRunID, replayed);
    }

    /** Writes the floors of a judged evaluation and ends it `Complete`; returns the number of floors. */
    public static async WriteFloors(evaluationRunID: string): Promise<number> {
        const data = new DatabaseReplayData();
        const runs = await data.Runs(evaluationRunID);
        return Replay.worker().WriteFloors(evaluationRunID, null, runs.filter((r) => r.FinishedAt != null).length);
    }

    private static worker(): ReplayWorker {
        const store = ReplayWorkerStore.Instance;
        if (store.Worker == null) {
            store.Worker = new ReplayWorker(
                new DatabaseReplayData(),
                () => (CredentialingServices.IsRegistered('ReplayJudge') ? CredentialingServices.ReplayJudge : null),
                () => SystemUser.Get(PURPOSE),
                Replay.Seams,
            );
        }
        return store.Worker;
    }
}

/** The process's one replay worker, held in a `BaseSingleton` so a second loaded copy of this module shares it (single-flight). */
class ReplayWorkerStore extends BaseSingleton<ReplayWorkerStore> {
    public Worker: ReplayWorker | null = null;

    protected constructor() {
        super();
    }

    public static get Instance(): ReplayWorkerStore {
        return super.getInstance<ReplayWorkerStore>();
    }
}
