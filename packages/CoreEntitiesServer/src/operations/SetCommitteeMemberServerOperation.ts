/**
 * Server body of `Credentialing.SetCommitteeMember`: adds or deactivates a member on an
 * organization's committee in BizApps Committees.
 *
 * Credentialing keeps what is its own: the caller must be staff of the accrediting organization whose
 * Common organization owns the committee (the accrediting organizations are read AS THE CALLER, whose row
 * filter is the caller's own membership, and only then the committee's owner as the system user, so a
 * committee of another organization answers `Record not found.` exactly as a random ID), and the person is
 * found or created from an email, with the user, the `Credentialing Committee` role and the magic link of
 * `PeopleInvitationOutput`. The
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
import { IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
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
import { OrganizationCommittees } from '../committee/OrganizationCommittees.js';
import { InvitationSupport, type StaffOrganizationRow } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

/** What the caller reads of an accrediting organization to place a committee: its ID and its Common organization. */
type StaffOrganizationKey = Pick<StaffOrganizationRow, 'ID' | 'OrganizationID'>;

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

    /**
     * The committee, and the accrediting organization the caller manages it for. The accrediting organizations
     * the caller reads (their row filter is the caller's own membership) come first; only a caller with one has
     * the committee's owner read, as the system user, and only a committee one of them owns is found.
     */
    private async loadCommitteeScope(
        committeeID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<{ CommitteeID: string; AccreditingOrganizationID: string }> {
        const [organizations] = await InvitationSupport.Read<StaffOrganizationKey>(
            [{ EntityName: CredentialingEntity.AccreditingOrganization, ExtraFilter: '', Fields: ['ID', 'OrganizationID'], ResultType: 'simple', IgnoreMaxRows: true }],
            provider,
            user,
            'accrediting organizations of the caller',
        );
        if (organizations.length === 0) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const committee = await OrganizationCommittees.Owner(committeeID, provider);
        const organization = committee == null ? undefined : organizations.find((o) => UUIDsEqual(o.OrganizationID, committee.OrganizationID));
        if (committee == null || organization == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return { CommitteeID: committee.ID, AccreditingOrganizationID: organization.ID };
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
