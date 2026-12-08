/**
 * Server body of `Credentialing.SendReviewLink`: issues a fresh Review-area magic link for an
 * existing reviewer, committee member, or signatory of the caller's accrediting organization,
 * checking their active standing in that organization and granting only the named role.
 */
import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_REVIEWER_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    INTERNAL_SIGN_IN_NOTE,
    InvitationRules,
    NOT_FOUND_REASON,
    SendReviewLinkOperation,
    type PeopleLinkResult,
    type ReviewLinkAudience,
    type SendReviewLinkInput,
} from '@mj-biz-apps/credentialing-core';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { PersonUserLink } from '../guards/PersonUserLink.js';
import { SystemUser } from '../guards/SystemUser.js';
import type { ExternalCredentialingRole } from '../services/CredentialingServices.js';
import { InvitationSupport, type IDRow } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

const COMMITTEES_ENTITY = 'Committees: Committees';
const TERMS_ENTITY = 'Committees: Terms';
const MEMBERSHIPS_ENTITY = 'Committees: Memberships';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.SendReviewLink)
export class SendReviewLinkServerOperation extends SendReviewLinkOperation {
    protected override async Authorize(_input: SendReviewLinkInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SendReviewLinkInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<PeopleLinkResult> {
        if (
            input.UserID == null ||
            !IsValidUUID(input.UserID) ||
            input.AccreditingOrganizationID == null ||
            !IsValidUUID(input.AccreditingOrganizationID) ||
            (input.As !== 'Reviewer' && input.As !== 'Committee')
        ) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const org = await InvitationSupport.LoadStaffOrganization(input.AccreditingOrganizationID, provider, user);
        const system = SystemUser.Get('Sending a review sign-in link');
        const userRow = await InvitationSupport.LoadUserByID(input.UserID, provider, system);
        if (userRow == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const email = InvitationRules.NormalizeEmail(userRow.Email);
        const roleName: ExternalCredentialingRole =
            input.As === 'Reviewer' ? CREDENTIALING_REVIEWER_ROLE : CREDENTIALING_COMMITTEE_ROLE;

        const committed = await OperationWrite.Run(provider, async () => {
            await AuthoringLock.ForUserEmail(email, provider, user);
            await AuthoringLock.ForOrganization(org.ID, provider, user);

            const refreshedOrg = await InvitationSupport.LoadStaffOrganization(org.ID, provider, user);
            await this.assertStanding(userRow.ID, refreshedOrg.ID, refreshedOrg.OrganizationID, input.As, provider, user, system);

            const isInternal = await InvitationSupport.IsInternalAccount(userRow, provider, system);
            await InvitationSupport.EnsureRoleAndAppGrants(userRow.ID, roleName, provider, system);
            return { IsInternal: isInternal };
        });

        await InvitationSupport.RefreshUserCache();
        if (committed.IsInternal) {
            return {
                EmailSent: false,
                InvitationUrl: null,
                ExpiresAt: null,
                InvitationNote: INTERNAL_SIGN_IN_NOTE,
            };
        }
        return InvitationSupport.IssueRoleLinkAfterCommit(email, roleName);
    }

    private async assertStanding(
        targetUserID: string,
        accreditingOrganizationID: string,
        commonOrganizationID: string,
        asRole: ReviewLinkAudience,
        provider: IMetadataProvider,
        user: UserInfo,
        system: UserInfo,
    ): Promise<void> {
        if (asRole === 'Reviewer') {
            const [reviewers] = await InvitationSupport.Read<IDRow>(
                [
                    {
                        EntityName: CredentialingEntity.OrganizationReviewer,
                        ExtraFilter: `AccreditingOrganizationID = '${accreditingOrganizationID}' AND UserID = '${targetUserID}' AND IsActive = 1`,
                        Fields: ['ID'],
                        ResultType: 'simple',
                        MaxRows: 1,
                    },
                ],
                provider,
                user,
                'organization reviewer standing',
            );
            if (reviewers.length === 0) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            return;
        }

        const [signatories, committees] = await InvitationSupport.Read<IDRow>(
            [
                {
                    EntityName: CredentialingEntity.OrganizationSignatory,
                    ExtraFilter: `AccreditingOrganizationID = '${accreditingOrganizationID}' AND UserID = '${targetUserID}' AND IsActive = 1`,
                    Fields: ['ID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
                {
                    EntityName: COMMITTEES_ENTITY,
                    ExtraFilter: `OrganizationID = '${commonOrganizationID}'`,
                    Fields: ['ID'],
                    ResultType: 'simple',
                },
            ],
            provider,
            user,
            'committee or signatory standing',
        );
        if (signatories.length > 0) {
            return;
        }
        if (committees.length > 0) {
            const personID = await PersonUserLink.PersonIDForUser(targetUserID, provider, system);
            if (personID != null) {
                const termsInfo = provider.EntityByName(TERMS_ENTITY);
                if (termsInfo == null) {
                    throw new Error(`Entity '${TERMS_ENTITY}' is not registered.`);
                }
                const termsView = `[${termsInfo.SchemaName}].[${termsInfo.BaseView}]`;
                const committeeIDs = committees.map((c) => `'${c.ID}'`).join(', ');
                const [memberships] = await InvitationSupport.Read<IDRow>(
                    [
                        {
                            EntityName: MEMBERSHIPS_ENTITY,
                            ExtraFilter:
                                `PersonID = '${personID}' AND Status = 'Active' ` +
                                `AND (EndDate IS NULL OR EndDate >= CAST(GETUTCDATE() AS DATE)) ` +
                                `AND TermID IN (SELECT t.ID FROM ${termsView} t WHERE t.ParentID IN (${committeeIDs}) AND t.Status = 'Active')`,
                            Fields: ['ID'],
                            ResultType: 'simple',
                            MaxRows: 1,
                        },
                    ],
                    provider,
                    system,
                    'committee membership standing',
                );
                if (memberships.length > 0) {
                    return;
                }
            }
        }
        OperationSupport.Refuse(NOT_FOUND_REASON);
    }
}
