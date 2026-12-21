import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { mjBizAppsCommitteesCommitteeEntity } from '@mj-biz-apps/committees-entities';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for listing the committees of an accrediting organization. */
export interface GetCommitteesInput {
    AccreditingOrganizationID: string;
}

/** What a staff user sees of a committee when choosing one: its ID, name and status. */
export type OrganizationCommittee = Pick<mjBizAppsCommitteesCommitteeEntity, 'ID' | 'Name' | 'Status'>;

/** Output payload for `Credentialing.GetCommittees`. */
export interface GetCommitteesOutput {
    /** By name. */
    Committees: OrganizationCommittee[];
}

/**
 * Lists the BizApps Committees committees owned by the Common organization behind an accrediting
 * organization the caller is staff of, for choosing a deciding committee.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetCommittees)
export class GetCommitteesOperation extends BaseRemotableOperation<GetCommitteesInput, GetCommitteesOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetCommittees;
}
