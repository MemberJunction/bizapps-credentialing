import { UserInfo, type IMetadataProvider } from '@memberjunction/core';
import {
    PUBLIC_VERIFICATION_KEYS,
    PUBLIC_VERIFICATION_NOT_FOUND_REASON,
    ReviewerLabels,
    type PublicVerification,
} from '@mj-biz-apps/credentialing-core';
import { CredentialingServices, type IsolatedProviderFactory } from '@mj-biz-apps/credentialing-core-entities-server';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { TextTemplates } from '../../documents/TextTemplates.js';
import { VerificationRoute, type VerificationDataReader } from '../VerificationRoute.js';

const VALID_TOKEN = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const UNKNOWN_TOKEN = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

class CountingFactory implements IsolatedProviderFactory {
    public Created = 0;

    public async Create(): Promise<IMetadataProvider> {
        this.Created++;
        return new EntitiesOnlyProvider([]);
    }

    public async Release(): Promise<void> {}
}

class FakeReader implements VerificationDataReader {
    public constructor(private readonly records: ReadonlyMap<string, PublicVerification>) {}

    public async ReadByToken(_provider: IMetadataProvider, token: string): Promise<PublicVerification | null> {
        return this.records.get(token.toLowerCase()) ?? null;
    }
}

describe('VerificationRoute', () => {
    let factory: CountingFactory;

    beforeEach(() => {
        factory = new CountingFactory();
        CredentialingServices.Register({
            Providers: factory,
            Templates: new TextTemplates(),
        });
    });

    it('shows exactly the whitelisted fields in both HTML and JSON without leaking answer text or identities', async () => {
        const record: PublicVerification = {
            Valid: true,
            CredentialNumber: 'ACC-2026-00007',
            SubjectName: 'Harbor & Co. Clinic',
            Program: 'Outpatient Accreditation',
            CertificateTitle: 'Certificate of Accreditation',
            Status: 'Active',
            Standing: 'Conditional',
            IssuedOn: '2026-12-15',
            ExpiresOn: '2029-12-15',
            VersionLabel: '2026',
            OrganizationName: 'Board of Standards & Practice',
            CoveredSites: ['North & Main Clinic', 'South Lab'],
        };
        const route = new VerificationRoute(new FakeReader(new Map([[VALID_TOKEN, record]])));

        const htmlReply = await route.Verify(VALID_TOKEN, { WantsJson: false });
        expect(htmlReply.Status).toBe(200);
        expect(htmlReply.Headers['Content-Type']).toContain('text/html');
        expect(htmlReply.Headers['Cache-Control']).toBe('no-store');
        expect(htmlReply.Headers['X-Content-Type-Options']).toBe('nosniff');
        expect(htmlReply.Body).toContain('Board of Standards &amp; Practice');
        expect(htmlReply.Body).toContain('Harbor &amp; Co. Clinic');
        expect(htmlReply.Body).toContain('ACC-2026-00007');
        expect(htmlReply.Body).toContain('Outpatient Accreditation');
        expect(htmlReply.Body).toContain('Certificate of Accreditation');
        expect(htmlReply.Body).toContain('Active');
        expect(htmlReply.Body).toContain('Conditional');
        expect(htmlReply.Body).toContain('2026-12-15');
        expect(htmlReply.Body).toContain('2029-12-15');
        expect(htmlReply.Body).toContain('2026');
        expect(htmlReply.Body).toContain('Covered Sites');
        expect(htmlReply.Body).toContain('North &amp; Main Clinic');
        expect(htmlReply.Body).toContain('South Lab');

        const forbidden = [
            'Alice Reviewer',
            'Bob Committee',
            'Carol Staff',
            'David Signatory',
            'Confidential applicant answer text',
        ];
        expect(ReviewerLabels.Scan(htmlReply.Body, forbidden)).toEqual([]);

        const jsonReply = await route.Verify(VALID_TOKEN, { WantsJson: true });
        expect(jsonReply.Status).toBe(200);
        expect(jsonReply.Headers['Content-Type']).toContain('application/json');
        const parsed = JSON.parse(jsonReply.Body) as Record<string, unknown>;
        expect(Object.keys(parsed).sort()).toEqual([...PUBLIC_VERIFICATION_KEYS].sort());
        expect(parsed).toEqual(record);
        expect(ReviewerLabels.Scan(parsed, forbidden)).toEqual([]);
    });

    it('shows a revoked credential as Revoked (never not found) and marks Valid false', async () => {
        const revoked: PublicVerification = {
            Valid: false,
            CredentialNumber: 'ACC-2026-00008',
            SubjectName: 'Cedar Hospital',
            Program: 'Hospital Accreditation',
            CertificateTitle: 'Certificate of Accreditation',
            Status: 'Revoked',
            Standing: 'Probation',
            IssuedOn: '2026-01-10',
            ExpiresOn: '2029-01-10',
            VersionLabel: '2026',
            OrganizationName: 'National Board',
            CoveredSites: [],
        };
        const route = new VerificationRoute(new FakeReader(new Map([[VALID_TOKEN, revoked]])));

        const htmlReply = await route.Verify(VALID_TOKEN, { WantsJson: false });
        expect(htmlReply.Status).toBe(200);
        expect(htmlReply.Body).toContain('Revoked');
        expect(htmlReply.Body).not.toContain('Covered Sites');
        expect(htmlReply.Body).not.toContain(PUBLIC_VERIFICATION_NOT_FOUND_REASON);

        const jsonReply = await route.Verify(VALID_TOKEN, { WantsJson: true });
        expect(jsonReply.Status).toBe(200);
        expect(JSON.parse(jsonReply.Body)).toEqual(revoked);
    });

    it('answers an unknown or malformed token with 404 and the exact sentence', async () => {
        const route = new VerificationRoute(new FakeReader(new Map()));

        const malformed = await route.Verify('not-a-valid-token', { WantsJson: true });
        expect(malformed.Status).toBe(404);
        expect(JSON.parse(malformed.Body)).toEqual({ Message: PUBLIC_VERIFICATION_NOT_FOUND_REASON });
        expect(factory.Created).toBe(0);

        const unknownJson = await route.Verify(UNKNOWN_TOKEN, { WantsJson: true });
        expect(unknownJson.Status).toBe(404);
        expect(JSON.parse(unknownJson.Body)).toEqual({ Message: PUBLIC_VERIFICATION_NOT_FOUND_REASON });
        expect(factory.Created).toBe(1);

        const unknownHtml = await route.Verify(UNKNOWN_TOKEN, { WantsJson: false });
        expect(unknownHtml.Status).toBe(404);
        expect(unknownHtml.Headers['Content-Type']).toContain('text/html');
        expect(unknownHtml.Body).toContain(PUBLIC_VERIFICATION_NOT_FOUND_REASON);
    });
});
