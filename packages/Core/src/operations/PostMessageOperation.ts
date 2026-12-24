import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { MessageChannel, MessageLane } from '../rules/MessageRules.js';
import type { MessageView } from './GetConversationOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/**
 * Input for `Credentialing.PostMessage`. The author and the author type are never inputs: they come
 * from the caller's standing (BR-7, FR-10.6).
 */
export interface PostMessageInput {
    ApplicationID: string;
    StandardID: string | null;
    Lane: MessageLane;
    Channel: MessageChannel;
    Body: string;
    IsForCommittee?: boolean;
    /** Internal lane only: fellow reviewers to notify, by their number on the application. */
    MentionReviewerNumbers?: number[];
    /** Agents to address; each starts a reply in the same conversation and lane. */
    MentionAgents?: string[];
}

/**
 * Posts one append-only conversation message after `MessageRules.CanWrite` with the caller's
 * standing. A reviewer's message to the applicant is stored `Held` and waits in the staff release
 * queue; nothing an applicant can read changes until staff decide it.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.PostMessage)
export class PostMessageOperation extends BaseRemotableOperation<PostMessageInput, MessageView> {
    public readonly OperationKey: string = CredentialingOperation.PostMessage;
}
