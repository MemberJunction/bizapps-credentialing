import { describe, expect, it } from 'vitest';
import { CycleRules } from '../CycleRules.js';
import { CARRY_FORWARD_SOURCE_ID, PrefillResolution, type SourceCandidate } from '../PrefillResolution.js';
import { NO_ACTIVE_VERSION_REASON, RenewalRules } from '../RenewalRules.js';

function candidate(over: Partial<SourceCandidate>): SourceCandidate {
    return {
        SourceID: 'source-1',
        SourceType: 'Document Extraction',
        Rank: 1,
        Sequence: 1,
        Value: 'value',
        Label: 'label',
        Reference: 'ref',
        Citation: null,
        ...over,
    };
}

const carried = candidate({ SourceID: CARRY_FORWARD_SOURCE_ID, SourceType: 'Prior Response', Rank: Number.MAX_SAFE_INTEGER, Value: 'carried', Reference: 'prior-1' });

describe('RenewalRules', () => {
    describe('Banner', () => {
        it('names the label of the application the answers came from', () => {
            expect(RenewalRules.Banner('2026')).toBe(
                'This is a renewal. Answers were carried forward from your 2026 application. Review each one before you confirm it.',
            );
        });
        it('says nothing was carried on a version without carry-forward', () => {
            expect(RenewalRules.Banner(' 2026 ', false)).toBe('This is a renewal of your 2026 credential. No answers were carried forward; answer each standard.');
        });
    });

    describe('IsRenewable', () => {
        it.each([
            ['Active', true],
            ['Expired', true],
            ['Suspended', false],
            ['Revoked', false],
        ] as const)('%s -> %s', (status, expected) => {
            expect(RenewalRules.IsRenewable(status)).toBe(expected);
        });
    });

    describe('IsPastExpiry', () => {
        const expiresOn = new Date('2027-03-10T00:00:00Z');
        it('a credential expiring today is not past its expiry until tomorrow (UTC days)', () => {
            expect(RenewalRules.IsPastExpiry(expiresOn, new Date('2027-03-10T23:59:59Z'))).toBe(false);
            expect(RenewalRules.IsPastExpiry(expiresOn, new Date('2027-03-11T00:00:00Z'))).toBe(true);
        });
        it('ignores the time of day the expiry was stored with', () => {
            expect(RenewalRules.IsPastExpiry(new Date('2027-03-10T18:00:00Z'), new Date('2027-03-11T01:00:00Z'))).toBe(true);
        });
    });

    describe('CurrentActiveVersion', () => {
        it('is the most recently activated Active version', () => {
            const picked = RenewalRules.CurrentActiveVersion([
                { ID: 'old', Status: 'Active', ActivatedAt: new Date('2025-01-01T00:00:00Z') },
                { ID: 'new', Status: 'Active', ActivatedAt: new Date('2026-01-01T00:00:00Z') },
                { ID: 'draft', Status: 'Draft', ActivatedAt: null },
                { ID: 'retired', Status: 'Retired', ActivatedAt: new Date('2027-01-01T00:00:00Z') },
            ]);
            expect(picked?.ID).toBe('new');
        });
        it('is null when no version is Active', () => {
            expect(RenewalRules.CurrentActiveVersion([{ ID: 'draft', Status: 'Draft', ActivatedAt: null }])).toBeNull();
        });
        it('ranks an Active version with no activation time after any activated one', () => {
            const picked = RenewalRules.CurrentActiveVersion([
                { ID: 'unstamped', Status: 'Active', ActivatedAt: null },
                { ID: 'stamped', Status: 'Active', ActivatedAt: new Date('2020-01-01T00:00:00Z') },
            ]);
            expect(picked?.ID).toBe('stamped');
        });
    });

    describe('PipelineState', () => {
        const today = new Date('2027-01-01T12:00:00Z');
        const base = {
            CredentialStatus: 'Active' as const,
            ExpiresOn: new Date('2027-02-01T00:00:00Z'),
            Today: today,
            CycleStatus: 'Pending' as const,
            RenewalApplicationStatus: null,
            HasActiveVersion: true,
        };
        it('lists an Active credential expiring within 90 days', () => {
            expect(RenewalRules.PipelineState(base)).toEqual({ State: 'Expiring', Note: null });
        });
        it('does not list an Active credential expiring later', () => {
            expect(RenewalRules.PipelineState({ ...base, ExpiresOn: new Date('2027-06-01T00:00:00Z') })).toBeNull();
        });
        it('lists an open cycle with no application, naming a missing Active version', () => {
            expect(RenewalRules.PipelineState({ ...base, CycleStatus: 'Open', HasActiveVersion: false })).toEqual({
                State: 'Window open, no application',
                Note: NO_ACTIVE_VERSION_REASON,
            });
            expect(RenewalRules.PipelineState({ ...base, CycleStatus: 'Open' })).toEqual({ State: 'Window open, no application', Note: null });
        });
        it('lists a live renewal, and an expired credential whose renewal is still open', () => {
            expect(RenewalRules.PipelineState({ ...base, CycleStatus: 'Open', RenewalApplicationStatus: 'Draft' })).toEqual({ State: 'Renewal in progress', Note: null });
            expect(
                RenewalRules.PipelineState({ ...base, CredentialStatus: 'Expired', ExpiresOn: new Date('2026-12-01T00:00:00Z'), CycleStatus: 'Open', RenewalApplicationStatus: 'In Review' }),
            ).toEqual({ State: 'Expired, renewal open', Note: null });
        });
        it('does not list a suspended or revoked credential, an ended renewal or a lapsed credential with its cycle closed', () => {
            expect(RenewalRules.PipelineState({ ...base, CredentialStatus: 'Suspended' })).toBeNull();
            expect(RenewalRules.PipelineState({ ...base, CredentialStatus: 'Revoked', CycleStatus: 'Open' })).toBeNull();
            expect(RenewalRules.PipelineState({ ...base, CredentialStatus: 'Expired', ExpiresOn: new Date('2026-12-01T00:00:00Z'), CycleStatus: 'Closed', RenewalApplicationStatus: 'Withdrawn' })).toBeNull();
        });
    });
});

describe('CycleRules.ReminderToSend', () => {
    const expiresOn = new Date('2027-12-31T00:00:00Z');
    it('sends the 90-day reminder at 90 days and the 30-day reminder at 30 days, once each', () => {
        expect(CycleRules.ReminderToSend(expiresOn, new Date('2027-10-02T00:00:00Z'), [90, 30], null)).toBe(90);
        expect(CycleRules.ReminderToSend(expiresOn, new Date('2027-10-03T00:00:00Z'), [90, 30], 90)).toBeNull();
        expect(CycleRules.ReminderToSend(expiresOn, new Date('2027-12-01T00:00:00Z'), [90, 30], 90)).toBe(30);
        expect(CycleRules.ReminderToSend(expiresOn, new Date('2027-12-02T00:00:00Z'), [90, 30], 30)).toBeNull();
    });
    it('sends only the nearest lead when several have passed unsent (a credential first seen at 20 days)', () => {
        expect(CycleRules.ReminderToSend(expiresOn, new Date('2027-12-11T00:00:00Z'), [90, 30], null)).toBe(30);
    });
    it('sends nothing after expiry or with no lead days', () => {
        expect(CycleRules.ReminderToSend(expiresOn, new Date('2028-01-01T00:00:00Z'), [90, 30], null)).toBeNull();
        expect(CycleRules.ReminderToSend(expiresOn, new Date('2027-12-11T00:00:00Z'), [], null)).toBeNull();
    });
});

describe('PrefillResolution.PickForIntake (renewal carry-forward)', () => {
    it('ranks the carried answer after every explicit source', () => {
        const explicit = candidate({ Value: 'from document' });
        expect(PrefillResolution.PickForIntake([carried, explicit], 'Prefill')).toEqual({ Picked: explicit, IntakeMode: 'Prefill' });
    });
    it('uses the carried answer when no explicit source holds a value, as a prefill even on a Locate standard', () => {
        expect(PrefillResolution.PickForIntake([candidate({ Value: null }), carried], 'Locate')).toEqual({ Picked: carried, IntakeMode: 'Prefill' });
    });
    it('carries onto a Manual standard, where explicit sources never apply', () => {
        expect(PrefillResolution.PickForIntake([candidate({ Value: 'explicit' }), carried], 'Manual')).toEqual({ Picked: carried, IntakeMode: 'Prefill' });
        expect(PrefillResolution.PickForIntake([candidate({ Value: 'explicit' })], 'Manual')).toEqual({ Picked: null, IntakeMode: 'Manual' });
    });
    it('behaves as Pick for an application with no carried candidate', () => {
        const explicit = candidate({ Value: 'v' });
        expect(PrefillResolution.PickForIntake([explicit], 'Locate')).toEqual({ Picked: explicit, IntakeMode: 'Locate' });
        expect(PrefillResolution.PickForIntake([], 'Prefill')).toEqual({ Picked: null, IntakeMode: 'Prefill' });
    });
});
