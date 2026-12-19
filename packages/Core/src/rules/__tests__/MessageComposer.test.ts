import { describe, expect, it } from 'vitest';
import { APPLICANT_ASSISTANT_AGENT, MENTION_APPLICANT_PEOPLE_REASON, MessageRules } from '../MessageRules.js';

const MODE = 'Staff Mediated';

describe('MessageRules.Composer', () => {
    it('offers an applicant only the shared lane on Staff and Everyone, at any status', () => {
        for (const status of ['In Review', 'Closed', 'Decided'] as const) {
            const c = MessageRules.Composer({ Audience: 'Applicant', ApplicationStatus: status, CommunicationMode: MODE });
            expect(c.Lanes).toEqual(['With Applicant']);
            expect(c.Channels).toEqual(['Everyone', 'Staff']);
            expect(c.CannotWriteReason).toBeNull();
        }
    });

    it('offers a reviewer both lanes, the Committee channel only at the committee stages', () => {
        const review = MessageRules.Composer({ Audience: 'Reviewer', ApplicationStatus: 'In Review', CommunicationMode: MODE, AssignmentStatus: 'Active' });
        expect(review.Lanes).toEqual(['Internal', 'With Applicant']);
        expect(review.Channels).not.toContain('Committee');
        const committee = MessageRules.Composer({ Audience: 'Reviewer', ApplicationStatus: 'Committee', CommunicationMode: MODE, AssignmentStatus: 'Active' });
        expect(committee.Channels).toContain('Committee');
        expect(committee.MayFlagForCommittee).toBe(true);
    });

    it('closes the composer for a completed reviewer and a committee member outside its stages, with the reason', () => {
        expect(MessageRules.Composer({ Audience: 'Reviewer', ApplicationStatus: 'In Review', CommunicationMode: MODE, AssignmentStatus: 'Complete' })).toMatchObject({
            Lanes: [],
            CannotWriteReason: 'Your review of this application is complete.',
        });
        expect(MessageRules.Composer({ Audience: 'Committee', ApplicationStatus: 'In Review', CommunicationMode: MODE }).CannotWriteReason).toBe(
            'Committee members can write to the applicant only while the application is before the committee.',
        );
        expect(MessageRules.Composer({ Audience: 'Committee', ApplicationStatus: 'Committee', CommunicationMode: MODE }).Lanes).toEqual(['With Applicant']);
        expect(MessageRules.Composer({ Audience: 'Signatory', ApplicationStatus: 'Committee', CommunicationMode: MODE }).Lanes).toEqual([]);
    });
});

describe('MessageRules mentions', () => {
    it('an applicant addresses only the assistant, never a person', () => {
        expect(MessageRules.MentionableAgents('Applicant', 'With Applicant')).toEqual([APPLICANT_ASSISTANT_AGENT]);
        expect(MessageRules.CanMentionReviewers('Applicant', 'With Applicant')).toEqual({ Allowed: false, Reason: MENTION_APPLICANT_PEOPLE_REASON });
        expect(MessageRules.CanMentionAgent('Applicant', 'With Applicant', 'Standards Reviewer').Allowed).toBe(false);
    });

    it('reviewers and staff mention reviewers and the review agents only in the Internal lane', () => {
        expect(MessageRules.CanMentionReviewers('Reviewer', 'Internal').Allowed).toBe(true);
        expect(MessageRules.CanMentionReviewers('Staff', 'With Applicant').Allowed).toBe(false);
        expect(MessageRules.CanMentionAgent('Staff', 'Internal', 'standards reviewer').Allowed).toBe(true);
        expect(MessageRules.CanMentionAgent('Staff', 'With Applicant', 'Assistant').Allowed).toBe(false);
        expect(MessageRules.MentionableAgents('Committee', 'With Applicant')).toEqual([]);
    });

    it('never the author, a conflicted reviewer, a service account or a reviewer who is not there', () => {
        const ok = { Number: 2, Exists: true, IsAuthor: false, IsConflicted: false, IsServiceAccount: false };
        expect(MessageRules.CanMentionReviewer(ok).Allowed).toBe(true);
        expect(MessageRules.CanMentionReviewer({ ...ok, Exists: false })).toEqual({ Allowed: false, Reason: 'There is no Reviewer 2 on this application.' });
        expect(MessageRules.CanMentionReviewer({ ...ok, IsAuthor: true })).toEqual({ Allowed: false, Reason: 'You cannot mention yourself.' });
        expect(MessageRules.CanMentionReviewer({ ...ok, IsConflicted: true })).toEqual({ Allowed: false, Reason: 'Reviewer 2 cannot be mentioned on this application.' });
        expect(MessageRules.CanMentionReviewer({ ...ok, IsServiceAccount: true }).Allowed).toBe(false);
    });
});
