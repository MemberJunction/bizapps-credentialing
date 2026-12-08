import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { Standing } from '../rules/CredentialRules.js';
import type { DecisionOutcome } from '../rules/DecisionRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** One outcome entry submitted by `Credentialing.SaveProgramOutcomes`. */
export interface ProgramOutcomeItemInput {
    OutcomeID?: string | null;
    Code: string;
    Label: string;
    Disposition: DecisionOutcome;
    Standing: Standing | null;
    RequiresConditions: boolean;
    IsActive: boolean;
}

/** One persisted program outcome entry returned to Program Studio and decision callers. */
export interface ProgramOutcomeView {
    OutcomeID: string;
    Code: string;
    Label: string;
    Disposition: DecisionOutcome;
    Standing: Standing | null;
    RequiresConditions: boolean;
    Sequence: number;
    IsActive: boolean;
    InUse: boolean;
}

/** Input for `Credentialing.SaveProgramOutcomes` (staff of the program's organization). */
export interface SaveProgramOutcomesInput {
    ProgramID: string;
    Outcomes: ProgramOutcomeItemInput[];
}

/** Output of `Credentialing.SaveProgramOutcomes`. */
export interface SaveProgramOutcomesOutput {
    Outcomes: ProgramOutcomeView[];
}

/**
 * Replaces a program's outcome vocabulary in one transaction, preserving rows already referenced by
 * a decision (`ProgramOutcomeEntityServer` freezes their definition fields and refuses delete).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveProgramOutcomes)
export class SaveProgramOutcomesOperation extends BaseRemotableOperation<SaveProgramOutcomesInput, SaveProgramOutcomesOutput> {
    public readonly OperationKey: string = CredentialingOperation.SaveProgramOutcomes;
}
