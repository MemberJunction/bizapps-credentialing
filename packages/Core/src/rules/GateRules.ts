import { UUIDsEqual } from '@memberjunction/global';
import type { mjBizAppsCredentialingApplicationCheckEntity } from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { RuleResult } from './RuleResult.js';

/** Minimal state of a blocking Gate hook on the stage being left, with its latest run for this entry. */
export interface GateHookState {
    ID: string;
    Name: string;
    LatestRunID: string | null;
}

/** Minimal state of a current `ApplicationCheck` evaluated against a stage gate. */
export interface GateCheckState {
    ProgramVersionHookID: string;
    HookRunID: string | null;
    Result: mjBizAppsCredentialingApplicationCheckEntity['Result'];
    OverriddenAt: Date | null;
}

/**
 * Pure domain rules governing blocking stage gates.
 */
export class GateRules {
    /**
     * Checks whether an application may advance out of `stage` given its blocking Gate hooks (in
     * `Sequence` order) and current checks. A check satisfies a gate only when its `HookRunID`
     * matches the gate's `LatestRunID` for this stage entry and it either `Passed` or was
     * overridden by staff.
     */
    public static CanLeave(
        _stage: ApplicationStatus,
        gates: readonly GateHookState[],
        checks: readonly GateCheckState[],
    ): RuleResult {
        for (const gate of gates) {
            const match =
                gate.LatestRunID == null
                    ? undefined
                    : checks.find(
                          (c) =>
                              c.HookRunID != null &&
                              UUIDsEqual(c.ProgramVersionHookID, gate.ID) &&
                              UUIDsEqual(c.HookRunID, gate.LatestRunID!),
                      );

            if (match == null) {
                return {
                    Allowed: false,
                    Reason: `"${gate.Name}" is still running.`,
                };
            }

            if (match.Result !== 'Passed' && match.OverriddenAt == null) {
                return {
                    Allowed: false,
                    Reason: `"${gate.Name}" has not passed. Open the application's checks to see why.`,
                };
            }
        }

        return { Allowed: true };
    }
}
