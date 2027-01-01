import { randomUUID } from 'node:crypto';
import { LogError, Metadata, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { UserInfoEngine } from '@memberjunction/core-entities';
import { NotificationEngine, type SendNotificationParams } from '@memberjunction/notifications';
import {
    CREDENTIALING_APPLICATION_ID,
    CredentialingEntity,
    FindCredentialingNotificationType,
    NOTIFICATION_TARGET_CONFIG_KEY,
    type NotificationPriority,
    type NotificationTarget,
} from '@mj-biz-apps/credentialing-core';
import {
    NOTIFICATION_TYPE_PREFIX,
    NotificationActionCompletion,
    SystemUser,
    type Notifier,
    type NotifierSendOptions,
} from '@mj-biz-apps/credentialing-core-entities-server';

/** Name of the MJ `Records` resource type that routes a notification click to an entity record. */
const RECORDS_RESOURCE_TYPE_NAME = 'Records';

/** What a platform notification's `ResourceConfiguration` carries for a credentialing notification. */
export interface CredentialingResourceConfiguration {
    /** The entity whose record form opens on click: Credentialing's Application form, which redirects to the target screen. */
    Entity: string;
    [NOTIFICATION_TARGET_CONFIG_KEY]: NotificationTarget;
}

/**
 * Typed extension of `@memberjunction/notifications`'s `SendNotificationParams` that safely forwards
 * Edge 10 Unified Inbox fields while compiling cleanly on both Edge 6–8 and Edge 10+.
 */
export type Edge10SendNotificationParams = Omit<
    SendNotificationParams,
    'priority' | 'needsAction' | 'resourceEntityName' | 'sourceApplicationId' | 'allowFallbackEmail'
> & {
    priority?: NotificationPriority;
    needsAction?: boolean;
    resourceEntityName?: string;
    sourceApplicationId?: string;
    allowFallbackEmail?: boolean;
};

/** Options of {@link EngineNotifier}. */
export interface EngineNotifierOptions {
    /** Sends every notification as this type instead of the row's (checks: a type that does not exist). */
    TypeNameOverride?: string;
    /** Overrides `sourceApplicationId` on Edge 10 Unified Inbox notifications. Defaults to Credentialing's Application ID. */
    SourceApplicationID?: string;
}

/**
 * Delivers credentialing notifications through MJ's `NotificationEngine` (review plan Task 11,
 * NFR-4.2, Wave 4B Edge 10 Unified Inbox): an in-app `MJ: User Notifications` row, and an email
 * where the host configured the type for email (Decision 7). Runs as the system user on the
 * process's `Metadata.Provider` (never a short-lived isolated provider: `NotificationEngine` and
 * `UserInfoEngine` are `BaseEngine` singletons that cache `ProviderToUse`). A failure throws, so
 * the outbox records it and retries.
 *
 * Where the notification lands (`docs/dev-instance.md`, "Where a notification lands", and
 * `docs/NOTIFICATIONS.md`): the resource type is `Records`, the record is the target's application
 * (or credential), and the configuration names Credentialing's Application entity plus the target
 * screen and records under `CredentialingTarget`. On Edge 10 Unified Inbox, action-needed types
 * render with `CredentialingActionNotificationCard` and navigate directly via
 * `NotificationNavigationIntent` (avoiding the redirect-tab flash); on pre-Edge-10 Explorer or
 * Standard cards, `ApplicationRecordRedirectFormComponent` reads `CredentialingTarget` and opens
 * the target screen for every audience.
 *
 * Memory & Wave 1 `Inbox.ListFeed` safety ({@link Release}): on a server, MJ's `UserInfoEngine`
 * caches every `MJ: User Notifications` row of every user (no user filter on a database provider)
 * and appends each one saved. `Release` evicts only Credentialing rows from that in-process array
 * in place — never modifying database rows, never removing `NotificationTypes`, and never affecting
 * Wave 1 `Inbox.ListFeed` (which queries `MJ: User Notifications` directly from SQL per user).
 */
export class EngineNotifier implements Notifier {
    private recordsResourceTypeID: string | null = null;

    public constructor(private readonly options: EngineNotifierOptions = {}) {}

    /** The `ResourceConfiguration` of a notification that lands on `target`. */
    public static ResourceConfiguration(target: NotificationTarget): CredentialingResourceConfiguration {
        return { Entity: CredentialingEntity.Application, [NOTIFICATION_TARGET_CONFIG_KEY]: target };
    }

    /** The record a notification names: the target's application, else its credential, else a fresh ID (the column is a `uniqueidentifier`, and a click needs one). */
    public static ResourceRecordID(target: NotificationTarget): string {
        return target.ApplicationID ?? target.CredentialID ?? randomUUID();
    }

    /** The entity name forwarded to Edge 10's `resourceEntityName` field for `target`. */
    public static ResourceEntityName(target: NotificationTarget): string {
        return target.ApplicationID != null
            ? CredentialingEntity.Application
            : target.CredentialID != null
              ? CredentialingEntity.Credential
              : CredentialingEntity.Application;
    }

    /** Builds the Edge 10 `SendNotificationParams` payload for a credentialing notification. */
    public static BuildSendParams(
        userID: string,
        typeName: string,
        title: string,
        body: string,
        target: NotificationTarget,
        recordsTypeID: string | null | undefined,
        options: NotifierSendOptions = {},
    ): Edge10SendNotificationParams {
        const descriptor = FindCredentialingNotificationType(typeName);
        const params: Edge10SendNotificationParams = {
            userId: userID,
            typeNameOrId: typeName,
            title,
            message: body,
            resourceTypeId: recordsTypeID ?? undefined,
            resourceRecordId: EngineNotifier.ResourceRecordID(target),
            resourceConfiguration: EngineNotifier.ResourceConfiguration(target),
            resourceEntityName: options.ResourceEntityName ?? EngineNotifier.ResourceEntityName(target),
            sourceApplicationId: options.SourceApplicationID ?? CREDENTIALING_APPLICATION_ID,
        };
        const priority = options.Priority ?? descriptor?.DefaultPriority;
        if (priority != null) {
            params.priority = priority;
        }
        const needsAction = options.NeedsAction ?? descriptor?.DefaultNeedsAction;
        if (typeof needsAction === 'boolean') {
            params.needsAction = needsAction;
        }
        return params;
    }

    public async Send(
        userID: string,
        typeName: string,
        title: string,
        body: string,
        target: NotificationTarget,
        options?: NotifierSendOptions,
    ): Promise<void> {
        const system = SystemUser.Get('Sending a credentialing notification');
        const provider = Metadata.Provider;
        await NotificationEngine.Instance.Config(false, system, provider);
        const recordsTypeID = await this.resolveRecordsResourceTypeID(provider);
        const effectiveTypeName = this.options.TypeNameOverride ?? typeName;
        const params = EngineNotifier.BuildSendParams(userID, effectiveTypeName, title, body, target, recordsTypeID, {
            ...options,
            SourceApplicationID: options?.SourceApplicationID ?? this.options.SourceApplicationID,
        });
        const result = await NotificationEngine.Instance.SendNotification(params as SendNotificationParams, system);
        if (!result.success) {
            throw new Error(`The notification could not be sent: ${(result.errors ?? []).join('; ') || 'no reason was given.'}`);
        }
    }

    /**
     * Stamps `ActionCompletedAt` on open `MJ: User Notifications` rows for `resourceRecordId`
     * (optionally scoped by `notificationTypeName` and/or `userId`). Never throws and never creates
     * user notification records directly outside `NotificationEngine`.
     */
    public static async StampActionCompleted(
        resourceRecordId: string,
        notificationTypeName?: string | readonly string[],
        contextUser?: UserInfo,
        userId?: string,
        provider?: IMetadataProvider,
    ): Promise<number> {
        const typeNames =
            notificationTypeName == null
                ? undefined
                : typeof notificationTypeName === 'string'
                  ? [notificationTypeName]
                  : notificationTypeName;
        return NotificationActionCompletion.StampCompleted({
            ResourceRecordID: resourceRecordId,
            NotificationTypeNames: typeNames,
            ContextUser: contextUser,
            UserID: userId,
            Provider: provider,
        });
    }

    /** Alias for {@link EngineNotifier.StampActionCompleted}. */
    public static CompleteNotificationAction(
        resourceRecordId: string,
        notificationTypeName?: string | readonly string[],
        contextUser?: UserInfo,
        userId?: string,
        provider?: IMetadataProvider,
    ): Promise<number> {
        return EngineNotifier.StampActionCompleted(resourceRecordId, notificationTypeName, contextUser, userId, provider);
    }

    /** Instance method implementing `Notifier.StampActionCompleted`. */
    public StampActionCompleted(
        resourceRecordId: string,
        notificationTypeName?: string | readonly string[],
        contextUser?: UserInfo,
        userId?: string,
    ): Promise<number> {
        return EngineNotifier.StampActionCompleted(resourceRecordId, notificationTypeName, contextUser, userId);
    }

    /**
     * Removes every credentialing notification (a `MJ: User Notification Types` name under
     * `NOTIFICATION_TYPE_PREFIX`) from the process's `UserInfoEngine` notification cache, in place.
     * The rows stay in the database; Explorer and Wave 1 `Inbox.ListFeed` query SQL directly per
     * user and are unaffected by server-process cache eviction. Never throws.
     */
    public Release(): void {
        try {
            const engine = UserInfoEngine.Instance;
            const types = engine?.NotificationTypes;
            const cached = engine?.AllNotifications;
            if (!Array.isArray(types) || !Array.isArray(cached) || cached.length === 0) {
                return;
            }
            const typeIDs = new Set(
                types.filter((t) => typeof t?.Name === 'string' && t.Name.startsWith(NOTIFICATION_TYPE_PREFIX)).map((t) => t.ID.toLowerCase()),
            );
            if (typeIDs.size === 0) {
                return;
            }
            let kept = 0;
            for (let i = 0; i < cached.length; i++) {
                const row = cached[i];
                if (row?.NotificationTypeID != null && typeIDs.has(row.NotificationTypeID.toLowerCase())) {
                    continue;
                }
                cached[kept++] = row;
            }
            cached.length = kept;
        } catch (err: unknown) {
            LogError(`EngineNotifier: releasing cached notifications failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    private async resolveRecordsResourceTypeID(provider: IMetadataProvider): Promise<string | null> {
        if (this.recordsResourceTypeID != null) {
            return this.recordsResourceTypeID;
        }
        const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
            {
                EntityName: 'MJ: Resource Types',
                ExtraFilter: `Name = '${RECORDS_RESOURCE_TYPE_NAME}'`,
                Fields: ['ID'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            SystemUser.Get('Resolving Records resource type for notification'),
        );
        const id = res.Success ? (res.Results?.[0]?.ID ?? null) : null;
        if (id != null) {
            this.recordsResourceTypeID = id;
        }
        return id;
    }
}
