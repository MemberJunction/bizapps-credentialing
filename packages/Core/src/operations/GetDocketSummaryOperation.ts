import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { mjBizAppsCredentialingCommitteeObjectionEntity } from '@mj-biz-apps/credentialing-entities';
import type { MessageView } from './GetConversationOperation.js';
import { CredentialingOperation } from './OperationKeys.js';
import type { PanelVoteStatus } from '../rules/PanelVoteRules.js';

/** Objection status values derived from the generated CommitteeObjection entity. */
export type ObjectionStatus = mjBizAppsCredentialingCommitteeObjectionEntity['Status'];

/** Input for `Credentialing.GetDocketSummary`. */
export interface GetDocketSummaryInput {
    ApplicationID: string;
}

/** An unresolved finding, discrepancy, or flag summarized for the committee without reviewer identity. */
export interface DocketFlagView {
    StandardCode: string;
    Body: string;
}

/** A committee objection shown to committee members and signatories (never to applicants). */
export interface DocketObjectionView {
    ObjectionID: string;
    RaisedBy: string;
    Note: string;
    Status: ObjectionStatus;
    Outcome: string | null;
}

/**
 * The decision as the signatory signs it (FR-11.5): present only for an active signatory while the
 * decision awaits sign-off. `LetterText` is the letter as it will print, above the signature block.
 */
export interface DocketSigningView {
    DecisionID: string;
    OutcomeWord: string;
    EffectiveDate: string | null;
    Conditions: string | null;
    LetterText: string;
    OrganizationName: string;
    SignerName: string;
    SignerTitle: string;
}

/** The application's latest panel vote, for a committee member to cast a ballot in. Never says who voted or how. */
export interface DocketPanelVoteView {
    /** The vote in the system that runs it. */
    ExternalElectionID: string;
    Status: PanelVoteStatus;
}

/** Output of `Credentialing.GetDocketSummary`. */
export interface DocketSummary {
    DecisionID?: string | null;
    Recommendations: string[];
    UnresolvedFlags: DocketFlagView[];
    ConcurringReviewers: number;
    ReviewerCount: number;
    NotesForCommittee: MessageView[];
    Conversation: MessageView[];
    Objections: DocketObjectionView[];
    RunSummary: string | null;
    /** The sign panel's decision; null unless the caller is an active signatory and the decision is with the executive. */
    Signing: DocketSigningView | null;
    /** Null unless the caller is an active committee member and the program decides by panel vote. */
    PanelVote: DocketPanelVoteView | null;
}

/**
 * Reads the committee summary for one application for an active committee member or signatory:
 * recommendations, unresolved flags, reviewer counts (never reviewer names), notes placed before
 * the committee, the applicant conversation, committee objections, and the AI review run summary.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDocketSummary)
export class GetDocketSummaryOperation extends BaseRemotableOperation<GetDocketSummaryInput, DocketSummary> {
    public readonly OperationKey: string = CredentialingOperation.GetDocketSummary;
}
