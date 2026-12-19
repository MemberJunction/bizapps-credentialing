import type { mjBizAppsCredentialingApplicationEntity } from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { RuleResult } from './RuleResult.js';

/** Optional workflow stages that a program version's stage plan may enable. */
export type OptionalStage =
    | 'Screening'
    | 'Site Visit'
    | 'Team Report'
    | 'Response to Report'
    | 'Executive Sign-Off';

/** How the Committee stage reaches a decision on a program version. */
export type DecisionMode = 'Passive Window' | 'Panel Vote';

/** Application kind values derived from the generated Application entity. */
export type ApplicationKind = mjBizAppsCredentialingApplicationEntity['Kind'];

/** Frozen or draft stage plan governing a program version's forward application path. */
export interface StagePlan {
    Enabled: ReadonlySet<OptionalStage>;
    ResponseWindowDays: number | null;
    DecisionMode: DecisionMode;
    AIPreReviewOnSubmit: boolean;
    FollowUpRequiresCommittee?: boolean;
}

const STAGE_CATALOGUE: readonly ApplicationStatus[] = [
    'Draft',
    'Submitted',
    'Screening',
    'In Review',
    'Site Visit',
    'Team Report',
    'Response to Report',
    'Committee',
    'Executive Sign-Off',
    'Decided',
    'Closed',
];

const OPTIONAL_STAGE_SET: ReadonlySet<string> = new Set<OptionalStage>([
    'Screening',
    'Site Visit',
    'Team Report',
    'Response to Report',
    'Executive Sign-Off',
]);

const FOLLOW_UP_KINDS: ReadonlySet<ApplicationKind> = new Set<ApplicationKind>([
    'Monitoring Report',
    'Interim Report',
    'Substantive Change',
]);

function isOptionalStage(stage: ApplicationStatus): stage is OptionalStage {
    return OPTIONAL_STAGE_SET.has(stage);
}

/**
 * Pure domain rules governing a program version's stage plan, validation, and forward path.
 */
export class StagePlanRules {
    /** True when `kind` is a follow-up application (Monitoring Report, Interim Report, or Substantive Change). */
    public static IsFollowUpKind(kind: ApplicationKind): boolean {
        return FOLLOW_UP_KINDS.has(kind);
    }

    /** Builds a {@link StagePlan} from `ProgramVersionStage` rows and version-level settings. */
    public static FromRows(
        rows: readonly { StageCode: OptionalStage; WindowDays: number | null }[],
        version: { DecisionMode: DecisionMode; AIPreReviewOnSubmit: boolean; FollowUpRequiresCommittee?: boolean }
    ): StagePlan {
        const enabled = new Set<OptionalStage>(rows.map((row) => row.StageCode));
        const responseRow = rows.find((row) => row.StageCode === 'Response to Report');
        return {
            Enabled: enabled,
            ResponseWindowDays: responseRow?.WindowDays ?? null,
            DecisionMode: version.DecisionMode,
            AIPreReviewOnSubmit: version.AIPreReviewOnSubmit,
            FollowUpRequiresCommittee: Boolean(version.FollowUpRequiresCommittee),
        };
    }

    /** Validates stage-plan invariants before saving or activating a program version. */
    public static Validate(plan: StagePlan): RuleResult {
        if (plan.Enabled.has('Response to Report') && !plan.Enabled.has('Team Report')) {
            return {
                Allowed: false,
                Reason: 'Response to Report needs the Team Report stage.',
            };
        }

        if (plan.Enabled.has('Response to Report')) {
            if (plan.ResponseWindowDays == null || !Number.isFinite(plan.ResponseWindowDays)) {
                return {
                    Allowed: false,
                    Reason: 'Give the number of days the applicant has to respond to the report.',
                };
            }
            if (!Number.isInteger(plan.ResponseWindowDays) || plan.ResponseWindowDays < 1) {
                return {
                    Allowed: false,
                    Reason: 'The applicant response window must be at least 1 whole day.',
                };
            }
        }

        return { Allowed: true };
    }

    /** Returns the ordered sequence of stages an application walks for the given plan and kind. */
    public static ForwardPath(
        plan: StagePlan,
        kind: ApplicationKind,
        followUpRequiresCommittee: boolean
    ): readonly ApplicationStatus[] {
        const filtered = STAGE_CATALOGUE.filter(
            (stage) => !isOptionalStage(stage) || plan.Enabled.has(stage)
        );
        if (!StagePlanRules.IsFollowUpKind(kind) || followUpRequiresCommittee) {
            return filtered;
        }
        const inReviewIndex = filtered.indexOf('In Review');
        const decidedIndex = filtered.indexOf('Decided');
        return [...filtered.slice(0, inReviewIndex + 1), ...filtered.slice(decidedIndex)];
    }

    /** Returns the next forward stage after `from`, or `null` if `from` is terminal or off-path. */
    public static Next(
        from: ApplicationStatus,
        plan: StagePlan,
        kind: ApplicationKind,
        followUpRequiresCommittee: boolean
    ): ApplicationStatus | null {
        const path = StagePlanRules.ForwardPath(plan, kind, followUpRequiresCommittee);
        const index = path.indexOf(from);
        if (index === -1 || index + 1 >= path.length) {
            return null;
        }
        return path[index + 1];
    }

    /** Projects the plan onto the legacy `RequiresScreening` and `RequiresExecutiveApproval` columns. */
    public static Legacy(plan: StagePlan): {
        RequiresScreening: boolean;
        RequiresExecutiveApproval: boolean;
    } {
        return {
            RequiresScreening: plan.Enabled.has('Screening'),
            RequiresExecutiveApproval: plan.Enabled.has('Executive Sign-Off'),
        };
    }
}
