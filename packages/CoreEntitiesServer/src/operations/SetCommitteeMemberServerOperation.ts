/**
 * Server body of `Credentialing.SetCommitteeMember`: adds or deactivates a member on an
 * organization's committee in BizApps Committees.
 *
 * Credentialing keeps what is its own: the caller must be staff of the accrediting organization whose
 * Common organization owns the committee (the committee is read AS THE CALLER through `Credentialing
 * Staff`'s filtered grant on `Committees: Committees`, so a committee of another organization answers
 * `Record not found.` exactly as a random ID), and the person is found or created from an email, with
 * the user, the `Credentialing Committee` role and the magic link of `PeopleInvitationOutput`. The
 * term and membership are written by BizApps Committees' own operation (`Committees.SetCommitteeMember`),
 * called in-process as the caller with the person's ID: Committees decides whether the caller may manage
 * the committee's members (`CredentialingCommitteeAccess` admits the organization's staff), adds the
 * person to the Active term (creating one, named for the years it spans, when there is none) or ends
 * the person's Active memberships. Its refusals reach the caller as this operation's (`CommitteesCall`).
 *
 * One transaction, under `AuthoringLock.ForUserEmail` -> `ForOrganization`, so two invitations of one
 * email create one user; Committees' call joins the transaction and takes its committee lock inside it,
 * so two members added at once create one term.
 */
import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    SetCommitteeMemberOperation as CommitteesSetCommitteeMemberOperation,
    type SetCommitteeMemberOutput as CommitteesSetCommitteeMemberOutput,
} from '@mj-biz-apps/committees-core';
import {
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    INTERNAL_SIGN_IN_NOTE,
    InvitationRules,
    NOT_FOUND_REASON,
    SetCommitteeMemberOperation,
    type PeopleInvitationOutput,
    type SetCommitteeMemberInput,
} from '@mj-biz-apps/credentialing-core';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { LockedWrite } from '../guards/LockedWrite.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { PersonUserLink } from '../guards/PersonUserLink.js';
import { SystemUser } from '../guards/SystemUser.js';
import { CommitteesCall } from './CommitteesCall.js';
import { CredentialingCommitteeCalls } from '../committee/CredentialingCommitteeCalls.js';
import { InvitationSupport, type IDRow } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

const COMMITTEES_ENTITY = 'Committees: Committees';

interface CommitteeOwnerRow {
    ID: string;
    OrganizationID: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.SetCommitteeMember)
export class SetCommitteeMemberServerOperation extends SetCommitteeMemberOperation {
    protected override async Authorize(_input: SetCommitteeMemberInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SetCommitteeMemberInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<PeopleInvitationOutput> {
        if (input.CommitteeID == null || !IsValidUUID(input.CommitteeID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const validationReason = LockedWrite.ReasonOf(
            InvitationRules.ValidatePersonFields({
                Email: input.Email,
                FirstName: input.FirstName,
                LastName: input.LastName,
                RequireName: input.Active,
            }),
        );
        if (validationReason != null) {
            OperationSupport.Refuse(validationReason);
        }

        const email = InvitationRules.NormalizeEmail(input.Email);
        const initialScope = await this.loadCommitteeScope(input.CommitteeID, provider, user);

        const committed = await OperationWrite.Run(provider, async () => {
            await AuthoringLock.ForUserEmail(email, provider, user);
            await AuthoringLock.ForOrganization(initialScope.AccreditingOrganizationID, provider, user);

            await this.loadCommitteeScope(initialScope.CommitteeID, provider, user);
            const system = SystemUser.Get('Managing committee membership');

            if (!input.Active) {
                const userID = await this.deactivateMember(initialScope.CommitteeID, email, provider, user, system);
                return { UserID: userID, IsInternal: false, ShouldIssueLink: false };
            }

            const target = await InvitationSupport.EnsureUserAndPerson(
                { Email: email, FirstName: input.FirstName, LastName: input.LastName },
                provider,
                system,
            );
            await InvitationSupport.EnsureRoleAndAppGrants(target.UserID, CREDENTIALING_COMMITTEE_ROLE, provider, system);
            await SetCommitteeMemberServerOperation.setMember(initialScope.CommitteeID, target.PersonID, true, provider, user);

            return { UserID: target.UserID, IsInternal: target.IsInternal, ShouldIssueLink: !target.IsInternal };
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

    private async loadCommitteeScope(
        committeeID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<{ CommitteeID: string; AccreditingOrganizationID: string }> {
        const [committees] = await InvitationSupport.Read<CommitteeOwnerRow>(
            [
                {
                    EntityName: COMMITTEES_ENTITY,
                    ExtraFilter: `ID = '${committeeID}'`,
                    Fields: ['ID', 'OrganizationID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            user,
            'committee',
        );
        const committee = committees[0];
        if (committee == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const [orgs] = await InvitationSupport.Read<IDRow>(
            [
                {
                    EntityName: CredentialingEntity.AccreditingOrganization,
                    ExtraFilter: `OrganizationID = '${committee.OrganizationID}'`,
                    Fields: ['ID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            user,
            'accrediting organization of committee',
        );
        if (orgs[0] == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return { CommitteeID: committee.ID, AccreditingOrganizationID: orgs[0].ID };
    }

    /**
     * Adds the person to the committee (`active`) or ends their Active memberships, through
     * `Committees.SetCommitteeMember` as the calling staff member. The membership role is Committees'
     * default (`Member`).
     */
    private static async setMember(
        committeeID: string,
        personID: string,
        active: boolean,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<CommitteesSetCommitteeMemberOutput> {
        // Inside the mark, CredentialingCommitteeAccess admits this staff member and lets them seat the invited person.
        const result = await CredentialingCommitteeCalls.Run(user, () =>
            new CommitteesSetCommitteeMemberOperation().Execute({ CommitteeID: committeeID, PersonID: personID, Active: active }, { provider, user }),
        );
        return CommitteesCall.Output(result, active ? 'Adding the committee member' : 'Ending the committee membership');
    }

    /**
     * Ends the Active memberships on the committee of the person bound to the email. An email with no
     * user, or a user with no person, is refused as not found; a person with no Active membership on the
     * committee is left as they are (Committees ends nothing and reports `EndedCount` 0).
     */
    private async deactivateMember(
        committeeID: string,
        email: string,
        provider: IMetadataProvider,
        user: UserInfo,
        system: UserInfo,
    ): Promise<string> {
        const existingUser = await InvitationSupport.FindUserByEmail(email, provider, system);
        if (existingUser == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const personID = await PersonUserLink.PersonIDForUser(existingUser.ID, provider, system);
        if (personID == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        await SetCommitteeMemberServerOperation.setMember(committeeID, personID, false, provider, user);
        return existingUser.ID;
    }
}
