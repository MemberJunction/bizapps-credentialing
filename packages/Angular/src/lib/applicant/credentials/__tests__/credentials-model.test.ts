import { describe, expect, it } from 'vitest';
import {
    CertificateFileName,
    ConditionStatusTone,
    CredentialStandingTone,
    CredentialStatusTone,
    CycleSentence,
    FormatCredentialDate,
    LetterFileName,
    ResolveVerificationUrl,
    StampNote,
    StandingNote,
} from '../credentials-model';

describe('credentials-model', () => {
    it('marks every status, never hiding one', () => {
        expect(CredentialStatusTone('Active')).toBe('success');
        expect(CredentialStatusTone('Suspended')).toBe('warning');
        expect(CredentialStatusTone('Revoked')).toBe('danger');
        expect(CredentialStatusTone('Expired')).toBe('neutral');
    });

    it('formats date-only values in UTC', () => {
        expect(FormatCredentialDate('2026-12-15')).toBe('Dec 15, 2026');
        expect(FormatCredentialDate(null)).toBe('');
    });

    it('states the renewal window by its status', () => {
        expect(CycleSentence(null)).toBeNull();
        expect(CycleSentence({ Status: 'Pending', WindowOpensOn: '2029-06-18', WindowClosesOn: '2029-12-15' })).toBe('Your renewal window opens on Jun 18, 2029 and closes on Dec 15, 2029 (UTC).');
        expect(CycleSentence({ Status: 'Open', WindowOpensOn: '2029-06-18', WindowClosesOn: '2029-12-15' }, new Date('2029-12-15T23:00:00Z'))).toBe('Your renewal window is open until Dec 15, 2029 (UTC).');
        expect(CycleSentence({ Status: 'Open', WindowOpensOn: '2029-06-18', WindowClosesOn: '2029-12-15' }, new Date('2029-12-16T00:00:00Z'))).toBe(
            'This credential expired on Dec 15, 2029 (UTC). Your renewal is still open: completing it reinstates the credential.',
        );
    });

    it('notes the stamp on a certificate that is not active', () => {
        expect(StampNote('Active')).toBeNull();
        expect(StampNote('Revoked')).toBe('This credential is revoked. Its certificate is stamped REVOKED.');
    });

    it('names downloaded files after the credential number', () => {
        expect(LetterFileName({ CredentialNumber: 'PSX-2026-00001' })).toBe('decision-letter-PSX-2026-00001.pdf');
        expect(CertificateFileName({ CredentialNumber: 'PSX/2026 01' })).toBe('certificate-PSX_2026_01.pdf');
    });

    it('resolves relative verification URLs against the MJAPI base URL and leaves absolute ones intact', () => {
        expect(ResolveVerificationUrl(null, 'http://localhost:4050')).toBeNull();
        expect(ResolveVerificationUrl('   ', 'http://localhost:4050')).toBeNull();
        expect(ResolveVerificationUrl('/credentialing/verify/abc123', 'http://localhost:4050/')).toBe('http://localhost:4050/credentialing/verify/abc123');
        expect(ResolveVerificationUrl('https://verify.example.org/credentialing/verify/abc123', 'http://localhost:4050')).toBe(
            'https://verify.example.org/credentialing/verify/abc123',
        );
    });

    it('formats standing tones and notes clearly for Conditional and Probation', () => {
        expect(CredentialStandingTone('Full')).toBe('success');
        expect(CredentialStandingTone('Conditional')).toBe('warning');
        expect(CredentialStandingTone('Probation')).toBe('danger');
        expect(StandingNote('Active', 'Full')).toBeNull();
        expect(StandingNote('Active', 'Conditional')).toContain('Conditional');
        expect(StandingNote('Active', 'Probation')).toContain('Probation');
        expect(StandingNote('Revoked', 'Probation')).toBeNull();
    });

    it('maps condition status and overdue state to semantic badge tones', () => {
        expect(ConditionStatusTone('Open', true)).toBe('danger');
        expect(ConditionStatusTone('Open', false)).toBe('warning');
        expect(ConditionStatusTone('Submitted', false)).toBe('warning');
        expect(ConditionStatusTone('Met', false)).toBe('success');
        expect(ConditionStatusTone('Not Met', false)).toBe('danger');
        expect(ConditionStatusTone('Waived', false)).toBe('neutral');
    });
});
