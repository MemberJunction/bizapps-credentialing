import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { DecisionOutcome } from '../rules/DecisionRules.js';
import type { DecisionView } from './GetDecisionOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.SaveDecision` (creates the Draft on first save; edits while Draft). */
export interface SaveDecisionInput {
    ApplicationID: string;
    ProgramOutcomeID?: string | null;
    Outcome?: DecisionOutcome | null;
    Conditions: string | null;
    EffectiveDate: string | null;
    LetterText: string | null;
    ExpectedUpdatedAt?: string | null;
}

/**
 * Creates or updates a Draft decision for an application (staff only).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveDecision)
export class SaveDecisionOperation extends BaseRemotableOperation<SaveDecisionInput, DecisionView> {
    public readonly OperationKey: string = CredentialingOperation.SaveDecision;
}
