import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.GetPanelRoster`. */
export interface GetPanelRosterInput {
    ApplicationID: string;
}

/** Output of `Credentialing.GetPanelRoster`: Common Person IDs of eligible, conflict-free committee members. */
export interface GetPanelRosterOutput {
    PersonIDs: string[];
}

/**
 * Returns the conflict-free Common Person IDs of active members on the application's version
 * committee (`Committees: Memberships` minus `ReviewAccess.ConflictedUserIDs`).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetPanelRoster)
export class GetPanelRosterOperation extends BaseRemotableOperation<GetPanelRosterInput, GetPanelRosterOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetPanelRoster;
}
