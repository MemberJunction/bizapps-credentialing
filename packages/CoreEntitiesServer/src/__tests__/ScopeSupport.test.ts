import { describe, expect, it, vi } from 'vitest';
import type { RunViewParams, UserInfo } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { MakeEntityInfo, MakeUser, ViewRows } from './support/TestDoubles.js';

const SYSTEM = MakeUser('system-user', 'system@example.test');

vi.mock('@memberjunction/generic-database-provider', () => ({
    UserCache: { Instance: { GetSystemUser: () => SYSTEM } },
}));

const { LoadScopeCandidates, NOT_SITE_OF_APPLICANT_REASON } = await import('../decisions/ScopeSupport.js');

function makeProvider(options: {
    commonOrgEntityID?: string | null;
    rows?: Array<{ ID: string; Name: string }>;
    success?: boolean;
}): { provider: EntitiesOnlyProvider; captured: { filter?: string; entityName?: string; user?: UserInfo } } {
    const captured: { filter?: string; entityName?: string; user?: UserInfo } = {};
    const entities =
        options.commonOrgEntityID === null
            ? []
            : [MakeEntityInfo('MJ_BizApps_Common: Organizations', { ID: options.commonOrgEntityID ?? 'ORG-ENTITY-ID' })];
    const provider = new EntitiesOnlyProvider(entities);
    vi.spyOn(provider, 'RunView').mockImplementation(async (params: RunViewParams, user?: UserInfo) => {
        captured.entityName = params.EntityName;
        captured.filter = typeof params.ExtraFilter === 'string' ? params.ExtraFilter : undefined;
        captured.user = user;
        const result = ViewRows(options.rows ?? []);
        return options.success === false ? { ...result, Success: false, ErrorMessage: 'db error' } : result;
    });
    return { provider, captured };
}

describe('ScopeSupport.LoadScopeCandidates', () => {
    it('returns empty list for Person subjects without querying Common organizations', async () => {
        const { provider, captured } = makeProvider({ rows: [{ ID: '1', Name: 'Should not read' }] });
        const sites = await LoadScopeCandidates(
            {
                SubjectType: 'Person',
                PartyEntityID: 'ORG-ENTITY-ID',
                PartyRecordID: '11111111-1111-1111-1111-111111111111',
            },
            provider,
        );
        expect(sites).toEqual([]);
        expect(captured.entityName).toBeUndefined();
    });

    it('returns empty list when the subject has no linked Common organization', async () => {
        const { provider } = makeProvider({ rows: [{ ID: '1', Name: 'Should not read' }] });
        expect(
            await LoadScopeCandidates(
                { SubjectType: 'Organization', PartyEntityID: null, PartyRecordID: null },
                provider,
            ),
        ).toEqual([]);
        expect(
            await LoadScopeCandidates(
                {
                    SubjectType: 'Organization',
                    PartyEntityID: 'OTHER-ENTITY-ID',
                    PartyRecordID: '11111111-1111-1111-1111-111111111111',
                },
                provider,
            ),
        ).toEqual([]);
    });

    it('queries active child organizations as SystemUser and maps OrganizationID and Name', async () => {
        const parentID = '11111111-1111-1111-1111-111111111111';
        const { provider, captured } = makeProvider({
            rows: [
                { ID: '22222222-2222-2222-2222-222222222222', Name: '  North Clinic  ' },
                { ID: '33333333-3333-3333-3333-333333333333', Name: 'South Lab' },
            ],
        });
        const sites = await LoadScopeCandidates(
            {
                SubjectType: 'Organization',
                PartyEntityID: 'org-entity-id',
                PartyRecordID: parentID,
            },
            provider,
        );
        expect(captured.entityName).toBe('MJ_BizApps_Common: Organizations');
        expect(captured.filter).toContain(`ParentID = '${parentID}'`);
        expect(captured.filter).toContain(`Status = 'Active'`);
        expect(captured.user).toBe(SYSTEM);
        expect(sites).toEqual([
            { OrganizationID: '22222222-2222-2222-2222-222222222222', Name: 'North Clinic' },
            { OrganizationID: '33333333-3333-3333-3333-333333333333', Name: 'South Lab' },
        ]);
        expect(NOT_SITE_OF_APPLICANT_REASON).toBe('This organization is not a site of the applicant.');
        expect(CredentialingEntity.DecisionScope).toBe('MJ_BizApps_Credentialing: Decision Scopes');
    });
});
