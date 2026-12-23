import type { mjBizAppsCredentialingStandardEntity } from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { RuleResult } from './RuleResult.js';

/** Timing values for Assessment standards derived from the generated Standard entity. */
export type AssessmentTiming = NonNullable<mjBizAppsCredentialingStandardEntity['AssessmentTiming']>;

/**
 * Where an applicant is with an assessment taken online: it can be started, it was started and can still be returned to,
 * or it is over and staff are reviewing it.
 */
export type AssessmentSessionState = 'Ready' | 'In Progress' | 'Awaiting Review';

const RECORDABLE_STATUSES: ReadonlySet<ApplicationStatus> = new Set<ApplicationStatus>([
    'Draft',
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
]);

/** Exact refusal reason when fewer than two examiners have submitted an oral board evaluation. */
export const ORAL_BOARD_TOO_FEW_EVALUATIONS_REASON = 'At least two examiners must score before the board closes.';

/**
 * Pure domain rules governing Assessment standards and AssessmentResult satisfaction, scoring, and lifecycle gating.
 */
export class AssessmentRules {
    /** True when a current `AssessmentResult` exists and passed. */
    public static IsSatisfied(result: { Passed: boolean } | null): boolean {
        return result != null && result.Passed === true;
    }

    /**
     * Checks whether all in-scope `During Review` assessment standards (keyed by `Code` in `results`)
     * have a passing current result before leaving `In Review`.
     */
    public static CanLeaveReview(
        standards: readonly { Code: string; Timing: string }[],
        results: ReadonlyMap<string, { Passed: boolean }>,
    ): RuleResult {
        for (const std of standards) {
            if (std.Timing !== 'During Review') {
                continue;
            }
            const result = results.get(std.Code) ?? null;
            if (!AssessmentRules.IsSatisfied(result)) {
                return {
                    Allowed: false,
                    Reason: `Assessment ${std.Code} has no passing result yet.`,
                };
            }
        }
        return { Allowed: true };
    }

    /** Validates an optional normalized score in `[0, 1]`. */
    public static ValidateScore(score: number | null | undefined): RuleResult {
        if (score == null) {
            return { Allowed: true };
        }
        if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 1) {
            return {
                Allowed: false,
                Reason: 'Score must be between 0 and 1.',
            };
        }
        return { Allowed: true };
    }

    /** Refuses recording assessment results on historical applications or those past `In Review`. */
    public static CanRecordOnApplication(status: ApplicationStatus, isHistorical: boolean): RuleResult {
        if (isHistorical) {
            return {
                Allowed: false,
                Reason: 'Imported records cannot be changed.',
            };
        }
        if (!RECORDABLE_STATUSES.has(status)) {
            return {
                Allowed: false,
                Reason: 'Assessment results can only be recorded before an application leaves In Review.',
            };
        }
        return { Allowed: true };
    }

    /** Whether the applicant may take an assessment now: a `Before Submission` one on a Draft, a `During Review` one in review. */
    public static CanTake(input: {
        ApplicationStatus: ApplicationStatus;
        IsHistorical: boolean;
        Timing: AssessmentTiming;
        HasResult: boolean;
    }): RuleResult {
        if (input.IsHistorical) {
            return { Allowed: false, Reason: 'Imported records cannot be changed.' };
        }
        if (input.HasResult) {
            return { Allowed: false, Reason: 'This assessment already has a result.' };
        }
        const open = input.Timing === 'Before Submission' ? input.ApplicationStatus === 'Draft' : input.ApplicationStatus === 'In Review';
        return open ? { Allowed: true } : { Allowed: false, Reason: 'This assessment is not open at this stage of the application.' };
    }

    /** Validates whether a reviewer is eligible to submit an oral board score on a standard. */
    public static CanExaminerScore(input: {
        ApplicationStatus: ApplicationStatus;
        IsHistorical: boolean;
        TeamKind: string | null;
        TeamStatus: string | null;
        Role: string | null;
        AssignmentStatus: string | null;
        HasRubric: boolean;
        AssessmentTiming: string | null;
    }): RuleResult {
        const appCheck = AssessmentRules.CanRecordOnApplication(input.ApplicationStatus, input.IsHistorical);
        if (!appCheck.Allowed) {
            return appCheck;
        }
        if (input.TeamKind !== 'Oral Board' || input.TeamStatus !== 'Active' || input.AssignmentStatus === 'Withdrawn') {
            return {
                Allowed: false,
                Reason: 'Only active oral board team members can score.',
            };
        }
        if (input.Role !== 'Chair' && input.Role !== 'Member') {
            return {
                Allowed: false,
                Reason: 'Only oral board chairs and members can score.',
            };
        }
        if (input.AssignmentStatus === 'Complete') {
            return {
                Allowed: false,
                Reason: 'Your review of this application is complete.',
            };
        }
        if (!input.HasRubric || input.AssessmentTiming !== 'During Review') {
            return {
                Allowed: false,
                Reason: 'Choose a During Review assessment standard with a rubric.',
            };
        }
        return { Allowed: true };
    }

    /** Validates whether staff or an active Oral Board chair may close an oral board evaluation. */
    public static CanCloseOralBoard(input: {
        ApplicationStatus: ApplicationStatus;
        IsHistorical: boolean;
        IsStaff: boolean;
        TeamKind: string | null;
        TeamStatus: string | null;
        Role: string | null;
        AssignmentStatus: string | null;
        EvaluationCount: number;
    }): RuleResult {
        const appCheck = AssessmentRules.CanRecordOnApplication(input.ApplicationStatus, input.IsHistorical);
        if (!appCheck.Allowed) {
            return appCheck;
        }
        const isActiveChair =
            input.TeamKind === 'Oral Board' &&
            input.TeamStatus === 'Active' &&
            input.AssignmentStatus !== 'Withdrawn' &&
            input.Role === 'Chair';
        if (!input.IsStaff && !isActiveChair) {
            return {
                Allowed: false,
                Reason: 'Only staff or the oral board chair can close an oral board.',
            };
        }
        if (input.EvaluationCount < 2) {
            return {
                Allowed: false,
                Reason: ORAL_BOARD_TOO_FEW_EVALUATIONS_REASON,
            };
        }
        return { Allowed: true };
    }

    /** Evaluates whether the consensus score meets the standard's passing threshold. */
    public static OralBoardPassed(overall: number, passingScore: number | null): boolean {
        if (passingScore == null) {
            return false;
        }
        return overall >= passingScore;
    }
}
