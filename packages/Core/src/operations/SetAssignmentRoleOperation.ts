import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { TeamRole } from '../rules/ReviewTeamRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for assigning a reviewer's team and/or team role. */
export interface SetAssignmentRoleInput {
    ReviewAssignmentID: string;
    Role: TeamRole;
    ReviewTeamID?: string | null;
}

/** Output payload returned after updating an assignment's team or role. */
export interface SetAssignmentRoleOutput {
    ReviewAssignmentID: string;
    ReviewTeamID: string | null;
    Role: TeamRole;
}

/**
 * Updates a reviewer assignment's role (and optionally moves the assignment into/out of a team),
 * enforcing one active chair per team and refusing changes on dissolved teams.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SetAssignmentRole)
export class SetAssignmentRoleOperation extends BaseRemotableOperation<
    SetAssignmentRoleInput,
    SetAssignmentRoleOutput
> {
    public readonly OperationKey: string = CredentialingOperation.SetAssignmentRole;
}
