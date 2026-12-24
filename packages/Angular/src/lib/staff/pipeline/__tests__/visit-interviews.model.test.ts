import { describe, expect, it } from 'vitest';
import type { VisitInterviewLabel, VisitInterviewSendOutcome, VisitInterviewTopic, VisitInterviewView } from '@mj-biz-apps/credentialing-core';
import { VisitInterviewsModel } from '../visit-interviews.model';

function makeInterview(overrides: Partial<VisitInterviewView> = {}): VisitInterviewView {
    return {
        SiteVisitInterviewID: 'INT-1',
        ReviewTeamID: 'TEAM-1',
        StandardID: 'STD-1',
        StandardCode: '4.2',
        PersonName: 'Rosa Diaz',
        PersonTitle: 'Director',
        DueAt: '2027-01-09T22:00:00.000Z',
        Label: 'Sent',
        ...overrides,
    };
}

function makeTopic(overrides: Partial<VisitInterviewTopic> = {}): VisitInterviewTopic {
    return {
        StandardID: 'STD-1',
        Code: '4.2',
        Statement: 'Emergency drills',
        ...overrides,
    };
}

describe('VisitInterviewsModel', () => {
    describe('ActionsFor', () => {
        const table: Array<{
            label: VisitInterviewLabel;
            sendLabel: 'Send again' | 'Ask again' | null;
            canCancel: boolean;
            needsConfirm: boolean;
        }> = [
            { label: 'Email failed', sendLabel: 'Send again', canCancel: true, needsConfirm: false },
            { label: 'Sending', sendLabel: null, canCancel: false, needsConfirm: false },
            { label: 'Sent', sendLabel: 'Send again', canCancel: true, needsConfirm: false },
            { label: 'In progress', sendLabel: 'Send again', canCancel: true, needsConfirm: true },
            { label: 'Being scored', sendLabel: 'Ask again', canCancel: true, needsConfirm: false },
            { label: 'Finished', sendLabel: 'Ask again', canCancel: true, needsConfirm: false },
            { label: 'Could not be scored', sendLabel: 'Ask again', canCancel: true, needsConfirm: false },
            { label: 'Read', sendLabel: 'Ask again', canCancel: false, needsConfirm: false },
            { label: 'Did not take part', sendLabel: 'Ask again', canCancel: false, needsConfirm: false },
            { label: 'Cancelled', sendLabel: 'Ask again', canCancel: false, needsConfirm: false },
            { label: 'Status unavailable', sendLabel: 'Send again', canCancel: true, needsConfirm: true },
        ];

        for (const row of table) {
            it(`maps "${row.label}" to the specified actions`, () => {
                const actions = VisitInterviewsModel.ActionsFor(row.label, { CanManage: true, HasTopic: true });
                expect(actions).toEqual({
                    CanSend: row.sendLabel !== null,
                    SendLabel: row.sendLabel,
                    CanCancel: row.canCancel,
                    NeedsConfirm: row.needsConfirm,
                });
            });
        }

        it('hides all actions when CanManage is false', () => {
            expect(VisitInterviewsModel.ActionsFor('Sent', { CanManage: false, HasTopic: true })).toEqual({
                CanSend: false,
                SendLabel: null,
                CanCancel: false,
                NeedsConfirm: false,
            });
        });

        it('hides sending but keeps Cancel when the topic is no longer available', () => {
            expect(VisitInterviewsModel.ActionsFor('Sent', { CanManage: true, HasTopic: false })).toEqual({
                CanSend: false,
                SendLabel: null,
                CanCancel: true,
                NeedsConfirm: false,
            });
            expect(VisitInterviewsModel.ActionsFor('Read', { CanManage: true, HasTopic: false })).toEqual({
                CanSend: false,
                SendLabel: null,
                CanCancel: false,
                NeedsConfirm: false,
            });
        });
    });

    describe('ConfirmPrompt', () => {
        it('returns exact sentences for In progress', () => {
            expect(VisitInterviewsModel.ConfirmPrompt('In progress', 'cancel', 'Rosa Diaz')).toBe(
                'Rosa Diaz is being interviewed now. If you cancel, their link stops working and this interview is not used.',
            );
            expect(VisitInterviewsModel.ConfirmPrompt('In progress', 'send', 'Rosa Diaz')).toBe(
                'Rosa Diaz is being interviewed now. If you send a new link, this one stops working.',
            );
        });

        it('returns matching sentences for Status unavailable', () => {
            expect(VisitInterviewsModel.ConfirmPrompt('Status unavailable', 'cancel', 'Rosa Diaz')).toBe(
                'We cannot tell whether Rosa Diaz is being interviewed now. If you cancel, their link stops working and this interview is not used.',
            );
            expect(VisitInterviewsModel.ConfirmPrompt('Status unavailable', 'send', 'Rosa Diaz')).toBe(
                'We cannot tell whether Rosa Diaz is being interviewed now. If you send a new link, this one stops working.',
            );
        });
    });

    describe('GroupByStandardAndDue', () => {
        it('groups by standard and due date, counts Finished and Read, excludes Cancelled from counts', () => {
            const groups = VisitInterviewsModel.GroupByStandardAndDue(
                [
                    makeInterview({ SiteVisitInterviewID: '1', Label: 'Finished' }),
                    makeInterview({ SiteVisitInterviewID: '2', Label: 'Read' }),
                    makeInterview({ SiteVisitInterviewID: '3', Label: 'Finished' }),
                    makeInterview({ SiteVisitInterviewID: '4', Label: 'Finished' }),
                    makeInterview({ SiteVisitInterviewID: '5', Label: 'Read' }),
                    makeInterview({ SiteVisitInterviewID: '6', Label: 'Sent' }),
                    makeInterview({ SiteVisitInterviewID: '7', Label: 'Cancelled' }),
                    makeInterview({
                        SiteVisitInterviewID: '8',
                        StandardID: 'STD-MISSING',
                        StandardCode: '5.1',
                        DueAt: '2027-02-01T15:00:00Z',
                        Label: 'Email failed',
                    }),
                ],
                [makeTopic({ StandardID: 'STD-1', Code: '4.2', Statement: 'Emergency drills' })],
            );

            expect(groups).toHaveLength(2);
            expect(groups[0].StandardCode).toBe('4.2');
            expect(groups[0].Statement).toBe('Emergency drills');
            expect(groups[0].CountLabel).toBe('5 of 6 finished');
            expect(groups[0].People).toHaveLength(7);

            expect(groups[1].StandardCode).toBe('5.1');
            expect(groups[1].Statement).toBeNull();
            expect(groups[1].CountLabel).toBe('0 of 1 finished');
        });

        it('returns null CountLabel when everyone in a block is cancelled', () => {
            const groups = VisitInterviewsModel.GroupByStandardAndDue(
                [
                    makeInterview({ SiteVisitInterviewID: '1', Label: 'Cancelled' }),
                    makeInterview({ SiteVisitInterviewID: '2', Label: 'Cancelled' }),
                ],
                [makeTopic()],
            );
            expect(groups).toHaveLength(1);
            expect(groups[0].CountLabel).toBeNull();
        });
    });

    describe('Due date helpers', () => {
        it('prefills future due dates and leaves past due dates empty', () => {
            const now = new Date('2027-01-01T12:00:00.000Z');
            expect(VisitInterviewsModel.DefaultDueLocal('2027-01-05T14:30:00.000Z', now)).not.toBe('');
            expect(VisitInterviewsModel.DefaultDueLocal('2026-12-31T14:30:00.000Z', now)).toBe('');
            expect(VisitInterviewsModel.DefaultDueLocal('2027-01-01T12:00:00.000Z', now)).toBe('');
        });

        it('converts local datetime input to the matching UTC ISO moment', () => {
            const local = '2027-03-10T10:00';
            const expected = new Date(2027, 2, 10, 10, 0).toISOString();
            expect(VisitInterviewsModel.LocalInputToIso(local)).toBe(expected);
            if (process.env['TZ'] === 'America/Chicago') {
                expect(expected).toBe('2027-03-10T16:00:00.000Z');
            }
            expect(VisitInterviewsModel.LocalInputToIso('')).toBe('');
        });
    });

    describe('ValidateRequest and ValidateResend', () => {
        const now = new Date('2027-01-01T12:00:00.000Z');

        it('uses VisitInterviewRules for due date, email, duplicates, and people limit', () => {
            expect(
                VisitInterviewsModel.ValidateRequest({
                    ApplicationStatus: 'Site Visit',
                    SiteVisitEnabled: true,
                    TeamKind: 'Site Visit',
                    TeamStatus: 'Active',
                    StandardID: '',
                    DueAtLocal: '2027-01-10T10:00',
                    People: [{ Name: 'Rosa Diaz', Title: null, Email: 'rosa@example.test' }],
                    Now: now,
                }),
            ).toBe('Choose a standard.');

            expect(
                VisitInterviewsModel.ValidateRequest({
                    ApplicationStatus: 'Site Visit',
                    SiteVisitEnabled: true,
                    TeamKind: 'Site Visit',
                    TeamStatus: 'Active',
                    StandardID: 'STD-1',
                    DueAtLocal: '2026-12-31T10:00',
                    People: [{ Name: 'Rosa Diaz', Title: null, Email: 'rosa@example.test' }],
                    Now: now,
                }),
            ).toBe('Choose a due date in the future.');

            expect(
                VisitInterviewsModel.ValidateRequest({
                    ApplicationStatus: 'Site Visit',
                    SiteVisitEnabled: true,
                    TeamKind: 'Site Visit',
                    TeamStatus: 'Active',
                    StandardID: 'STD-1',
                    DueAtLocal: '2027-01-10T10:00',
                    People: [
                        { Name: 'Rosa Diaz', Title: null, Email: 'Rosa@example.test' },
                        { Name: 'Rosa Two', Title: null, Email: 'rosa@example.test' },
                    ],
                    Now: now,
                }),
            ).toBe('Each person can be listed only once.');

            expect(
                VisitInterviewsModel.ValidateResend({
                    ApplicationStatus: 'Site Visit',
                    SiteVisitEnabled: true,
                    TeamKind: 'Site Visit',
                    TeamStatus: 'Active',
                    DueAtLocal: '2026-12-31T10:00',
                    Now: now,
                }),
            ).toBe('Choose a due date in the future.');
        });
    });

    describe('Result messages', () => {
        const outcomes = (...list: VisitInterviewSendOutcome[]) => list.map((Outcome) => ({ Outcome }));

        it('formats partial and single email send failures', () => {
            expect(VisitInterviewsModel.FormatSendResultMessage(outcomes('Sent', 'Sent'))).toBeNull();
            expect(
                VisitInterviewsModel.FormatSendResultMessage(
                    outcomes('Sent', 'Failed', 'Sent', 'Sent', 'Failed', 'Sent'),
                ),
            ).toBe('2 of 6 emails could not be sent. Use Send again on those people.');
            expect(VisitInterviewsModel.FormatSendResultMessage(outcomes('Failed'))).toBe(
                '1 of 1 email could not be sent. Use Send again on this person.',
            );
        });

        it('says when someone else sent again or cancelled, without advising another send', () => {
            expect(VisitInterviewsModel.FormatSendResultMessage(outcomes('Superseded'))).toBe(
                'Someone else sent this interview again or cancelled it. Check its status.',
            );
            expect(VisitInterviewsModel.FormatSendResultMessage(outcomes('Sent', 'Superseded'))).toBe(
                'Someone else sent 1 of 2 interviews again or cancelled them. Check their status.',
            );
            expect(VisitInterviewsModel.FormatSendResultMessage(outcomes('Failed', 'Superseded', 'Sent'))).toBe(
                '1 of 3 emails could not be sent. Use Send again on those people. ' +
                    'Someone else sent 1 of 3 interviews again or cancelled them. Check their status.',
            );
        });
    });
});
