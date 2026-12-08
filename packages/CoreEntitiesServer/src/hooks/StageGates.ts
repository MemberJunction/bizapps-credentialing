import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    GateRules,
    type ApplicationStatus,
    type GateCheckState,
    type GateHookState,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingApplicationCheckEntity } from '@mj-biz-apps/credentialing-entities';
import { SystemUser } from '../guards/SystemUser.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { QuoteSql } from '../operations/WorkspaceSupport.js';

interface RawBlockingHookRow {
    ID: string;
    Name: string;
}

interface RawStageChangeRow {
    ID: string;
}

interface RawHookRunRow {
    ID: string;
    ProgramVersionHookID: string;
}

interface RawCheckRow {
    ProgramVersionHookID: string | null;
    HookRunID: string | null;
    Result: mjBizAppsCredentialingApplicationCheckEntity['Result'];
    OverriddenAt: Date | string | null;
    OverrideReason: string | null;
}

/** Result of evaluating all blocking Gate hooks on a stage the application is leaving. */
export type StageGateResult =
    | { Allowed: true; OverriddenNotes: readonly string[] }
    | { Allowed: false; Reason: string };

/**
 * Evaluates blocking `Gate` hooks for an application leaving `stage`, matching each gate to the
 * `HookRun` of the application's latest stage change into `stage`.
 */
export class StageGates {
    public static async Check(
        applicationID: string,
        programVersionID: string,
        stage: ApplicationStatus,
        provider: IMetadataProvider,
        _reader: UserInfo,
    ): Promise<StageGateResult> {
        const system = SystemUser.Get('Checking stage gate hooks');
        const rv = RunView.FromMetadataProvider(provider);

        const hooksRes = await rv.RunView<RawBlockingHookRow>(
            {
                EntityName: CredentialingEntity.ProgramVersionHook,
                ExtraFilter: `ProgramVersionID = '${QuoteSql(programVersionID)}' AND HookPoint = 'Gate' AND StageCode = '${QuoteSql(stage)}' AND IsBlocking = 1`,
                Fields: ['ID', 'Name'],
                OrderBy: 'Sequence ASC, ID ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
                BypassCache: true,
            },
            system,
        );
        if (!hooksRes.Success) {
            throw new Error(`Could not load blocking gate hooks: ${hooksRes.ErrorMessage ?? 'unknown error'}`);
        }
        const hookRows = hooksRes.Results ?? [];
        if (hookRows.length === 0) {
            return { Allowed: true, OverriddenNotes: [] };
        }

        const [stageChangeRes, checksRes] = await rv.RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.ApplicationStageChange,
                    ExtraFilter: `ApplicationID = '${QuoteSql(applicationID)}' AND ToStatus = '${QuoteSql(stage)}'`,
                    Fields: ['ID'],
                    OrderBy: 'ChangedAt DESC, __mj_CreatedAt DESC',
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                    BypassCache: true,
                },
                {
                    EntityName: CredentialingEntity.ApplicationCheck,
                    ExtraFilter: `ApplicationID = '${QuoteSql(applicationID)}' AND IsCurrent = 1`,
                    Fields: ['ProgramVersionHookID', 'HookRunID', 'Result', 'OverriddenAt', 'OverrideReason'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                    BypassCache: true,
                },
            ],
            system,
        );
        if (!stageChangeRes.Success || !checksRes.Success) {
            const err = stageChangeRes.ErrorMessage || checksRes.ErrorMessage || 'unknown error';
            throw new Error(`Could not load gate check state: ${err}`);
        }

        const latestChange = (stageChangeRes.Results as RawStageChangeRow[])[0] ?? null;
        let runRows: RawHookRunRow[] = [];
        if (latestChange != null) {
            const triggerKey = `stage-change:${latestChange.ID}`;
            const runsRes = await rv.RunView<RawHookRunRow>(
                {
                    EntityName: CredentialingEntity.HookRun,
                    ExtraFilter: `ApplicationID = '${QuoteSql(applicationID)}' AND TriggerKey = '${QuoteSql(triggerKey)}'`,
                    Fields: ['ID', 'ProgramVersionHookID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                    BypassCache: true,
                },
                system,
            );
            if (!runsRes.Success) {
                throw new Error(`Could not load latest stage hook runs: ${runsRes.ErrorMessage ?? 'unknown error'}`);
            }
            runRows = runsRes.Results ?? [];
        }

        const runByHook = new Map<string, string>();
        for (const r of runRows) {
            runByHook.set(r.ProgramVersionHookID.toLowerCase(), r.ID);
        }

        const gates: GateHookState[] = hookRows.map((h) => ({
            ID: h.ID,
            Name: h.Name,
            LatestRunID: runByHook.get(h.ID.toLowerCase()) ?? null,
        }));

        const rawChecks = (checksRes.Results as RawCheckRow[]).filter(
            (c): c is RawCheckRow & { ProgramVersionHookID: string } => c.ProgramVersionHookID != null,
        );
        const checks: Array<GateCheckState & { OverrideReason: string | null }> = rawChecks.map((c) => ({
            ProgramVersionHookID: c.ProgramVersionHookID,
            HookRunID: c.HookRunID ?? null,
            Result: c.Result,
            OverriddenAt: ParseDateOrNull(c.OverriddenAt),
            OverrideReason: c.OverrideReason ?? null,
        }));

        const decision = GateRules.CanLeave(stage, gates, checks);
        if ('Reason' in decision) {
            return { Allowed: false, Reason: decision.Reason };
        }

        const overriddenNotes: string[] = [];
        for (const gate of gates) {
            if (gate.LatestRunID == null) continue;
            const match = checks.find(
                (c) =>
                    c.HookRunID != null &&
                    UUIDsEqual(c.ProgramVersionHookID, gate.ID) &&
                    UUIDsEqual(c.HookRunID, gate.LatestRunID!),
            );
            const reason = match?.OverrideReason?.trim();
            if (match?.OverriddenAt != null && reason) {
                overriddenNotes.push(`${gate.Name}: ${reason}`);
            }
        }

        return { Allowed: true, OverriddenNotes: overriddenNotes };
    }

    /** Combines a user-supplied stage-change note with any overridden gate reasons. */
    public static MergeNote(userNote: string | null, overriddenNotes: readonly string[]): string | null {
        if (overriddenNotes.length === 0) {
            return userNote;
        }
        const overridePart = `Overridden gate(s): ${overriddenNotes.join('; ')}`;
        return userNote != null ? `${userNote} (${overridePart})` : overridePart;
    }
}
