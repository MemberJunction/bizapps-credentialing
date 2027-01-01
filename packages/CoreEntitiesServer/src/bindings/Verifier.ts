import { CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import {
    CredentialingEntity,
    VerificationRules,
    VerifyCouldNotJudgeNote,
    type ApplicationKind,
    type ApplicationStatus,
    type ResponseSourceMode,
    type ResponseSourceType,
    type SourceStatus,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingReviewRunEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { ApplicationScopeSupport } from '../operations/ApplicationScopeSupport.js';
import { QuoteSql, RunSimpleViews } from '../operations/WorkspaceSupport.js';
import { DocumentExtractionEvaluator, type ResponseSourceRow } from '../prefill/SourceEvaluators.js';
import { ObservationWriter, type DiscrepancyDraft } from '../review/ObservationWriter.js';
import { ReviewRunPlanning } from '../review/ReviewRunData.js';
import { CredentialingServices, type EquivalenceJudge } from '../services/CredentialingServices.js';
import { HostQueryEvaluator } from './HostQueryEvaluator.js';
import { UUIDsEqual } from '@memberjunction/global';

type ReviewRunEntity = mjBizAppsCredentialingReviewRunEntity;

const PURPOSE = 'Verifying confirmed answers against instance data';

/** The run fields {@link VerifierWorker} needs. */
export interface VerifierRunRecord {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    SectionID: string | null;
    EvaluationRunID: string | null;
    ApplicationStatus?: ApplicationStatus;
}

/** One standard in a verify run's scope. */
export interface VerifierStandard {
    ID: string;
    SectionID: string;
    Code: string;
    Statement: string;
}

/** One verify-capable response source row. */
export interface VerifierSource {
    ID: string;
    StandardID: string;
    ProgramVersionID: string;
    SourceType: ResponseSourceType;
    Status: SourceStatus;
    Mode: ResponseSourceMode;
    Rank: number;
    Sequence: number;
    QueryID: string | null;
    ResultField: string | null;
    PartyParameter: string | null;
    DocumentRequirementID: string | null;
}

/** Loaded scope for one verify run. */
export interface VerifierScope {
    Reviewable: boolean;
    Standards: VerifierStandard[];
    Sources: VerifierSource[];
    ConfirmedByStandard: Map<string, string | null>;
}

/** Result of evaluating a verify run before committing its discrepancies. */
export interface VerifierEvaluation {
    Reviewable: boolean;
    Compared: number;
    Discrepancies: number;
    CouldNotJudge: number;
    Note: string | null;
    FailureKind: 'CouldNotRun' | 'Failed' | null;
    FailureReason: string | null;
    Updates: Array<{ StandardID: string; Drafts: DiscrepancyDraft[] }>;
}

/** Public return shape of {@link Verifier.Run}. */
export interface VerifyRunCounts {
    Compared: number;
    Discrepancies: number;
    CouldNotJudge: number;
}

/** Data adapter separating database/evaluator access from {@link VerifierWorker}. */
export interface VerifierData {
    LoadScope(run: VerifierRunRecord): Promise<VerifierScope>;
    EvaluateSource(source: VerifierSource, subjectID: string): Promise<string | null>;
    CommitStandards?(
        run: VerifierRunRecord,
        updates: ReadonlyArray<{ StandardID: string; Drafts: readonly DiscrepancyDraft[] }>,
    ): Promise<number>;
}

interface RawAppRow {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: ApplicationStatus;
    Kind: ApplicationKind | null;
    IsHistorical: boolean | number;
}

interface RawSectionRow {
    ID: string;
}

interface RawStandardRow {
    ID: string;
    SectionID: string;
    Code: string;
    Statement: string;
}

interface RawSourceRow extends ResponseSourceRow {
    Status: SourceStatus;
}

interface RawResponseRow {
    StandardID: string;
    ResponseText: string | null;
}

/** Database-backed {@link VerifierData} reading as `system`. */
export class DatabaseVerifierData implements VerifierData {
    private readonly hostQueryEvaluator = new HostQueryEvaluator();
    private readonly docEvaluator = new DocumentExtractionEvaluator();

    public constructor(
        private readonly provider: IMetadataProvider,
        private readonly system: UserInfo,
        private readonly applicationID: string,
    ) {}

    public async LoadScope(run: VerifierRunRecord): Promise<VerifierScope> {
        const appSql = QuoteSql(run.ApplicationID);
        const [apps] = (await RunSimpleViews(
            this.provider,
            this.system,
            [
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `ID = '${appSql}'`,
                    Fields: ['ID', 'SubjectID', 'ProgramVersionID', 'Status', 'Kind', 'IsHistorical'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            'Verifier.Application',
        )) as [RawAppRow[]];

        const app = apps[0];
        if (
            app == null ||
            !ReviewRunPlanning.IsReviewable(
                {
                    ID: app.ID,
                    SubjectID: app.SubjectID,
                    Status: app.Status,
                    IsHistorical: app.IsHistorical === true || app.IsHistorical === 1,
                },
                run.EvaluationRunID,
            )
        ) {
            return { Reviewable: false, Standards: [], Sources: [], ConfirmedByStandard: new Map() };
        }

        const versionSql = QuoteSql(app.ProgramVersionID);
        const sectionFilter = run.SectionID != null ? ` AND ID = '${QuoteSql(run.SectionID)}'` : '';
        const [sections, standards, sources, responses] = (await RunSimpleViews(
            this.provider,
            this.system,
            [
                {
                    EntityName: CredentialingEntity.Section,
                    ExtraFilter: `ProgramVersionID = '${versionSql}'${sectionFilter}`,
                    OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
                    Fields: ['ID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID = '${versionSql}'`,
                    OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
                    Fields: ['ID', 'SectionID', 'Code', 'Statement'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ResponseSource,
                    ExtraFilter:
                        `ProgramVersionID = '${versionSql}' AND Status = 'Active'` +
                        ` AND Mode IN ('Verify Only', 'Both') AND SourceType <> 'Prior Response'`,
                    OrderBy: 'Rank ASC, Sequence ASC',
                    Fields: [
                        'ID',
                        'StandardID',
                        'ProgramVersionID',
                        'SourceType',
                        'DocumentRequirementID',
                        'QueryID',
                        'ResultField',
                        'PartyParameter',
                        'Status',
                        'Mode',
                        'Rank',
                        'Sequence',
                    ],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.StandardResponse,
                    ExtraFilter: `ApplicationID = '${appSql}' AND Status = 'Confirmed'`,
                    Fields: ['StandardID', 'ResponseText'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            'Verifier.Scope',
        )) as [RawSectionRow[], RawStandardRow[], RawSourceRow[], RawResponseRow[]];

        const scopedStandardIDs = await ApplicationScopeSupport.LoadScopedStandardIDs(
            app.ID,
            app.Kind ?? 'Initial',
            this.provider,
        );
        const orderedStandards: VerifierStandard[] = [];
        for (const sec of sections) {
            for (const std of standards) {
                if (scopedStandardIDs != null && !scopedStandardIDs.has(std.ID.toLowerCase())) {
                    continue;
                }
                if (UUIDsEqual(std.SectionID, sec.ID)) {
                    orderedStandards.push(std);
                }
            }
        }
        const confirmedByStandard = new Map<string, string | null>();
        for (const resp of responses) {
            confirmedByStandard.set(resp.StandardID.toLowerCase(), resp.ResponseText ?? null);
        }

        const mappedSources: VerifierSource[] = sources.map((s) => ({
            ID: s.ID,
            StandardID: s.StandardID,
            ProgramVersionID: s.ProgramVersionID,
            SourceType: s.SourceType,
            Status: s.Status,
            Mode: s.Mode,
            Rank: s.Rank,
            Sequence: s.Sequence,
            QueryID: s.QueryID ?? null,
            ResultField: s.ResultField ?? null,
            PartyParameter: s.PartyParameter ?? null,
            DocumentRequirementID: s.DocumentRequirementID ?? null,
        }));

        return {
            Reviewable: true,
            Standards: orderedStandards,
            Sources: mappedSources,
            ConfirmedByStandard: confirmedByStandard,
        };
    }

    public async EvaluateSource(source: VerifierSource, subjectID: string): Promise<string | null> {
        if (source.SourceType === 'Prior Response') {
            return null;
        }
        if (source.SourceType === 'Host Query') {
            const res = await this.hostQueryEvaluator.EvaluateOne(source, subjectID, this.provider);
            return res.Outcome === 'Value Found' ? res.Value : null;
        }
        if (source.SourceType === 'Document Extraction') {
            const res = await this.docEvaluator.Evaluate(
                [
                    {
                        ID: source.ID,
                        StandardID: source.StandardID,
                        ProgramVersionID: source.ProgramVersionID,
                        SourceType: source.SourceType,
                        DocumentRequirementID: source.DocumentRequirementID,
                        Mode: source.Mode,
                        Rank: source.Rank,
                        Sequence: source.Sequence,
                    },
                ],
                {
                    SubjectID: subjectID,
                    ApplicationID: this.applicationID,
                    Provider: this.provider,
                    User: this.system,
                },
            );
            return res.get(source.StandardID.toLowerCase())?.[0]?.Value ?? null;
        }
        return null;
    }
}

/**
 * Pure verification worker (plan Task 10): evaluates active verify-capable bindings (never `Prior Response`),
 * compares against confirmed answers with `VerificationRules.Compare`, invokes `EquivalenceJudge` only on
 * `NeedsJudgement`, and collects discrepancy drafts with fixed wording and separate confidence.
 */
export class VerifierWorker {
    public constructor(
        private readonly data: VerifierData,
        private readonly judge: () => EquivalenceJudge | null,
    ) {}

    /** Evaluates every confirmed answer in scope without opening a write transaction. */
    public async Evaluate(run: VerifierRunRecord, contextUser: UserInfo): Promise<VerifierEvaluation> {
        const scope = await this.data.LoadScope(run);
        if (!scope.Reviewable) {
            return {
                Reviewable: false,
                Compared: 0,
                Discrepancies: 0,
                CouldNotJudge: 0,
                Note: null,
                FailureKind: null,
                FailureReason: null,
                Updates: [],
            };
        }

        const sourcesByStandard = new Map<string, VerifierSource[]>();
        for (const source of scope.Sources) {
            if (
                source.Status !== 'Active' ||
                source.SourceType === 'Prior Response' ||
                (source.Mode !== 'Verify Only' && source.Mode !== 'Both')
            ) {
                continue;
            }
            const key = source.StandardID.toLowerCase();
            const list = sourcesByStandard.get(key) ?? [];
            list.push(source);
            sourcesByStandard.set(key, list);
        }
        for (const list of sourcesByStandard.values()) {
            list.sort((a, b) => a.Rank - b.Rank || a.Sequence - b.Sequence);
        }

        let compared = 0;
        let discrepancies = 0;
        let couldNotJudge = 0;
        let failureKind: 'CouldNotRun' | 'Failed' | null = null;
        let failureReason: string | null = null;
        const updates: Array<{ StandardID: string; Drafts: DiscrepancyDraft[] }> = [];

        for (const standard of scope.Standards) {
            const stdKey = standard.ID.toLowerCase();
            if (!scope.ConfirmedByStandard.has(stdKey)) {
                continue;
            }
            const sources = sourcesByStandard.get(stdKey) ?? [];
            if (sources.length === 0) {
                continue;
            }
            const confirmed = scope.ConfirmedByStandard.get(stdKey) ?? null;
            compared += 1;

            const drafts: DiscrepancyDraft[] = [];
            let stdJudgeError = false;

            for (const source of sources) {
                const instanceValue = await this.data.EvaluateSource(source, run.SubjectID);
                const comparison = VerificationRules.Compare(confirmed, instanceValue);
                if (comparison === 'Equal' || comparison === 'NothingToCompare') {
                    continue;
                }
                if (comparison === 'Different') {
                    drafts.push({
                        ExpectedValue: instanceValue!,
                        FoundValue: confirmed!,
                        Confidence: 1,
                        AIPromptRunID: null,
                    });
                    continue;
                }
                const judge = this.judge();
                const judged =
                    judge == null
                        ? ({
                              Kind: 'CouldNotRun',
                              Reason: 'No equivalence assistant is registered on this server.',
                          } as const)
                        : await judge.SameFact(instanceValue!, confirmed!, { Statement: standard.Statement }, contextUser);
                if ('Kind' in judged) {
                    couldNotJudge += 1;
                    stdJudgeError = true;
                    if (failureKind == null || judged.Kind === 'CouldNotRun') {
                        failureKind = judged.Kind;
                        failureReason = judged.Reason;
                    }
                    continue;
                }
                if (!judged.Same) {
                    drafts.push({
                        ExpectedValue: instanceValue!,
                        FoundValue: confirmed!,
                        Confidence: judged.Confidence,
                        AIPromptRunID: judged.PromptRunID,
                    });
                }
            }

            if (!stdJudgeError) {
                updates.push({ StandardID: standard.ID, Drafts: drafts });
                discrepancies += drafts.length;
            }
        }

        const note = couldNotJudge > 0 ? VerifyCouldNotJudgeNote(couldNotJudge, failureReason) : null;
        return {
            Reviewable: true,
            Compared: compared,
            Discrepancies: discrepancies,
            CouldNotJudge: couldNotJudge,
            Note: note,
            FailureKind: failureKind,
            FailureReason: failureReason,
            Updates: updates,
        };
    }

    /** Evaluates and commits via {@link VerifierData.CommitStandards} (used in unit tests). */
    public async Run(
        run: VerifierRunRecord,
        contextUser: UserInfo,
    ): Promise<VerifyRunCounts & { Note: string | null }> {
        const evaluation = await this.Evaluate(run, contextUser);
        if (evaluation.Reviewable && evaluation.Updates.length > 0 && this.data.CommitStandards != null) {
            await this.data.CommitStandards(run, evaluation.Updates);
        }
        return {
            Compared: evaluation.Compared,
            Discrepancies: evaluation.Discrepancies,
            CouldNotJudge: evaluation.CouldNotJudge,
            Note: evaluation.Note,
        };
    }
}

/**
 * Verifies confirmed answers against active verify-capable bindings (plan Task 10, FR-8 Response Verifier).
 */
export class Verifier {
    /** Runs verification for `run` and persists discrepancies and run counts under application locks. */
    public static async Run(
        run: ReviewRunEntity,
        provider: IMetadataProvider,
        system: UserInfo,
        judgeOverride?: EquivalenceJudge | null,
    ): Promise<VerifyRunCounts> {
        const judgeResolver = (): EquivalenceJudge | null => {
            if (judgeOverride !== undefined) {
                return judgeOverride;
            }
            return CredentialingServices.IsRegistered('EquivalenceJudge')
                ? CredentialingServices.EquivalenceJudge
                : null;
        };
        const runRecord: VerifierRunRecord = {
            ID: run.ID,
            ApplicationID: run.ApplicationID,
            SubjectID: run.SubjectID,
            SectionID: run.SectionID,
            EvaluationRunID: run.EvaluationRunID,
        };
        const evaluation = await new VerifierWorker(
            new DatabaseVerifierData(provider, system, run.ApplicationID),
            judgeResolver,
        ).Evaluate(runRecord, system);

        await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(run.SubjectID, provider, system);
            await AuthoringLock.ForApplication(run.ApplicationID, provider, system);

            const freshRun = await provider.GetEntityObject<ReviewRunEntity>(CredentialingEntity.ReviewRun, system);
            if (!(await freshRun.InnerLoad(CompositeKey.FromID(run.ID)))) {
                throw new Error(`Review run ${run.ID} was not found.`);
            }
            if (evaluation.Reviewable) {
                await Verifier.WriteUpdates(runRecord, evaluation.Updates, scope);
            }
            freshRun.StandardsRead = evaluation.Compared;
            freshRun.RowsWritten = evaluation.Discrepancies;
            freshRun.RowsRefused = 0;
            freshRun.Note = evaluation.Note != null ? evaluation.Note.slice(0, 500) : null;
            if (freshRun.Status === 'Pending' || freshRun.Status === 'Running') {
                const now = new Date();
                freshRun.StartedAt = freshRun.StartedAt ?? now;
                freshRun.ClaimID = null;
                freshRun.ClaimedAt = null;
                if (!evaluation.Reviewable) {
                    freshRun.Status = 'Could Not Run';
                    freshRun.FinishedAt = now;
                } else if (evaluation.CouldNotJudge > 0) {
                    freshRun.Status = evaluation.FailureKind === 'Failed' ? 'Failed' : 'Could Not Run';
                } else {
                    freshRun.Status = 'Complete';
                    freshRun.FinishedAt = now;
                }
            }
            await scope.Save(freshRun);
        });

        return {
            Compared: evaluation.Compared,
            Discrepancies: evaluation.Discrepancies,
            CouldNotJudge: evaluation.CouldNotJudge,
        };
    }

    /** Writes discrepancy updates inside an existing locked `OperationWriteScope`. */
    public static async WriteUpdates(
        run: VerifierRunRecord,
        updates: ReadonlyArray<{ StandardID: string; Drafts: readonly DiscrepancyDraft[] }>,
        scope: OperationWriteScope,
    ): Promise<void> {
        for (const item of updates) {
            await ObservationWriter.WriteDiscrepancies(
                {
                    ID: run.ID,
                    ApplicationID: run.ApplicationID,
                    SubjectID: run.SubjectID,
                    EvaluationRunID: run.EvaluationRunID,
                },
                item.StandardID,
                item.Drafts,
                scope,
            );
        }
    }

    /** Evaluates a verify run outside any transaction using `SystemUser` (called by `DatabaseReviewRunData`). */
    public static EvaluateForWorker(
        run: VerifierRunRecord,
        provider: IMetadataProvider,
        judge: EquivalenceJudge | null,
        contextUser: UserInfo,
    ): Promise<VerifierEvaluation> {
        const system = SystemUser.Get(PURPOSE);
        return new VerifierWorker(new DatabaseVerifierData(provider, system, run.ApplicationID), () => judge).Evaluate(
            run,
            contextUser,
        );
    }
}
