import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { ReleaseDecision } from '../rules/MessageRules.js';
import type { MessageView } from './GetConversationOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.DecideRelease`. */
export interface DecideReleaseInput {
    ReviewMessageID: string;
    Decision: ReleaseDecision;
    /** Required for `Rewritten`: the text the applicant will see instead. */
    RewrittenBody?: string;
    Note?: string;
}

/**
 * Staff decide a held reviewer message (FR-10.3): writes the `MessageRelease` row and the held
 * message's `ReleaseState`; for `Released` or `Rewritten` also inserts a staff-authored
 * `With Applicant` message (`ReleasesMessageID` set) carrying the original or the rewritten body —
 * that row is what the applicant sees, attributed to `Staff`. Returns the staff release message, or
 * for `Declined` the declined message.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.DecideRelease)
export class DecideReleaseOperation extends BaseRemotableOperation<DecideReleaseInput, MessageView> {
    public readonly OperationKey: string = CredentialingOperation.DecideRelease;
}
