import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type {
    BindingSourceMode,
    BindingSourceType,
    DryRunOutcome,
    SourceStatus,
} from '../rules/BindingRules.js';
import type { IntakeMode } from '../rules/ResponseRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.GetBindings`. */
export interface GetBindingsInput {
    ProgramVersionID: string;
}

/** Recorded outcome of a binding's most recent dry run. */
export interface BindingDryRunRecord {
    At: string;
    Outcome: DryRunOutcome;
    Note: string;
}

/** One data binding row projected for the Data Bindings screen (FR-7.5). */
export interface BindingView {
    ResponseSourceID: string;
    Sentence: string;
    SourceType: BindingSourceType;
    Mode: BindingSourceMode;
    Status: SourceStatus;
    Rank: number;
    QueryID?: string | null;
    QueryName?: string | null;
    ResultField?: string | null;
    PartyParameter?: string | null;
    DocumentRequirementID?: string | null;
    DocumentRequirementName?: string | null;
    LastDryRun: BindingDryRunRecord | null;
    CanActivate: boolean;
    CannotActivateReason: string | null;
}

/** One standard of a program version and its ranked data bindings. */
export interface BindingStandardView {
    StandardID: string;
    Code: string;
    Statement: string;
    IntakeMode: IntakeMode;
    Bindings: BindingView[];
}

/** Output of `Credentialing.GetBindings`. */
export interface GetBindingsOutput {
    Standards: BindingStandardView[];
}

/**
 * Loads every standard of a program version with its ranked data bindings, runnability status, and
 * latest dry-run result (FR-7.5). Allowed only for staff of the program's organization.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetBindings)
export class GetBindingsOperation extends BaseRemotableOperation<GetBindingsInput, GetBindingsOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetBindings;
}
