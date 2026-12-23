import { describe, expect, it } from 'vitest';
import type { VisitInterviewDetailView } from '@mj-biz-apps/credentialing-core';
import { STALE_RECORD_REASON } from '@mj-biz-apps/credentialing-core';
import { StaffInterviewsModel } from '../staff-interviews.model';

function makeInterview(overrides: Partial<VisitInterviewDetailView> = {}): VisitInterviewDetailView {
    return {
        SiteVisitInterviewID: 'INT-1',
        ReviewTeamID: 'TEAM-1',
        StandardID: 'STD-42',
        StandardCode: '4.2',
        StandardStatement: 'Emergency drills are held twice a year.',
        PersonName: 'Rosa Diaz',
        PersonTitle: 'Charge Nurse',
        DueAt: '2029-05-10T18:00:00.000Z',
        Label: 'Finished',
        AnswersReference: 'REF-1',
        Answers: [
            {
                Point: 'Knows cart location',
                Level: 'Partial',
                LevelRank: 1,
                Note: 'Mentioned hallway cabinet.',
                Quotes: ['It is near the east desk.'],
            },
        ],
        ...overrides,
    };
}

describe('StaffInterviewsModel', () => {
    it('groups standards in server order and preserves first-seen scoring point order', () => {
        const groups = StaffInterviewsModel.GroupByStandard([
            makeInterview({
                SiteVisitInterviewID: 'I1',
                StandardID: 'STD-9',
                StandardCode: '9.1',
                PersonName: 'Ben Cole',
                Answers: [
                    { Point: 'Second point first', Level: 'Strong', LevelRank: 2, Note: null, Quotes: [] },
                    { Point: 'First point second', Level: 'Basic', LevelRank: 0, Note: 'Good.', Quotes: ['Quote A'] },
                ],
            }),
            makeInterview({
                SiteVisitInterviewID: 'I2',
                StandardID: 'STD-2',
                StandardCode: '2.4',
                PersonName: 'Asha Patel',
                Answers: null,
                AnswersReference: null,
                Label: 'Sent',
            }),
            makeInterview({
                SiteVisitInterviewID: 'I3',
                StandardID: 'STD-9',
                StandardCode: '9.1',
                PersonName: 'Asha Patel',
                Answers: [
                    { Point: 'First point second', Level: 'Adequate', LevelRank: 1, Note: null, Quotes: [] },
                    { Point: 'Third point', Level: null, LevelRank: null, Note: null, Quotes: [] },
                ],
            }),
        ]);

        expect(groups.map((g) => g.StandardCode)).toEqual(['9.1', '2.4']);
        expect(groups[0].People.map((p) => p.SiteVisitInterviewID)).toEqual(['I1', 'I3']);
        expect(groups[0].Points.map((p) => p.Point)).toEqual([
            'Second point first',
            'First point second',
            'Third point',
        ]);
        expect(groups[1].Points).toEqual([]);
    });

    it('sorts entries by LevelRank ascending with null last, then by name, keeping same-named people distinct', () => {
        const groups = StaffInterviewsModel.GroupByStandard([
            makeInterview({
                SiteVisitInterviewID: 'I-NULL-B',
                PersonName: 'Zoe Reed',
                Answers: [{ Point: 'Drills', Level: null, LevelRank: null, Note: null, Quotes: [] }],
            }),
            makeInterview({
                SiteVisitInterviewID: 'I-HIGH',
                PersonName: 'Amy Chen',
                Answers: [{ Point: 'Drills', Level: 'Strong', LevelRank: 2, Note: null, Quotes: [] }],
            }),
            makeInterview({
                SiteVisitInterviewID: 'I-NULL-A',
                PersonName: 'Ben Cole',
                Answers: [{ Point: 'Drills', Level: '   ', LevelRank: null, Note: '   ', Quotes: ['  '] }],
            }),
            makeInterview({
                SiteVisitInterviewID: 'I-LOW-2',
                PersonName: 'Rosa Diaz',
                PersonTitle: 'Day Shift',
                Answers: [{ Point: 'Drills', Level: 'Gap', LevelRank: 0, Note: 'Note B', Quotes: ['Quote B'] }],
            }),
            makeInterview({
                SiteVisitInterviewID: 'I-LOW-1',
                PersonName: 'Rosa Diaz',
                PersonTitle: 'Night Shift',
                Answers: [{ Point: 'Drills', Level: 'Gap', LevelRank: 0, Note: 'Note A', Quotes: ['Quote A'] }],
            }),
        ]);

        const entries = groups[0].Points[0].Entries;
        expect(entries.map((e) => e.SiteVisitInterviewID)).toEqual([
            'I-LOW-1',
            'I-LOW-2',
            'I-HIGH',
            'I-NULL-A',
            'I-NULL-B',
        ]);
        expect(entries[0].PersonTitle).toBe('Night Shift');
        expect(entries[1].PersonTitle).toBe('Day Shift');
        expect(entries[3].LevelLabel).toBe('No level given');
        expect(entries[3].Note).toBeNull();
        expect(entries[3].Quotes).toEqual([]);
    });

    it('keeps duplicate point entries keyed uniquely by interview ID', () => {
        const groups = StaffInterviewsModel.GroupByStandard([
            makeInterview({
                SiteVisitInterviewID: 'I1',
                Answers: [
                    { Point: 'Drills', Level: 'Strong', LevelRank: 2, Note: 'First', Quotes: [] },
                    { Point: 'Drills', Level: 'Gap', LevelRank: 0, Note: 'Second', Quotes: [] },
                ],
            }),
        ]);
        const keys = groups[0].Points[0].Entries.map((e) => e.TrackKey);
        expect(new Set(keys).size).toBe(2);
    });

    it('shows Mark as read only on Finished with a non-blank AnswersReference', () => {
        expect(StaffInterviewsModel.CanMarkRead(makeInterview({ Label: 'Finished', AnswersReference: 'REF-1' }))).toBe(true);
        expect(StaffInterviewsModel.CanMarkRead(makeInterview({ Label: 'Finished', AnswersReference: null }))).toBe(false);
        expect(StaffInterviewsModel.CanMarkRead(makeInterview({ Label: 'Finished', AnswersReference: '   ' }))).toBe(false);
        expect(StaffInterviewsModel.CanMarkRead(makeInterview({ Label: 'Read', AnswersReference: 'REF-1' }))).toBe(false);
        expect(StaffInterviewsModel.CanMarkRead(makeInterview({ Label: 'Sent', AnswersReference: 'REF-1' }))).toBe(false);
        expect(StaffInterviewsModel.CanMarkRead(makeInterview({ Label: 'Cancelled', AnswersReference: 'REF-1' }))).toBe(false);
    });

    it('identifies finished interviews with empty recorded answers and excludes null answers', () => {
        expect(StaffInterviewsModel.HasNoRecordedAnswers(makeInterview({ Answers: [] }))).toBe(true);
        expect(StaffInterviewsModel.HasNoRecordedAnswers(makeInterview({ Answers: null }))).toBe(false);
        expect(StaffInterviewsModel.HasNoRecordedAnswers(makeInterview())).toBe(false);
    });

    it('updates only the marked interview label and leaves its answers intact', () => {
        const original = [
            makeInterview({ SiteVisitInterviewID: 'int-1', Label: 'Finished', AnswersReference: 'REF-1' }),
            makeInterview({ SiteVisitInterviewID: 'int-2', Label: 'Sent', AnswersReference: null, Answers: null }),
        ];
        const updated = StaffInterviewsModel.ApplyMarkedRead(original, 'INT-1', 'Read');
        expect(updated[0].Label).toBe('Read');
        expect(updated[0].Answers).toEqual(original[0].Answers);
        expect(updated[0].AnswersReference).toBe('REF-1');
        expect(updated[1].Label).toBe('Sent');
    });

    it('detects stale refusal constant and exposes required copy constants', () => {
        expect(StaffInterviewsModel.IsStaleReason(STALE_RECORD_REASON, STALE_RECORD_REASON)).toBe(true);
        expect(StaffInterviewsModel.IsStaleReason('Other refusal', 'Other refusal')).toBe(false);
        expect(StaffInterviewsModel.NO_LEVEL_LABEL).toBe('No level given');
        expect(StaffInterviewsModel.NO_ANSWERS_MESSAGE).toBe('No answers were recorded.');
        expect(StaffInterviewsModel.EMPTY_NOTE_MESSAGE).toBe('Write a note before posting.');
        expect(StaffInterviewsModel.NOTE_SAVED_MESSAGE).toBe('Note saved. The team report can include it.');
    });
});
