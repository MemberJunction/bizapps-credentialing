import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** The frozen allowlist of entities whose change history can be queried (FRD FR-2.10, NFR-2.2). */
export type RecordHistoryEntity = 'Application' | 'Decision' | 'Standard' | 'Credential';

/** Input of `Credentialing.GetRecordHistory`. */
export interface GetRecordHistoryInput {
    Entity: RecordHistoryEntity;
    RecordID: string;
}

/** One changed field within a record change entry. */
export interface RecordHistoryFieldChange {
    Name: string;
    From: string | null;
    To: string | null;
}

/** One allowlisted change entry returned for a record. */
export interface RecordHistoryEntry {
    ChangedAt: string;
    ChangedBy: string;
    Fields: RecordHistoryFieldChange[];
}

/** Output of `Credentialing.GetRecordHistory`. */
export interface GetRecordHistoryOutput {
    Changes: RecordHistoryEntry[];
}

/**
 * Reads allowlisted field change history for one Application, Decision, Standard or Credential
 * after establishing the caller's standing on that record (FRD FR-2.10, NFR-2.2).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetRecordHistory)
export class GetRecordHistoryOperation extends BaseRemotableOperation<GetRecordHistoryInput, GetRecordHistoryOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetRecordHistory;
}
