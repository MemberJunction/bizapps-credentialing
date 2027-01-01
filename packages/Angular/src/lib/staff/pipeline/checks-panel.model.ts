import type { DetailCheckView, DetailHookRunView } from '@mj-biz-apps/credentialing-core';

/** Visual status state for a check or hook run row in the checks panel. */
export type ChecksPanelRowState = 'ok' | 'warn' | 'bad' | 'running';

/** Pure display row returned by `ChecksPanelModel.Rows`. */
export interface ChecksPanelRow {
    Label: string;
    State: ChecksPanelRowState;
    Detail: string;
    CanOverride: boolean;
}

/** Component entry extending {@link ChecksPanelRow} with backing IDs and run control availability. */
export interface ChecksPanelEntry extends ChecksPanelRow {
    Key: string;
    CheckID: string | null;
    HookRunID: string | null;
    CanEndRun: boolean;
}

/**
 * Pure projection of application checks and hook runs for the staff Pipeline detail panel.
 */
export class ChecksPanelModel {
    /**
     * Projects checks and hook runs into display rows with status (`ok`, `warn`, `bad`, `running`)
     * and override eligibility. Excludes `Superseded` runs and deduplicates completed runs already
     * represented by a check.
     */
    public static Rows(
        checks: readonly DetailCheckView[],
        runs: readonly DetailHookRunView[],
    ): ChecksPanelRow[] {
        return ChecksPanelModel.Entries(checks, runs).map((entry) => ({
            Label: entry.Label,
            State: entry.State,
            Detail: entry.Detail,
            CanOverride: entry.CanOverride,
        }));
    }

    /**
     * Same projection as {@link Rows}, retaining `CheckID`, `HookRunID`, and `CanEndRun`
     * for inline OverrideCheck and EndHookRun controls.
     */
    public static Entries(
        checks: readonly DetailCheckView[],
        runs: readonly DetailHookRunView[],
    ): ChecksPanelEntry[] {
        const entries: ChecksPanelEntry[] = [];
        const runningRunIDs = new Set<string>();
        const runningHookNames = new Set<string>();

        for (const run of runs) {
            if (run.Status !== 'Running') {
                continue;
            }
            const label = run.HookName.trim() || 'Automation';
            runningRunIDs.add(run.ID.toLowerCase());
            runningHookNames.add(label);
            entries.push({
                Key: `run:${run.ID}`,
                Label: label,
                State: 'running',
                Detail: run.Note?.trim() || 'Running...',
                CanOverride: false,
                CheckID: null,
                HookRunID: run.ID,
                CanEndRun: true,
            });
        }

        const coveredRunIDs = new Set<string>();
        const coveredHookNames = new Set<string>();

        for (const check of checks) {
            const label = check.Name.trim() || 'Check';
            const checkRunID = check.HookRunID?.toLowerCase() ?? null;
            if (
                (checkRunID != null && runningRunIDs.has(checkRunID)) ||
                runningHookNames.has(label)
            ) {
                continue;
            }
            if (checkRunID != null) {
                coveredRunIDs.add(checkRunID);
            }
            coveredHookNames.add(label);

            if (check.OverriddenAt != null) {
                const reason = check.OverrideReason?.trim() ?? '';
                entries.push({
                    Key: `check:${check.ID}`,
                    Label: label,
                    State: 'ok',
                    Detail: reason.length > 0 ? `Overridden: ${reason}` : 'Overridden.',
                    CanOverride: false,
                    CheckID: check.ID,
                    HookRunID: check.HookRunID ?? null,
                    CanEndRun: false,
                });
                continue;
            }

            if (check.Result === 'Passed') {
                entries.push({
                    Key: `check:${check.ID}`,
                    Label: label,
                    State: 'ok',
                    Detail: check.Summary?.trim() || 'Passed.',
                    CanOverride: false,
                    CheckID: check.ID,
                    HookRunID: check.HookRunID ?? null,
                    CanEndRun: false,
                });
            } else if (check.Result === 'Needs Review') {
                entries.push({
                    Key: `check:${check.ID}`,
                    Label: label,
                    State: 'warn',
                    Detail: check.Summary?.trim() || 'Needs review.',
                    CanOverride: true,
                    CheckID: check.ID,
                    HookRunID: check.HookRunID ?? null,
                    CanEndRun: false,
                });
            } else {
                entries.push({
                    Key: `check:${check.ID}`,
                    Label: label,
                    State: 'bad',
                    Detail: check.Summary?.trim() || 'Failed.',
                    CanOverride: true,
                    CheckID: check.ID,
                    HookRunID: check.HookRunID ?? null,
                    CanEndRun: false,
                });
            }
        }

        for (const run of runs) {
            if (run.Status === 'Running' || run.Status === 'Superseded') {
                continue;
            }
            const label = run.HookName.trim() || 'Automation';
            if (coveredRunIDs.has(run.ID.toLowerCase()) || coveredHookNames.has(label)) {
                continue;
            }
            if (run.Status === 'Complete') {
                entries.push({
                    Key: `run:${run.ID}`,
                    Label: label,
                    State: 'ok',
                    Detail: run.Note?.trim() || 'Complete.',
                    CanOverride: false,
                    CheckID: null,
                    HookRunID: run.ID,
                    CanEndRun: false,
                });
            } else {
                entries.push({
                    Key: `run:${run.ID}`,
                    Label: label,
                    State: 'bad',
                    Detail: run.Note?.trim() || 'Failed.',
                    CanOverride: false,
                    CheckID: null,
                    HookRunID: run.ID,
                    CanEndRun: false,
                });
            }
        }

        return entries;
    }
}
