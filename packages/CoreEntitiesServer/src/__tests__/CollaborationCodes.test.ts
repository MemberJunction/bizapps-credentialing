import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { CREDENTIALING_SPACE_TYPES } from '@mj-biz-apps/credentialing-core';
import { MakeUser } from './support/TestDoubles.js';

const APPLICATION_TYPE_ID = '71000000-0000-0000-0000-000000000001';
const OWNER_ID = '0A000000-0000-0000-0000-000000000001';
const VIEWER_ID = '0D000000-0000-0000-0000-000000000001';

const reads = vi.hoisted(() => ({ entities: [] as string[] }));

vi.mock('@memberjunction/core', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@memberjunction/core')>()),
    RunView: {
        FromMetadataProvider: () => ({
            async RunView(p: { EntityName: string }) {
                reads.entities.push(p.EntityName);
                if (p.EntityName === 'MJ_BizApps_Collaboration: Space Types') {
                    return { Success: true, Results: [{ ID: APPLICATION_TYPE_ID, Code: 'credential-application' }] };
                }
                return {
                    Success: true,
                    Results: [
                        { ID: OWNER_ID, Code: 'owner' },
                        { ID: VIEWER_ID, Code: 'viewer' },
                    ],
                };
            },
        }),
    },
}));

const { CollaborationCodes } = await import('../collaboration/CollaborationCodes.js');

/** A fresh provider: the codes are cached per provider object; its views come from the RunView mock above. */
function newProvider(): EntitiesOnlyProvider {
    return new EntitiesOnlyProvider([]);
}

const system = MakeUser('5E000000-0000-0000-0000-000000000001');

describe('CollaborationCodes', () => {
    beforeEach(() => {
        reads.entities.length = 0;
    });

    it('resolves space types and seat roles both ways, reading each table once per provider', async () => {
        const provider = newProvider();
        expect(await CollaborationCodes.SpaceTypeID(CREDENTIALING_SPACE_TYPES.Application, provider, system)).toBe(APPLICATION_TYPE_ID);
        expect((await CollaborationCodes.SpaceTypes(provider, system)).CodeByID.Get(APPLICATION_TYPE_ID.toLowerCase())).toBe('credential-application');
        expect(await CollaborationCodes.RoleTypeID('owner', provider, system)).toBe(OWNER_ID);
        expect(await CollaborationCodes.RoleCode(VIEWER_ID, provider, system)).toBe('viewer');
        expect(reads.entities).toEqual(['MJ_BizApps_Collaboration: Space Types', 'MJ_BizApps_Collaboration: Space Role Types']);
    });

    it('throws for a code or ID Collaboration does not hold', async () => {
        const provider = newProvider();
        await expect(CollaborationCodes.RoleTypeID('client-member', provider, system)).rejects.toThrow('"client-member" is not set up');
        await expect(CollaborationCodes.RoleCode('0F000000-0000-0000-0000-000000000001', provider, system)).rejects.toThrow('was not found');
    });
});
