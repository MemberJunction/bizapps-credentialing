import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for listing an accrediting organization's reviewers, committees, and signatories. */
export interface GetPeopleInput {
    AccreditingOrganizationID: string;
}

/** A person listed in the Staff People screen. */
export interface Person {
    UserID: string;
    Name: string;
    Email: string;
    OpenAssignments?: number;
}

/** A committee of the organization with its active members. */
export interface CommitteePeople {
    CommitteeID: string;
    Name: string;
    Members: Person[];
}

/** A signatory of the organization with their title and active state. */
export interface SignatoryPerson extends Person {
    Title: string;
    IsActive: boolean;
}

/** Output payload for `Credentialing.GetPeople`. */
export interface GetPeopleOutput {
    Reviewers: Person[];
    Committees: CommitteePeople[];
    Signatories: SignatoryPerson[];
}

/**
 * Lists the active reviewers (with open assignment counts), committees with active members, and
 * signatories of an accrediting organization.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetPeople)
export class GetPeopleOperation extends BaseRemotableOperation<GetPeopleInput, GetPeopleOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetPeople;
}
