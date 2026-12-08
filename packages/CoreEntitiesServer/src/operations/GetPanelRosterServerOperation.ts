import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    GetPanelRosterOperation,
    type GetPanelRosterInput,
    type GetPanelRosterOutput,
} from '@mj-biz-apps/credentialing-core';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { PanelVotes } from '../panel/PanelVotes.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Returns the conflict-free Common Person IDs of active committee members on an application's
 * version committee.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetPanelRoster)
export class GetPanelRosterServerOperation extends GetPanelRosterOperation {
    protected override async Authorize(_input: GetPanelRosterInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetPanelRosterInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetPanelRosterOutput> {
        const access = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(access, 'Staff');
        const personIDs = await PanelVotes.GetRoster(access.Subject.ID, access.Version.CommitteeID, provider);
        return { PersonIDs: personIDs };
    }
}
