import { LogError, Metadata, RunView, type BaseEntity, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID } from '@memberjunction/global';
import {
    CREDENTIALING_NOTIFICATION_TYPES,
    CredentialingEntity,
    FindCredentialingNotificationType,
    type NotificationTarget,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { CredentialingServices } from '../services/CredentialingServices.js';

/** Name of the MJ platform notifications entity (queried via RunView only — never directly created). */
export const USER_NOTIFICATIONS_ENTITY = 'MJ: User Notifications';
const USER_NOTIFICATION_TYPES_ENTITY = 'MJ: User Notification Types';

/** Application-scoped action-needed notification types closed when an application is closed. */
export const APPLICATION_ACTION_NOTIFICATION_TYPES = [
    'Credentialing: Agent run failed',
    'Credentialing: Condition overdue',
    'Credentialing: Condition not met',
    'Credentialing: Committee objection raised',
    'Credentialing: Panel vote',
    'Credentialing: Info requested',
    'Credentialing: Review assigned',
    'Credentialing: Message awaiting release',
    'Credentialing: Follow-up requested',
] as const;

/** Parameters for stamping `ActionCompletedAt` on open `MJ: User Notifications` rows. */
export interface StampActionCompletedParams {
    /** The `ResourceRecordID` (ApplicationID or CredentialID) whose notifications resolved. */
    ResourceRecordID: string;
    /** Optional notification type name(s) (short or full `Credentialing: ...` name) to scope completion. */
    NotificationTypeNames?: readonly string[];
    /** Optional single recipient user ID to scope completion (e.g., one reviewer completing their assignment). */
    UserID?: string | null;
    /** Timestamp to stamp into `ActionCompletedAt`. Defaults to `NotificationActionCompletion.Now()`. */
    CompletedAt?: Date;
    /** Provider to query/save through. Defaults to `Metadata.Provider`. */
    Provider?: IMetadataProvider;
    /** User context for the RunView/Save. Defaults to `SystemUser.Get(...)`. */
    ContextUser?: UserInfo;
}

/** Optional deterministic seams for unit tests (unset in production). */
export interface NotificationActionCompletionSeams {
    Now?: () => Date;
    /** Optional observer invoked after a stamp attempt (for unit test assertions without a live DB). */
    OnStamp?: (params: StampActionCompletedParams, stampedCount: number) => void;
}

interface NotificationTypeIdRow {
    ID: string;
}

interface CountCheckRow {
    ID: string;
}

interface ApplicationStatusRow {
    Status: string;
}

interface MonitoringAppRow {
    MonitoringApplicationID: string | null;
}

const TERMINAL_APPLICATION_STATUSES: ReadonlySet<string> = new Set(['Decided', 'Closed', 'Withdrawn']);

/** Explicit post-info-request statuses proving an Info Requested pause has been resumed or ended. */
const RESOLVED_INFO_REQUEST_STATUSES: ReadonlySet<string> = new Set([
    'In Review',
    'Site Visit',
    'Team Report',
    'Response to Report',
    'Committee',
    'Executive Sign-Off',
    'Decided',
    'Closed',
    'Withdrawn',
]);

/** Explicit post-Draft statuses proving a Follow-Up application has been submitted or ended. */
const RESOLVED_FOLLOW_UP_STATUSES: ReadonlySet<string> = new Set([
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Site Visit',
    'Team Report',
    'Response to Report',
    'Committee',
    'Executive Sign-Off',
    'Decided',
    'Closed',
    'Withdrawn',
]);

const ALL_CREDENTIALING_NOTIFICATION_TYPE_IDS: readonly string[] = CREDENTIALING_NOTIFICATION_TYPES.map((t) => t.ID);

/**
 * Server-side Edge 10 `ActionCompletedAt` completion helper for BizApps Credentialing.
 *
 * Always runs **outside** the primary domain transaction (best-effort post-commit) so a pre-Edge-10
 * schema without the `ActionCompletedAt` column can never taint or abort a domain transaction.
 * Uses `RunView` with `ResultType: 'entity_object'` — never directly instantiates or creates
 * platform user notification rows outside `NotificationEngine`. Releases cached Credentialing
 * notifications via `CredentialingServices.Notifier.Release?.()` after saving so server memory
 * stays bounded.
 */
export class NotificationActionCompletion {
    public static readonly Seams: NotificationActionCompletionSeams = {};

    public static Now(): Date {
        return NotificationActionCompletion.Seams.Now?.() ?? new Date();
    }

    /** Current UTC calendar date (`YYYY-MM-DD`), matching the overdue-condition sweep's UTC day. */
    public static TodayUtcIso(): string {
        return NotificationActionCompletion.Now().toISOString().slice(0, 10);
    }

    /**
     * Releases cached Credentialing notification rows from `UserInfoEngine` after an update so
     * server memory remains bounded. Never throws.
     */
    public static ReleaseNotifierCache(): void {
        try {
            if (CredentialingServices.IsRegistered('Notifier')) {
                CredentialingServices.Notifier.Release?.();
            }
        } catch (err: unknown) {
            LogError(
                `NotificationActionCompletion: releasing notifier cache failed: ${err instanceof Error ? err.message : String(err)}`,
            );
        }
    }

    /**
     * Returns `false` when `provider` has loaded `MJ: User Notifications` metadata and its fields
     * do not include `ActionCompletedAt` (pre-Edge-10 schema). Returns `true` otherwise (Edge 10+
     * or minimal test providers without full EntityInfo metadata).
     */
    public static SupportsActionCompletedAt(provider: IMetadataProvider): boolean {
        try {
            const entityInfo = typeof provider.EntityByName === 'function' ? provider.EntityByName(USER_NOTIFICATIONS_ENTITY) : null;
            const fields = entityInfo?.Fields;
            if (Array.isArray(fields) && fields.length > 0) {
                return fields.some((f) => f.Name === 'ActionCompletedAt');
            }
        } catch {
            // Fall through to true when metadata inspection is unavailable.
        }
        return true;
    }

    /**
     * Stamps `ActionCompletedAt` on all open (`ActionCompletedAt IS NULL`) `MJ: User Notifications`
     * rows matching `params.ResourceRecordID` (plus optional `NotificationTypeNames` and `UserID`).
     * Never throws; returns the number of rows saved.
     */
    public static async StampCompleted(params: StampActionCompletedParams): Promise<number> {
        let stamped = 0;
        try {
            if (!IsValidUUID(params.ResourceRecordID)) {
                NotificationActionCompletion.Seams.OnStamp?.(params, 0);
                return 0;
            }
            if (params.UserID != null && !IsValidUUID(params.UserID)) {
                NotificationActionCompletion.Seams.OnStamp?.(params, 0);
                return 0;
            }

            const provider = params.Provider ?? Metadata.Provider;
            if (provider == null || !NotificationActionCompletion.SupportsActionCompletedAt(provider)) {
                NotificationActionCompletion.Seams.OnStamp?.(params, 0);
                return 0;
            }
            const contextUser =
                params.ContextUser ?? SystemUser.Get('Stamping credentialing notification ActionCompletedAt');
            const now = params.CompletedAt ?? NotificationActionCompletion.Now();

            const filters: string[] = [
                `ResourceRecordID = '${EscapeSQLString(params.ResourceRecordID.trim())}'`,
                `ActionCompletedAt IS NULL`,
            ];

            const typeIds =
                params.NotificationTypeNames != null && params.NotificationTypeNames.length > 0
                    ? await NotificationActionCompletion.resolveTypeIDs(
                          params.NotificationTypeNames,
                          provider,
                          contextUser,
                      )
                    : [...ALL_CREDENTIALING_NOTIFICATION_TYPE_IDS];
            if (typeIds.length === 0) {
                NotificationActionCompletion.Seams.OnStamp?.(params, 0);
                return 0;
            }
            const inList = typeIds.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
            filters.push(`NotificationTypeID IN (${inList})`);

            if (params.UserID != null) {
                filters.push(`UserID = '${EscapeSQLString(params.UserID.trim())}'`);
            }

            const viewResult = await RunView.FromMetadataProvider(provider).RunView<BaseEntity>(
                {
                    EntityName: USER_NOTIFICATIONS_ENTITY,
                    ExtraFilter: filters.join(' AND '),
                    ResultType: 'entity_object',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
                contextUser,
            );
            if (!viewResult.Success) {
                LogError(
                    `NotificationActionCompletion: loading open notifications for ${params.ResourceRecordID} failed: ${viewResult.ErrorMessage ?? 'unknown error'}`,
                );
                NotificationActionCompletion.Seams.OnStamp?.(params, 0);
                return 0;
            }

            const rows = viewResult.Results ?? [];
            for (const row of rows) {
                try {
                    const fields = row.EntityInfo?.Fields;
                    if (Array.isArray(fields) && fields.length > 0 && !fields.some((f) => f.Name === 'ActionCompletedAt')) {
                        continue;
                    }
                    row.Set('ActionCompletedAt', now);
                    const saved = await row.Save();
                    if (saved) {
                        stamped++;
                    } else {
                        LogError(
                            `NotificationActionCompletion: saving notification ${String(row.Get('ID') ?? '')} failed: ${row.LatestResult?.CompleteMessage ?? 'unknown error'}`,
                        );
                    }
                } catch (saveErr: unknown) {
                    LogError(
                        `NotificationActionCompletion: stamping notification failed: ${saveErr instanceof Error ? saveErr.message : String(saveErr)}`,
                    );
                }
            }
            if (stamped > 0) {
                NotificationActionCompletion.ReleaseNotifierCache();
            }
        } catch (err: unknown) {
            LogError(
                `NotificationActionCompletion: unexpected error stamping ActionCompletedAt for ${params.ResourceRecordID}: ${err instanceof Error ? err.message : String(err)}`,
            );
        }
        NotificationActionCompletion.Seams.OnStamp?.(params, stamped);
        return stamped;
    }

    /**
     * Stamps `ActionCompletedAt` only when no remaining open domain rows exist for the given
     * `EntityName` and `OpenFilter` (for multi-item queues like held messages, open objections,
     * or overdue conditions). Never throws.
     */
    public static async StampIfNoneOpen(
        check: { EntityName: string; OpenFilter: string },
        params: StampActionCompletedParams,
    ): Promise<number> {
        try {
            const provider = params.Provider ?? Metadata.Provider;
            if (provider == null) {
                return 0;
            }
            const contextUser =
                params.ContextUser ?? SystemUser.Get('Checking open credentialing items before notification completion');
            const openRes = await RunView.FromMetadataProvider(provider).RunView<CountCheckRow>(
                {
                    EntityName: check.EntityName,
                    ExtraFilter: check.OpenFilter,
                    Fields: ['ID'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                contextUser,
            );
            if (!openRes.Success) {
                LogError(
                    `NotificationActionCompletion: checking remaining open ${check.EntityName} rows failed: ${openRes.ErrorMessage ?? 'unknown error'}`,
                );
                return 0;
            }
            if ((openRes.Results ?? []).length > 0) {
                return 0;
            }
            return await NotificationActionCompletion.StampCompleted(params);
        } catch (err: unknown) {
            LogError(
                `NotificationActionCompletion: checking remaining open ${check.EntityName} rows threw: ${err instanceof Error ? err.message : String(err)}`,
            );
            return 0;
        }
    }

    /**
     * Convenience helper for `Condition overdue`: stamps completion on the parent issuing
     * application only when no other overdue `Open` conditions remain on `decisionId`.
     */
    public static async StampConditionOverdueIfNoneRemain(
        decisionId: string,
        issuingApplicationId: string,
        provider: IMetadataProvider,
        todayIso: string,
    ): Promise<number> {
        if (!IsValidUUID(decisionId) || !IsValidUUID(issuingApplicationId)) {
            return 0;
        }
        return NotificationActionCompletion.StampIfNoneOpen(
            {
                EntityName: CredentialingEntity.DecisionCondition,
                OpenFilter: `DecisionID = '${EscapeSQLString(decisionId)}' AND Status = 'Open' AND DueOn < '${EscapeSQLString(todayIso)}'`,
            },
            {
                ResourceRecordID: issuingApplicationId,
                NotificationTypeNames: ['Credentialing: Condition overdue'],
                Provider: provider,
            },
        );
    }

    /**
     * Stamps `Credentialing: Condition not met` notifications tied to a credential when staff act
     * on that credential's standing or status. Covers both the credential's `IssuingApplicationID`
     * AND every follow-up `MonitoringApplicationID` whose conditions on that issuing decision were
     * marked `Not Met` (since `Condition not met` targets the follow-up application). Never throws.
     */
    public static async StampConditionNotMetForCredential(
        issuingApplicationId: string | null | undefined,
        provider: IMetadataProvider,
    ): Promise<number> {
        if (issuingApplicationId == null || !IsValidUUID(issuingApplicationId)) {
            return 0;
        }
        let total = 0;
        try {
            const targetAppIds = new Set<string>([issuingApplicationId]);
            const system = SystemUser.Get('Finding follow-up applications for Condition not met completion');
            const decRes = await RunView.FromMetadataProvider(provider).RunView<CountCheckRow>(
                {
                    EntityName: CredentialingEntity.Decision,
                    ExtraFilter: `ApplicationID = '${EscapeSQLString(issuingApplicationId)}'`,
                    Fields: ['ID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                system,
            );
            const decisionIds = (decRes.Success ? decRes.Results ?? [] : [])
                .map((r) => r.ID)
                .filter((id) => IsValidUUID(id));
            if (decisionIds.length > 0) {
                const decIn = decisionIds.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
                const condRes = await RunView.FromMetadataProvider(provider).RunView<MonitoringAppRow>(
                    {
                        EntityName: CredentialingEntity.DecisionCondition,
                        ExtraFilter: `DecisionID IN (${decIn}) AND Status = 'Not Met' AND MonitoringApplicationID IS NOT NULL`,
                        Fields: ['MonitoringApplicationID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    system,
                );
                if (condRes.Success) {
                    for (const row of condRes.Results ?? []) {
                        if (row.MonitoringApplicationID != null && IsValidUUID(row.MonitoringApplicationID)) {
                            targetAppIds.add(row.MonitoringApplicationID);
                        }
                    }
                }
            }
            for (const appId of targetAppIds) {
                total += await NotificationActionCompletion.StampCompleted({
                    ResourceRecordID: appId,
                    NotificationTypeNames: ['Credentialing: Condition not met'],
                    Provider: provider,
                });
            }
        } catch (err: unknown) {
            LogError(
                `NotificationActionCompletion: stamping Condition not met for application ${issuingApplicationId} failed: ${err instanceof Error ? err.message : String(err)}`,
            );
        }
        return total;
    }

    /**
     * Delivery-time race guard for the async outbox (`Notifications.DeliverOne`): returns `true`
     * when the domain cause behind an action-needed notification has ALREADY resolved before the
     * outbox row was delivered (so `EngineNotifier.Send` can deliver it with `needsAction: false`
     * instead of leaving it permanently stuck in "Needs you"). Strictly fail-open (returns `false`
     * on any read error or unknown state).
     */
    public static async IsCauseAlreadyResolved(
        typeName: string,
        target: NotificationTarget,
        recipientUserId: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<boolean> {
        try {
            const descriptor = FindCredentialingNotificationType(typeName);
            if (descriptor == null || !descriptor.DefaultNeedsAction) {
                return false;
            }
            const appId = target.ApplicationID;
            if (appId == null || !IsValidUUID(appId)) {
                return false;
            }
            const appRes = await RunView.FromMetadataProvider(provider).RunView<ApplicationStatusRow>(
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `ID = '${EscapeSQLString(appId)}'`,
                    Fields: ['Status'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                system,
            );
            if (!appRes.Success || (appRes.Results ?? []).length === 0) {
                return false;
            }
            const status = appRes.Results![0].Status;
            const terminalPreDecision = TERMINAL_APPLICATION_STATUSES.has(status);

            switch (descriptor.ShortName) {
                case 'Info requested':
                    return RESOLVED_INFO_REQUEST_STATUSES.has(status);
                case 'Follow-up requested':
                    return RESOLVED_FOLLOW_UP_STATUSES.has(status);
                case 'Review assigned': {
                    if (terminalPreDecision) return true;
                    if (!IsValidUUID(recipientUserId)) return false;
                    const res = await RunView.FromMetadataProvider(provider).RunView<CountCheckRow>(
                        {
                            EntityName: CredentialingEntity.ReviewAssignment,
                            ExtraFilter: `ApplicationID = '${EscapeSQLString(appId)}' AND ReviewerUserID = '${EscapeSQLString(recipientUserId)}' AND Status NOT IN ('Complete', 'Withdrawn')`,
                            Fields: ['ID'],
                            MaxRows: 1,
                            SkipTotalRowCount: true,
                            ResultType: 'simple',
                        },
                        system,
                    );
                    return res.Success && (res.Results ?? []).length === 0;
                }
                case 'Message awaiting release': {
                    if (terminalPreDecision) return true;
                    const res = await RunView.FromMetadataProvider(provider).RunView<CountCheckRow>(
                        {
                            EntityName: CredentialingEntity.ReviewMessage,
                            ExtraFilter: `ApplicationID = '${EscapeSQLString(appId)}' AND ReleaseState = 'Held'`,
                            Fields: ['ID'],
                            MaxRows: 1,
                            SkipTotalRowCount: true,
                            ResultType: 'simple',
                        },
                        system,
                    );
                    return res.Success && (res.Results ?? []).length === 0;
                }
                case 'Committee objection raised': {
                    if (terminalPreDecision) return true;
                    const res = await RunView.FromMetadataProvider(provider).RunView<CountCheckRow>(
                        {
                            EntityName: CredentialingEntity.CommitteeObjection,
                            ExtraFilter: `ApplicationID = '${EscapeSQLString(appId)}' AND Status = 'Open'`,
                            Fields: ['ID'],
                            MaxRows: 1,
                            SkipTotalRowCount: true,
                            ResultType: 'simple',
                        },
                        system,
                    );
                    return res.Success && (res.Results ?? []).length === 0;
                }
                case 'Panel vote':
                case 'Agent run failed':
                    return terminalPreDecision;
                default:
                    return false;
            }
        } catch {
            return false;
        }
    }

    private static async resolveTypeIDs(
        names: readonly string[],
        provider: IMetadataProvider,
        contextUser: UserInfo,
    ): Promise<string[]> {
        const ids = new Set<string>();
        const unknownNames: string[] = [];

        for (const rawName of names) {
            const trimmed = rawName.trim();
            if (trimmed.length === 0) {
                continue;
            }
            const descriptor = FindCredentialingNotificationType(trimmed);
            if (descriptor != null) {
                ids.add(descriptor.ID);
            } else if (IsValidUUID(trimmed)) {
                ids.add(trimmed);
            } else {
                unknownNames.push(trimmed);
            }
        }

        if (unknownNames.length > 0) {
            const inClause = unknownNames.map((n) => `'${EscapeSQLString(n)}'`).join(', ');
            const res = await RunView.FromMetadataProvider(provider).RunView<NotificationTypeIdRow>(
                {
                    EntityName: USER_NOTIFICATION_TYPES_ENTITY,
                    ExtraFilter: `Name IN (${inClause})`,
                    Fields: ['ID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                contextUser,
            );
            if (res.Success) {
                for (const row of res.Results ?? []) {
                    if (IsValidUUID(row.ID)) {
                        ids.add(row.ID);
                    }
                }
            }
        }

        return [...ids];
    }
}
