import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for `Credentialing.ListHookTargets` (scoped to caller's staff standing). */
export type ListHookTargetsInput = Record<string, never>;

/** Active platform Action available to bind as a program version hook. */
export interface HookTargetActionView {
    ID: string;
    Name: string;
    Description: string;
}

/** Active AI Agent available to bind as a program version hook. */
export interface HookTargetAgentView {
    ID: string;
    Name: string;
    Description: string;
    IsFlow: boolean;
}

/** Output payload for `Credentialing.ListHookTargets`. */
export interface ListHookTargetsOutput {
    Actions: HookTargetActionView[];
    Agents: HookTargetAgentView[];
}

/**
 * Lists active platform Actions (excluding Credentialing's internal hook Actions) and active AI Agents
 * for staff configuring program version hooks.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ListHookTargets)
export class ListHookTargetsOperation extends BaseRemotableOperation<
    ListHookTargetsInput,
    ListHookTargetsOutput
> {
    public readonly OperationKey: string = CredentialingOperation.ListHookTargets;
}
