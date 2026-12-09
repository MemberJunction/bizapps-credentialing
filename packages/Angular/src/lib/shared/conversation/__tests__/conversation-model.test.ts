import { describe, expect, it } from 'vitest';
import type { ConversationComposer } from '@mj-biz-apps/credentialing-core';
import { AgentsFor, BuildPostInput, CollapsedSummary, DefaultChannel, DefaultLane, ReleaseBadge } from '../conversation-model';

const APP = '11111111-1111-4111-8111-111111111111';

function composer(partial: Partial<ConversationComposer>): ConversationComposer {
    return { Lanes: [], Channels: [], MayFlagForCommittee: false, Notice: 'N', CannotWriteReason: null, MentionableReviewers: [], MentionableAgents: [], ...partial };
}

describe('conversation-model', () => {
    it('opens on the Internal lane for the review team and the shared lane for an applicant', () => {
        expect(DefaultLane(composer({ Lanes: ['Internal', 'With Applicant'] }))).toBe('Internal');
        expect(DefaultLane(composer({ Lanes: ['With Applicant'] }))).toBe('With Applicant');
        expect(DefaultLane(composer({}))).toBeNull();
        expect(DefaultChannel(composer({ Channels: ['Staff', 'Everyone'] }))).toBe('Everyone');
    });

    it('never sends people mentions outside the Internal lane, nor an agent the lane does not offer', () => {
        const c = composer({ Lanes: ['Internal', 'With Applicant'], Channels: ['Everyone'], MentionableAgents: [{ Lane: 'Internal', Agents: ['Standards Reviewer'] }] });
        const shared = BuildPostInput(APP, null, { Body: ' Hello ', Lane: 'With Applicant', Channel: 'Everyone', IsForCommittee: true, ReviewerNumbers: [2], Agents: ['Standards Reviewer'] }, c);
        expect(shared).toEqual({ ApplicationID: APP, StandardID: null, Lane: 'With Applicant', Channel: 'Everyone', Body: 'Hello', IsForCommittee: false, MentionReviewerNumbers: [], MentionAgents: [] });
        const internal = BuildPostInput(APP, APP, { Body: 'x', Lane: 'Internal', Channel: 'Everyone', IsForCommittee: false, ReviewerNumbers: [2], Agents: ['Standards Reviewer'] }, c);
        expect(internal).toMatchObject({ MentionReviewerNumbers: [2], MentionAgents: ['Standards Reviewer'] });
        expect(BuildPostInput(APP, null, { Body: '  ', Lane: 'Internal', Channel: 'Everyone', IsForCommittee: false, ReviewerNumbers: [], Agents: [] }, c)).toBeNull();
        expect(AgentsFor(c, 'With Applicant')).toEqual([]);
    });

    it('badges a held, declined, released message, and nothing for an applicant (no release state)', () => {
        expect(ReleaseBadge({ ReleaseState: 'Held' })?.Tone).toBe('warning');
        expect(ReleaseBadge({ ReleaseState: 'Declined' })?.Tone).toBe('error');
        expect(ReleaseBadge({ ReleaseState: 'Released' })?.Text).toBe('Released by staff');
        expect(ReleaseBadge({ ReleaseState: null })).toBeNull();
        expect(ReleaseBadge({ ReleaseState: 'Not Required' })).toBeNull();
    });

    it('summarizes a collapsed conversation', () => {
        expect(CollapsedSummary(0)).toBe('No messages yet');
        expect(CollapsedSummary(1)).toBe('1 message');
        expect(CollapsedSummary(3)).toBe('3 messages');
    });
});
