import { LogError, type IMetadataProvider } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { DEFAULT_EVAL_GIVE_UP_AGE_MS, EngineConfigGateway } from '@mj-biz-apps/caliber-server';
import {
    CALIBER_ASSESSMENT_ENTITY,
    CALIBER_ASSESSMENT_SESSION_ENTITY,
    CALIBER_INVITE_SCOPE_ENTITY,
    DeduplicateIDs,
    INTERVIEW_STANDARD_ENTITY,
    NewestByCreatedAtThenID,
    RUBRIC_CRITERION_ENTITY,
    RUBRIC_EVALUATION_ENTITY,
    RUBRIC_EVALUATION_SCORE_ENTITY,
    RUBRIC_SCALE_LEVEL_ENTITY,
    SimpleRead,
    VISIT_INTERVIEW_INVITE_ENTITY,
    VisitInterviewInvites,
    type ResolvedStepLimits,
} from '@mj-biz-apps/credentialing-caliber-actions';
import { CredentialingEntity, type VisitInterviewSendOutcome, type VisitInterviewState } from '@mj-biz-apps/credentialing-core';
import {
    BaseVisitInterviewProvider,
    QuoteSql,
    SystemUser,
    VISIT_INTERVIEW_PROVIDER_KEY,
    type VisitInterviewReading,
    type VisitInterviewResult,
} from '@mj-biz-apps/credentialing-core-entities-server';
import {
    BuildCriterionScores,
    MapVisitAnswers,
    OrderRubricCriteria,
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
    /** When the row last changed. Every request and resend saves it, so an older invite belongs to an earlier request. */
    UpdatedAt: Date;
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

interface RawInviteRow {
    ID: string;
    SiteVisitInterviewID: string;
    InviteScopeID: string | null;
    SentAt: Date | string | null;
    __mj_CreatedAt: Date | string;
}

interface RawSessionRow {
    ID: string;
    SubjectID: string;
    Status: string;
    ResumeTokenExpiresAt: Date | string | null;
    CompletedAt: Date | string | null;
    __mj_CreatedAt: Date | string;
}

function evaluateInterviewState(
    interview: VisitInterviewDueRow | null,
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
    const newestEvaluated = NewestByCreatedAtThenID(allEvaluated);
    const answersReference = newestEvaluated?.ID ?? null;

    const newest = NewestByCreatedAtThenID(interviewInvites);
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
    const notYetDue = interview != null && interview.DueAt.getTime() > nowMs;
    // The interview was sent again after this invite, and the new link has not been claimed or could not be:
    // the earlier link says nothing about the current request, so it is never 'Sending' or 'Sent'.
    const fromEarlierRequest = interview != null && newest.CreatedAt.getTime() < interview.UpdatedAt.getTime();
    const awaitsPerson = !hasSubstantiveSession && !fromEarlierRequest;

    let state: VisitInterviewState;
    if (activeReturnable) {
        state = 'In Progress';
    } else if (activePastReturn || completedYoung) {
        state = 'Scoring';
    } else if (evaluatedOnNewest) {
        state = 'Finished';
    } else if (awaitsPerson && newest.SentAt == null && nowMs - newest.CreatedAt.getTime() < SENDING_WINDOW_MS) {
        state = 'Sending';
    } else if (awaitsPerson && newest.SentAt != null && linkActive && notYetDue) {
        state = 'Sent';
    } else if (answersReference != null) {
        state = 'Finished';
    } else if (completedOld) {
        state = 'Failed';
    } else if (awaitsPerson && newest.SentAt != null && linkActive) {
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
        const candidates: Array<{ ID: string; StepID: string }> = [];
        for (const s of data.Standards) {
            if (s.ResponseType === 'Assessment') {
                continue;
            }
            const stepID = mappingByStandard.get(s.ID.toLowerCase());
            if (stepID != null) {
                candidates.push({ ID: s.ID, StepID: stepID });
            }
        }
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
        const distinctSteps = DeduplicateIDs(candidates.map((c) => c.StepID));
        for (const stepID of distinctSteps) {
            try {
                stepLimits.set(stepID.toLowerCase(), await resolveProtocol(stepID, provider));
            } catch (err: unknown) {
                // The caller can only say that the questions could not be checked; name the Step to fix here.
                LogError(`Credentialing Caliber: the settings of Caliber Step ${stepID} could not be resolved for site visit interviews.`);
                throw err;
            }
        }

        const eligible: string[] = [];
        for (const candidate of candidates) {
            if (stepLimits.get(candidate.StepID.toLowerCase())?.maxAttempts === 1) {
                eligible.push(candidate.ID);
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
        const uniqueIDs = DeduplicateIDs(interviewIDs);
        if (uniqueIDs.length === 0) {
            return result;
        }
        const data = await (VisitInterviewProvider.Seams.LoadStateData ?? VisitInterviewProvider.loadStateData)(
            uniqueIDs,
            provider,
        );
        const nowMs = (VisitInterviewProvider.Seams.Now ?? (() => new Date()))().getTime();

        const interviewByID = new Map(data.Interviews.map((row) => [row.ID.toLowerCase(), row]));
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
                    interviewByID.get(lower) ?? null,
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
        const uniqueIDs = DeduplicateIDs(interviewIDs);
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
            const chosenSession = NewestByCreatedAtThenID(evaluatedSessions);
            if (chosenSession == null) {
                continue;
            }
            const completedAssessments = assessmentsBySession.get(chosenSession.ID.toLowerCase()) ?? [];
            const chosenAssessment = NewestByCreatedAtThenID(completedAssessments);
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
            if (OrderRubricCriteria(versionCriteria).length === 0) {
                throw new Error(
                    `Rubric evaluation ${chosenAssessment.RubricEvaluationID} for session ${chosenSession.ID} has no rubric criteria.`,
                );
            }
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

    private static mapInviteRow(row: RawInviteRow): VisitInviteReadRow {
        return {
            ID: row.ID,
            SiteVisitInterviewID: row.SiteVisitInterviewID,
            InviteScopeID: row.InviteScopeID ?? null,
            SentAt: row.SentAt == null ? null : new Date(row.SentAt),
            CreatedAt: new Date(row.__mj_CreatedAt),
        };
    }

    private static mapSessionRow(row: RawSessionRow): VisitSessionReadRow {
        return {
            ID: row.ID,
            SubjectID: row.SubjectID,
            Status: row.Status,
            ResumeTokenExpiresAt: row.ResumeTokenExpiresAt == null ? null : new Date(row.ResumeTokenExpiresAt),
            CompletedAt: row.CompletedAt == null ? null : new Date(row.CompletedAt),
            CreatedAt: new Date(row.__mj_CreatedAt),
        };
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
        const [rawInterviews, rawInvites] = await Promise.all([
            SimpleRead<{ ID: string; DueAt: Date | string; __mj_UpdatedAt: Date | string }>(
                provider,
                system,
                CredentialingEntity.SiteVisitInterview,
                `ID IN (${idList})`,
                ['ID', 'DueAt', '__mj_UpdatedAt'],
            ),
            SimpleRead<RawInviteRow>(
                provider,
                system,
                VISIT_INTERVIEW_INVITE_ENTITY,
                `SiteVisitInterviewID IN (${idList})`,
                ['ID', 'SiteVisitInterviewID', 'InviteScopeID', 'SentAt', '__mj_CreatedAt'],
            ),
        ]);
        const interviews: VisitInterviewDueRow[] = rawInterviews.map((r) => ({
            ID: r.ID,
            DueAt: new Date(r.DueAt),
            UpdatedAt: new Date(r.__mj_UpdatedAt),
        }));
        const invites: VisitInviteReadRow[] = rawInvites.map((r) => VisitInterviewProvider.mapInviteRow(r));
        if (invites.length === 0) {
            return { Interviews: interviews, Invites: [], Sessions: [], Scopes: [] };
        }

        const subjectList = invites.map((i) => `N'${QuoteSql(i.ID)}'`).join(',');
        const subjectFilter = `SubjectEntityName = N'${QuoteSql(VISIT_INTERVIEW_INVITE_ENTITY)}' AND SubjectID IN (${subjectList})`;
        const [rawSessions, scopes] = await Promise.all([
            SimpleRead<RawSessionRow>(
                provider,
                system,
                CALIBER_ASSESSMENT_SESSION_ENTITY,
                subjectFilter,
                ['ID', 'SubjectID', 'Status', 'ResumeTokenExpiresAt', 'CompletedAt', '__mj_CreatedAt'],
            ),
            SimpleRead<VisitScopeReadRow>(
                provider,
                system,
                CALIBER_INVITE_SCOPE_ENTITY,
                subjectFilter,
                ['ID', 'SubjectID', 'Status'],
            ),
        ]);
        return {
            Interviews: interviews,
            Invites: invites,
            Sessions: rawSessions.map((s) => VisitInterviewProvider.mapSessionRow(s)),
            Scopes: scopes,
        };
    }

    private static async loadResultData(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<VisitResultReadData> {
        const system = SystemUser.Get('Reading scored answers of site visit interviews');
        const idList = interviewIDs.map((id) => `'${QuoteSql(id)}'`).join(',');
        const rawInvites = await SimpleRead<RawInviteRow>(
            provider,
            system,
            VISIT_INTERVIEW_INVITE_ENTITY,
            `SiteVisitInterviewID IN (${idList})`,
            ['ID', 'SiteVisitInterviewID', 'InviteScopeID', 'SentAt', '__mj_CreatedAt'],
        );
        const invites: VisitInviteReadRow[] = rawInvites.map((r) => VisitInterviewProvider.mapInviteRow(r));
        if (invites.length === 0) {
            return { Invites: [], Sessions: [], Assessments: [], Scores: [], Criteria: [], ScaleLevels: [] };
        }

        const subjectList = invites.map((i) => `N'${QuoteSql(i.ID)}'`).join(',');
        const rawSessions = await SimpleRead<RawSessionRow>(
            provider,
            system,
            CALIBER_ASSESSMENT_SESSION_ENTITY,
            `SubjectEntityName = N'${QuoteSql(VISIT_INTERVIEW_INVITE_ENTITY)}' AND SubjectID IN (${subjectList}) AND Status = N'Evaluated'`,
            ['ID', 'SubjectID', 'Status', 'ResumeTokenExpiresAt', 'CompletedAt', '__mj_CreatedAt'],
        );
        const sessions: VisitSessionReadRow[] = rawSessions.map((s) => VisitInterviewProvider.mapSessionRow(s));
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
            const chosen = NewestByCreatedAtThenID(
                invs.flatMap((inv) => sessionsByInvite.get(inv.ID.toLowerCase()) ?? []),
            );
            if (chosen != null) {
                chosenSessionIDs.push(chosen.ID);
            }
        }
        if (chosenSessionIDs.length === 0) {
            return { Invites: invites, Sessions: sessions, Assessments: [], Scores: [], Criteria: [], ScaleLevels: [] };
        }

        const sessionList = DeduplicateIDs(chosenSessionIDs).map((id) => `'${QuoteSql(id)}'`).join(',');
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

        const evalIDs = DeduplicateIDs(
            assessments.map((a) => a.RubricEvaluationID).filter((id): id is string => id != null),
        );
        if (evalIDs.length === 0) {
            return { Invites: invites, Sessions: sessions, Assessments: assessments, Scores: [], Criteria: [], ScaleLevels: [] };
        }

        // If any assessment has RubricEvaluationID without RubricVersionID, resolve RubricVersionID from the evaluation row.
        const evalIDsMissingVersion = DeduplicateIDs(
            assessments.flatMap((a) =>
                a.RubricEvaluationID != null && a.RubricVersionID == null ? [a.RubricEvaluationID] : [],
            ),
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

        const versionIDs = DeduplicateIDs(
            assessments.map((a) => a.RubricVersionID).filter((id): id is string => id != null),
        );
        const evalList = evalIDs.map((id) => `'${QuoteSql(id)}'`).join(',');
        const [scores, criteria] = await Promise.all([
            SimpleRead<RubricEvaluationScoreRow>(
                provider,
                system,
                RUBRIC_EVALUATION_SCORE_ENTITY,
                `EvaluationID IN (${evalList})`,
                ['EvaluationID', 'CriterionID', 'ScaleLevelID', 'RawValue', 'IsNotApplicable', 'Rationale'],
            ),
            versionIDs.length > 0
                ? SimpleRead<RubricCriterionRow>(
                      provider,
                      system,
                      RUBRIC_CRITERION_ENTITY,
                      `RubricVersionID IN (${versionIDs.map((id) => `'${QuoteSql(id)}'`).join(',')})`,
                      ['ID', 'RubricVersionID', 'ParentID', 'Key', 'Name', 'NodeType', 'ScaleID', 'Sequence'],
                  )
                : Promise.resolve([]),
        ]);

        const scaleIDs = DeduplicateIDs(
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
