import { RunView, type IMetadataProvider } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { DEFAULT_EVAL_GIVE_UP_AGE_MS, EngineConfigGateway } from '@mj-biz-apps/caliber-server';
import {
    CALIBER_ASSESSMENT_ENTITY,
    CALIBER_ASSESSMENT_SESSION_ENTITY,
    CALIBER_INVITE_SCOPE_ENTITY,
    INTERVIEW_STANDARD_ENTITY,
    NewestVisitInvite,
    RUBRIC_CRITERION_ENTITY,
    RUBRIC_EVALUATION_ENTITY,
    RUBRIC_EVALUATION_SCORE_ENTITY,
    RUBRIC_SCALE_LEVEL_ENTITY,
    SimpleRead,
    VISIT_INTERVIEW_INVITE_ENTITY,
    VisitInterviewInvites,
    type ResolvedStepLimits,
} from '@mj-biz-apps/credentialing-caliber-actions';
import { CredentialingEntity, type VisitInterviewState } from '@mj-biz-apps/credentialing-core';
import {
    BaseVisitInterviewProvider,
    QuoteSql,
    SystemUser,
    VISIT_INTERVIEW_PROVIDER_KEY,
    type VisitInterviewReading,
    type VisitInterviewResult,
    type VisitInterviewSendOutcome,
} from '@mj-biz-apps/credentialing-core-entities-server';
import {
    BuildCriterionScores,
    MapVisitAnswers,
    type RubricCriterionRow,
    type RubricEvaluationScoreRow,
    type RubricScaleLevelRow,
} from './VisitInterviewResults.js';

/** How long a claimed invite with `SentAt = null` counts as `Sending` before falling back. */
const SENDING_WINDOW_MS = 5 * 60_000;

/** Raw standard + mapping rows loaded for `TopicStandardIDs`. */
export interface VisitTopicData {
    Standards: Array<{ ID: string; ResponseType: string }>;
    Mappings: Array<{ StandardID: string; CaliberStepID: string }>;
}

/** Minimal `SiteVisitInterview` row needed for `States`. */
export interface VisitInterviewDueRow {
    ID: string;
    DueAt: Date;
}

/** Minimal `VisitInterviewInvite` row needed for `States` and `Results`. */
export interface VisitInviteReadRow {
    ID: string;
    SiteVisitInterviewID: string;
    InviteScopeID: string | null;
    SentAt: Date | null;
    CreatedAt: Date;
}

/** Minimal `Caliber: Assessment Sessions` row needed for `States` and `Results`. */
export interface VisitSessionReadRow {
    ID: string;
    SubjectID: string;
    Status: string;
    ResumeTokenExpiresAt: Date | null;
    CompletedAt: Date | null;
    CreatedAt: Date;
}

/** Minimal `Caliber: Invite Scopes` row needed for `States`. */
export interface VisitScopeReadRow {
    ID: string;
    SubjectID: string;
    Status: string;
}

/** Minimal `Caliber: Assessments` row needed for `Results`. */
export interface VisitAssessmentRow {
    ID: string;
    AssessmentSessionID: string;
    RubricVersionID: string | null;
    RubricEvaluationID: string | null;
    Evidence: string | null;
    CreatedAt: Date;
}

/** All rows `States` needs, loaded in a fixed number of queries. */
export interface VisitStateReadData {
    Interviews: VisitInterviewDueRow[];
    Invites: VisitInviteReadRow[];
    Sessions: VisitSessionReadRow[];
    Scopes: VisitScopeReadRow[];
}

/** All rows `Results` needs, loaded in a fixed number of queries. */
export interface VisitResultReadData {
    Invites: VisitInviteReadRow[];
    Sessions: VisitSessionReadRow[];
    Assessments: VisitAssessmentRow[];
    Scores: RubricEvaluationScoreRow[];
    Criteria: RubricCriterionRow[];
    ScaleLevels: RubricScaleLevelRow[];
}

/** Test seams for {@link VisitInterviewProvider}. */
export interface VisitInterviewProviderSeams {
    Now?: () => Date;
    ResolveProtocol?: (stepID: string, provider: IMetadataProvider) => Promise<ResolvedStepLimits>;
    LoadTopicData?: (programVersionID: string, provider: IMetadataProvider) => Promise<VisitTopicData>;
    LoadStateData?: (interviewIDs: readonly string[], provider: IMetadataProvider) => Promise<VisitStateReadData>;
    LoadResultData?: (interviewIDs: readonly string[], provider: IMetadataProvider) => Promise<VisitResultReadData>;
}

function deduplicateIDs(ids: readonly string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of ids) {
        const lower = id.toLowerCase();
        if (!seen.has(lower)) {
            seen.add(lower);
            out.push(id);
        }
    }
    return out;
}

function newestByCreatedAtThenId<T extends { ID: string; CreatedAt: Date }>(rows: readonly T[]): T | null {
    if (rows.length === 0) {
        return null;
    }
    let best = rows[0];
    for (let i = 1; i < rows.length; i++) {
        const cur = rows[i];
        const diff = cur.CreatedAt.getTime() - best.CreatedAt.getTime();
        if (diff > 0 || (diff === 0 && cur.ID.toLowerCase().localeCompare(best.ID.toLowerCase()) > 0)) {
            best = cur;
        }
    }
    return best;
}

function evaluateInterviewState(
    dueAt: Date | null,
    interviewInvites: readonly VisitInviteReadRow[],
    sessionsByInvite: ReadonlyMap<string, VisitSessionReadRow[]>,
    activeScopeByInvite: ReadonlySet<string>,
    nowMs: number,
): VisitInterviewReading {
    // Newest Evaluated session across ALL invites of the interview.
    const allEvaluated: VisitSessionReadRow[] = [];
    for (const inv of interviewInvites) {
        const invSessions = sessionsByInvite.get(inv.ID.toLowerCase()) ?? [];
        for (const s of invSessions) {
            if (s.Status === 'Evaluated') {
                allEvaluated.push(s);
            }
        }
    }
    const newestEvaluated = newestByCreatedAtThenId(allEvaluated);
    const answersReference = newestEvaluated?.ID ?? null;

    const newest = NewestVisitInvite(interviewInvites);
    if (newest == null) {
        return { State: 'Not Sent', AnswersReference: answersReference };
    }

    const newestSessions = sessionsByInvite.get(newest.ID.toLowerCase()) ?? [];
    // Pending and Failed sessions count as no session.
    const activeSessions = newestSessions.filter((s) => s.Status === 'Active');
    const completedSessions = newestSessions.filter((s) => s.Status === 'Completed');
    const evaluatedOnNewest = newestSessions.some((s) => s.Status === 'Evaluated');
    const hasSubstantiveSession = activeSessions.length > 0 || completedSessions.length > 0 || evaluatedOnNewest;

    const activeReturnable = activeSessions.some(
        (s) => s.ResumeTokenExpiresAt == null || s.ResumeTokenExpiresAt.getTime() > nowMs,
    );
    const activePastReturn = activeSessions.some(
        (s) => s.ResumeTokenExpiresAt != null && s.ResumeTokenExpiresAt.getTime() <= nowMs,
    );
    const completedYoung = completedSessions.some((s) => {
        const ref = s.CompletedAt ?? s.CreatedAt;
        return nowMs - ref.getTime() < DEFAULT_EVAL_GIVE_UP_AGE_MS;
    });
    const completedOld = completedSessions.some((s) => {
        const ref = s.CompletedAt ?? s.CreatedAt;
        return nowMs - ref.getTime() >= DEFAULT_EVAL_GIVE_UP_AGE_MS;
    });
    const linkActive = activeScopeByInvite.has(newest.ID.toLowerCase());
    const notYetDue = dueAt != null && dueAt.getTime() > nowMs;

    let state: VisitInterviewState;
    if (activeReturnable) {
        state = 'In Progress';
    } else if (activePastReturn || completedYoung) {
        state = 'Scoring';
    } else if (evaluatedOnNewest) {
        state = 'Finished';
    } else if (!hasSubstantiveSession && newest.SentAt == null && nowMs - newest.CreatedAt.getTime() < SENDING_WINDOW_MS) {
        state = 'Sending';
    } else if (!hasSubstantiveSession && newest.SentAt != null && linkActive && notYetDue) {
        state = 'Sent';
    } else if (answersReference != null) {
        state = 'Finished';
    } else if (completedOld) {
        state = 'Failed';
    } else if (!hasSubstantiveSession && newest.SentAt != null && linkActive) {
        state = 'Sent';
    } else {
        state = 'Not Sent';
    }

    return { State: state, AnswersReference: answersReference };
}

/**
 * Implements Credentialing's {@link BaseVisitInterviewProvider} on top of BizApps Caliber:
 * lists eligible staff-interview topics, delegates sending and link revocation to
 * {@link VisitInterviewInvites}, and reads live states and scored answers in a fixed number of
 * system-user queries.
 */
@RegisterClass(BaseVisitInterviewProvider, VISIT_INTERVIEW_PROVIDER_KEY)
export class VisitInterviewProvider extends BaseVisitInterviewProvider {
    public static readonly Seams: VisitInterviewProviderSeams = {};

    public async TopicStandardIDs(programVersionID: string, provider: IMetadataProvider): Promise<string[]> {
        const data = await (VisitInterviewProvider.Seams.LoadTopicData ?? VisitInterviewProvider.loadTopicData)(
            programVersionID,
            provider,
        );
        const mappingByStandard = new Map<string, string>();
        for (const m of data.Mappings) {
            mappingByStandard.set(m.StandardID.toLowerCase(), m.CaliberStepID);
        }
        const candidates = data.Standards.filter(
            (s) => s.ResponseType !== 'Assessment' && mappingByStandard.has(s.ID.toLowerCase()),
        );
        if (candidates.length === 0) {
            return [];
        }

        const resolveProtocol = VisitInterviewProvider.Seams.ResolveProtocol
            ?? ((stepID, prov) =>
                new EngineConfigGateway().ResolveProtocol(
                    stepID,
                    SystemUser.Get('Resolving Caliber Steps for site visit interview topics'),
                    prov,
                ));

        const stepLimits = new Map<string, ResolvedStepLimits>();
        const distinctSteps = deduplicateIDs(
            candidates.map((c) => mappingByStandard.get(c.ID.toLowerCase())!),
        );
        for (const stepID of distinctSteps) {
            const resolved = await resolveProtocol(stepID, provider);
            stepLimits.set(stepID.toLowerCase(), resolved);
        }

        const eligible: string[] = [];
        for (const std of candidates) {
            const stepID = mappingByStandard.get(std.ID.toLowerCase())!;
            if (stepLimits.get(stepID.toLowerCase())?.maxAttempts === 1) {
                eligible.push(std.ID);
            }
        }
        return eligible;
    }

    public SendFirst(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<ReadonlyMap<string, VisitInterviewSendOutcome>> {
        return VisitInterviewInvites.SendFirst(interviewIDs, provider);
    }

    public SendAgain(interviewID: string, provider: IMetadataProvider): Promise<VisitInterviewSendOutcome> {
        return VisitInterviewInvites.SendAgain(interviewID, provider);
    }

    public TurnOffCancelled(interviewIDs: readonly string[], provider: IMetadataProvider): Promise<void> {
        return VisitInterviewInvites.TurnOffCancelled(interviewIDs, provider);
    }

    public async States(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<ReadonlyMap<string, VisitInterviewReading>> {
        const result = new Map<string, VisitInterviewReading>();
        const uniqueIDs = deduplicateIDs(interviewIDs);
        if (uniqueIDs.length === 0) {
            return result;
        }
        const data = await (VisitInterviewProvider.Seams.LoadStateData ?? VisitInterviewProvider.loadStateData)(
            uniqueIDs,
            provider,
        );
        const nowMs = (VisitInterviewProvider.Seams.Now ?? (() => new Date()))().getTime();

        const dueByInterview = new Map<string, Date>();
        for (const row of data.Interviews) {
            dueByInterview.set(row.ID.toLowerCase(), row.DueAt);
        }
        const invitesByInterview = new Map<string, VisitInviteReadRow[]>();
        for (const inv of data.Invites) {
            const key = inv.SiteVisitInterviewID.toLowerCase();
            const list = invitesByInterview.get(key) ?? [];
            list.push(inv);
            invitesByInterview.set(key, list);
        }
        const sessionsByInvite = new Map<string, VisitSessionReadRow[]>();
        for (const sess of data.Sessions) {
            const key = sess.SubjectID.toLowerCase();
            const list = sessionsByInvite.get(key) ?? [];
            list.push(sess);
            sessionsByInvite.set(key, list);
        }
        const activeScopeByInvite = new Set<string>();
        for (const scope of data.Scopes) {
            if (scope.Status === 'Active') {
                activeScopeByInvite.add(scope.SubjectID.toLowerCase());
            }
        }

        for (const id of uniqueIDs) {
            const lower = id.toLowerCase();
            result.set(
                lower,
                evaluateInterviewState(
                    dueByInterview.get(lower) ?? null,
                    invitesByInterview.get(lower) ?? [],
                    sessionsByInvite,
                    activeScopeByInvite,
                    nowMs,
                ),
            );
        }
        return result;
    }

    public async Results(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<VisitInterviewResult[]> {
        const uniqueIDs = deduplicateIDs(interviewIDs);
        if (uniqueIDs.length === 0) {
            return [];
        }
        const data = await (VisitInterviewProvider.Seams.LoadResultData ?? VisitInterviewProvider.loadResultData)(
            uniqueIDs,
            provider,
        );

        const invitesByInterview = new Map<string, VisitInviteReadRow[]>();
        for (const inv of data.Invites) {
            const key = inv.SiteVisitInterviewID.toLowerCase();
            const list = invitesByInterview.get(key) ?? [];
            list.push(inv);
            invitesByInterview.set(key, list);
        }
        const evaluatedByInvite = new Map<string, VisitSessionReadRow[]>();
        for (const sess of data.Sessions) {
            if (sess.Status !== 'Evaluated') {
                continue;
            }
            const key = sess.SubjectID.toLowerCase();
            const list = evaluatedByInvite.get(key) ?? [];
            list.push(sess);
            evaluatedByInvite.set(key, list);
        }
        const assessmentsBySession = new Map<string, VisitAssessmentRow[]>();
        for (const a of data.Assessments) {
            const key = a.AssessmentSessionID.toLowerCase();
            const list = assessmentsBySession.get(key) ?? [];
            list.push(a);
            assessmentsBySession.set(key, list);
        }
        const scoresByEvaluation = new Map<string, RubricEvaluationScoreRow[]>();
        for (const score of data.Scores) {
            const key = score.EvaluationID.toLowerCase();
            const list = scoresByEvaluation.get(key) ?? [];
            list.push(score);
            scoresByEvaluation.set(key, list);
        }
        const criteriaByVersion = new Map<string, RubricCriterionRow[]>();
        for (const c of data.Criteria) {
            const key = c.RubricVersionID.toLowerCase();
            const list = criteriaByVersion.get(key) ?? [];
            list.push(c);
            criteriaByVersion.set(key, list);
        }

        const results: VisitInterviewResult[] = [];
        for (const interviewID of uniqueIDs) {
            const interviewInvites = invitesByInterview.get(interviewID.toLowerCase()) ?? [];
            const evaluatedSessions = interviewInvites.flatMap(
                (inv) => evaluatedByInvite.get(inv.ID.toLowerCase()) ?? [],
            );
            const chosenSession = newestByCreatedAtThenId(evaluatedSessions);
            if (chosenSession == null) {
                continue;
            }
            const completedAssessments = assessmentsBySession.get(chosenSession.ID.toLowerCase()) ?? [];
            const chosenAssessment = newestByCreatedAtThenId(completedAssessments);
            if (chosenAssessment == null) {
                throw new Error(`Evaluated session ${chosenSession.ID} has no completed assessment.`);
            }
            if (chosenAssessment.RubricEvaluationID == null) {
                results.push({
                    SiteVisitInterviewID: interviewID,
                    AnswersReference: chosenSession.ID,
                    Answers: [],
                });
                continue;
            }
            const versionCriteria = chosenAssessment.RubricVersionID == null
                ? []
                : criteriaByVersion.get(chosenAssessment.RubricVersionID.toLowerCase()) ?? [];
            const evalScores = scoresByEvaluation.get(chosenAssessment.RubricEvaluationID.toLowerCase()) ?? [];
            const criterionScores = BuildCriterionScores(versionCriteria, evalScores, data.ScaleLevels);
            results.push({
                SiteVisitInterviewID: interviewID,
                AnswersReference: chosenSession.ID,
                Answers: MapVisitAnswers(chosenAssessment.Evidence, criterionScores),
            });
        }
        return results;
    }

    private static async loadTopicData(programVersionID: string, provider: IMetadataProvider): Promise<VisitTopicData> {
        const system = SystemUser.Get('Reading standards for site visit interview topics');
        const standards = await SimpleRead<{ ID: string; ResponseType: string }>(
            provider,
            system,
            CredentialingEntity.Standard,
            `ProgramVersionID = '${QuoteSql(programVersionID)}' AND ResponseType <> N'Assessment'`,
            ['ID', 'ResponseType'],
            'Sequence ASC',
        );
        if (standards.length === 0) {
            return { Standards: [], Mappings: [] };
        }
        const idList = standards.map((s) => `'${QuoteSql(s.ID)}'`).join(',');
        const mappings = await SimpleRead<{ StandardID: string; CaliberStepID: string }>(
            provider,
            system,
            INTERVIEW_STANDARD_ENTITY,
            `StandardID IN (${idList})`,
            ['StandardID', 'CaliberStepID'],
        );
        return { Standards: standards, Mappings: mappings };
    }

    private static async loadStateData(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<VisitStateReadData> {
        const system = SystemUser.Get('Reading live states of site visit interviews');
        const idList = interviewIDs.map((id) => `'${QuoteSql(id)}'`).join(',');
        const [interviewsRes, invitesRes] = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.SiteVisitInterview,
                    ExtraFilter: `ID IN (${idList})`,
                    Fields: ['ID', 'DueAt'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: VISIT_INTERVIEW_INVITE_ENTITY,
                    ExtraFilter: `SiteVisitInterviewID IN (${idList})`,
                    Fields: ['ID', 'SiteVisitInterviewID', 'InviteScopeID', 'SentAt', '__mj_CreatedAt'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        if (!interviewsRes?.Success || !invitesRes?.Success) {
            const msg = interviewsRes?.ErrorMessage || invitesRes?.ErrorMessage || 'unknown error';
            throw new Error(`Reading site visit interview state data failed: ${msg}`);
        }
        const rawInterviews = (interviewsRes.Results ?? []) as Array<{ ID: string; DueAt: Date | string }>;
        const rawInvites = (invitesRes.Results ?? []) as Array<{
            ID: string;
            SiteVisitInterviewID: string;
            InviteScopeID: string | null;
            SentAt: Date | string | null;
            __mj_CreatedAt: Date | string;
        }>;
        const interviews: VisitInterviewDueRow[] = rawInterviews.map((r) => ({ ID: r.ID, DueAt: new Date(r.DueAt) }));
        const invites: VisitInviteReadRow[] = rawInvites.map((r) => ({
            ID: r.ID,
            SiteVisitInterviewID: r.SiteVisitInterviewID,
            InviteScopeID: r.InviteScopeID ?? null,
            SentAt: r.SentAt == null ? null : new Date(r.SentAt),
            CreatedAt: new Date(r.__mj_CreatedAt),
        }));
        if (invites.length === 0) {
            return { Interviews: interviews, Invites: [], Sessions: [], Scopes: [] };
        }

        const subjectList = invites.map((i) => `N'${QuoteSql(i.ID)}'`).join(',');
        const subjectFilter = `SubjectEntityName = N'${QuoteSql(VISIT_INTERVIEW_INVITE_ENTITY)}' AND SubjectID IN (${subjectList})`;
        const [sessionsRes, scopesRes] = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            [
                {
                    EntityName: CALIBER_ASSESSMENT_SESSION_ENTITY,
                    ExtraFilter: subjectFilter,
                    Fields: ['ID', 'SubjectID', 'Status', 'ResumeTokenExpiresAt', 'CompletedAt', '__mj_CreatedAt'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CALIBER_INVITE_SCOPE_ENTITY,
                    ExtraFilter: subjectFilter,
                    Fields: ['ID', 'SubjectID', 'Status'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        if (!sessionsRes?.Success || !scopesRes?.Success) {
            const msg = sessionsRes?.ErrorMessage || scopesRes?.ErrorMessage || 'unknown error';
            throw new Error(`Reading Caliber sessions and scopes for site visit interviews failed: ${msg}`);
        }
        const rawSessions = (sessionsRes.Results ?? []) as Array<{
            ID: string;
            SubjectID: string;
            Status: string;
            ResumeTokenExpiresAt: Date | string | null;
            CompletedAt: Date | string | null;
            __mj_CreatedAt: Date | string;
        }>;
        const rawScopes = (scopesRes.Results ?? []) as VisitScopeReadRow[];
        return {
            Interviews: interviews,
            Invites: invites,
            Sessions: rawSessions.map((s) => ({
                ID: s.ID,
                SubjectID: s.SubjectID,
                Status: s.Status,
                ResumeTokenExpiresAt: s.ResumeTokenExpiresAt == null ? null : new Date(s.ResumeTokenExpiresAt),
                CompletedAt: s.CompletedAt == null ? null : new Date(s.CompletedAt),
                CreatedAt: new Date(s.__mj_CreatedAt),
            })),
            Scopes: rawScopes,
        };
    }

    private static async loadResultData(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<VisitResultReadData> {
        const system = SystemUser.Get('Reading scored answers of site visit interviews');
        const idList = interviewIDs.map((id) => `'${QuoteSql(id)}'`).join(',');
        const rawInvites = await SimpleRead<{
            ID: string;
            SiteVisitInterviewID: string;
            InviteScopeID: string | null;
            SentAt: Date | string | null;
            __mj_CreatedAt: Date | string;
        }>(
            provider,
            system,
            VISIT_INTERVIEW_INVITE_ENTITY,
            `SiteVisitInterviewID IN (${idList})`,
            ['ID', 'SiteVisitInterviewID', 'InviteScopeID', 'SentAt', '__mj_CreatedAt'],
        );
        const invites: VisitInviteReadRow[] = rawInvites.map((r) => ({
            ID: r.ID,
            SiteVisitInterviewID: r.SiteVisitInterviewID,
            InviteScopeID: r.InviteScopeID ?? null,
            SentAt: r.SentAt == null ? null : new Date(r.SentAt),
            CreatedAt: new Date(r.__mj_CreatedAt),
        }));
        if (invites.length === 0) {
            return { Invites: [], Sessions: [], Assessments: [], Scores: [], Criteria: [], ScaleLevels: [] };
        }

        const subjectList = invites.map((i) => `N'${QuoteSql(i.ID)}'`).join(',');
        const rawSessions = await SimpleRead<{
            ID: string;
            SubjectID: string;
            Status: string;
            ResumeTokenExpiresAt: Date | string | null;
            CompletedAt: Date | string | null;
            __mj_CreatedAt: Date | string;
        }>(
            provider,
            system,
            CALIBER_ASSESSMENT_SESSION_ENTITY,
            `SubjectEntityName = N'${QuoteSql(VISIT_INTERVIEW_INVITE_ENTITY)}' AND SubjectID IN (${subjectList}) AND Status = N'Evaluated'`,
            ['ID', 'SubjectID', 'Status', 'ResumeTokenExpiresAt', 'CompletedAt', '__mj_CreatedAt'],
        );
        const sessions: VisitSessionReadRow[] = rawSessions.map((s) => ({
            ID: s.ID,
            SubjectID: s.SubjectID,
            Status: s.Status,
            ResumeTokenExpiresAt: s.ResumeTokenExpiresAt == null ? null : new Date(s.ResumeTokenExpiresAt),
            CompletedAt: s.CompletedAt == null ? null : new Date(s.CompletedAt),
            CreatedAt: new Date(s.__mj_CreatedAt),
        }));
        if (sessions.length === 0) {
            return { Invites: invites, Sessions: [], Assessments: [], Scores: [], Criteria: [], ScaleLevels: [] };
        }

        // Only fetch assessments for the newest Evaluated session of each interview.
        const invitesByInterview = new Map<string, VisitInviteReadRow[]>();
        for (const inv of invites) {
            const key = inv.SiteVisitInterviewID.toLowerCase();
            const list = invitesByInterview.get(key) ?? [];
            list.push(inv);
            invitesByInterview.set(key, list);
        }
        const sessionsByInvite = new Map<string, VisitSessionReadRow[]>();
        for (const s of sessions) {
            const key = s.SubjectID.toLowerCase();
            const list = sessionsByInvite.get(key) ?? [];
            list.push(s);
            sessionsByInvite.set(key, list);
        }
        const chosenSessionIDs: string[] = [];
        for (const ivID of interviewIDs) {
            const invs = invitesByInterview.get(ivID.toLowerCase()) ?? [];
            const chosen = newestByCreatedAtThenId(
                invs.flatMap((inv) => sessionsByInvite.get(inv.ID.toLowerCase()) ?? []),
            );
            if (chosen != null) {
                chosenSessionIDs.push(chosen.ID);
            }
        }
        if (chosenSessionIDs.length === 0) {
            return { Invites: invites, Sessions: sessions, Assessments: [], Scores: [], Criteria: [], ScaleLevels: [] };
        }

        const sessionList = deduplicateIDs(chosenSessionIDs).map((id) => `'${QuoteSql(id)}'`).join(',');
        const rawAssessments = await SimpleRead<{
            ID: string;
            AssessmentSessionID: string;
            RubricVersionID: string | null;
            RubricEvaluationID: string | null;
            Evidence: string | null;
            __mj_CreatedAt: Date | string;
        }>(
            provider,
            system,
            CALIBER_ASSESSMENT_ENTITY,
            `AssessmentSessionID IN (${sessionList}) AND Status = N'Completed'`,
            ['ID', 'AssessmentSessionID', 'RubricVersionID', 'RubricEvaluationID', 'Evidence', '__mj_CreatedAt'],
        );
        const assessments: VisitAssessmentRow[] = rawAssessments.map((a) => ({
            ID: a.ID,
            AssessmentSessionID: a.AssessmentSessionID,
            RubricVersionID: a.RubricVersionID ?? null,
            RubricEvaluationID: a.RubricEvaluationID ?? null,
            Evidence: a.Evidence ?? null,
            CreatedAt: new Date(a.__mj_CreatedAt),
        }));

        const evalIDs = deduplicateIDs(
            assessments.map((a) => a.RubricEvaluationID).filter((id): id is string => id != null),
        );
        if (evalIDs.length === 0) {
            return { Invites: invites, Sessions: sessions, Assessments: assessments, Scores: [], Criteria: [], ScaleLevels: [] };
        }

        // If any assessment has RubricEvaluationID without RubricVersionID, resolve RubricVersionID from the evaluation row.
        const evalIDsMissingVersion = deduplicateIDs(
            assessments
                .filter((a) => a.RubricEvaluationID != null && a.RubricVersionID == null)
                .map((a) => a.RubricEvaluationID!),
        );
        if (evalIDsMissingVersion.length > 0) {
            const evalRows = await SimpleRead<{ ID: string; RubricVersionID: string }>(
                provider,
                system,
                RUBRIC_EVALUATION_ENTITY,
                `ID IN (${evalIDsMissingVersion.map((id) => `'${QuoteSql(id)}'`).join(',')})`,
                ['ID', 'RubricVersionID'],
            );
            const versionByEval = new Map(evalRows.map((e) => [e.ID.toLowerCase(), e.RubricVersionID]));
            for (const a of assessments) {
                if (a.RubricEvaluationID != null && a.RubricVersionID == null) {
                    a.RubricVersionID = versionByEval.get(a.RubricEvaluationID.toLowerCase()) ?? null;
                }
            }
        }

        const versionIDs = deduplicateIDs(
            assessments.map((a) => a.RubricVersionID).filter((id): id is string => id != null),
        );
        const evalList = evalIDs.map((id) => `'${QuoteSql(id)}'`).join(',');
        const batchParams = [
            {
                EntityName: RUBRIC_EVALUATION_SCORE_ENTITY,
                ExtraFilter: `EvaluationID IN (${evalList})`,
                Fields: ['EvaluationID', 'CriterionID', 'ScaleLevelID', 'RawValue', 'IsNotApplicable', 'Rationale'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple' as const,
            },
            ...(versionIDs.length > 0
                ? [
                      {
                          EntityName: RUBRIC_CRITERION_ENTITY,
                          ExtraFilter: `RubricVersionID IN (${versionIDs.map((id) => `'${QuoteSql(id)}'`).join(',')})`,
                          Fields: ['ID', 'RubricVersionID', 'ParentID', 'Key', 'Name', 'NodeType', 'ScaleID', 'Sequence'],
                          IgnoreMaxRows: true,
                          SkipTotalRowCount: true,
                          BypassCache: true,
                          ResultType: 'simple' as const,
                      },
                  ]
                : []),
        ];
        const batchRes = await RunView.FromMetadataProvider(provider).RunViews<unknown>(batchParams, system);
        const failed = batchRes.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Reading rubric evaluation scores and criteria failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }
        const scores = (batchRes[0]?.Results ?? []) as RubricEvaluationScoreRow[];
        const criteria = (versionIDs.length > 0 ? (batchRes[1]?.Results ?? []) : []) as RubricCriterionRow[];

        const scaleIDs = deduplicateIDs(
            criteria.map((c) => c.ScaleID).filter((id): id is string => id != null),
        );
        const scaleLevels = scaleIDs.length === 0
            ? []
            : await SimpleRead<RubricScaleLevelRow>(
                  provider,
                  system,
                  RUBRIC_SCALE_LEVEL_ENTITY,
                  `ScaleID IN (${scaleIDs.map((id) => `'${QuoteSql(id)}'`).join(',')})`,
                  ['ID', 'ScaleID', 'Label', 'NormalizedValue', 'Sequence'],
              );

        return {
            Invites: invites,
            Sessions: sessions,
            Assessments: assessments,
            Scores: scores,
            Criteria: criteria,
            ScaleLevels: scaleLevels,
        };
    }
}
