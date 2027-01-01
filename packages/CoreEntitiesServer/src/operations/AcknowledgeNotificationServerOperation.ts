import { BaseRemotableOperation, RunView, type BaseEntity, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    AcknowledgeNotificationOperation,
    CredentialingOperation,
    ExtractCredentialingTarget,
    IsCredentialingNotificationTypeID,
    NOT_FOUND_REASON,
    type AcknowledgeNotificationInput,
    type AcknowledgeNotificationOutput,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { NotificationActionCompletion, USER_NOTIFICATIONS_ENTITY } from '../notify/NotificationActionCompletion.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Server-side handler for `Credentialing.AcknowledgeNotification`, invoked by the
 * `CredentialingActionNotificationCard` "Mark done" action.
 *
 * Security & authorization invariants:
 * - Caller must be authenticated (`user != null` and valid `user.ID`).
 * - Strictly scoped to notifications owned by the calling user (`UserID = user.ID`, verified
 *   both in SQL filter and in-memory via `UUIDsEqual`).
 * - Strictly scoped to Credentialing notifications (matching one of the 23 Credentialing
 *   `NotificationTypeID` values or carrying a valid `CredentialingTarget` in `ResourceConfiguration`).
 * - Uses `RunView` with `ResultType: 'entity_object'` — never directly instantiates user notification entities.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.AcknowledgeNotification)
export class AcknowledgeNotificationServerOperation extends AcknowledgeNotificationOperation {
    protected override async Authorize(_input: AcknowledgeNotificationInput, user: UserInfo): Promise<boolean> {
        return user != null && IsValidUUID(user.ID);
    }

    protected override async InternalExecute(
        input: AcknowledgeNotificationInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<AcknowledgeNotificationOutput> {
        if (input == null || typeof input.NotificationID !== 'string' || !IsValidUUID(input.NotificationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (!IsValidUUID(user.ID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const notificationId = input.NotificationID.trim();
        const system = SystemUser.Get('Acknowledging credentialing notification for current user');
        const viewResult = await RunView.FromMetadataProvider(provider).RunView<BaseEntity>(
            {
                EntityName: USER_NOTIFICATIONS_ENTITY,
                ExtraFilter: `ID = '${EscapeSQLString(notificationId)}' AND UserID = '${EscapeSQLString(user.ID.trim())}'`,
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'entity_object',
            },
            system,
        );
        if (!viewResult.Success) {
            throw new Error(`Loading notification failed: ${viewResult.ErrorMessage ?? 'unknown error'}`);
        }
        const [row] = viewResult.Results ?? [];
        if (row == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const ownerId = row.Get('UserID');
        if (typeof ownerId !== 'string' || !UUIDsEqual(ownerId, user.ID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const typeId = row.Get('NotificationTypeID');
        const resourceConfig = row.Get('ResourceConfiguration');
        const isCredentialing =
            typeof typeId === 'string' && typeId.trim().length > 0
                ? IsCredentialingNotificationTypeID(typeId)
                : ExtractCredentialingTarget(
                      typeof resourceConfig === 'string' || (typeof resourceConfig === 'object' && resourceConfig !== null)
                          ? (resourceConfig as string | Record<string, unknown>)
                          : null,
                  ) != null;
        if (!isCredentialing) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const fields = row.EntityInfo?.Fields;
        const hasActionCompletedAt =
            !Array.isArray(fields) || fields.length === 0 || fields.some((f) => f.Name === 'ActionCompletedAt');
        if (!hasActionCompletedAt) {
            OperationSupport.Refuse('Notification action completion requires MemberJunction Edge 10 or later.');
        }
        const existingCompletedAt = row.Get('ActionCompletedAt');
        if (existingCompletedAt != null) {
            const existingDate =
                existingCompletedAt instanceof Date ? existingCompletedAt : new Date(String(existingCompletedAt));
            const existingIso = Number.isNaN(existingDate.getTime())
                ? NotificationActionCompletion.Now().toISOString()
                : existingDate.toISOString();
            return {
                NotificationID: notificationId,
                ActionCompletedAt: existingIso,
                AlreadyCompleted: true,
            };
        }

        const now = NotificationActionCompletion.Now();
        row.Set('ActionCompletedAt', now);
        if (input.MarkRead !== false) {
            row.Set('Unread', false);
            const existingReadAt = row.Get('ReadAt');
            if (existingReadAt == null) {
                const hasReadAt =
                    !Array.isArray(fields) || fields.length === 0 || fields.some((f) => f.Name === 'ReadAt');
                if (hasReadAt) {
                    row.Set('ReadAt', now);
                }
            }
        }

        const saved = await row.Save();
        if (!saved) {
            throw new Error(
                `Completing notification failed: ${row.LatestResult?.CompleteMessage ?? 'unknown error'}`,
            );
        }
        NotificationActionCompletion.ReleaseNotifierCache();

        return {
            NotificationID: notificationId,
            ActionCompletedAt: now.toISOString(),
            AlreadyCompleted: false,
        };
    }
}
