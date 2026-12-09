import { describe, it, expect } from 'vitest';
import { CredentialRules, type CredentialStatus, type Standing } from '../CredentialRules.js';

describe('CredentialRules', () => {
    describe('Number', () => {
        it.each<[string, string, number, string]>([
            ['rp', '2026', 1, 'RP-2026-00001'],
            ['CERT', 'v2', 42, 'CERT-v2-00042'],
            ['lic', '2027.1', 12345, 'LIC-2027.1-12345'],
            ['acc', '2026', 100000, 'ACC-2026-100000'],
        ])('%s / %s / %d -> %s', (prefix, versionLabel, sequence, expected) => {
            expect(CredentialRules.Number(prefix, versionLabel, sequence)).toBe(expected);
        });
    });

    describe('CanChangeStatus', () => {
        const cases: Array<[CredentialStatus, CredentialStatus, string | null, boolean, string?]> = [
            ['Active', 'Suspended', 'Audit overdue', true],
            ['Active', 'Revoked', 'Confirmed violation', true],
            ['Active', 'Expired', 'Reached expiry', true],
            ['Suspended', 'Active', 'Condition satisfied', true],
            ['Suspended', 'Revoked', 'Failed cure period', true],
            ['Expired', 'Revoked', 'Disciplinary action', true],
            [
                'Expired',
                'Active',
                'Reinstated by staff',
                false,
                'An expired credential is reinstated only by an approved renewal.',
            ],
            ['Expired', 'Suspended', 'Hold', false],
            ['Revoked', 'Active', 'Appeal', false],
            ['Revoked', 'Suspended', 'Hold', false],
            ['Active', 'Active', 'No-op', false],
            ['Active', 'Suspended', '   ', false],
            ['Active', 'Suspended', null, false],
        ];

        it.each(cases)('%s -> %s (reason=%j) -> allowed=%s', (from, to, reason, allowed, expectedReason) => {
            const res = CredentialRules.CanChangeStatus(from, to, reason);
            expect(res.Allowed).toBe(allowed);
            if (res.Allowed === false && expectedReason != null) {
                expect(res.Reason).toBe(expectedReason);
            }
        });
    });

    describe('OnRenewalApproved', () => {
        it('handles Active, Expired, Suspended, and refuses Revoked', () => {
            expect(CredentialRules.OnRenewalApproved('Active')).toEqual({
                Allowed: true,
                NewStatus: 'Active',
                RecordStatusChange: false,
                Reason: null,
            });
            expect(CredentialRules.OnRenewalApproved('Expired')).toEqual({
                Allowed: true,
                NewStatus: 'Active',
                RecordStatusChange: true,
                Reason: 'Renewal approved.',
            });
            expect(CredentialRules.OnRenewalApproved('Suspended')).toEqual({
                Allowed: true,
                NewStatus: 'Suspended',
                RecordStatusChange: false,
                Reason: null,
            });
            expect(CredentialRules.OnRenewalApproved('Revoked')).toEqual({
                Allowed: false,
                Reason: 'A revoked credential cannot be renewed.',
            });
        });
    });

    describe('ExpiresOn', () => {
        it('adds whole calendar months in UTC and clamps end-of-month', () => {
            expect(CredentialRules.ExpiresOn(new Date('2026-06-15T00:00:00Z'), 36).toISOString()).toBe(
                '2029-06-15T00:00:00.000Z'
            );
            expect(CredentialRules.ExpiresOn(new Date('2026-01-31T00:00:00Z'), 1).toISOString()).toBe(
                '2026-02-28T00:00:00.000Z'
            );
            expect(CredentialRules.ExpiresOn(new Date('2024-01-31T00:00:00Z'), 1).toISOString()).toBe(
                '2024-02-29T00:00:00.000Z'
            );
        });
    });

    describe('CanChangeStanding', () => {
        const cases: Array<[CredentialStatus, Standing, Standing, string | null, boolean, string?]> = [
            ['Active', 'Full', 'Conditional', 'Missing annual safety report.', true],
            ['Active', 'Conditional', 'Probation', 'Corrective plan missed deadline.', true],
            ['Active', 'Probation', 'Full', 'Conditions satisfied.', true],
            ['Suspended', 'Full', 'Conditional', 'Audit overdue.', false, 'Only an active credential has a standing.'],
            ['Expired', 'Full', 'Probation', 'Expired.', false, 'Only an active credential has a standing.'],
            ['Revoked', 'Full', 'Conditional', 'Revoked.', false, 'Only an active credential has a standing.'],
            ['Active', 'Conditional', 'Conditional', 'Same.', false, 'This credential already has Conditional standing.'],
            ['Active', 'Full', 'Probation', '   ', false, 'Give the reason for changing the standing.'],
            ['Active', 'Full', 'Probation', null, false, 'Give the reason for changing the standing.'],
        ];

        it.each(cases)('%s %s -> %s (reason=%j) -> allowed=%s', (status, from, to, reason, allowed, expectedReason) => {
            const res = CredentialRules.CanChangeStanding(status, from, to, reason);
            expect(res.Allowed).toBe(allowed);
            if (res.Allowed === false && expectedReason != null) {
                expect(res.Reason).toBe(expectedReason);
            }
        });
    });

    describe('StandingLabel', () => {
        it('formats Accreditation and non-Accreditation standings', () => {
            expect(CredentialRules.StandingLabel('Accreditation', 'Full')).toBe('Accredited');
            expect(CredentialRules.StandingLabel('Accreditation', 'Conditional')).toBe('Accredited with conditions');
            expect(CredentialRules.StandingLabel('Accreditation', 'Probation')).toBe('Accredited on probation');
            expect(CredentialRules.StandingLabel('Recognition', 'Full')).toBe('Recognized');
            expect(CredentialRules.StandingLabel('Recognition', 'Conditional')).toBe('Recognized with conditions');
            expect(CredentialRules.StandingLabel('Certification', 'Probation')).toBe('Certified on probation');
        });
    });

    describe('ValidateExternalCredential', () => {
        it('trims issuer and reference, normalizes blank reference to null, and parses ISO dates', () => {
            const valid = CredentialRules.ValidateExternalCredential({
                IssuerName: '  External Licensing Board  ',
                Reference: '  REF-2026-88  ',
                IssuedOn: '2026-03-01',
                ExpiresOn: '2029-03-01',
            });
            expect(valid.Valid).toBe(true);
            if (valid.Valid) {
                expect(valid.IssuerName).toBe('External Licensing Board');
                expect(valid.Reference).toBe('REF-2026-88');
                expect(valid.IssuedOn.toISOString().slice(0, 10)).toBe('2026-03-01');
                expect(valid.ExpiresOn.toISOString().slice(0, 10)).toBe('2029-03-01');
            }

            const blankRef = CredentialRules.ValidateExternalCredential({
                IssuerName: 'National Registry',
                Reference: '   ',
                IssuedOn: '2026-03-01',
                ExpiresOn: '2027-03-01',
            });
            expect(blankRef.Valid).toBe(true);
            if (blankRef.Valid) {
                expect(blankRef.Reference).toBeNull();
            }
        });

        it('refuses blank issuer, oversized strings, bad dates, or expiry on/before issue', () => {
            expect(
                CredentialRules.ValidateExternalCredential({
                    IssuerName: '   ',
                    Reference: null,
                    IssuedOn: '2026-01-01',
                    ExpiresOn: '2027-01-01',
                })
            ).toEqual({ Valid: false, Reason: 'Enter the issuing organization or authority.' });

            expect(
                CredentialRules.ValidateExternalCredential({
                    IssuerName: 'A'.repeat(256),
                    Reference: null,
                    IssuedOn: '2026-01-01',
                    ExpiresOn: '2027-01-01',
                }).Valid
            ).toBe(false);

            expect(
                CredentialRules.ValidateExternalCredential({
                    IssuerName: 'External Board',
                    Reference: 'R'.repeat(256),
                    IssuedOn: '2026-01-01',
                    ExpiresOn: '2027-01-01',
                }).Valid
            ).toBe(false);

            expect(
                CredentialRules.ValidateExternalCredential({
                    IssuerName: 'External Board',
                    Reference: null,
                    IssuedOn: 'not-a-date',
                    ExpiresOn: '2027-01-01',
                }).Valid
            ).toBe(false);

            expect(
                CredentialRules.ValidateExternalCredential({
                    IssuerName: 'External Board',
                    Reference: null,
                    IssuedOn: '2026-05-01',
                    ExpiresOn: '2026-05-01',
                })
            ).toEqual({ Valid: false, Reason: 'The expiry date must be after the issue date.' });
        });
    });
});
