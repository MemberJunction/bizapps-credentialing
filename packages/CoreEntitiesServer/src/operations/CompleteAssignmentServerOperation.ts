import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    AssignmentRules,
    CREDENTIALING_REVIEWER_ROLE,
    CompleteAssignmentOperation,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    type CompleteAssignmentInput,
    type CompleteAssignmentOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingReviewAssignmentEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

interface AssignmentLookupRow {
    ID: string;
    ApplicationID: string;
    ReviewerUserID: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.CompleteAssignment)
export class CompleteAssignmentServerOperation extends CompleteAssignmentOperation {
    protected override async Authorize(_input: CompleteAssignmentInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_REVIEWER_ROLE);
    }

    protected override async InternalExecute(
        input: CompleteAssignmentInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<CompleteAssignmentOutput> {
        if (input.ReviewAssignmentID == null || !IsValidUUID(input.ReviewAssignmentID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const system = SystemUser.Get('Loading assignment for completion');
        const lookupRes = await RunView.FromMetadataProvider(provider).RunView<AssignmentLookupRow>(
            {
                EntityName: CredentialingEntity.ReviewAssignment,
                ExtraFilter: `ID = '${EscapeSQLString(input.ReviewAssignmentID)}'`,
                Fields: ['ID', 'ApplicationID', 'ReviewerUserID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!lookupRes.Success) {
            throw new Error(`Loading assignment failed: ${lookupRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [lookup] = lookupRes.Results ?? [];
        if (lookup == null || !UUIDsEqual(lookup.ReviewerUserID, user.ID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initial = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Reviewer');

        const output = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
            const standing = ReviewAccess.Require(fresh, 'Reviewer');
            if (standing.Audience !== 'Reviewer' || !UUIDsEqual(standing.Assignment.ID, input.ReviewAssignmentID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (standing.Assignment.ConflictAttestedAt == null) {
                OperationSupport.Refuse('Confirm you have no connection to this applicant before completing your review.');
            }
            RequireRule(AssignmentRules.CanPost({ Status: standing.Assignment.Status }));

            const assignment = await provider.GetEntityObject<mjBizAppsCredentialingReviewAssignmentEntity>(
                CredentialingEntity.ReviewAssignment,
                system,
            );
            if (!(await assignment.InnerLoad(CompositeKey.FromID(standing.Assignment.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            assignment.Status = 'Complete';
            await scope.Save(assignment);

            return {
                ReviewAssignmentID: assignment.ID,
                Status: assignment.Status,
            };
        });

        await NotificationActionCompletion.StampCompleted({
            ResourceRecordID: lookup.ApplicationID,
            NotificationTypeNames: ['Credentialing: Review assigned'],
            UserID: user.ID,
            Provider: provider,
        });

        return output;
    }
}
