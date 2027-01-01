import { MJGlobal } from '@memberjunction/global';
import { CredentialingEntity } from '../entity-names.js';
import { CredentialingOperation } from '../operations/OperationKeys.js';
import {
    CREDENTIALING_ACTION_CARD_DRIVER_KEY,
    CREDENTIALING_APPLICATION_ID,
    CREDENTIALING_APPLICATION_NAME,
    FindCredentialingNotificationType,
    type CredentialingNotificationTypeDescriptor,
} from './CredentialingNotificationTypes.js';
import type {
    BaseNotificationCardDriverLike,
    NotificationActionResult,
    NotificationCardAction,
    NotificationCardBadge,
    NotificationCardContext,
    NotificationCardMetadataRow,
    NotificationCardModel,
    NotificationCardRegistryLike,
    NotificationFeedRecord,
    NotificationNavigationIntent,
    NotificationPriority,
    NotificationResolvedBanner,
} from './NotificationCardContracts.js';
import { ParseNotificationTarget, ReadNotificationTarget, type NotificationTarget } from './NotificationTarget.js';

/** Standard action keys supported by {@link CredentialingActionNotificationCardDriver}. */
export const CREDENTIALING_CARD_ACTIONS = {
    OpenTarget: 'open-target',
    MarkDone: 'mark-done',
    MarkRead: 'mark-read',
} as const;

const QUERY_PARAM_BY_TARGET_FIELD: Readonly<Record<keyof Omit<NotificationTarget, 'Screen'>, string>> = {
    ApplicationID: 'applicationId',
    StandardID: 'standardId',
    SectionID: 'sectionId',
    CredentialID: 'credentialId',
};

const WHERE_TO_LOOK_SUFFIX = /\s*Open (?:Pipeline|Decisions|Workspace|Committee Docket|My Applications|Standards|My Credentials) to see it\.$/i;
const DATE_UTC_PATTERN = /\b(due on|expires on)\s+(\d{4}-\d{2}-\d{2})(?:\s*\(UTC\))?/i;

/**
 * Safely parses `CredentialingTarget` from either a JSON string or an already-parsed object.
 * Drops unknown screens and non-UUID record identifiers (preventing open redirects and injection).
 */
export function ExtractCredentialingTarget(
    resourceConfiguration: string | Record<string, unknown> | null | undefined,
): NotificationTarget | null {
    if (resourceConfiguration == null) {
        return null;
    }
    if (typeof resourceConfiguration === 'string') {
        return ParseNotificationTarget(resourceConfiguration);
    }
    return ReadNotificationTarget(resourceConfiguration);
}

/**
 * Builds a direct deep-link {@link NotificationNavigationIntent} for a validated
 * {@link NotificationTarget}, routing directly to the Credentialing nav item without opening
 * the temporary `ApplicationRecordRedirectFormComponent` record tab.
 */
export function BuildCredentialingNavigationIntent(
    target: NotificationTarget | null,
    applicationId: string = CREDENTIALING_APPLICATION_ID,
): NotificationNavigationIntent | null {
    if (target == null) {
        return null;
    }
    const queryParams: Record<string, string> = {};
    for (const [field, param] of Object.entries(QUERY_PARAM_BY_TARGET_FIELD) as [
        keyof typeof QUERY_PARAM_BY_TARGET_FIELD,
        string,
    ][]) {
        const value = target[field];
        if (value != null) {
            queryParams[param] = value;
        }
    }

    const configuration: Record<string, unknown> = { ...queryParams };
    const entityName =
        target.ApplicationID != null
            ? CredentialingEntity.Application
            : target.CredentialID != null
              ? CredentialingEntity.Credential
              : CredentialingEntity.Application;
    const recordId = target.ApplicationID ?? target.CredentialID;

    return {
        Kind: 'app-nav',
        ApplicationName: CREDENTIALING_APPLICATION_NAME,
        ApplicationID: applicationId,
        NavItemLabel: target.Screen,
        EntityName: entityName,
        RecordID: recordId,
        QueryParams: queryParams,
        Configuration: configuration,
    };
}

function normalizePriority(
    raw: NotificationPriority | string | null | undefined,
    fallback: NotificationPriority,
): NotificationPriority {
    if (raw === 'High' || raw === 'Normal' || raw === 'Low') {
        return raw;
    }
    return fallback;
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
    if (value == null) {
        return null;
    }
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function resolveDescriptor(notification: NotificationFeedRecord): CredentialingNotificationTypeDescriptor | null {
    return (
        FindCredentialingNotificationType(notification.NotificationType) ??
        FindCredentialingNotificationType(notification.NotificationTypeID)
    );
}

function cleanBodyText(rawMessage: string | null | undefined): string {
    const trimmed = (rawMessage ?? '').trim();
    if (trimmed.length === 0) {
        return '';
    }
    const stripped = trimmed.replace(WHERE_TO_LOOK_SUFFIX, '').trim();
    return stripped.length > 0 ? stripped : trimmed;
}

function shortUuid(id: string): string {
    return id.slice(0, 8).toUpperCase();
}

function extractDeadlineMetadata(message: string): { Kind: 'Due' | 'Expires'; DateIso: string } | null {
    const match = DATE_UTC_PATTERN.exec(message);
    if (match == null) {
        return null;
    }
    const kind = match[1].toLowerCase().startsWith('expir') ? 'Expires' : 'Due';
    return { Kind: kind, DateIso: match[2] };
}

function extractSubjectAndProgram(message: string): { Subject?: string; Program?: string } {
    // Matches patterns produced by NotificationCatalogue (plain text only):
    // e.g. "for Acme Corp (Accreditation (2027))" or "on your Accreditation (2027) application"
    const parenMatch = /\bfor\s+([^.(]+?)\s+\(([^()]+(?:\([^()]+\))?)\)/.exec(message);
    if (parenMatch != null) {
        const subject = parenMatch[1].trim();
        const program = parenMatch[2].trim();
        if (subject.length > 0 && subject.length <= 120 && program.length > 0 && program.length <= 120) {
            return { Subject: subject, Program: program };
        }
    }
    const reviewMatch = /\bto review\s+([^.]+?)\s+for\s+([^.]+)\./.exec(message);
    if (reviewMatch != null) {
        const subject = reviewMatch[1].trim();
        const program = reviewMatch[2].trim();
        if (subject.length > 0 && subject.length <= 120 && program.length > 0 && program.length <= 120) {
            return { Subject: subject, Program: program };
        }
    }
    const onYourMatch = /\byour\s+([^.]+?)\s+(?:application|credential)\b/i.exec(message);
    if (onYourMatch != null) {
        const program = onYourMatch[1].trim();
        if (program.length > 0 && program.length <= 120) {
            return { Program: program };
        }
    }
    return {};
}

/**
 * Base class token for L0 notification card drivers registered in `MJGlobal.Instance.ClassFactory`.
 * Structurally compatible with `@memberjunction/notifications-core`'s `BaseNotificationCardDriver`.
 */
export abstract class CredentialingBaseNotificationCardDriver implements BaseNotificationCardDriverLike {
    public abstract readonly DriverKey: string;
    public abstract CanRender(notification: NotificationFeedRecord): boolean;
    public abstract BuildCardModel(notification: NotificationFeedRecord, context?: NotificationCardContext): NotificationCardModel;
    public abstract ResolveAction(
        actionKey: string,
        notification: NotificationFeedRecord,
        payload?: Record<string, unknown>,
    ): NotificationActionResult;
}

/**
 * Pure L0 notification card driver for BizApps Credentialing's 10 action-needed notification types.
 *
 * Implements the Edge 10 `@memberjunction/notifications-core` `BaseNotificationCardDriver` contract
 * with zero DOM, Angular, or server dependencies. Parses `CredentialingTarget` directly into a
 * validated `NotificationNavigationIntent` (avoiding Explorer's redirect-tab flash) and produces
 * rich badges, structured metadata rows, resolved-state banners, and declarative actions.
 */
export class CredentialingActionNotificationCardDriver extends CredentialingBaseNotificationCardDriver {
    public readonly DriverKey = CREDENTIALING_ACTION_CARD_DRIVER_KEY;

    public CanRender(notification: NotificationFeedRecord): boolean {
        if (notification == null || typeof notification !== 'object') {
            return false;
        }
        if (notification.CardDriverClass === this.DriverKey) {
            return true;
        }
        const descriptor = resolveDescriptor(notification);
        if (descriptor != null) {
            return descriptor.CardDriverClass === this.DriverKey;
        }
        // Fallback for pre-Edge-10 rows where CardDriverClass/NotificationType metadata wasn't joined yet
        const target = ExtractCredentialingTarget(notification.ResourceConfiguration);
        return target != null && notification.NeedsAction === true;
    }

    public BuildCardModel(
        notification: NotificationFeedRecord,
        context: NotificationCardContext = {},
    ): NotificationCardModel {
        const descriptor = resolveDescriptor(notification);
        const target = ExtractCredentialingTarget(notification.ResourceConfiguration);
        const appId = context.ApplicationID ?? notification.SourceApplicationID ?? CREDENTIALING_APPLICATION_ID;
        const primaryIntent = BuildCredentialingNavigationIntent(target, appId);

        const priority = normalizePriority(notification.Priority, descriptor?.DefaultPriority ?? 'Normal');
        const needsAction =
            typeof notification.NeedsAction === 'boolean'
                ? notification.NeedsAction
                : (descriptor?.DefaultNeedsAction ?? true);
        const completedAt = toIsoOrNull(notification.ActionCompletedAt);
        const resolvedBanner: NotificationResolvedBanner | null =
            context.ResolvedBanner ??
            (completedAt != null
                ? {
                      Title: 'Action completed',
                      CompletedAt: completedAt,
                      Tone: 'success',
                      Icon: 'fa-solid fa-circle-check',
                  }
                : null);
        const isResolved = completedAt != null || resolvedBanner != null;

        const rawMessage = (notification.Message ?? '').trim();
        const body = cleanBodyText(rawMessage);
        const deadline = extractDeadlineMetadata(rawMessage);
        const extracted = extractSubjectAndProgram(rawMessage);

        const badges = this.buildBadges(priority, needsAction, isResolved, descriptor, deadline);
        const metadataRows = this.buildMetadataRows(target, descriptor, deadline, extracted);
        const actions = this.buildActions(notification, descriptor, primaryIntent, needsAction, isResolved);

        const iconClass = descriptor?.Icon ?? 'fa-clipboard-check';
        const icon = iconClass.startsWith('fa-solid ') ? iconClass : `fa-solid ${iconClass}`;

        return {
            DriverKey: this.DriverKey,
            NotificationID: notification.ID,
            Title: (notification.Title ?? '').trim() || descriptor?.ShortName || 'Credentialing action required',
            Body: body,
            Icon: icon,
            AccentColor: descriptor?.Color ?? '#264FAF',
            Priority: priority,
            NeedsAction: needsAction,
            IsResolved: isResolved,
            IsUnread: Boolean(notification.Unread),
            CreatedAt: toIsoOrNull(notification.__mj_CreatedAt),
            Badges: badges,
            MetadataRows: metadataRows,
            Actions: actions,
            PrimaryNavigationIntent: primaryIntent,
            ResolvedBanner: resolvedBanner,
            Target: target,
            TypeName: descriptor?.FullName ?? notification.NotificationType ?? null,
        };
    }

    public ResolveAction(
        actionKey: string,
        notification: NotificationFeedRecord,
        payload?: Record<string, unknown>,
    ): NotificationActionResult {
        switch (actionKey) {
            case CREDENTIALING_CARD_ACTIONS.OpenTarget: {
                const target = ExtractCredentialingTarget(notification.ResourceConfiguration);
                const payloadAppId =
                    typeof payload?.['ApplicationID'] === 'string' && payload['ApplicationID'].trim().length > 0
                        ? payload['ApplicationID'].trim()
                        : undefined;
                const intent = BuildCredentialingNavigationIntent(
                    target,
                    payloadAppId ?? notification.SourceApplicationID ?? CREDENTIALING_APPLICATION_ID,
                );
                if (intent == null) {
                    return {
                        Handled: false,
                        ActionKey: actionKey,
                        Error: 'This notification does not carry a valid Credentialing destination.',
                    };
                }
                return {
                    Handled: true,
                    ActionKey: actionKey,
                    NavigationIntent: intent,
                    MarkRead: true,
                };
            }
            case CREDENTIALING_CARD_ACTIONS.MarkDone: {
                if (toIsoOrNull(notification.ActionCompletedAt) != null) {
                    return {
                        Handled: true,
                        ActionKey: actionKey,
                        MarkDone: false,
                    };
                }
                return {
                    Handled: true,
                    ActionKey: actionKey,
                    MarkDone: true,
                    MarkRead: true,
                    OperationKey: CredentialingOperation.AcknowledgeNotification,
                    OperationInput: {
                        NotificationID: notification.ID,
                        MarkRead: true,
                    },
                };
            }
            case CREDENTIALING_CARD_ACTIONS.MarkRead: {
                const nextUnread =
                    typeof payload?.['Unread'] === 'boolean' ? payload['Unread'] : !Boolean(notification.Unread);
                return {
                    Handled: true,
                    ActionKey: actionKey,
                    MarkRead: !nextUnread,
                };
            }
            default:
                return {
                    Handled: false,
                    ActionKey: actionKey,
                    Error: `Unknown credentialing notification action: ${actionKey}`,
                };
        }
    }

    private buildBadges(
        priority: NotificationPriority,
        needsAction: boolean,
        isResolved: boolean,
        descriptor: CredentialingNotificationTypeDescriptor | null,
        deadline: { Kind: 'Due' | 'Expires'; DateIso: string } | null,
    ): NotificationCardBadge[] {
        const badges: NotificationCardBadge[] = [];

        if (isResolved) {
            badges.push({
                Key: 'status',
                Label: 'Completed',
                Tone: 'success',
                Icon: 'fa-solid fa-circle-check',
            });
        } else if (priority === 'High') {
            badges.push({
                Key: 'priority',
                Label: 'High priority',
                Tone: 'danger',
                Icon: 'fa-solid fa-triangle-exclamation',
            });
        } else if (needsAction) {
            badges.push({
                Key: 'status',
                Label: 'Action needed',
                Tone: 'warning',
                Icon: 'fa-solid fa-clock',
            });
        }

        if (descriptor != null) {
            badges.push({
                Key: 'stage',
                Label: descriptor.WorkflowStage,
                Tone: 'info',
            });
        }

        if (deadline != null && !isResolved) {
            badges.push({
                Key: 'deadline',
                Label: `${deadline.Kind} ${deadline.DateIso}`,
                Tone: deadline.Kind === 'Due' ? 'danger' : 'warning',
                Icon: 'fa-solid fa-calendar',
            });
        }

        return badges;
    }

    private buildMetadataRows(
        target: NotificationTarget | null,
        descriptor: CredentialingNotificationTypeDescriptor | null,
        deadline: { Kind: 'Due' | 'Expires'; DateIso: string } | null,
        extracted: { Subject?: string; Program?: string },
    ): NotificationCardMetadataRow[] {
        const rows: NotificationCardMetadataRow[] = [];

        if (extracted.Subject != null) {
            rows.push({
                Key: 'subject',
                Label: 'Applicant',
                Value: extracted.Subject,
                Icon: 'fa-solid fa-building',
            });
        }
        if (extracted.Program != null) {
            rows.push({
                Key: 'program',
                Label: 'Program',
                Value: extracted.Program,
                Icon: 'fa-solid fa-certificate',
            });
        }
        if (descriptor != null) {
            rows.push({
                Key: 'stage',
                Label: 'Stage',
                Value: descriptor.WorkflowStage,
                Icon: 'fa-solid fa-diagram-project',
            });
        }
        if (deadline != null) {
            rows.push({
                Key: 'deadline',
                Label: deadline.Kind === 'Due' ? 'Due date' : 'Expires on',
                Value: `${deadline.DateIso} (UTC)`,
                Icon: 'fa-solid fa-calendar-day',
            });
        }
        if (target != null) {
            rows.push({
                Key: 'screen',
                Label: 'Destination',
                Value: target.Screen,
                Icon: 'fa-solid fa-arrow-up-right-from-square',
            });
            if (target.ApplicationID != null) {
                rows.push({
                    Key: 'application',
                    Label: 'Application',
                    Value: `#${shortUuid(target.ApplicationID)}`,
                });
            } else if (target.CredentialID != null) {
                rows.push({
                    Key: 'credential',
                    Label: 'Credential',
                    Value: `#${shortUuid(target.CredentialID)}`,
                });
            }
        }

        return rows;
    }

    private buildActions(
        notification: NotificationFeedRecord,
        descriptor: CredentialingNotificationTypeDescriptor | null,
        primaryIntent: NotificationNavigationIntent | null,
        needsAction: boolean,
        isResolved: boolean,
    ): NotificationCardAction[] {
        const actions: NotificationCardAction[] = [];

        actions.push({
            Key: CREDENTIALING_CARD_ACTIONS.OpenTarget,
            Label: descriptor?.PrimaryActionLabel ?? (primaryIntent?.NavItemLabel ? `Open ${primaryIntent.NavItemLabel}` : 'Open in Credentialing'),
            Variant: 'primary',
            Icon: 'fa-solid fa-arrow-right',
            Disabled: primaryIntent == null,
            NavigationIntent: primaryIntent ?? undefined,
        });

        if (needsAction && !isResolved) {
            actions.push({
                Key: CREDENTIALING_CARD_ACTIONS.MarkDone,
                Label: 'Mark done',
                Variant: 'secondary',
                Icon: 'fa-solid fa-check',
                Metadata: {
                    operationKey: CredentialingOperation.AcknowledgeNotification,
                },
            });
        }

        actions.push({
            Key: CREDENTIALING_CARD_ACTIONS.MarkRead,
            Label: notification.Unread ? 'Mark read' : 'Mark unread',
            Variant: 'ghost',
            Icon: notification.Unread ? 'fa-solid fa-envelope-open' : 'fa-solid fa-envelope',
        });

        return actions;
    }
}

/**
 * Registers {@link CredentialingActionNotificationCardDriver} with an Edge 10
 * `DefaultNotificationCardRegistry` (or any compatible registry implementing `Register`) and
 * ensures it is registered in `MJGlobal.Instance.ClassFactory`.
 */
export function RegisterCredentialingActionNotificationCardDriver(
    registry?: NotificationCardRegistryLike,
): CredentialingActionNotificationCardDriver {
    MJGlobal.Instance.ClassFactory.Register(
        CredentialingBaseNotificationCardDriver,
        CredentialingActionNotificationCardDriver,
        CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        0,
        true,
    );
    const driver = new CredentialingActionNotificationCardDriver();
    registry?.Register(driver);
    return driver;
}
