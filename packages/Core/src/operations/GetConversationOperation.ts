import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { MessageChannel, MessageLane, MessageReleaseState } from '../rules/MessageRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.GetConversation`: one application's conversation, or one standard's. */
export interface GetConversationInput {
    ApplicationID: string;
    /** The standard whose conversation to read; null for the application's own conversation. */
    StandardID: string | null;
}

/** One message as its audience may see it (FR-10.1–10.3). Applicants never get a name, number or release state. */
export interface MessageView {
    MessageID: string;
    StandardID: string | null;
    /** A role (`Staff`, `Reviewer`, `Committee`, `Assistant`, `You`) for an applicant; `Reviewer {n}` for the review team; staff also see names. */
    AuthorLabel: string;
    IsMine: boolean;
    Lane: MessageLane;
    Channel: MessageChannel;
    IsForCommittee: boolean;
    Body: string;
    CreatedAt: string;
    /** Null for applicants; otherwise the stored release state. */
    ReleaseState: MessageReleaseState | null;
    /** Staff only, on a staff release: the held message it speaks for. */
    HeldOriginal?: { Body: string; AuthorLabel: string };
}

/** A reviewer the caller may mention. */
export interface MentionableReviewer {
    ReviewerNumber: number;
    Label: string;
}

/** What the composer offers the caller (FR-10.2). */
export interface ConversationComposer {
    Lanes: MessageLane[];
    Channels: MessageChannel[];
    MayFlagForCommittee: boolean;
    /** `Everyone who can read this conversation will see this message. The channel only chooses who is notified.` */
    Notice: string;
    /** Why the caller can write nowhere; null when some lane is open. */
    CannotWriteReason: string | null;
    /** Reviewers the caller may mention in the Internal lane (never the caller, a conflicted reviewer or a service account). */
    MentionableReviewers: MentionableReviewer[];
    /** Agents the caller may address, by lane. */
    MentionableAgents: { Lane: MessageLane; Agents: string[] }[];
}

/** Output of `Credentialing.GetConversation`. */
export interface ConversationView {
    Messages: MessageView[];
    CanWrite: ConversationComposer;
}

/**
 * Reads one conversation for whoever holds standing on the application (staff, an assigned reviewer
 * within the sections of the assignment, the committee at its stages, the signatory, a subject
 * contact), returning only the rows and fields that audience may see.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetConversation)
export class GetConversationOperation extends BaseRemotableOperation<GetConversationInput, ConversationView> {
    public readonly OperationKey: string = CredentialingOperation.GetConversation;
}
