import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    WithdrawAssignmentOperation,
    type WithdrawAssignmentInput,
    type WithdrawAssignmentOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingReviewAssignmentEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { DurableSteps } from '../hooks/HookTriggers.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { OperationSupport } from './OperationSupport.js';

interface AssignmentLookupRow {
    ID: string;
    ApplicationID: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.WithdrawAssignment)
export class WithdrawAssignmentServerOperation extends WithdrawAssignmentOperation {
    protected override async Authorize(_input: WithdrawAssignmentInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: WithdrawAssignmentInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<WithdrawAssignmentOutput> {
        if (input.ReviewAssignmentID == null || !IsValidUUID(input.ReviewAssignmentID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const lookupRes = await RunView.FromMetadataProvider(provider).RunView<AssignmentLookupRow>(
            {
                EntityName: CredentialingEntity.ReviewAssignment,
                ExtraFilter: `ID = '${EscapeSQLString(input.ReviewAssignmentID)}'`,
                Fields: ['ID', 'ApplicationID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!lookupRes.Success) {
            throw new Error(`Loading assignment failed: ${lookupRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [lookup] = lookupRes.Results ?? [];
        if (lookup == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initial = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');
        if (initial.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }

        const { output, reviewerUserID } = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
            ReviewAccess.Require(fresh, 'Staff');
            if (fresh.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const assignment = await provider.GetEntityObject<mjBizAppsCredentialingReviewAssignmentEntity>(
                CredentialingEntity.ReviewAssignment,
                user,
            );
            if (!(await assignment.InnerLoad(CompositeKey.FromID(input.ReviewAssignmentID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (assignment.Status === 'Withdrawn') {
                OperationSupport.Refuse('This assignment has already been withdrawn.');
            }
            if (assignment.Status === 'Complete') {
                OperationSupport.Refuse('A completed assignment cannot be withdrawn.');
            }

            assignment.Status = 'Withdrawn';
            await scope.Save(assignment);
            await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', {
                ApplicationID: fresh.Application.ID,
            });
            return {
                reviewerUserID: assignment.ReviewerUserID,
                output: {
                    ReviewAssignmentID: assignment.ID,
                    Status: assignment.Status,
                },
            };
        });

        if (reviewerUserID != null && IsValidUUID(reviewerUserID)) {
            await NotificationActionCompletion.StampCompleted({
                ResourceRecordID: lookup.ApplicationID,
                NotificationTypeNames: ['Credentialing: Review assigned'],
                UserID: reviewerUserID,
                Provider: provider,
            });
        }

        return output;
    }
}
