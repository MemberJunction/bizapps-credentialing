import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ConditionStatus } from '../rules/ConditionRules.js';
import type { CredentialStatus, Standing } from '../rules/CredentialRules.js';
import type { CycleStatus } from '../rules/CycleRules.js';
import type { ApplicantDecisionView } from './GetDecisionOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** What My Credentials says about the public registry (FR-12.4; the registry itself is not built in v1). */
export const REGISTRY_NOTE = "There is no public registry for this credential yet. Only you and the program's staff can see it here.";

/** My Credentials' empty state. */
export const NO_CREDENTIALS_MESSAGE = 'You hold no credentials yet.';

/** Input for `Credentialing.GetMyCredentials` (a contact of the subject). */
export interface GetMyCredentialsInput {
    SubjectID: string;
}

/** A credential's current renewal cycle, as its holder sees it. */
export interface MyCredentialCycle {
    Status: CycleStatus;
    WindowOpensOn: string;
    WindowClosesOn: string;
}

/** Applicant-facing view of a condition attached to their credential's decision (never internal IDs or staff names). */
export interface ApplicantConditionView {
    ConditionID: string;
    Body: string;
    DueOn: string;
    Status: ConditionStatus;
    IsOverdue: boolean;
    StandardCodes: string[];
    ResolutionNote: string | null;
    ResolvedAt: string | null;
}

/** One credential the subject holds, as its contacts see it: no reviewer, staff or run data. */
export interface MyCredential {
    CredentialID: string;
    ProgramName: string;
    CredentialNumber: string;
    Status: CredentialStatus;
    Standing: Standing;
    StandingLabel: string;
    IssuedOn: string;
    ExpiresOn: string;
    Cycle: MyCredentialCycle | null;
    Decision: ApplicantDecisionView | null;
    Conditions?: ApplicantConditionView[];
    /** The signed decision whose letter `Download letter` opens; null when the credential has none. */
    DecisionID: string | null;
    RenewalApplicationID: string | null;
    /**
     * The public verification URL (`GET /credentialing/verify/:token` under the API root), or null when no token is set.
     * Absolute, composed by the server from MJ's `ApiRoute`, so it holds under `MJAPI_BASE_PATH` and `MJAPI_PUBLIC_URL`.
     */
    VerificationURL: string | null;
    /** Covered child site names for accredited organizations (`CredentialScope` with `RemovedOn` null). */
    CoveredSites?: string[];
}

/** Output of `Credentialing.GetMyCredentials`. */
export interface GetMyCredentialsOutput {
    Credentials: MyCredential[];
    RegistryNote: string;
}

/**
 * Lists every credential a subject holds for its contacts (FR-12.4), whatever its status: a suspended,
 * revoked or expired credential is listed with its status, never hidden.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetMyCredentials)
export class GetMyCredentialsOperation extends BaseRemotableOperation<GetMyCredentialsInput, GetMyCredentialsOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetMyCredentials;
}
