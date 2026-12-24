import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ApplicationStatus } from '../rules/ApplicationLifecycleRules.js';
import type { DecisionStatus } from '../rules/DecisionRules.js';
import type { PanelVoteStatus } from '../rules/PanelVoteRules.js';
import type { DecisionMode } from '../rules/StagePlanRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.GetDocket` (no parameters; scoped from the signed-in caller). */
export type GetDocketInput = Record<string, never>;

/** One application row on the Committee Docket for a committee member or active signatory. */
export interface DocketRow {
    ApplicationID: string;
    SubjectName: string;
    ProgramName: string;
    VersionLabel: string;
    /** A renewal application reads `Renewal` wherever it is listed (FR-13.3). */
    IsRenewal: boolean;
    Status: ApplicationStatus;
    WindowClosesAt: string | null;
    WindowSentence: string;
    OpenObjections: number;
    DecisionStatus: DecisionStatus | null;
    AwaitingMySignature: boolean;
    DecisionMode?: DecisionMode;
    PanelVoteStatus?: PanelVoteStatus | null;
}

/** Output of `Credentialing.GetDocket`. */
export interface GetDocketOutput {
    Applications: DocketRow[];
}

/**
 * Lists applications at the committee stages (`Committee`, `Executive Sign-Off`) for the caller's
 * committees and signatory organizations, excluding any subject the caller is a contact of.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDocket)
export class GetDocketOperation extends BaseRemotableOperation<GetDocketInput, GetDocketOutput> {
    public readonly OperationKey: string = CredentialingOperation.GetDocket;
}
