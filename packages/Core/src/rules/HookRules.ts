import type { mjBizAppsCredentialingProgramVersionHookEntity } from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';

/** Lifecycle boundary at which a program version hook runs. */
export type HookPoint = mjBizAppsCredentialingProgramVersionHookEntity['HookPoint'];

/** Target execution mechanism for a program version hook. */
export type HookTargetKind = mjBizAppsCredentialingProgramVersionHookEntity['TargetKind'];

/** Failure policy for a Gate hook run when the target fails or cannot be started. */
export type HookOnFailure = mjBizAppsCredentialingProgramVersionHookEntity['OnFailure'];

/**
 * Active pipeline stages that a `Gate` or `On Enter` hook may target.
 * Excludes `Draft`, `Info Requested` (pause status), and terminal statuses (`Decided`, `Closed`, `Withdrawn`).
 */
export const HOOKABLE_STAGES: readonly ApplicationStatus[] = [
    'Submitted',
    'Screening',
    'In Review',
    'Site Visit',
    'Team Report',
    'Response to Report',
    'Committee',
    'Executive Sign-Off',
];

/**
 * Platform Action names belonging to Credentialing's own hook infrastructure.
 * `ListHookTargets` excludes these so staff only bind domain automations rather than hook plumbing.
 */
export const CREDENTIALING_INTERNAL_ACTION_NAMES: readonly string[] = [
    'Credentialing: Get Hook Context',
    'Credentialing: Record Check Result',
    'Credentialing: Record Assessment Result',
    'Credentialing: Post Observation',
    'Credentialing: Start Hooks',
    'Credentialing: Finish Hook Run',
    'Credentialing: Run Workflow Agent',
    'Credentialing: Clean Up After Withdrawal',
    'Credentialing: Signal Staff Task',
    'Credentialing: Open Panel Vote',
];

/** Input fields validated when binding a program version hook. */
export interface HookBindingValidationInput {
    Name: string;
    StageCode: ApplicationStatus | null;
    HookPoint: HookPoint;
    TargetKind: HookTargetKind;
    TargetID: string;
    IsBlocking: boolean;
    TimeoutHours: number | null;
    OnFailure: HookOnFailure;
    Sequence: number;
}

/** Result of validating a hook binding. */
export type HookBindingValidationResult = { Allowed: true } | { Allowed: false; Reason: string };

/** Pure descriptor of a configured program version hook. */
export interface HookSpec {
    ID: string;
    Name: string;
    StageCode: ApplicationStatus | null;
    HookPoint: HookPoint;
    TargetKind: HookTargetKind;
    TargetID: string;
    IsBlocking: boolean;
    TimeoutHours: number | null;
    OnFailure: HookOnFailure;
    Sequence: number;
}

/** Lifecycle trigger event that selects matching hooks on a program version. */
export type HookTrigger =
    | { Point: 'On Enter'; Stage: ApplicationStatus }
    | { Point: 'On Signed' | 'On Issued' | 'On Cycle Opened' };

/** Check outcome derived from a failed Gate hook's `OnFailure` policy. */
export interface FailureCheckOutcome {
    Result: 'Passed' | 'Failed' | 'Needs Review';
    Summary: string;
}

/**
 * Pure hook matching and Gate-failure policy rules shared between client and server.
 */
export class HookRules {
    /**
     * Filters `hooks` to those triggered by `trigger`, ordered by `Sequence` ascending then `ID`.
     * Both `On Enter` and `Gate` hooks trigger when entering `trigger.Stage`.
     */
    public static ForTrigger(hooks: readonly HookSpec[], trigger: HookTrigger): HookSpec[] {
        const matching = hooks.filter((hook) => {
            if (trigger.Point === 'On Enter') {
                return (
                    (hook.HookPoint === 'On Enter' || hook.HookPoint === 'Gate') &&
                    hook.StageCode === trigger.Stage
                );
            }
            return hook.HookPoint === trigger.Point;
        });

        return [...matching].sort((a, b) => a.Sequence - b.Sequence || a.ID.localeCompare(b.ID));
    }

    /** Maps a Gate hook's `OnFailure` policy and failure detail to an `ApplicationCheck` outcome. */
    public static FailureCheck(onFailure: HookOnFailure, error: string): FailureCheckOutcome {
        const detail = error.trim().length > 0 ? error.trim() : 'Unknown error.';
        switch (onFailure) {
            case 'Pass With Flag':
                return {
                    Result: 'Passed',
                    Summary: `The automation could not finish, so this passed with a flag: ${detail}`,
                };
            case 'Fail':
                return {
                    Result: 'Failed',
                    Summary: `The automation could not finish: ${detail}`,
                };
            case 'Hold':
                return {
                    Result: 'Needs Review',
                    Summary: `The automation could not finish: ${detail}`,
                };
        }
    }

    /** Whether a run started at `startedAt` has used up its hook's `timeoutHours` at `now`. A hook without a limit never does. */
    public static IsOverdue(startedAt: Date | null, timeoutHours: number | null, now: Date): boolean {
        if (startedAt == null || timeoutHours == null || timeoutHours <= 0) {
            return false;
        }
        return now.getTime() - startedAt.getTime() >= timeoutHours * 3_600_000;
    }

    /** What a run ended at its time limit records on itself and on its gate check. */
    public static OverdueReason(hookName: string, timeoutHours: number): string {
        const limit = `${timeoutHours} ${timeoutHours === 1 ? 'hour' : 'hours'}`;
        return `"${hookName}" did not finish within its time limit of ${limit}, so it was ended. Work it had already started may still complete.`;
    }

    /**
     * Validates hook binding inputs before persisting a `ProgramVersionHook`.
     * Enforces stage selection, positive timeout on Gates, and valid ordering/target fields.
     */
    public static ValidateBinding(input: HookBindingValidationInput): HookBindingValidationResult {
        if (input.Name.trim().length === 0) {
            return { Allowed: false, Reason: 'Give the hook a name.' };
        }
        if (input.HookPoint === 'Gate' || input.HookPoint === 'On Enter') {
            if (!input.StageCode) {
                return {
                    Allowed: false,
                    Reason:
                        input.HookPoint === 'Gate'
                            ? 'Choose the stage this check guards.'
                            : 'Choose the stage this automation runs on.',
                };
            }
            if (!HOOKABLE_STAGES.includes(input.StageCode)) {
                return { Allowed: false, Reason: 'Hooks can only run on active pipeline stages.' };
            }
            if (
                input.HookPoint === 'Gate' &&
                (input.TimeoutHours == null || !Number.isFinite(input.TimeoutHours) || input.TimeoutHours <= 0)
            ) {
                return {
                    Allowed: false,
                    Reason: 'Give this check a time limit so the stage can never be stuck.',
                };
            }
        } else {
            if (input.StageCode != null) {
                return { Allowed: false, Reason: 'Only stage hooks can choose a stage.' };
            }
            if (input.IsBlocking) {
                return { Allowed: false, Reason: 'Only gate checks can block a stage.' };
            }
        }
        if (
            input.TimeoutHours != null &&
            (!Number.isFinite(input.TimeoutHours) || input.TimeoutHours <= 0)
        ) {
            return { Allowed: false, Reason: 'Give this check a positive time limit in hours.' };
        }
        if (input.TargetID.trim().length === 0) {
            return { Allowed: false, Reason: 'Choose an action or AI agent for this hook.' };
        }
        if (!Number.isInteger(input.Sequence) || input.Sequence < 1) {
            return { Allowed: false, Reason: 'Order must be a whole number starting at 1.' };
        }
        return { Allowed: true };
    }
}
