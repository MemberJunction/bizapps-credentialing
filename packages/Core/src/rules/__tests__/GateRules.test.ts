import { describe, expect, it } from 'vitest';
import { GateRules, type GateCheckState, type GateHookState } from '../GateRules.js';

function gate(overrides: Partial<GateHookState> & Pick<GateHookState, 'ID' | 'Name'>): GateHookState {
    return {
        LatestRunID: 'RUN-1',
        ...overrides,
    };
}

function check(
    overrides: Partial<GateCheckState> & Pick<GateCheckState, 'ProgramVersionHookID' | 'Result'>,
): GateCheckState {
    return {
        HookRunID: 'RUN-1',
        OverriddenAt: null,
        ...overrides,
    };
}

describe('GateRules.CanLeave', () => {
    it('allows when there are no gates on the stage', () => {
        expect(GateRules.CanLeave('In Review', [], [])).toEqual({ Allowed: true });
    });

    it('refuses with the gate name when a Needs Review check is present', () => {
        const result = GateRules.CanLeave(
            'In Review',
            [gate({ ID: 'HOOK-1', Name: 'License Verification', LatestRunID: 'RUN-1' })],
            [check({ ProgramVersionHookID: 'HOOK-1', HookRunID: 'RUN-1', Result: 'Needs Review' })],
        );

        expect(result).toEqual({
            Allowed: false,
            Reason: '"License Verification" has not passed. Open the application\'s checks to see why.',
        });
    });

    it('refuses with the gate name when a Failed check has not been overridden', () => {
        const result = GateRules.CanLeave(
            'Committee',
            [gate({ ID: 'HOOK-1', Name: 'Sanctions Check', LatestRunID: 'RUN-1' })],
            [check({ ProgramVersionHookID: 'HOOK-1', HookRunID: 'RUN-1', Result: 'Failed' })],
        );

        expect(result).toEqual({
            Allowed: false,
            Reason: '"Sanctions Check" has not passed. Open the application\'s checks to see why.',
        });
    });

    it('allows when a Failed or Needs Review check has been overridden', () => {
        const result = GateRules.CanLeave(
            'In Review',
            [
                gate({ ID: 'HOOK-1', Name: 'Sanctions Check', LatestRunID: 'RUN-1' }),
                gate({ ID: 'HOOK-2', Name: 'Background Check', LatestRunID: 'RUN-2' }),
            ],
            [
                check({
                    ProgramVersionHookID: 'HOOK-1',
                    HookRunID: 'RUN-1',
                    Result: 'Failed',
                    OverriddenAt: new Date('2026-11-19T12:00:00Z'),
                }),
                check({
                    ProgramVersionHookID: 'HOOK-2',
                    HookRunID: 'RUN-2',
                    Result: 'Needs Review',
                    OverriddenAt: new Date('2026-11-19T12:05:00Z'),
                }),
            ],
        );

        expect(result).toEqual({ Allowed: true });
    });

    it('says still running when the latest run has no check yet', () => {
        const result = GateRules.CanLeave(
            'In Review',
            [gate({ ID: 'HOOK-1', Name: 'DEA Lookup', LatestRunID: 'RUN-2' })],
            [check({ ProgramVersionHookID: 'HOOK-1', HookRunID: 'RUN-1', Result: 'Passed' })],
        );

        expect(result).toEqual({
            Allowed: false,
            Reason: '"DEA Lookup" is still running.',
        });
    });

    it('says still running when the gate has no LatestRunID for this stage entry', () => {
        const result = GateRules.CanLeave(
            'In Review',
            [gate({ ID: 'HOOK-1', Name: 'DEA Lookup', LatestRunID: null })],
            [check({ ProgramVersionHookID: 'HOOK-1', HookRunID: 'RUN-OLD', Result: 'Passed' })],
        );

        expect(result).toEqual({
            Allowed: false,
            Reason: '"DEA Lookup" is still running.',
        });
    });

    it('compares UUIDs case-insensitively and reports the first failing gate in order', () => {
        const result = GateRules.CanLeave(
            'In Review',
            [
                gate({ ID: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', Name: 'First Gate', LatestRunID: '11111111-1111-1111-1111-111111111111' }),
                gate({ ID: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', Name: 'Second Gate', LatestRunID: '22222222-2222-2222-2222-222222222222' }),
            ],
            [
                check({
                    ProgramVersionHookID: 'AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA',
                    HookRunID: '11111111-1111-1111-1111-111111111111',
                    Result: 'Passed',
                }),
                check({
                    ProgramVersionHookID: 'BBBBBBBB-BBBB-BBBB-BBBB-BBBBBBBBBBBB',
                    HookRunID: '22222222-2222-2222-2222-222222222222',
                    Result: 'Failed',
                }),
            ],
        );

        expect(result).toEqual({
            Allowed: false,
            Reason: '"Second Gate" has not passed. Open the application\'s checks to see why.',
        });
    });
});
