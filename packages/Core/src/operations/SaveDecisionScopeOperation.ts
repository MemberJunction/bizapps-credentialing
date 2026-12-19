import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.SaveDecisionScope` (staff only, Draft decision only). */
export interface SaveDecisionScopeInput {
    DecisionID: string;
    OrganizationIDs: string[];
}

/** One covered site recorded on a decision. */
export interface DecisionScopeSiteView {
    ScopeID: string;
    OrganizationID: string;
    Label: string;
}

/** Output of `Credentialing.SaveDecisionScope`. */
export interface SaveDecisionScopeOutput {
    Sites: DecisionScopeSiteView[];
}

/**
 * Saves the set of covered child organizations (`DecisionScope`) for a Draft decision. Refuses
 * any organization that is not an active child site of the applicant, and refuses once the decision
 * leaves Draft (content freeze).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveDecisionScope)
export class SaveDecisionScopeOperation extends BaseRemotableOperation<
    SaveDecisionScopeInput,
    SaveDecisionScopeOutput
> {
    public readonly OperationKey: string = CredentialingOperation.SaveDecisionScope;
}
