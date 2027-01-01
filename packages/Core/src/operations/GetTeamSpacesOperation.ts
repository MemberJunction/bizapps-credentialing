import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { TeamSpaceKind } from '../rules/SpaceRules.js';
import { CredentialingOperation } from './OperationKeys.js';

export type { TeamSpaceKind };

/** Input identifying the application whose team spaces to list for the signed-in caller. */
export interface GetTeamSpacesInput {
    ApplicationID: string;
}

/** One Collaboration team space for an application where the caller holds an Active seat. */
export interface TeamSpaceSummary {
    SpaceID: string;
    Kind: TeamSpaceKind;
    Name: string;
}

/** Output payload for `Credentialing.GetTeamSpaces`. */
export interface GetTeamSpacesOutput {
    Spaces: TeamSpaceSummary[];
}

/**
 * Lists the Collaboration team spaces for one application where the signed-in caller holds an
 * Active seat. Applicants always receive an empty list.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetTeamSpaces)
export class GetTeamSpacesOperation extends BaseRemotableOperation<GetTeamSpacesInput, GetTeamSpacesOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetTeamSpaces;
}
