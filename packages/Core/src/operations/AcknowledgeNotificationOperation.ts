import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for acknowledging / completing a credentialing inbox notification for the signed-in user. */
export interface AcknowledgeNotificationInput {
    /** ID of the `MJ: User Notifications` row to mark action-completed. */
    NotificationID: string;
    /** Whether to also mark the notification as read (`Unread = false`). Defaults to `true`. */
    MarkRead?: boolean;
}

/** Output payload returned after stamping `ActionCompletedAt` on the user's notification. */
export interface AcknowledgeNotificationOutput {
    NotificationID: string;
    ActionCompletedAt: string;
    AlreadyCompleted: boolean;
}

/**
 * Marks a credentialing notification owned by the calling user as action-completed on the server
 * (stamping `ActionCompletedAt`, and optionally `Unread = false`).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.AcknowledgeNotification)
export class AcknowledgeNotificationOperation extends BaseRemotableOperation<
    AcknowledgeNotificationInput,
    AcknowledgeNotificationOutput
> {
    public readonly OperationKey: string = CredentialingOperation.AcknowledgeNotification;
}
