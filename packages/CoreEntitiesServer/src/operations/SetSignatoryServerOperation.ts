/**
 * Server body of `Credentialing.SetSignatory`: names or deactivates an authorized signatory
 * (`OrganizationSignatory`) on an accrediting organization, ensuring the `Credentialing Committee`
 * role so they reach the Review area.
 */
import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    INTERNAL_SIGN_IN_NOTE,
    InvitationRules,
    NOT_FOUND_REASON,
    SetSignatoryOperation,
    type PeopleInvitationOutput,
    type SetSignatoryInput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingOrganizationSignatoryEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { LockedWrite } from '../guards/LockedWrite.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { InvitationSupport } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.SetSignatory)
export class SetSignatoryServerOperation extends SetSignatoryOperation {
    protected override async Authorize(_input: SetSignatoryInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SetSignatoryInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<PeopleInvitationOutput> {
        if (input.AccreditingOrganizationID == null || !IsValidUUID(input.AccreditingOrganizationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const validationReason = LockedWrite.ReasonOf(
            InvitationRules.ValidatePersonFields({
                Email: input.Email,
                FirstName: input.FirstName,
                LastName: input.LastName,
                RequireName: input.Active,
                Title: input.Title,
                RequireTitle: input.Active,
            }),
        );
        if (validationReason != null) {
            OperationSupport.Refuse(validationReason);
        }

        const email = InvitationRules.NormalizeEmail(input.Email);
        const initialOrg = await InvitationSupport.LoadStaffOrganization(input.AccreditingOrganizationID, provider, user);

        const committed = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForUserEmail(email, provider, user);
            await AuthoringLock.ForOrganization(initialOrg.ID, provider, user);

            const org = await InvitationSupport.LoadStaffOrganization(initialOrg.ID, provider, user);
            const system = SystemUser.Get('Naming an organization signatory');

            if (!input.Active) {
                const existing = await InvitationSupport.FindUserByEmail(email, provider, system);
                if (existing == null) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                await this.deactivateSignatory(org.ID, existing.ID, provider, user, scope);
                return { UserID: existing.ID, IsInternal: false };
            }

            const target = await InvitationSupport.EnsureUserAndPerson(
                { Email: email, FirstName: input.FirstName, LastName: input.LastName },
                provider,
                system,
            );
            await InvitationSupport.EnsureRoleAndAppGrants(target.UserID, CREDENTIALING_COMMITTEE_ROLE, provider, system);
            await this.upsertActiveSignatory(org.ID, target.UserID, input.Title.trim(), provider, user, scope);
            return { UserID: target.UserID, IsInternal: target.IsInternal };
        });

        if (input.Active) {
            await InvitationSupport.RefreshUserCache();
        }
        if (!input.Active) {
            return { UserID: committed.UserID, EmailSent: false, InvitationUrl: null, ExpiresAt: null, InvitationNote: null };
        }
        if (committed.IsInternal) {
            return {
                UserID: committed.UserID,
                EmailSent: false,
                InvitationUrl: null,
                ExpiresAt: null,
                InvitationNote: INTERNAL_SIGN_IN_NOTE,
            };
        }
        const link = await InvitationSupport.IssueRoleLinkAfterCommit(email, CREDENTIALING_COMMITTEE_ROLE);
        return { UserID: committed.UserID, ...link };
    }

    private async upsertActiveSignatory(
        accreditingOrganizationID: string,
        signatoryUserID: string,
        title: string,
        provider: IMetadataProvider,
        user: UserInfo,
        scope: OperationWriteScope,
    ): Promise<void> {
        const existing = await this.loadSignatory(accreditingOrganizationID, signatoryUserID, provider, user);
        if (existing != null) {
            existing.Title = title;
            existing.IsActive = true;
            await scope.Save(existing);
            return;
        }
        const row = await OperationSupport.NewRecord<mjBizAppsCredentialingOrganizationSignatoryEntity>(
            provider,
            CredentialingEntity.OrganizationSignatory,
            user,
        );
        row.AccreditingOrganizationID = accreditingOrganizationID;
        row.UserID = signatoryUserID;
        row.Title = title;
        row.IsActive = true;
        await scope.Save(row);
    }

    private async deactivateSignatory(
        accreditingOrganizationID: string,
        signatoryUserID: string,
        provider: IMetadataProvider,
        user: UserInfo,
        scope: OperationWriteScope,
    ): Promise<void> {
        const existing = await this.loadSignatory(accreditingOrganizationID, signatoryUserID, provider, user);
        if (existing == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (existing.IsActive) {
            existing.IsActive = false;
            await scope.Save(existing);
        }
    }

    private async loadSignatory(
        accreditingOrganizationID: string,
        signatoryUserID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<mjBizAppsCredentialingOrganizationSignatoryEntity | null> {
        const [rows] = await InvitationSupport.Read<mjBizAppsCredentialingOrganizationSignatoryEntity>(
            [
                {
                    EntityName: CredentialingEntity.OrganizationSignatory,
                    ExtraFilter: `AccreditingOrganizationID = '${accreditingOrganizationID}' AND UserID = '${signatoryUserID}'`,
                    ResultType: 'entity_object',
                    MaxRows: 1,
                },
            ],
            provider,
            user,
            'organization signatory',
        );
        return rows[0] ?? null;
    }
}
