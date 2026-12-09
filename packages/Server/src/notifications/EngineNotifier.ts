import { randomUUID } from 'node:crypto';
import { LogError, Metadata, RunView, type IMetadataProvider } from '@memberjunction/core';
import { UserInfoEngine } from '@memberjunction/core-entities';
import { NotificationEngine } from '@memberjunction/notifications';
import { CredentialingEntity, NOTIFICATION_TARGET_CONFIG_KEY, type NotificationTarget } from '@mj-biz-apps/credentialing-core';
import { NOTIFICATION_TYPE_PREFIX, SystemUser, type Notifier } from '@mj-biz-apps/credentialing-core-entities-server';

/** Name of the MJ `Records` resource type that routes a notification click to an entity record. */
const RECORDS_RESOURCE_TYPE_NAME = 'Records';

/** What a platform notification's `ResourceConfiguration` carries for a credentialing notification. */
export interface CredentialingResourceConfiguration {
    /** The entity whose record form opens on click: Credentialing's Application form, which redirects to the target screen. */
    Entity: string;
    [NOTIFICATION_TARGET_CONFIG_KEY]: NotificationTarget;
}

/** Options of {@link EngineNotifier}. */
export interface EngineNotifierOptions {
    /** Sends every notification as this type instead of the row's (checks: a type that does not exist). */
    TypeNameOverride?: string;
}

/**
 * Delivers credentialing notifications through MJ's `NotificationEngine` (review plan Task 11,
 * NFR-4.2): an in-app `MJ: User Notifications` row, and an email where the host configured the type
 * for email (Decision 7). Runs as the system user on the process's `Metadata.Provider` (never a
 * short-lived isolated provider: `NotificationEngine` and `UserInfoEngine` are `BaseEngine`
 * singletons that cache `ProviderToUse`). A failure throws, so the outbox records it and retries.
 *
 * Where the notification lands (`docs/dev-instance.md`, "Where a notification lands"): the resource
 * type is `Records`, the record is the target's application (or credential), and the configuration
 * names Credentialing's Application entity plus the target screen and records under
 * `CredentialingTarget`. Explorer opens that entity's record form on click; Credentialing registers
 * that form (`ApplicationRecordRedirectFormComponent`), which reads the target and opens the screen
 * in the Credentialing application for every audience, closing the record tab.
 *
 * Memory ({@link Release}, `docs/dev-instance.md`, "Delivering a backlog"): on a server, MJ's
 * `UserInfoEngine` caches every `MJ: User Notifications` row of every user (no user filter on a
 * database provider) and appends each one saved — measured at 3.6 KB per row, 343 MB for 96,356 rows —
 * and no server code reads that cache (only Explorer's own, per-user engine does). `Release` removes
 * the credentialing notifications from it, so delivery never grows the process per notification.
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

    public async Send(userID: string, typeName: string, title: string, body: string, target: NotificationTarget): Promise<void> {
        const system = SystemUser.Get('Sending a credentialing notification');
        const provider = Metadata.Provider;
        await NotificationEngine.Instance.Config(false, system, provider);
        const recordsTypeID = await this.resolveRecordsResourceTypeID(provider);
        const result = await NotificationEngine.Instance.SendNotification(
            {
                userId: userID,
                typeNameOrId: this.options.TypeNameOverride ?? typeName,
                title,
                message: body,
                resourceTypeId: recordsTypeID ?? undefined,
                resourceRecordId: EngineNotifier.ResourceRecordID(target),
                resourceConfiguration: EngineNotifier.ResourceConfiguration(target),
            },
            system,
        );
        if (!result.success) {
            throw new Error(`The notification could not be sent: ${(result.errors ?? []).join('; ') || 'no reason was given.'}`);
        }
    }

    /**
     * Removes every credentialing notification (a `MJ: User Notification Types` name under
     * `NOTIFICATION_TYPE_PREFIX`) from the process's `UserInfoEngine` notification cache, in place.
     * The rows stay in the database; Explorer reads them through its own engine. Never throws.
     */
    public Release(): void {
        try {
            const engine = UserInfoEngine.Instance;
            const typeIDs = new Set(
                engine.NotificationTypes.filter((t) => t.Name.startsWith(NOTIFICATION_TYPE_PREFIX)).map((t) => t.ID.toLowerCase()),
            );
            if (typeIDs.size === 0) {
                return;
            }
            const cached = engine.AllNotifications;
            let kept = 0;
            for (let i = 0; i < cached.length; i++) {
                const row = cached[i];
                if (row.NotificationTypeID != null && typeIDs.has(row.NotificationTypeID.toLowerCase())) {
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
