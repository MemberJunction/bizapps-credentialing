import type { NotificationTarget } from './NotificationTarget.js';

/** Priority levels supported by the Edge 10 Unified Inbox (`MJ: User Notifications.Priority`). */
export type NotificationPriority = 'Low' | 'Normal' | 'High';

/** Semantic visual tone for badges on a notification card. */
export type NotificationBadgeTone = 'danger' | 'warning' | 'info' | 'success' | 'neutral';

/** Action button visual emphasis. */
export type NotificationActionVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

/**
 * Edge 10 `@memberjunction/notifications-core`-compatible notification feed record.
 * Structurally assignable to the Edge 10 feed contract while compiling cleanly on Edge 6–8.
 */
export interface NotificationFeedRecord {
    ID: string;
    UserID: string;
    Title: string | null;
    Message: string | null;
    NotificationTypeID: string | null;
    NotificationType?: string | null;
    ResourceTypeID?: string | null;
    ResourceRecordID?: string | null;
    ResourceConfiguration?: string | Record<string, unknown> | null;
    Unread: boolean;
    ReadAt?: Date | string | null;
    Priority?: NotificationPriority | string | null;
    NeedsAction?: boolean | null;
    ActionCompletedAt?: Date | string | null;
    CardDriverClass?: string | null;
    ResourceEntityName?: string | null;
    SourceApplicationID?: string | null;
    __mj_CreatedAt?: Date | string | null;
    __mj_UpdatedAt?: Date | string | null;
}

/**
 * Structured navigation intent returned by a notification card driver or component.
 * Uses structured application nav item + validated UUID parameters (no untrusted raw URLs).
 */
export interface NotificationNavigationIntent {
    Kind: 'app-nav' | 'record' | 'custom';
    ApplicationName?: string;
    ApplicationID?: string;
    NavItemLabel?: string;
    EntityName?: string;
    RecordID?: string;
    QueryParams?: Record<string, string>;
    Configuration?: Record<string, unknown>;
}

/** Status/domain badge displayed in a notification card header. */
export interface NotificationCardBadge {
    Key: string;
    Label: string;
    Tone: NotificationBadgeTone;
    Icon?: string;
}

/** Structured key/value metadata row displayed inside a notification card body. */
export interface NotificationCardMetadataRow {
    Key: string;
    Label: string;
    Value: string;
    Icon?: string;
}

/** Declarative action button exposed by a notification card model. */
export interface NotificationCardAction {
    Key: string;
    Label: string;
    Variant: NotificationActionVariant;
    Icon?: string;
    Disabled?: boolean;
    RequiresConfirmation?: boolean;
    NavigationIntent?: NotificationNavigationIntent;
    Metadata?: Record<string, string | boolean | number>;
}

/** Banner rendered when a needs-action notification has been resolved or completed. */
export interface NotificationResolvedBanner {
    Title: string;
    Detail?: string;
    CompletedAt?: string | null;
    Tone?: 'success' | 'neutral' | 'info';
    Icon?: string;
}

/** Optional runtime context passed into `BaseNotificationCardDriver.BuildCardModel`. */
export interface NotificationCardContext {
    Now?: Date;
    ApplicationID?: string;
    ApplicationName?: string;
    ResolvedBanner?: NotificationResolvedBanner | null;
    UserRoles?: readonly string[];
}

/** Pure L0 view model produced by `BaseNotificationCardDriver.BuildCardModel`. */
export interface NotificationCardModel {
    DriverKey: string;
    NotificationID: string;
    Title: string;
    Body: string;
    Icon: string;
    AccentColor: string;
    Priority: NotificationPriority;
    NeedsAction: boolean;
    IsResolved: boolean;
    IsUnread: boolean;
    CreatedAt: string | null;
    Badges: NotificationCardBadge[];
    MetadataRows: NotificationCardMetadataRow[];
    Actions: NotificationCardAction[];
    PrimaryNavigationIntent: NotificationNavigationIntent | null;
    ResolvedBanner: NotificationResolvedBanner | null;
    Target: NotificationTarget | null;
    TypeName: string | null;
}

/** Result returned by `BaseNotificationCardDriver.ResolveAction`. */
export interface NotificationActionResult {
    Handled: boolean;
    ActionKey: string;
    NavigationIntent?: NotificationNavigationIntent;
    MarkRead?: boolean;
    MarkDone?: boolean;
    OperationKey?: string;
    OperationInput?: Record<string, unknown>;
    Error?: string;
}

/**
 * Structural contract matching `@memberjunction/notifications-core`'s `BaseNotificationCardDriver`.
 */
export interface BaseNotificationCardDriverLike {
    readonly DriverKey: string;
    CanRender(notification: NotificationFeedRecord): boolean;
    BuildCardModel(notification: NotificationFeedRecord, context?: NotificationCardContext): NotificationCardModel;
    ResolveAction(
        actionKey: string,
        notification: NotificationFeedRecord,
        payload?: Record<string, unknown>,
    ): NotificationActionResult;
}

/** Structural contract matching `@memberjunction/notifications-core`'s `DefaultNotificationCardRegistry`. */
export interface NotificationCardRegistryLike {
    Register(driver: BaseNotificationCardDriverLike): void;
}
