import { RunView, type IMetadataProvider, type RunViewParams } from '@memberjunction/core';
import { EscapeSQLString } from '@memberjunction/global';
import {
    CredentialingEntity,
    FollowUpRules,
    type ApplicationKind,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';

const PURPOSE = 'Loading follow-up application scope and credential link';

interface ScopeRow {
    ApplicationID: string;
    StandardID: string;
}

interface ConditionLinkRow {
    ID: string;
    DecisionID: string;
    MonitoringApplicationID: string | null;
}

interface DecisionAppRow {
    ID: string;
    ApplicationID: string;
}

interface IssuingAppRow {
    ID: string;
    CycleID: string | null;
}

interface CycleCredRow {
    ID: string;
    CredentialID: string;
}

interface CredentialRow {
    ID: string;
    SubjectID: string;
    ProgramID: string;
    IssuingApplicationID: string | null;
    CredentialNumber: string;
    Status: string;
    IssuedOn: Date | string;
}

async function runBatch(params: RunViewParams[], provider: IMetadataProvider): Promise<unknown[][]> {
    const system = SystemUser.Get(PURPOSE);
    const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(params, system);
    const failed = results.find((r) => !r.Success);
    if (failed != null) {
        throw new Error(failed.ErrorMessage || 'Could not load follow-up scope.');
    }
    return results.map((r) => r.Results ?? []);
}

function sqlIn(values: readonly string[]): string {
    return [...new Set(values)].map((v) => `'${EscapeSQLString(v)}'`).join(', ');
}

/** Information resolved about the credential behind a follow-up application. */
export interface FollowUpCredentialInfo {
    CredentialID: string | null;
    CredentialNumber: string | null;
    Banner: string | null;
}

/**
 * Shared server helpers for reading `ApplicationStandardScope` and resolving the credential behind
 * follow-up applications (`Monitoring Report`, `Interim Report`, `Substantive Change`).
 */
export class ApplicationScopeSupport {
    /**
     * Returns the lower-cased set of `StandardID`s scoped to a follow-up application, or `null`
     * when `kind` is an initial/renewal application (all standards of the version are in scope).
     */
    public static async LoadScopedStandardIDs(
        applicationID: string,
        kind: ApplicationKind,
        provider: IMetadataProvider,
    ): Promise<Set<string> | null> {
        if (!FollowUpRules.IsFollowUpKind(kind)) {
            return null;
        }
        const [rows] = (await runBatch(
            [
                {
                    EntityName: CredentialingEntity.ApplicationStandardScope,
                    ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}'`,
                    Fields: ['ApplicationID', 'StandardID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            provider,
        )) as [ScopeRow[]];
        return new Set(rows.map((r) => r.StandardID.toLowerCase()));
    }

    /**
     * Batch-loads `ApplicationStandardScope` standard counts keyed by lower-case `ApplicationID`
     * for any follow-up applications in `apps`.
     */
    public static async LoadScopedCountsByApp(
        apps: readonly { ID: string; Kind?: ApplicationKind | null }[],
        provider: IMetadataProvider,
    ): Promise<Map<string, number>> {
        const followUpIds = apps
            .filter((a) => a.Kind != null && FollowUpRules.IsFollowUpKind(a.Kind))
            .map((a) => a.ID);
        const counts = new Map<string, number>();
        if (followUpIds.length === 0) {
            return counts;
        }
        for (const id of followUpIds) {
            counts.set(id.toLowerCase(), 0);
        }
        const [rows] = (await runBatch(
            [
                {
                    EntityName: CredentialingEntity.ApplicationStandardScope,
                    ExtraFilter: `ApplicationID IN (${sqlIn(followUpIds)})`,
                    Fields: ['ApplicationID', 'StandardID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            provider,
        )) as [ScopeRow[]];
        for (const row of rows) {
            const key = row.ApplicationID.toLowerCase();
            counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        return counts;
    }

    /** Resolves the credential number and banner for one application. */
    public static async LoadFollowUpInfo(
        application: { ID: string; SubjectID: string; Kind?: ApplicationKind | null },
        programID: string,
        provider: IMetadataProvider,
    ): Promise<FollowUpCredentialInfo> {
        const kind = application.Kind ?? 'Initial';
        if (!FollowUpRules.IsFollowUpKind(kind)) {
            return { CredentialID: null, CredentialNumber: null, Banner: null };
        }
        const map = await ApplicationScopeSupport.LoadFollowUpInfoBatch(
            [{ ID: application.ID, SubjectID: application.SubjectID, ProgramID: programID, Kind: kind }],
            provider,
        );
        return map.get(application.ID.toLowerCase()) ?? { CredentialID: null, CredentialNumber: null, Banner: null };
    }

    /** Batch-resolves follow-up credential numbers and banners keyed by lower-case `ApplicationID`. */
    public static async LoadFollowUpInfoBatch(
        apps: readonly { ID: string; SubjectID: string; ProgramID: string; Kind?: ApplicationKind | null }[],
        provider: IMetadataProvider,
    ): Promise<Map<string, FollowUpCredentialInfo>> {
        const out = new Map<string, FollowUpCredentialInfo>();
        const followUps = apps.filter((a) => a.Kind != null && FollowUpRules.IsFollowUpKind(a.Kind));
        if (followUps.length === 0) {
            return out;
        }

        const followUpIds = followUps.map((a) => a.ID);
        const subjectIds = followUps.map((a) => a.SubjectID);
        const [condRows, credRows] = (await runBatch(
            [
                {
                    EntityName: CredentialingEntity.DecisionCondition,
                    ExtraFilter: `MonitoringApplicationID IN (${sqlIn(followUpIds)})`,
                    Fields: ['ID', 'DecisionID', 'MonitoringApplicationID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Credential,
                    ExtraFilter: `SubjectID IN (${sqlIn(subjectIds)})`,
                    Fields: ['ID', 'SubjectID', 'ProgramID', 'IssuingApplicationID', 'CredentialNumber', 'Status', 'IssuedOn'],
                    OrderBy: 'IssuedOn DESC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            provider,
        )) as [ConditionLinkRow[], CredentialRow[]];

        const credByIssuingApp = new Map<string, CredentialRow>();
        const activeCredBySubjectProgram = new Map<string, CredentialRow>();
        const latestCredBySubjectProgram = new Map<string, CredentialRow>();
        for (const cred of credRows) {
            if (cred.IssuingApplicationID != null) {
                credByIssuingApp.set(cred.IssuingApplicationID.toLowerCase(), cred);
            }
            const spKey = `${cred.SubjectID.toLowerCase()}|${cred.ProgramID.toLowerCase()}`;
            if (!latestCredBySubjectProgram.has(spKey)) {
                latestCredBySubjectProgram.set(spKey, cred);
            }
            if (cred.Status === 'Active' && !activeCredBySubjectProgram.has(spKey)) {
                activeCredBySubjectProgram.set(spKey, cred);
            }
        }

        const credByMonitoringApp = new Map<string, CredentialRow>();
        if (condRows.length > 0) {
            const decisionIds = condRows.map((c) => c.DecisionID);
            const [decisions] = (await runBatch(
                [
                    {
                        EntityName: CredentialingEntity.Decision,
                        ExtraFilter: `ID IN (${sqlIn(decisionIds)})`,
                        Fields: ['ID', 'ApplicationID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                ],
                provider,
            )) as [DecisionAppRow[]];

            const appByDecision = new Map(decisions.map((d) => [d.ID.toLowerCase(), d.ApplicationID]));
            const sourceAppIds = decisions.map((d) => d.ApplicationID);
            const cycleCredByApp = new Map<string, CredentialRow>();
            if (sourceAppIds.length > 0) {
                const [sourceApps] = (await runBatch(
                    [
                        {
                            EntityName: CredentialingEntity.Application,
                            ExtraFilter: `ID IN (${sqlIn(sourceAppIds)})`,
                            Fields: ['ID', 'CycleID'],
                            IgnoreMaxRows: true,
                            SkipTotalRowCount: true,
                            ResultType: 'simple',
                        },
                    ],
                    provider,
                )) as [IssuingAppRow[]];
                const cycleIds = sourceApps.map((a) => a.CycleID).filter((id): id is string => id != null);
                const credByCycle = new Map<string, CredentialRow>();
                if (cycleIds.length > 0) {
                    const [cycles] = (await runBatch(
                        [
                            {
                                EntityName: CredentialingEntity.Cycle,
                                ExtraFilter: `ID IN (${sqlIn(cycleIds)})`,
                                Fields: ['ID', 'CredentialID'],
                                IgnoreMaxRows: true,
                                SkipTotalRowCount: true,
                                ResultType: 'simple',
                            },
                        ],
                        provider,
                    )) as [CycleCredRow[]];
                    const credById = new Map(credRows.map((c) => [c.ID.toLowerCase(), c]));
                    for (const cyc of cycles) {
                        const c = credById.get(cyc.CredentialID.toLowerCase());
                        if (c != null) {
                            credByCycle.set(cyc.ID.toLowerCase(), c);
                        }
                    }
                }
                for (const sa of sourceApps) {
                    const direct = credByIssuingApp.get(sa.ID.toLowerCase());
                    const viaCycle = sa.CycleID != null ? credByCycle.get(sa.CycleID.toLowerCase()) : undefined;
                    const resolved = direct ?? viaCycle;
                    if (resolved != null) {
                        cycleCredByApp.set(sa.ID.toLowerCase(), resolved);
                    }
                }
            }

            for (const cond of condRows) {
                if (cond.MonitoringApplicationID == null) continue;
                const monKey = cond.MonitoringApplicationID.toLowerCase();
                if (credByMonitoringApp.has(monKey)) continue;
                const srcAppId = appByDecision.get(cond.DecisionID.toLowerCase());
                const cred = srcAppId != null ? cycleCredByApp.get(srcAppId.toLowerCase()) : undefined;
                if (cred != null) {
                    credByMonitoringApp.set(monKey, cred);
                }
            }
        }

        for (const app of followUps) {
            const appKey = app.ID.toLowerCase();
            const spKey = `${app.SubjectID.toLowerCase()}|${app.ProgramID.toLowerCase()}`;
            const cred =
                credByMonitoringApp.get(appKey) ??
                activeCredBySubjectProgram.get(spKey) ??
                latestCredBySubjectProgram.get(spKey) ??
                null;
            const kind = app.Kind ?? 'Initial';
            const credNum = cred?.CredentialNumber ?? null;
            out.set(appKey, {
                CredentialID: cred?.ID ?? null,
                CredentialNumber: credNum,
                Banner: FollowUpRules.Banner(kind, credNum),
            });
        }

        return out;
    }
}
