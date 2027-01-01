import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ConditionStatus } from '../rules/ConditionRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Filter applied by the staff Conditions ledger. */
export type ConditionLedgerFilter = 'Due' | 'Open' | 'Overdue' | 'All';

/** One decision condition as returned to staff (decision panel and Conditions due ledger). */
export interface DecisionConditionView {
    ConditionID: string;
    DecisionID: string;
    ApplicationID: string;
    SubjectID: string;
    SubjectName: string;
    ProgramName: string;
    CredentialID: string | null;
    CredentialNumber: string | null;
    Sequence: number;
    Body: string;
    DueOn: string;
    Status: ConditionStatus;
    IsOverdue: boolean;
    MonitoringApplicationID: string | null;
    ResolvedByName: string | null;
    ResolvedAt: string | null;
    ResolutionNote: string | null;
    StandardLineageKeys: string[];
    StandardCodes: string[];
}

/** Counts across conditions on signed decisions for one accrediting organization. */
export interface ConditionLedgerCounts {
    Open: number;
    Overdue: number;
    Submitted: number;
    Resolved: number;
}

/** Input for `Credentialing.GetConditions` (staff only). */
export interface GetConditionsInput {
    AccreditingOrganizationID?: string | null;
    DecisionID?: string | null;
    ApplicationID?: string | null;
    Filter?: ConditionLedgerFilter | null;
}

/** Output of `Credentialing.GetConditions`. */
export interface GetConditionsOutput {
    Conditions: DecisionConditionView[];
    Counts: ConditionLedgerCounts;
}

/**
 * Lists decision conditions for an accrediting organization's Conditions due ledger or for a single
 * decision / application (staff only).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetConditions)
export class GetConditionsOperation extends BaseRemotableOperation<GetConditionsInput, GetConditionsOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetConditions;
}
