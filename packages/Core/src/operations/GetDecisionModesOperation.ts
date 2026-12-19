import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { DecisionMode } from '../rules/StagePlanRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.GetDecisionModes`. */
export type GetDecisionModesInput = Record<string, never>;

/** One decision mode option and whether the server has its required provider installed. */
export interface DecisionModeOption {
    Mode: DecisionMode;
    Enabled: boolean;
    DisabledReason: string | null;
}

/** Output of `Credentialing.GetDecisionModes`. */
export interface GetDecisionModesOutput {
    Modes: DecisionModeOption[];
}

/**
 * Lists the stage-plan decision modes available on this server so Program Studio can enable
 * `Panel Vote` when a `BasePanelVoteProvider` add-on is registered.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDecisionModes)
export class GetDecisionModesOperation extends BaseRemotableOperation<GetDecisionModesInput, GetDecisionModesOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetDecisionModes;
}
