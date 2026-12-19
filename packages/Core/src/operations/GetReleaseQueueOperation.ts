import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { MessageView } from './GetConversationOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.GetReleaseQueue`. */
export interface GetReleaseQueueInput {
    AccreditingOrganizationID: string;
}

/** A held message with the application it belongs to. */
export type HeldMessageView = MessageView & {
    ApplicationID: string;
    SubjectName: string;
    ProgramName: string;
    /** The code of the standard whose conversation holds it; null for the application's own conversation. */
    StandardCode: string | null;
};

/** Output of `Credentialing.GetReleaseQueue`. */
export interface ReleaseQueue {
    Held: HeldMessageView[];
}

/**
 * The staff release queue of one accrediting organization (FR-10.3): every reviewer message to an
 * applicant that is still `Held`, oldest first, on live applications of the organization.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetReleaseQueue)
export class GetReleaseQueueOperation extends BaseRemotableOperation<GetReleaseQueueInput, ReleaseQueue> {
    public readonly OperationKey: string = CredentialingOperation.GetReleaseQueue;
}
