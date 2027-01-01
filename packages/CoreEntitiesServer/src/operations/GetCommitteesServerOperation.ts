/**
 * Server body of `Credentialing.GetCommittees`: the committees a staff user chooses a deciding committee from.
 *
 * The caller must hold `Credentialing Staff` and read the accrediting organization named (its row filter is
 * the caller's own membership), so another organization's ID answers `Record not found.` exactly as a random
 * ID. The committees of that organization's Common organization are then read as the system user
 * ({@link OrganizationCommittees}) and returned as ID, name and status only.
 */
import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    GetCommitteesOperation,
    type GetCommitteesInput,
    type GetCommitteesOutput,
} from '@mj-biz-apps/credentialing-core';
import { OrganizationCommittees } from '../committee/OrganizationCommittees.js';
import { InvitationSupport } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetCommittees)
export class GetCommitteesServerOperation extends GetCommitteesOperation {
    protected override async Authorize(_input: GetCommitteesInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(input: GetCommitteesInput, provider: IMetadataProvider, user: UserInfo): Promise<GetCommitteesOutput> {
        const organization = await InvitationSupport.LoadStaffOrganization(input.AccreditingOrganizationID, provider, user);
        const committees = await OrganizationCommittees.Of(organization.OrganizationID, ['ID', 'Name', 'Status'], provider);
        return { Committees: committees.map((c) => ({ ID: c.ID, Name: c.Name, Status: c.Status })) };
    }
}
