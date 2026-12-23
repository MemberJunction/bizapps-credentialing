import { describe, expect, it } from 'vitest';
import {
    HOOKABLE_STAGES,
    HookRules,
    type HookPoint,
    type HookSpec,
    type HookTrigger,
} from '../HookRules.js';

function hook(overrides: Partial<HookSpec> & Pick<HookSpec, 'ID' | 'HookPoint'>): HookSpec {
    return {
        Name: `Hook ${overrides.ID}`,
        StageCode: overrides.HookPoint === 'On Enter' || overrides.HookPoint === 'Gate' ? 'In Review' : null,
        TargetKind: 'Action',
        TargetID: 'ACT-1',
        IsBlocking: overrides.HookPoint === 'Gate',
        TimeoutHours: null,
        OnFailure: 'Hold',
        Sequence: 1,
        ...overrides,
    };
}

describe('HookRules', () => {
    describe('ForTrigger', () => {
        const hooks: readonly HookSpec[] = [
            hook({ ID: 'h-enter-2', HookPoint: 'On Enter', StageCode: 'In Review', Sequence: 20 }),
            hook({ ID: 'h-gate-1', HookPoint: 'Gate', StageCode: 'In Review', Sequence: 10 }),
            hook({ ID: 'h-other-stage', HookPoint: 'Gate', StageCode: 'Screening', Sequence: 5 }),
            hook({ ID: 'h-signed-2', HookPoint: 'On Signed', Sequence: 20 }),
            hook({ ID: 'h-signed-1', HookPoint: 'On Signed', Sequence: 10 }),
            hook({ ID: 'h-issued', HookPoint: 'On Issued', Sequence: 1 }),
            hook({ ID: 'h-cycle', HookPoint: 'On Cycle Opened', Sequence: 1 }),
        ];

        it('matches both On Enter and Gate hooks for the triggered stage sorted by Sequence', () => {
            const trigger: HookTrigger = { Point: 'On Enter', Stage: 'In Review' };
            const matched = HookRules.ForTrigger(hooks, trigger);
            expect(matched.map((h) => h.ID)).toEqual(['h-gate-1', 'h-enter-2']);
        });

        it('matches Gate hooks on stage entry even though HookPoint is Gate', () => {
            const point: HookPoint = 'Gate';
            const matched = HookRules.ForTrigger(
                [hook({ ID: 'only-gate', HookPoint: point, StageCode: 'Screening', Sequence: 1 })],
                { Point: 'On Enter', Stage: 'Screening' },
            );
            expect(matched.map((h) => h.ID)).toEqual(['only-gate']);
        });

        it('matches lifecycle hook points by exact HookPoint ordered by Sequence', () => {
            expect(HookRules.ForTrigger(hooks, { Point: 'On Signed' }).map((h) => h.ID)).toEqual([
                'h-signed-1',
                'h-signed-2',
            ]);
            expect(HookRules.ForTrigger(hooks, { Point: 'On Issued' }).map((h) => h.ID)).toEqual(['h-issued']);
            expect(HookRules.ForTrigger(hooks, { Point: 'On Cycle Opened' }).map((h) => h.ID)).toEqual(['h-cycle']);
        });

        it('breaks Sequence ties deterministically by ID', () => {
            const tied = HookRules.ForTrigger(
                [
                    hook({ ID: 'b', HookPoint: 'On Enter', StageCode: 'Submitted', Sequence: 10 }),
                    hook({ ID: 'a', HookPoint: 'Gate', StageCode: 'Submitted', Sequence: 10 }),
                ],
                { Point: 'On Enter', Stage: 'Submitted' },
            );
            expect(tied.map((h) => h.ID)).toEqual(['a', 'b']);
        });
    });

    describe('FailureCheck', () => {
        it('maps each OnFailure policy to Check Result and Summary', () => {
            expect(HookRules.FailureCheck('Hold', 'gateway down')).toEqual({
                Result: 'Needs Review',
                Summary: 'The automation could not finish: gateway down',
            });
            expect(HookRules.FailureCheck('Pass With Flag', 'gateway down')).toEqual({
                Result: 'Passed',
                Summary: 'The automation could not finish, so this passed with a flag: gateway down',
            });
            expect(HookRules.FailureCheck('Fail', 'gateway down')).toEqual({
                Result: 'Failed',
                Summary: 'The automation could not finish: gateway down',
            });
        });
    });

    describe('ValidateBinding', () => {
        const validGate = {
            Name: 'License Check',
            StageCode: 'In Review' as const,
            HookPoint: 'Gate' as const,
            TargetKind: 'Agent' as const,
            TargetID: '11111111-1111-1111-1111-111111111111',
            IsBlocking: true,
            TimeoutHours: 24,
            OnFailure: 'Hold' as const,
            Sequence: 1,
        };

        it('accepts a valid Gate hook binding', () => {
            expect(HookRules.ValidateBinding(validGate)).toEqual({ Allowed: true });
        });

        it('refuses a Gate hook without a stage with the exact sentence', () => {
            expect(HookRules.ValidateBinding({ ...validGate, StageCode: null })).toEqual({
                Allowed: false,
                Reason: 'Choose the stage this check guards.',
            });
        });

        it('refuses a Gate hook without a time limit with the exact sentence', () => {
            expect(HookRules.ValidateBinding({ ...validGate, TimeoutHours: null })).toEqual({
                Allowed: false,
                Reason: 'Give this check a time limit so the stage can never be stuck.',
            });
            expect(HookRules.ValidateBinding({ ...validGate, TimeoutHours: 0 })).toEqual({
                Allowed: false,
                Reason: 'Give this check a time limit so the stage can never be stuck.',
            });
        });

        it('offers no Draft or terminal stage in HOOKABLE_STAGES and refuses them', () => {
            expect(HOOKABLE_STAGES).not.toContain('Draft');
            expect(HOOKABLE_STAGES).not.toContain('Info Requested');
            expect(HOOKABLE_STAGES).not.toContain('Decided');
            expect(HOOKABLE_STAGES).not.toContain('Closed');
            expect(HOOKABLE_STAGES).not.toContain('Withdrawn');
            for (const bad of ['Draft', 'Info Requested', 'Decided', 'Closed', 'Withdrawn'] as const) {
                expect(HookRules.ValidateBinding({ ...validGate, StageCode: bad }).Allowed).toBe(false);
            }
        });

        it('requires StageCode to be null for On Signed / On Issued / On Cycle Opened', () => {
            expect(
                HookRules.ValidateBinding({
                    ...validGate,
                    HookPoint: 'On Signed',
                    StageCode: null,
                    IsBlocking: false,
                    TimeoutHours: null,
                }),
            ).toEqual({ Allowed: true });
            expect(
                HookRules.ValidateBinding({
                    ...validGate,
                    HookPoint: 'On Signed',
                    StageCode: 'Committee',
                    IsBlocking: false,
                    TimeoutHours: null,
                }).Allowed,
            ).toBe(false);
        });
    });

    describe('IsOverdue', () => {
        const started = new Date('2026-01-10T08:00:00Z');

        it('is overdue once the whole limit has passed, not a moment before', () => {
            expect(HookRules.IsOverdue(started, 2, new Date('2026-01-10T09:59:59.999Z'))).toBe(false);
            expect(HookRules.IsOverdue(started, 2, new Date('2026-01-10T10:00:00Z'))).toBe(true);
        });

        it('never ends a run whose hook has no limit or whose start is unknown', () => {
            const muchLater = new Date('2027-01-10T08:00:00Z');
            expect(HookRules.IsOverdue(started, null, muchLater)).toBe(false);
            expect(HookRules.IsOverdue(started, 0, muchLater)).toBe(false);
            expect(HookRules.IsOverdue(null, 2, muchLater)).toBe(false);
        });
    });

    it('names the hook and its limit in the reason an overdue run records', () => {
        expect(HookRules.OverdueReason('Sanctions screen', 1)).toContain('"Sanctions screen" did not finish within its time limit of 1 hour,');
        expect(HookRules.OverdueReason('Sanctions screen', 24)).toContain('24 hours');
    });
});
