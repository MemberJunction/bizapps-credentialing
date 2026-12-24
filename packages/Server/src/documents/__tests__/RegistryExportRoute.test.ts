import { UserInfo, type IMetadataProvider } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { beforeEach, describe, expect, it } from 'vitest';
import {
    REGISTRY_EXPORT_SCOPE,
    RegistryExportRoute,
    type RegistryExportDataReader,
    type RegistryExportQuery,
    type RegistryExportRow,
    type RegistryScopeAuthorizer,
} from '../RegistryExportRoute.js';
import { UUIDsEqual } from '@memberjunction/global';

function fakeUser(id: string, email: string): UserInfo {
    const user = new UserInfo(undefined);
    user.ID = id;
    user.Email = email;
    user.Name = email;
    return user;
}

class FakeRegistryReader implements RegistryExportDataReader {
    public LastCaller: UserInfo | null = null;
    public LastFilter: RegistryExportQuery | null = null;

    public constructor(
        private readonly membershipOrgsByUser: ReadonlyMap<string, ReadonlyArray<string>>,
        private readonly allRows: ReadonlyArray<RegistryExportRow>
    ) {}

    public async ReadExportRows(
        _provider: IMetadataProvider,
        caller: UserInfo,
        filter: RegistryExportQuery
    ): Promise<ReadonlyArray<RegistryExportRow>> {
        this.LastCaller = caller;
        this.LastFilter = filter;
        const allowedOrgs = new Set((this.membershipOrgsByUser.get(caller.ID) ?? []).map((id) => id.toLowerCase()));
        return this.allRows.filter((row) => {
            if (!allowedOrgs.has(row.AccreditingOrganizationID.toLowerCase())) {
                return false;
            }
            if (filter.ProgramID != null && !UUIDsEqual(row.ProgramID, filter.ProgramID)) {
                return false;
            }
            if (filter.Statuses != null && filter.Statuses.length > 0 && !filter.Statuses.includes(row.Status)) {
                return false;
            }
            return true;
        });
    }
}

describe('RegistryExportRoute', () => {
    const orgA = '11111111-1111-4111-8111-111111111111';
    const orgB = '22222222-2222-4222-8222-222222222222';
    const progA1 = '33333333-3333-4333-8333-333333333333';
    const progA2 = '44444444-4444-4444-8444-444444444444';
    const progB1 = '55555555-5555-4555-8555-555555555555';
    const staffAUser = fakeUser('aaaa1111-1111-4111-8111-111111111111', 'staff.a@example.test');
    const staffBUser = fakeUser('bbbb2222-2222-4222-8222-222222222222', 'staff.b@example.test');

    const sampleRows: ReadonlyArray<RegistryExportRow> = [
        {
            AccreditingOrganizationID: orgA,
            ProgramID: progA1,
            CredentialNumber: 'ACC-2026-00001',
            SubjectName: '=Evil, Clinic "North"',
            SubjectType: 'Organization',
            Program: 'Outpatient Accreditation',
            CertificateTitle: 'Certificate of Accreditation',
            Status: 'Active',
            Standing: 'Full',
            IssuedOn: '2026-01-10',
            ExpiresOn: '2029-01-10',
            VersionLabel: '2026',
            IssuingSource: 'External Issuer',
            ExternalIssuerName: 'National Health Board',
            ExternalReference: 'NHB-991',
            OrganizationName: 'Board A',
            VerificationURL: 'https://api.example.test/base/credentialing/verify/0123456789abcdef',
        },
        {
            AccreditingOrganizationID: orgA,
            ProgramID: progA2,
            CredentialNumber: 'CERT-2026-00002',
            SubjectName: 'Ada Lovelace',
            SubjectType: 'Person',
            Program: 'Safety Specialist',
            CertificateTitle: 'Safety Specialist Certificate',
            Status: 'Revoked',
            Standing: 'Full',
            IssuedOn: '2025-05-01',
            ExpiresOn: '2028-05-01',
            VersionLabel: '2025',
            IssuingSource: 'Application',
            ExternalIssuerName: null,
            ExternalReference: null,
            OrganizationName: 'Board A',
            VerificationURL: 'https://api.example.test/base/credentialing/verify/fedcba9876543210',
        },
        {
            AccreditingOrganizationID: orgB,
            ProgramID: progB1,
            CredentialNumber: 'B-2026-00009',
            SubjectName: 'Foreign Subject',
            SubjectType: 'Person',
            Program: 'Foreign Program',
            CertificateTitle: 'Foreign Certificate',
            Status: 'Active',
            Standing: 'Full',
            IssuedOn: '2026-02-01',
            ExpiresOn: '2029-02-01',
            VersionLabel: '2026',
            IssuingSource: 'External Issuer',
            ExternalIssuerName: 'Foreign Body',
            ExternalReference: 'FB-77',
            OrganizationName: 'Board B',
            VerificationURL: 'https://api.example.test/base/credentialing/verify/aaaaaaaaaaaaaaaa',
        },
    ];

    let reader: FakeRegistryReader;
    let allowedKeys: Set<string>;
    let auditCalls: Array<{ ApiKeyId: string | undefined; Scope: string; CallerID: string }>;
    let authorizer: RegistryScopeAuthorizer;
    let route: RegistryExportRoute;

    beforeEach(() => {
        reader = new FakeRegistryReader(
            new Map([
                [staffAUser.ID, [orgA]],
                [staffBUser.ID, [orgB]],
            ]),
            sampleRows
        );
        allowedKeys = new Set(['key-org-a', 'key-org-b']);
        auditCalls = [];
        authorizer = async (apiKeyId, scope, caller) => {
            auditCalls.push({ ApiKeyId: apiKeyId, Scope: scope, CallerID: caller.ID });
            const allowed = apiKeyId != null && allowedKeys.has(apiKeyId) && scope === REGISTRY_EXPORT_SCOPE;
            return { Allowed: allowed, Reason: allowed ? undefined : `Missing required scope '${scope}'` };
        };
        route = new RegistryExportRoute(reader, authorizer);
    });

    it('rejects unauthenticated requests with 401 before touching data', async () => {
        const res = await route.Handle({
            Caller: null,
            ApiKeyId: undefined,
            Query: {},
            Provider: new EntitiesOnlyProvider([]),
            Endpoint: '/credentialing/registry/export',
            Method: 'GET',
        });
        expect(res.StatusCode).toBe(401);
        expect(reader.LastCaller).toBeNull();
    });

    it('rejects JWT-authenticated requests lacking an MJ API key with 403', async () => {
        const res = await route.Handle({
            Caller: staffAUser,
            ApiKeyId: undefined,
            Query: {},
            Provider: new EntitiesOnlyProvider([]),
            Endpoint: '/credentialing/registry/export',
            Method: 'GET',
        });
        expect(res.StatusCode).toBe(403);
        expect(reader.LastCaller).toBeNull();
    });

    it('rejects an API key without the registry:export scope with 403 and checks the scope authorizer', async () => {
        const res = await route.Handle({
            Caller: staffAUser,
            ApiKeyId: 'key-no-scope',
            Query: {},
            Provider: new EntitiesOnlyProvider([]),
            Endpoint: '/credentialing/registry/export',
            Method: 'GET',
        });
        expect(res.StatusCode).toBe(403);
        expect(auditCalls).toEqual([{ ApiKeyId: 'key-no-scope', Scope: 'registry:export', CallerID: staffAUser.ID }]);
        expect(reader.LastCaller).toBeNull();
    });

    it('exports CSV scoped strictly to the caller organization, filtered by program and status, with CSV safety headers and formula escaping', async () => {
        const resOrgA = await route.Handle({
            Caller: staffAUser,
            ApiKeyId: 'key-org-a',
            Query: { programId: progA1, status: 'Active' },
            Provider: new EntitiesOnlyProvider([]),
            Endpoint: '/credentialing/registry/export',
            Method: 'GET',
        });
        expect(resOrgA.StatusCode).toBe(200);
        expect(resOrgA.Headers['Content-Type']).toContain('text/csv');
        expect(resOrgA.Headers['Cache-Control']).toBe('private, no-store');
        expect(resOrgA.Headers['X-Content-Type-Options']).toBe('nosniff');
        expect(resOrgA.Body).toContain('ACC-2026-00001');
        expect(resOrgA.Body).toContain('National Health Board');
        expect(resOrgA.Body).toContain('NHB-991');
        expect(resOrgA.Body).toContain(`"'=Evil, Clinic ""North"""`);
        expect(resOrgA.Body).not.toContain('CERT-2026-00002');
        expect(resOrgA.Body).not.toContain('B-2026-00009');
        expect(resOrgA.Body).not.toContain('Foreign Subject');

        // Foreign organization's key querying Org A's program sees zero rows (header only).
        const resOrgBOnProgA = await route.Handle({
            Caller: staffBUser,
            ApiKeyId: 'key-org-b',
            Query: { programId: progA1 },
            Provider: new EntitiesOnlyProvider([]),
            Endpoint: '/credentialing/registry/export',
            Method: 'GET',
        });
        expect(resOrgBOnProgA.StatusCode).toBe(200);
        expect(resOrgBOnProgA.Body).not.toContain('ACC-2026-00001');
        expect(resOrgBOnProgA.Body.trim().split('\n')).toHaveLength(1);
    });

    it('rejects malformed programId UUID or unknown status with 400', async () => {
        const badProg = await route.Handle({
            Caller: staffAUser,
            ApiKeyId: 'key-org-a',
            Query: { programId: 'not-a-uuid' },
            Provider: new EntitiesOnlyProvider([]),
            Endpoint: '/credentialing/registry/export',
            Method: 'GET',
        });
        expect(badProg.StatusCode).toBe(400);

        const badStatus = await route.Handle({
            Caller: staffAUser,
            ApiKeyId: 'key-org-a',
            Query: { status: 'Invented' },
            Provider: new EntitiesOnlyProvider([]),
            Endpoint: '/credentialing/registry/export',
            Method: 'GET',
        });
        expect(badStatus.StatusCode).toBe(400);
    });
});
