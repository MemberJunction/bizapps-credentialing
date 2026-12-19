import { describe, expect, it } from 'vitest';
import { PanelVoteRules } from '../PanelVoteRules.js';

describe('PanelVoteRules', () => {
    describe('CanAdvance', () => {
        it('refuses when no panel vote has opened yet', () => {
            expect(PanelVoteRules.CanAdvance(null, true)).toEqual({
                Allowed: false,
                Reason: 'The panel vote has not opened yet.',
            });
        });

        it('refuses while the panel vote is still open', () => {
            expect(PanelVoteRules.CanAdvance({ Status: 'Open' }, true)).toEqual({
                Allowed: false,
                Reason: 'The panel vote is still open.',
            });
        });

        it.each(['Failed', 'Tied', 'Void'])('refuses %s votes and instructs staff to record by hand', (status) => {
            expect(PanelVoteRules.CanAdvance({ Status: status }, true)).toEqual({
                Allowed: false,
                Reason: 'The panel did not pass this application. Record the decision by hand.',
            });
        });

        it('refuses a Passed vote when no decision has been drafted yet', () => {
            expect(PanelVoteRules.CanAdvance({ Status: 'Passed' }, false)).toEqual({
                Allowed: false,
                Reason: 'Waiting for staff to draft the decision.',
            });
        });

        it('allows advancement when the panel vote Passed and the decision is drafted', () => {
            expect(PanelVoteRules.CanAdvance({ Status: 'Passed' }, true)).toEqual({
                Allowed: true,
            });
        });
    });
});
