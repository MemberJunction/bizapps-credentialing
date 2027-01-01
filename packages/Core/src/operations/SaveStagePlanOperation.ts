import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { DecisionMode, OptionalStage } from '../rules/StagePlanRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** One enabled optional stage in a version's stage plan. */
export interface StagePlanStageDto {
    StageCode: OptionalStage;
    WindowDays: number | null;
}

/** Serializable stage plan for a program version. */
export interface StagePlanDto {
    Stages: StagePlanStageDto[];
    DecisionMode: DecisionMode;
    AIPreReviewOnSubmit: boolean;
}

/** Input replacing a Draft version's stage plan and its version-level plan settings. */
export interface SaveStagePlanInput {
    ProgramVersionID: string;
    Stages: StagePlanStageDto[];
    DecisionMode: DecisionMode;
    AIPreReviewOnSubmit: boolean;
}

/** Stored stage plan returned after saving. */
export interface SaveStagePlanOutput {
    Plan: StagePlanDto;
}

/**
 * Replaces the optional stages and stage-plan settings of a Draft version in one transaction.
 * Writes `ProgramVersionStage` rows, `DecisionMode`, `AIPreReviewOnSubmit`, and the legacy
 * `RequiresScreening` / `RequiresExecutiveApproval` booleans from `StagePlanRules.Legacy`.
 *
 * The contract only; the server subclass in `@mj-biz-apps/credentialing-core-entities-server` runs it.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveStagePlan)
export class SaveStagePlanOperation extends BaseRemotableOperation<SaveStagePlanInput, SaveStagePlanOutput> {
    public readonly OperationKey: string = CredentialingOperation.SaveStagePlan;
}
