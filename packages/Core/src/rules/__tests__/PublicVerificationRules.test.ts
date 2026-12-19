import { describe, expect, it } from 'vitest';
import {
    PUBLIC_VERIFICATION_KEYS,
    PUBLIC_VERIFICATION_NOT_FOUND_REASON,
    PublicVerificationRules,
} from '../PublicVerificationRules.js';

describe('PublicVerificationRules', () => {
    it('projects exactly the FR-12.6 whitelist and sets Valid only when Status is Active', () => {
        const projected = PublicVerificationRules.Project({
            Status: 'Active',
            Standing: 'Conditional',
            CredentialNumber: 'CERT-2026-00001',
            SubjectName: 'Harbor Health Systems',
            ProgramName: 'Hospital Accreditation',
            CertificateTitle: 'Certificate of Accreditation',
            IssuedOn: new Date('2026-12-15T00:00:00.000Z'),
            ExpiresOn: '2029-12-15',
            VersionLabel: '2026',
            OrganizationName: 'National Accreditation Board',
            CoveredSites: ['  North Clinic ', '', 'South Lab'],
            ExtraSecretField: 'should never appear',
        } as Parameters<typeof PublicVerificationRules.Project>[0]);

        expect(PUBLIC_VERIFICATION_KEYS).toContain('CoveredSites');
        expect(Object.keys(projected).sort()).toEqual([...PUBLIC_VERIFICATION_KEYS].sort());
        expect(projected).toEqual({
            Valid: true,
            CredentialNumber: 'CERT-2026-00001',
            SubjectName: 'Harbor Health Systems',
            Program: 'Hospital Accreditation',
            CertificateTitle: 'Certificate of Accreditation',
            Status: 'Active',
            Standing: 'Conditional',
            IssuedOn: '2026-12-15',
            ExpiresOn: '2029-12-15',
            VersionLabel: '2026',
            OrganizationName: 'National Accreditation Board',
            CoveredSites: ['North Clinic', 'South Lab'],
        });
    });

    it('defaults CoveredSites to an empty array when omitted', () => {
        const projected = PublicVerificationRules.Project({
            Status: 'Active',
            Standing: 'Full',
            CredentialNumber: 'CERT-2026-00003',
            SubjectName: 'Beacon Clinic',
            ProgramName: 'Clinic Recognition',
            CertificateTitle: 'Certificate of Recognition',
            IssuedOn: '2026-01-01',
            ExpiresOn: '2029-01-01',
            VersionLabel: '2026',
            OrganizationName: 'National Accreditation Board',
        });

        expect(projected.CoveredSites).toEqual([]);
    });

    it.each(['Revoked', 'Suspended', 'Expired'] as const)(
        'marks %s credentials as Valid: false while preserving the status word',
        (status) => {
            const projected = PublicVerificationRules.Project({
                Status: status,
                Standing: 'Full',
                CredentialNumber: 'CERT-2026-00002',
                SubjectName: 'Beacon Clinic',
                ProgramName: 'Clinic Recognition',
                CertificateTitle: 'Certificate of Recognition',
                IssuedOn: '2026-01-01',
                ExpiresOn: '2029-01-01',
                VersionLabel: '2026',
                OrganizationName: 'National Accreditation Board',
            });

            expect(projected.Valid).toBe(false);
            expect(projected.Status).toBe(status);
            expect(projected.Standing).toBe('Full');
        },
    );

    it('validates 64-character hex verification tokens and formats the verification path', () => {
        const validHex = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
        expect(PublicVerificationRules.IsValidTokenFormat(validHex)).toBe(true);
        expect(PublicVerificationRules.IsValidTokenFormat(validHex.toUpperCase())).toBe(true);
        expect(PublicVerificationRules.IsValidTokenFormat('short')).toBe(false);
        expect(PublicVerificationRules.IsValidTokenFormat('g'.repeat(64))).toBe(false);
        expect(PublicVerificationRules.IsValidTokenFormat('')).toBe(false);

        expect(PublicVerificationRules.VerificationPath(validHex)).toBe(`/credentialing/verify/${validHex}`);
        expect(PUBLIC_VERIFICATION_NOT_FOUND_REASON).toBe('This verification link is not valid.');
    });
});
