import type {
    mjBizAppsCredentialingMessageReleaseEntity,
    mjBizAppsCredentialingReviewMessageEntity,
} from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import { NOT_FOUND_REASON, RequiredTextRule, type RuleResult } from './RuleResult.js';

/** Audience roles used by review and conversation access rules. */
export type ReviewAudience = 'Staff' | 'Reviewer' | 'Committee' | 'Signatory' | 'Applicant';

/** Message lane values derived from the generated ReviewMessage entity. */
export type MessageLane = mjBizAppsCredentialingReviewMessageEntity['Lane'];

/** Message channel values derived from the generated ReviewMessage entity. */
export type MessageChannel = mjBizAppsCredentialingReviewMessageEntity['Channel'];

/** Message release state values derived from the generated ReviewMessage entity. */
export type MessageReleaseState = mjBizAppsCredentialingReviewMessageEntity['ReleaseState'];

/** Message author type values derived from the generated ReviewMessage entity. */
export type MessageAuthorType = mjBizAppsCredentialingReviewMessageEntity['AuthorType'];

/** Staff release decision values derived from the generated MessageRelease entity. */
export type ReleaseDecision = mjBizAppsCredentialingMessageReleaseEntity['Decision'];

const COMMITTEE_STAGES: ReadonlySet<ApplicationStatus> = new Set([
    'Committee',
    'Executive Sign-Off',
]);

/** Every lane, in the order the composer offers them. */
const MESSAGE_LANES: readonly MessageLane[] = ['Internal', 'With Applicant'];

/** Every channel, in the order the composer offers them. */
const MESSAGE_CHANNELS: readonly MessageChannel[] = ['Everyone', 'Staff', 'Reviewers', 'Committee'];

/** The name an applicant addresses the assistant by, and the label an agent's message wears. */
export const APPLICANT_ASSISTANT_AGENT = 'Assistant';

/** The review agents reviewers and staff may address in the Internal lane. */
const INTERNAL_AGENT_NAMES: readonly string[] = ['Standards Reviewer'];

/** The agents an applicant may address in the shared lane. */
const APPLICANT_AGENT_NAMES: readonly string[] = [APPLICANT_ASSISTANT_AGENT];

/** Refusal when an applicant tries to mention a person. */
export const MENTION_APPLICANT_PEOPLE_REASON = 'You can address the assistant, not a person.';

/** Refusal when people are mentioned outside the Internal lane or by an audience that may not. */
export const MENTION_LANE_REASON = 'Reviewers can be mentioned only in the internal discussion.';

/**
 * The sentence every composer shows: the channel narrows who is notified and which badge a message
 * wears, never who can read it.
 */
export const CONVERSATION_CHANNEL_NOTICE = 'Everyone who can read this conversation will see this message. The channel only chooses who is notified.';

/**
 * Pure domain rules governing lane-separated application conversations, staff release queues, and author labels.
 */
export class MessageRules {
    /**
     * Validates whether the caller's audience may post a message and determines whether it is Held for staff release.
     */
    public static CanWrite(input: {
        Audience: ReviewAudience;
        Lane: MessageLane;
        Channel: MessageChannel;
        ApplicationStatus: ApplicationStatus;
        CommunicationMode: string;
        AssignmentStatus?: string;
        IsForCommittee: boolean;
    }): { Allowed: true; ReleaseState: 'Not Required' | 'Held' } | { Allowed: false; Reason: string } {
        const isCommitteeStage = COMMITTEE_STAGES.has(input.ApplicationStatus);
        switch (input.Audience) {
            case 'Applicant':
                return MessageRules.canApplicantWrite(input, isCommitteeStage);
            case 'Reviewer':
                return MessageRules.canReviewerWrite(input, isCommitteeStage);
            case 'Committee':
                return MessageRules.canCommitteeWrite(input, isCommitteeStage);
            case 'Staff':
                return MessageRules.canStaffWrite(input, isCommitteeStage);
            case 'Signatory':
                return {
                    Allowed: false,
                    Reason: 'Signatories cannot post conversation messages directly.',
                };
        }
    }

    /**
     * Returns true when a message is visible to the given audience.
     */
    public static VisibleTo(
        message: {
            Lane: MessageLane;
            ReleaseState: MessageReleaseState;
            AuthorType: MessageAuthorType;
        },
        audience: ReviewAudience
    ): boolean {
        if (audience === 'Staff' || audience === 'Reviewer') {
            return true;
        }
        return message.Lane === 'With Applicant' && message.ReleaseState === 'Not Required';
    }

    /**
     * Returns the display label for a message author as seen by `viewer`. Applicants never see numbers or names.
     */
    public static AuthorLabel(
        message: { AuthorType: MessageAuthorType; ReviewerNumber: number | null },
        viewer: ReviewAudience
    ): string {
        if (viewer === 'Applicant') {
            switch (message.AuthorType) {
                case 'Staff':
                    return 'Staff';
                case 'Reviewer':
                    return 'Reviewer';
                case 'Committee':
                    return 'Committee';
                case 'Agent':
                    return 'Assistant';
                case 'Applicant':
                    return 'You';
            }
        }
        switch (message.AuthorType) {
            case 'Staff':
                return 'Staff';
            case 'Reviewer':
                return message.ReviewerNumber != null ? `Reviewer ${message.ReviewerNumber}` : 'Reviewer';
            case 'Committee':
                return 'Committee';
            case 'Agent':
                return 'Assistant';
            case 'Applicant':
                return 'Applicant';
        }
    }

    /**
     * Validates a staff release decision on a held reviewer message.
     */
    public static CanRelease(
        message: { ReleaseState: MessageReleaseState },
        decision: ReleaseDecision,
        rewrittenBody: string | null
    ): RuleResult {
        if (message.ReleaseState !== 'Held') {
            return {
                Allowed: false,
                Reason: 'Only a held message can be released, rewritten, or declined.',
            };
        }
        if (decision === 'Rewritten' && RequiredTextRule.IsBlank(rewrittenBody)) {
            return {
                Allowed: false,
                Reason: 'Enter the rewritten message to send to the applicant.',
            };
        }
        return { Allowed: true };
    }

    /**
     * What the composer offers `audience` at `applicationStatus`: every lane and channel that
     * {@link CanWrite} admits, whether a message may be placed before the committee, and — when the
     * audience may write nowhere — the sentence that says why (the shared lane's first refusal).
     */
    public static Composer(input: {
        Audience: ReviewAudience;
        ApplicationStatus: ApplicationStatus;
        CommunicationMode: string;
        AssignmentStatus?: string;
    }): { Lanes: MessageLane[]; Channels: MessageChannel[]; MayFlagForCommittee: boolean; CannotWriteReason: string | null } {
        const lanes: MessageLane[] = [];
        const channels: MessageChannel[] = [];
        let firstReason: string | null = null;
        let sharedReasonSet = false;
        let mayFlag = false;
        for (const lane of MESSAGE_LANES) {
            for (const channel of MESSAGE_CHANNELS) {
                const result = MessageRules.CanWrite({ ...input, Lane: lane, Channel: channel, IsForCommittee: false });
                if (result.Allowed) {
                    if (!lanes.includes(lane)) lanes.push(lane);
                    if (!channels.includes(channel)) channels.push(channel);
                } else if ('Reason' in result && (firstReason == null || lane === 'With Applicant')) {
                    // The shared lane's reason is the one that explains a closed composer (every audience may write there or nowhere).
                    if (lane !== 'With Applicant' || !sharedReasonSet) {
                        firstReason = result.Reason;
                        sharedReasonSet = lane === 'With Applicant';
                    }
                }
            }
            if (MessageRules.CanWrite({ ...input, Lane: lane, Channel: 'Everyone', IsForCommittee: true }).Allowed) {
                mayFlag = true;
            }
        }
        return { Lanes: lanes, Channels: channels, MayFlagForCommittee: mayFlag, CannotWriteReason: lanes.length === 0 ? firstReason : null };
    }

    /**
     * The agents `audience` may address in `lane` (FR-9.6, FR-10.4): reviewers and staff address the
     * review agents in the Internal lane; an applicant addresses only the assistant, in the shared
     * lane. No one else may address an agent.
     */
    public static MentionableAgents(audience: ReviewAudience, lane: MessageLane): readonly string[] {
        if (lane === 'Internal' && (audience === 'Reviewer' || audience === 'Staff')) {
            return INTERNAL_AGENT_NAMES;
        }
        if (lane === 'With Applicant' && audience === 'Applicant') {
            return APPLICANT_AGENT_NAMES;
        }
        return [];
    }

    /**
     * Whether `audience` may mention people (fellow reviewers) in `lane`: only reviewers and staff,
     * only in the Internal lane. An applicant mentions the assistant only, and the composer offers no people.
     */
    public static CanMentionReviewers(audience: ReviewAudience, lane: MessageLane): RuleResult {
        if (audience === 'Applicant') {
            return { Allowed: false, Reason: MENTION_APPLICANT_PEOPLE_REASON };
        }
        if (lane !== 'Internal' || (audience !== 'Reviewer' && audience !== 'Staff')) {
            return { Allowed: false, Reason: MENTION_LANE_REASON };
        }
        return { Allowed: true };
    }

    /**
     * Whether Reviewer `number` may be mentioned: the assignment must exist on the application and not
     * be withdrawn, and the reviewer must not be the author, a contact of the subject (conflicted), or a
     * service account.
     */
    public static CanMentionReviewer(reviewer: {
        Number: number;
        Exists: boolean;
        IsAuthor: boolean;
        IsConflicted: boolean;
        IsServiceAccount: boolean;
    }): RuleResult {
        if (!reviewer.Exists) {
            return { Allowed: false, Reason: `There is no Reviewer ${reviewer.Number} on this application.` };
        }
        if (reviewer.IsAuthor) {
            return { Allowed: false, Reason: 'You cannot mention yourself.' };
        }
        if (reviewer.IsConflicted || reviewer.IsServiceAccount) {
            return { Allowed: false, Reason: `Reviewer ${reviewer.Number} cannot be mentioned on this application.` };
        }
        return { Allowed: true };
    }

    /** Whether `name` is an agent `audience` may address in `lane`; the refusal names the agents it may. */
    public static CanMentionAgent(audience: ReviewAudience, lane: MessageLane, name: string): RuleResult {
        const allowed = MessageRules.MentionableAgents(audience, lane);
        if (allowed.some((a) => a.toLowerCase() === name.trim().toLowerCase())) {
            return { Allowed: true };
        }
        if (allowed.length === 0) {
            return { Allowed: false, Reason: 'No assistant can be addressed in this conversation.' };
        }
        return { Allowed: false, Reason: `You can address only ${allowed.join(', ')} here.` };
    }

    private static canApplicantWrite(
        input: { Lane: MessageLane; Channel: MessageChannel; IsForCommittee: boolean },
        isCommitteeStage: boolean
    ): { Allowed: true; ReleaseState: 'Not Required' } | { Allowed: false; Reason: string } {
        if (input.Lane !== 'With Applicant') {
            return {
                Allowed: false,
                Reason: 'Applicants can write only in the shared conversation with staff.',
            };
        }
        if (input.Channel !== 'Staff' && input.Channel !== 'Everyone') {
            return {
                Allowed: false,
                Reason: 'In staff-mediated mode, applicant messages can only be addressed to Staff or Everyone.',
            };
        }
        const committeeError = MessageRules.committeeFlagReason(
            input.Lane,
            input.IsForCommittee,
            isCommitteeStage
        );
        if (committeeError != null) {
            return { Allowed: false, Reason: committeeError };
        }
        return { Allowed: true, ReleaseState: 'Not Required' };
    }

    private static canReviewerWrite(
        input: {
            Lane: MessageLane;
            Channel: MessageChannel;
            AssignmentStatus?: string;
            IsForCommittee: boolean;
        },
        isCommitteeStage: boolean
    ): { Allowed: true; ReleaseState: 'Not Required' | 'Held' } | { Allowed: false; Reason: string } {
        if (input.AssignmentStatus === 'Complete') {
            return { Allowed: false, Reason: 'Your review of this application is complete.' };
        }
        if (input.AssignmentStatus === 'Withdrawn') {
            return { Allowed: false, Reason: NOT_FOUND_REASON };
        }
        if (input.Channel === 'Committee' && !isCommitteeStage) {
            return {
                Allowed: false,
                Reason: 'The Committee channel is available only while the application is before the committee.',
            };
        }
        const committeeError = MessageRules.committeeFlagReason(
            input.Lane,
            input.IsForCommittee,
            isCommitteeStage
        );
        if (committeeError != null) {
            return { Allowed: false, Reason: committeeError };
        }
        return {
            Allowed: true,
            ReleaseState: input.Lane === 'With Applicant' ? 'Held' : 'Not Required',
        };
    }

    private static canCommitteeWrite(
        input: { Lane: MessageLane },
        isCommitteeStage: boolean
    ): { Allowed: true; ReleaseState: 'Not Required' } | { Allowed: false; Reason: string } {
        if (input.Lane !== 'With Applicant') {
            return {
                Allowed: false,
                Reason: 'Committee members can write only in the applicant conversation.',
            };
        }
        if (!isCommitteeStage) {
            return {
                Allowed: false,
                Reason: 'Committee members can write to the applicant only while the application is before the committee.',
            };
        }
        return { Allowed: true, ReleaseState: 'Not Required' };
    }

    private static canStaffWrite(
        input: { Lane: MessageLane; Channel: MessageChannel; IsForCommittee: boolean },
        isCommitteeStage: boolean
    ): { Allowed: true; ReleaseState: 'Not Required' } | { Allowed: false; Reason: string } {
        if (input.Channel === 'Committee' && !isCommitteeStage) {
            return {
                Allowed: false,
                Reason: 'The Committee channel is available only while the application is before the committee.',
            };
        }
        const committeeError = MessageRules.committeeFlagReason(
            input.Lane,
            input.IsForCommittee,
            isCommitteeStage
        );
        if (committeeError != null) {
            return { Allowed: false, Reason: committeeError };
        }
        return { Allowed: true, ReleaseState: 'Not Required' };
    }

    private static committeeFlagReason(
        lane: MessageLane,
        isForCommittee: boolean,
        isCommitteeStage: boolean
    ): string | null {
        if (!isForCommittee) {
            return null;
        }
        if (lane !== 'With Applicant') {
            return 'Only messages in the applicant conversation can be placed before the committee.';
        }
        if (!isCommitteeStage) {
            return 'Messages can be placed before the committee only while the application is before the committee.';
        }
        return null;
    }
}
