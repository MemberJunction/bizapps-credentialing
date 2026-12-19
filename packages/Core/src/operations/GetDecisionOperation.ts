import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { Standing } from '../rules/CredentialRules.js';
import type { DecisionOutcome, DecisionStatus } from '../rules/DecisionRules.js';
import type { DecisionConditionView } from './GetConditionsOperation.js';
import { CredentialingOperation } from './OperationKeys.js';
import type { DecisionScopeSiteView } from './SaveDecisionScopeOperation.js';

/** Input for `Credentialing.GetDecision` (staff only). */
export interface GetDecisionInput {
    ApplicationID: string;
}

/** One recommendation attached to a decision (staff view, includes source trace). */
export interface RecommendationView {
    RecommendationID: string;
    Body: string;
    SourceObservationID: string | null;
    SourceStandardCode: string | null;
    SourceRunID: string | null;
    IsIncluded: boolean;
    Sequence: number;
}

/** Staff view of an application's decision and its recommendations. */
export interface DecisionView {
    DecisionID: string;
    ApplicationID: string;
    Status: DecisionStatus;
    ProgramOutcomeID: string | null;
    Outcome: DecisionOutcome | null;
    OutcomeWord: string | null;
    Conditions: string | null;
    EffectiveDate: string | null;
    LetterText: string | null;
    HasLetterFile: boolean;
    SignedAt: string | null;
    SignerName: string | null;
    SignerTitle: string | null;
    ReturnedAt: string | null;
    ReturnNote: string | null;
    UpdatedAt: string;
    CanEdit: boolean;
    CannotEditReason: string | null;
    Recommendations: RecommendationView[];
    DecisionConditions?: DecisionConditionView[];
    ScopeSites?: DecisionScopeSiteView[];
}

/** Standard option exposed when linking conditions to standards on a Draft decision. */
export interface DecisionStandardOption {
    LineageKey: string;
    Code: string;
    Statement: string;
}

/** One program outcome option offered in the decision editor. */
export interface DecisionProgramOutcomeOption {
    OutcomeID: string;
    Code: string;
    Label: string;
    Disposition: DecisionOutcome;
    Standing: Standing | null;
    RequiresConditions: boolean;
    IsActive: boolean;
}

/** One open Finding or Discrepancy that staff may assemble into a recommendation. */
export interface DecisionCandidateView {
    ObservationID: string;
    StandardCode: string;
    Body: string;
    RunID: string | null;
}

/** Next staff action available once Draft requirements are met. */
export type DecisionNextStep = 'Send to executive' | 'Record decision' | null;

/** Applicant-facing projection of a signed decision (used by My Credentials; no observation, run, or reviewer data). */
export interface ApplicantDecisionView {
    Outcome: string;
    EffectiveDate: string | null;
    Recommendations: string[];
    HasLetter: boolean;
}

/** Output of `Credentialing.GetDecision`. */
export interface GetDecisionOutput {
    Decision: DecisionView | null;
    Candidates: DecisionCandidateView[];
    OutcomeWords: Record<DecisionOutcome, string>;
    ProgramOutcomes: DecisionProgramOutcomeOption[];
    VersionStandards?: DecisionStandardOption[];
    NextStep: DecisionNextStep;
    BlockedReason: string | null;
}

/**
 * Loads an application's decision, recommendations, open finding/discrepancy candidates, program
 * outcome vocabulary, and readiness to leave Draft (staff only).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDecision)
export class GetDecisionOperation extends BaseRemotableOperation<GetDecisionInput, GetDecisionOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetDecision;
}
