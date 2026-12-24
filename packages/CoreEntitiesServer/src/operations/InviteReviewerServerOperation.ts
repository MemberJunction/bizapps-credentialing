/**
 * Server body of `Credentialing.InviteReviewer`: registers a peer reviewer on an accrediting
 * organization (`OrganizationReviewer`), ensuring their Common person, `MJ: Users` account (if
 * new), `Credentialing Reviewer` role, and `Credentialing` application row, then issuing a magic link
 * when the account is external.
 */
import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_REVIEWER_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    INTERNAL_SIGN_IN_NOTE,
    InvitationRules,
    InviteReviewerOperation,
    NOT_FOUND_REASON,
    type InviteReviewerInput,
    type PeopleInvitationOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingOrganizationReviewerEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { LockedWrite } from '../guards/LockedWrite.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { InvitationSupport } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.InviteReviewer)
export class InviteReviewerServerOperation extends InviteReviewerOperation {
    protected override async Authorize(_input: InviteReviewerInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: InviteReviewerInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<PeopleInvitationOutput> {
        if (input.AccreditingOrganizationID == null || !IsValidUUID(input.AccreditingOrganizationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const validationReason = LockedWrite.ReasonOf(InvitationRules.ValidatePersonFields(input));
        if (validationReason != null) {
            OperationSupport.Refuse(validationReason);
        }

        const email = InvitationRules.NormalizeEmail(input.Email);
        const initialOrg = await InvitationSupport.LoadStaffOrganization(input.AccreditingOrganizationID, provider, user);

        const committed = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForUserEmail(email, provider, user);
            await AuthoringLock.ForOrganization(initialOrg.ID, provider, user);

            const org = await InvitationSupport.LoadStaffOrganization(initialOrg.ID, provider, user);
            const system = SystemUser.Get('Inviting a peer reviewer');
            const target = await InvitationSupport.EnsureUserAndPerson(
                { Email: email, FirstName: input.FirstName, LastName: input.LastName },
                provider,
                system,
            );
            await InvitationSupport.EnsureRoleAndAppGrants(target.UserID, CREDENTIALING_REVIEWER_ROLE, provider, system);
            await this.ensureOrganizationReviewer(org.ID, target.UserID, provider, user, scope);

            return { UserID: target.UserID, IsInternal: target.IsInternal };
        });

        await InvitationSupport.RefreshUserCache();
        if (committed.IsInternal) {
            return {
                UserID: committed.UserID,
                EmailSent: false,
                InvitationUrl: null,
                ExpiresAt: null,
                InvitationNote: INTERNAL_SIGN_IN_NOTE,
            };
        }
        const link = await InvitationSupport.IssueRoleLinkAfterCommit(email, CREDENTIALING_REVIEWER_ROLE);
        return { UserID: committed.UserID, ...link };
    }

    private async ensureOrganizationReviewer(
        accreditingOrganizationID: string,
        reviewerUserID: string,
        provider: IMetadataProvider,
        user: UserInfo,
        scope: OperationWriteScope,
    ): Promise<void> {
        const [existing] = await InvitationSupport.Read<mjBizAppsCredentialingOrganizationReviewerEntity>(
            [
                {
                    EntityName: CredentialingEntity.OrganizationReviewer,
                    ExtraFilter: `AccreditingOrganizationID = '${accreditingOrganizationID}' AND UserID = '${reviewerUserID}'`,
                    ResultType: 'entity_object',
                    MaxRows: 1,
                },
            ],
            provider,
            user,
            'organization reviewer',
        );
        if (existing[0] != null) {
            if (!existing[0].IsActive) {
                existing[0].IsActive = true;
                await scope.Save(existing[0]);
            }
            return;
        }
        const row = await OperationSupport.NewRecord<mjBizAppsCredentialingOrganizationReviewerEntity>(
            provider,
            CredentialingEntity.OrganizationReviewer,
            user,
        );
        row.AccreditingOrganizationID = accreditingOrganizationID;
        row.UserID = reviewerUserID;
        row.IsActive = true;
        row.InvitedByUserID = user.ID;
        await scope.Save(row);
    }
}
