import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import { COMMITTEE_ORGANIZATION_ACCESS_KEY, CommitteeOrganizationAccess, type CommitteeAccessTarget } from '@mj-biz-apps/committees-core-entities-server/operations';
import { CREDENTIALING_STAFF_ROLE, CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { CredentialingCommitteeCalls } from './CredentialingCommitteeCalls.js';

/** An ID-only row. */
interface IDRow {
    ID: string;
}

/**
 * BizApps Committees' access rule as this app needs it, for the Committees operations Credentialing's own
 * operations call in-process: `Credentialing.CreateCommittee` (`Committees.CreateCommittee`) and
 * `Credentialing.SetCommitteeMember` (`Committees.SetCommitteeMember`).
 *
 * A Credentialing staff member is not a member of the Common organization in BizApps Common's sense (no
 * person-to-organization `Relationship`); they belong to an accrediting organization through an
 * `Organization Memberships` row. So, inside one of those in-process calls ({@link CredentialingCommitteeCalls},
 * for the calling user), this rule also admits a user who holds `Credentialing Staff` and a membership of the
 * accrediting organization whose Common organization (`AccreditingOrganization.OrganizationID`) is the one named,
 * the same test `Credentialing: Staff Committees` applies to staff reads of `Committees: Committees`; and it lets
 * that staff member seat a person with no Common relationship to the organization (an outside reviewer they
 * invited by email). Outside those calls, and for anyone else, Committees' own rule decides: a Credentialing
 * staff member calling a Committees operation directly gets no more than Committees gives them.
 *
 * Registered above Committees' default (priority 10), so `CommitteeOrganizationAccess.Current` is this
 * class once this package is loaded.
 */
@RegisterClass(CommitteeOrganizationAccess, COMMITTEE_ORGANIZATION_ACCESS_KEY, 10)
export class CredentialingCommitteeAccess extends CommitteeOrganizationAccess {
    public override async CanActForOrganization(organizationID: string, user: UserInfo, provider: IMetadataProvider): Promise<boolean> {
        if (CredentialingCommitteeCalls.IsInside(user) && (await CredentialingCommitteeAccess.IsStaffOfOrganization(organizationID, user, provider))) {
            return true;
        }
        return super.CanActForOrganization(organizationID, user, provider);
    }

    /**
     * Inside Credentialing's own in-process call, staff of the committee's organization may seat anyone they
     * invited (an outside reviewer has no Common relationship to the organization); otherwise Committees' rule.
     */
    public override async MaySeatPerson(personID: string, committee: CommitteeAccessTarget, user: UserInfo, provider: IMetadataProvider): Promise<boolean> {
        if (
            committee.OrganizationID != null &&
            CredentialingCommitteeCalls.IsInside(user) &&
            (await CredentialingCommitteeAccess.IsStaffOfOrganization(committee.OrganizationID, user, provider))
        ) {
            return true;
        }
        return super.MaySeatPerson(personID, committee, user, provider);
    }

    /**
     * True when `user` holds `Credentialing Staff` and is a member of an accrediting organization whose
     * Common organization is `organizationID`. One read, as the system user, keyed by the caller's ID.
     */
    public static async IsStaffOfOrganization(organizationID: string, user: UserInfo, provider: IMetadataProvider): Promise<boolean> {
        if (!IsValidUUID(organizationID) || !IsValidUUID(user?.ID) || !OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE)) {
            return false;
        }
        const memberships = provider.EntityByName(CredentialingEntity.OrganizationMembership);
        if (memberships == null) {
            throw new Error(`Entity '${CredentialingEntity.OrganizationMembership}' is not registered.`);
        }
        const membershipView = `[${memberships.SchemaName}].[${memberships.BaseView}]`;
        const result = await RunView.FromMetadataProvider(provider).RunView<IDRow>(
            {
                EntityName: CredentialingEntity.AccreditingOrganization,
                ExtraFilter:
                    `OrganizationID = '${organizationID}' AND ID IN ` +
                    `(SELECT m.AccreditingOrganizationID FROM ${membershipView} m WHERE m.UserID = '${user.ID}')`,
                Fields: ['ID'],
                ResultType: 'simple',
                MaxRows: 1,
            },
            SystemUser.Get('Deciding whether staff may act for a committee organization'),
        );
        if (!result.Success) {
            throw new Error(`Reading the staff membership of the committee organization failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        const organizations = result.Results;
        return organizations.length > 0;
    }
}
