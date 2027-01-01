import type { ConversationComposer, MessageChannel, MessageLane, MessageView, PostMessageInput } from '@mj-biz-apps/credentialing-core';

/** How a lane is named on screen, for every audience. */
export function LaneLabel(lane: MessageLane): string {
    return lane === 'Internal' ? 'Internal discussion' : 'With the applicant';
}

/** How a channel is named in the composer: it chooses who is notified, never who can read. */
export function ChannelLabel(channel: MessageChannel): string {
    switch (channel) {
        case 'Everyone':
            return 'Notify everyone';
        case 'Staff':
            return 'Notify staff';
        case 'Reviewers':
            return 'Notify reviewers';
        case 'Committee':
            return 'Notify the committee';
    }
}

/** The badge a message wears for its release state; null where nothing needs saying (and always for applicants). */
export function ReleaseBadge(message: Pick<MessageView, 'ReleaseState'>): { Text: string; Tone: 'warning' | 'neutral' | 'error' } | null {
    switch (message.ReleaseState) {
        case 'Held':
            return { Text: 'Waiting for staff release', Tone: 'warning' };
        case 'Released':
            return { Text: 'Released by staff', Tone: 'neutral' };
        case 'Rewritten':
            return { Text: 'Rewritten by staff', Tone: 'neutral' };
        case 'Declined':
            return { Text: 'Declined by staff; the applicant did not see it', Tone: 'error' };
        default:
            return null;
    }
}

/** The lane the composer opens on: the shared lane for audiences that can write only there, else the Internal lane. */
export function DefaultLane(composer: Pick<ConversationComposer, 'Lanes'>): MessageLane | null {
    if (composer.Lanes.length === 0) {
        return null;
    }
    return composer.Lanes.includes('Internal') ? 'Internal' : composer.Lanes[0];
}

/** The channel the composer opens on: `Everyone` when offered. */
export function DefaultChannel(composer: Pick<ConversationComposer, 'Channels'>): MessageChannel | null {
    if (composer.Channels.length === 0) {
        return null;
    }
    return composer.Channels.includes('Everyone') ? 'Everyone' : composer.Channels[0];
}

/** The agents the composer offers in `lane`. */
export function AgentsFor(composer: Pick<ConversationComposer, 'MentionableAgents'>, lane: MessageLane | null): string[] {
    return lane == null ? [] : (composer.MentionableAgents.find((l) => l.Lane === lane)?.Agents ?? []);
}

/** The composer's draft. */
export interface ConversationDraft {
    Body: string;
    Lane: MessageLane | null;
    Channel: MessageChannel | null;
    IsForCommittee: boolean;
    ReviewerNumbers: number[];
    Agents: string[];
}

/** What the composer sends: people are mentioned only in the Internal lane, agents only where the lane offers them. */
export function BuildPostInput(applicationID: string, standardID: string | null, draft: ConversationDraft, composer: ConversationComposer): PostMessageInput | null {
    const body = draft.Body.trim();
    if (body.length === 0 || draft.Lane == null || draft.Channel == null) {
        return null;
    }
    const agents = AgentsFor(composer, draft.Lane);
    return {
        ApplicationID: applicationID,
        StandardID: standardID,
        Lane: draft.Lane,
        Channel: draft.Channel,
        Body: body,
        IsForCommittee: composer.MayFlagForCommittee && draft.Lane === 'With Applicant' ? draft.IsForCommittee : false,
        MentionReviewerNumbers: draft.Lane === 'Internal' ? draft.ReviewerNumbers : [],
        MentionAgents: draft.Agents.filter((a) => agents.includes(a)),
    };
}

/** The line a collapsed conversation shows. */
export function CollapsedSummary(count: number): string {
    return count === 0 ? 'No messages yet' : count === 1 ? '1 message' : `${count} messages`;
}

/** A message time in the reader's time zone, with the zone named. */
export function MessageTime(iso: string): string {
    if (!iso) {
        return '';
    }
    return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
}
