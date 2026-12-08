import { describe, expect, it } from 'vitest';
import type { DocketRow, MessageView } from '@mj-biz-apps/credentialing-core';
import {
    CanRaiseObjectionForRow,
    FormatQuoteBody,
    FormatWindowClosesAt,
    ObjectionStatusTone,
    PanelVoteBadgeLabel,
} from '../docket-model';

describe('docket-model', () => {
    it('formats a committee note as a blockquote for the conversation composer', () => {
        const note: MessageView = {
            MessageID: 'M-1',
            StandardID: 'S-1',
            AuthorLabel: 'Applicant',
            IsMine: false,
            Lane: 'With Applicant',
            Channel: 'Everyone',
            IsForCommittee: true,
            Body: 'Line one.\nLine two.',
            CreatedAt: '2026-11-18T12:00:00Z',
            ReleaseState: 'Not Required',
        };
        expect(FormatQuoteBody(note)).toBe('> Applicant wrote:\n> Line one.\n> Line two.\n\n');
    });

    it('permits raising an objection only when Status is Committee and window has not closed', () => {
        const base: DocketRow = {
            ApplicationID: 'A-1',
            SubjectName: 'Subj',
            ProgramName: 'Prog',
            VersionLabel: '2026',
            IsRenewal: false,
            Status: 'Committee',
            WindowClosesAt: '2026-11-20T12:00:00.000Z',
            WindowSentence: 'No action is needed.',
            OpenObjections: 0,
            DecisionStatus: null,
            AwaitingMySignature: false,
        };
        expect(CanRaiseObjectionForRow(base, new Date('2026-11-19T12:00:00Z'))).toBe(true);
        expect(CanRaiseObjectionForRow(base, new Date('2026-11-20T12:00:00Z'))).toBe(false);
        expect(CanRaiseObjectionForRow({ ...base, Status: 'Executive Sign-Off' }, new Date('2026-11-19T12:00:00Z'))).toBe(false);
        expect(CanRaiseObjectionForRow({ ...base, WindowClosesAt: null }, new Date('2026-11-19T12:00:00Z'))).toBe(true);
    });

    it('formats window close timestamps in UTC and maps objection status tones', () => {
        expect(FormatWindowClosesAt(null)).toBe('No window date set');
        expect(FormatWindowClosesAt('2026-11-20T12:00:00.000Z')).toContain('UTC');
        expect(ObjectionStatusTone('Open')).toBe('warning');
        expect(ObjectionStatusTone('Resolved')).toBe('neutral');
    });

    it('formats panel vote badge labels for Panel Vote mode and returns null for Passive Window', () => {
        const base: DocketRow = {
            ApplicationID: 'A-1',
            SubjectName: 'Subj',
            ProgramName: 'Prog',
            VersionLabel: '2026',
            IsRenewal: false,
            Status: 'Committee',
            WindowClosesAt: '2026-11-20T12:00:00.000Z',
            WindowSentence: 'Panel vote open.',
            OpenObjections: 0,
            DecisionStatus: null,
            AwaitingMySignature: false,
        };
        expect(PanelVoteBadgeLabel(base)).toBeNull();
        expect(PanelVoteBadgeLabel({ ...base, DecisionMode: 'Passive Window', PanelVoteStatus: null })).toBeNull();
        expect(PanelVoteBadgeLabel({ ...base, DecisionMode: 'Panel Vote', PanelVoteStatus: 'Open' })).toBe('Panel vote open');
        expect(PanelVoteBadgeLabel({ ...base, DecisionMode: 'Panel Vote', PanelVoteStatus: 'Passed' })).toBe('Panel vote: Passed');
        expect(PanelVoteBadgeLabel({ ...base, DecisionMode: 'Panel Vote', PanelVoteStatus: 'Failed' })).toBe('Panel vote: Failed');
        expect(PanelVoteBadgeLabel({ ...base, DecisionMode: 'Panel Vote', PanelVoteStatus: 'Tied' })).toBe('Panel vote: Tied');
        expect(PanelVoteBadgeLabel({ ...base, DecisionMode: 'Panel Vote', PanelVoteStatus: 'Void' })).toBe('Panel vote: Void');
        expect(PanelVoteBadgeLabel({ ...base, DecisionMode: 'Panel Vote', PanelVoteStatus: null })).toBe('Panel vote pending');
    });
});
