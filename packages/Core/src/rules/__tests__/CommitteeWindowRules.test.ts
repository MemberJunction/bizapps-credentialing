import { describe, it, expect } from 'vitest';
import type { ApplicationStatus } from '../ApplicationLifecycleRules.js';
import { CommitteeWindowRules } from '../CommitteeWindowRules.js';
import { NOT_FOUND_REASON } from '../RuleResult.js';

describe('CommitteeWindowRules', () => {
    describe('ClosesAt', () => {
        it('closes on a weekend and across a daylight-saving change in UTC without shifting by an hour (Review Focus 7)', () => {
            // 2026-03-07T15:30:45Z (Saturday) + 7 days = 2026-03-14T15:30:45Z (Saturday), crossing US DST on Mar 8
            const entered = new Date('2026-03-07T15:30:45Z');
            const closesAt = CommitteeWindowRules.ClosesAt(entered, 7);
            expect(closesAt.toISOString()).toBe('2026-03-14T15:30:45.000Z');
        });

        it('preserves exact UTC seconds across a fall-back DST boundary', () => {
            const entered = new Date('2026-10-30T22:15:10Z');
            expect(CommitteeWindowRules.ClosesAt(entered, 5).toISOString()).toBe(
                '2026-11-04T22:15:10.000Z'
            );
        });
    });

    describe('CanRaiseObjection', () => {
        const closesAt = new Date('2026-11-10T12:00:00Z');

        it('allows an active committee member before window close with a note', () => {
            expect(
                CommitteeWindowRules.CanRaiseObjection({
                    ApplicationStatus: 'Committee',
                    IsCommitteeMember: true,
                    Now: new Date('2026-11-10T11:59:59Z'),
                    ClosesAt: closesAt,
                    Note: 'Missing signed minutes.',
                })
            ).toEqual({ Allowed: true });
        });

        it('refuses non-committee members with Record not found.', () => {
            expect(
                CommitteeWindowRules.CanRaiseObjection({
                    ApplicationStatus: 'Committee',
                    IsCommitteeMember: false,
                    Now: new Date('2026-11-09T12:00:00Z'),
                    ClosesAt: closesAt,
                    Note: 'Objection',
                })
            ).toEqual({ Allowed: false, Reason: NOT_FOUND_REASON });
        });

        it('refuses at or after window close with the window-closed sentence', () => {
            expect(
                CommitteeWindowRules.CanRaiseObjection({
                    ApplicationStatus: 'Committee',
                    IsCommitteeMember: true,
                    Now: closesAt,
                    ClosesAt: closesAt,
                    Note: 'Late objection',
                })
            ).toEqual({
                Allowed: false,
                Reason: "The committee's window has closed.",
            });
            expect(
                CommitteeWindowRules.CanRaiseObjection({
                    ApplicationStatus: 'Executive Sign-Off',
                    IsCommitteeMember: true,
                    Now: closesAt,
                    ClosesAt: closesAt,
                    Note: 'Raced with sweep',
                })
            ).toEqual({
                Allowed: false,
                Reason: "The committee's window has closed.",
            });
        });

        it('refuses blank notes and applications not at Committee', () => {
            expect(
                CommitteeWindowRules.CanRaiseObjection({
                    ApplicationStatus: 'Committee',
                    IsCommitteeMember: true,
                    Now: new Date('2026-11-09T12:00:00Z'),
                    ClosesAt: closesAt,
                    Note: '  ',
                })
            ).toEqual({
                Allowed: false,
                Reason: 'Explain the objection.',
            });

            expect(
                CommitteeWindowRules.CanRaiseObjection({
                    ApplicationStatus: 'In Review',
                    IsCommitteeMember: true,
                    Now: new Date('2026-11-09T12:00:00Z'),
                    ClosesAt: closesAt,
                    Note: 'Early',
                }).Allowed
            ).toBe(false);
        });
    });

    describe('Next', () => {
        const closesAt = new Date('2026-11-10T12:00:00Z');
        const afterClose = new Date('2026-11-10T12:00:00Z');
        const beforeClose = new Date('2026-11-10T11:59:59Z');

        const baseNext = {
            ApplicationStatus: 'Committee' as ApplicationStatus,
            Now: afterClose,
            ClosesAt: closesAt,
            OpenObjections: 0,
            DecisionStatus: 'Draft',
            DecisionHasOutcomeAndLetter: true,
            RequiresExecutiveApproval: true,
        };

        it.each<ApplicationStatus>([
            'Draft',
            'Submitted',
            'Screening',
            'In Review',
            'Info Requested',
            'Executive Sign-Off',
            'Decided',
            'Closed',
            'Withdrawn',
        ])('returns Wait (not before the committee) when status is %s', (status) => {
            expect(
                CommitteeWindowRules.Next({
                    ...baseNext,
                    ApplicationStatus: status,
                })
            ).toEqual({ Step: 'Wait', WaitingOn: 'not before the committee' });
        });

        it('waits in priority order: window open -> open objection -> drafted decision', () => {
            expect(
                CommitteeWindowRules.Next({
                    ...baseNext,
                    Now: beforeClose,
                    OpenObjections: 2,
                    DecisionStatus: null,
                    DecisionHasOutcomeAndLetter: false,
                })
            ).toEqual({ Step: 'Wait', WaitingOn: 'the window is still open' });

            expect(
                CommitteeWindowRules.Next({
                    ...baseNext,
                    OpenObjections: 1,
                    DecisionStatus: null,
                    DecisionHasOutcomeAndLetter: false,
                })
            ).toEqual({ Step: 'Wait', WaitingOn: 'an objection is open' });

            expect(
                CommitteeWindowRules.Next({
                    ...baseNext,
                    DecisionStatus: null,
                    DecisionHasOutcomeAndLetter: false,
                })
            ).toEqual({ Step: 'Wait', WaitingOn: 'no decision has been drafted' });

            expect(
                CommitteeWindowRules.Next({
                    ...baseNext,
                    DecisionStatus: 'Draft',
                    DecisionHasOutcomeAndLetter: false,
                })
            ).toEqual({ Step: 'Wait', WaitingOn: 'no decision has been drafted' });
        });

        it('returns Send To Executive when executive approval is required, else Ready To Record', () => {
            expect(CommitteeWindowRules.Next(baseNext)).toEqual({ Step: 'Send To Executive' });
            expect(
                CommitteeWindowRules.Next({ ...baseNext, RequiresExecutiveApproval: false })
            ).toEqual({ Step: 'Ready To Record' });
        });

        it('enforces PanelVoteRules in Panel Vote mode', () => {
            expect(
                CommitteeWindowRules.Next({
                    ...baseNext,
                    DecisionMode: 'Panel Vote',
                    PanelVoteStatus: null,
                }),
            ).toEqual({ Step: 'Wait', WaitingOn: 'the panel vote has not opened yet' });

            expect(
                CommitteeWindowRules.Next({
                    ...baseNext,
                    DecisionMode: 'Panel Vote',
                    PanelVoteStatus: 'Open',
                }),
            ).toEqual({ Step: 'Wait', WaitingOn: 'the panel vote is still open' });

            expect(
                CommitteeWindowRules.Next({
                    ...baseNext,
                    DecisionMode: 'Panel Vote',
                    PanelVoteStatus: 'Failed',
                }),
            ).toEqual({ Step: 'Wait', WaitingOn: 'the panel did not pass this application' });

            expect(
                CommitteeWindowRules.Next({
                    ...baseNext,
                    DecisionMode: 'Panel Vote',
                    PanelVoteStatus: 'Passed',
                    DecisionHasOutcomeAndLetter: false,
                }),
            ).toEqual({ Step: 'Wait', WaitingOn: 'no decision has been drafted' });

            expect(
                CommitteeWindowRules.Next({
                    ...baseNext,
                    DecisionMode: 'Panel Vote',
                    PanelVoteStatus: 'Passed',
                }),
            ).toEqual({ Step: 'Send To Executive' });
        });
    });

    describe('WindowSentence', () => {
        const closesAt = new Date('2026-11-10T12:00:00Z');
        const beforeClose = new Date('2026-11-09T12:00:00Z');
        const afterClose = new Date('2026-11-10T12:00:00Z');

        it('reports open window, open objection, and closed waiting for draft', () => {
            expect(
                CommitteeWindowRules.WindowSentence({
                    ApplicationStatus: 'Committee',
                    Now: beforeClose,
                    ClosesAt: closesAt,
                    OpenObjections: 0,
                    DecisionStatus: null,
                    DecisionHasOutcomeAndLetter: false,
                    RequiresExecutiveApproval: true,
                })
            ).toBe('No action is needed. This application advances when the window closes on Nov 10, 2026 (UTC).');

            expect(
                CommitteeWindowRules.WindowSentence({
                    ApplicationStatus: 'Committee',
                    Now: beforeClose,
                    ClosesAt: closesAt,
                    OpenObjections: 1,
                    DecisionStatus: null,
                    DecisionHasOutcomeAndLetter: false,
                    RequiresExecutiveApproval: true,
                })
            ).toBe('An objection is open. This application will not advance until it is resolved.');

            expect(
                CommitteeWindowRules.WindowSentence({
                    ApplicationStatus: 'Committee',
                    Now: afterClose,
                    ClosesAt: closesAt,
                    OpenObjections: 0,
                    DecisionStatus: null,
                    DecisionHasOutcomeAndLetter: false,
                    RequiresExecutiveApproval: true,
                })
            ).toBe('The window has closed. Waiting for staff to draft the decision.');
        });

        it('reports panel vote status on the docket when DecisionMode is Panel Vote', () => {
            expect(
                CommitteeWindowRules.WindowSentence({
                    ApplicationStatus: 'Committee',
                    Now: beforeClose,
                    ClosesAt: closesAt,
                    OpenObjections: 0,
                    DecisionStatus: null,
                    DecisionHasOutcomeAndLetter: false,
                    RequiresExecutiveApproval: true,
                    DecisionMode: 'Panel Vote',
                    PanelVoteStatus: 'Open',
                }),
            ).toContain('Panel vote open');

            expect(
                CommitteeWindowRules.WindowSentence({
                    ApplicationStatus: 'Committee',
                    Now: afterClose,
                    ClosesAt: closesAt,
                    OpenObjections: 0,
                    DecisionStatus: 'Draft',
                    DecisionHasOutcomeAndLetter: true,
                    RequiresExecutiveApproval: true,
                    DecisionMode: 'Panel Vote',
                    PanelVoteStatus: 'Passed',
                }),
            ).toContain('Panel vote passed');

            expect(
                CommitteeWindowRules.WindowSentence({
                    ApplicationStatus: 'Committee',
                    Now: afterClose,
                    ClosesAt: closesAt,
                    OpenObjections: 0,
                    DecisionStatus: 'Draft',
                    DecisionHasOutcomeAndLetter: true,
                    RequiresExecutiveApproval: true,
                    DecisionMode: 'Panel Vote',
                    PanelVoteStatus: 'Failed',
                }),
            ).toBe('The panel did not pass this application. Record the decision by hand.');
        });
    });
});
