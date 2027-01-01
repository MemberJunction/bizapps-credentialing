import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CREDENTIALING_APPLICANT_ROLE, CREDENTIALING_REVIEWER_ROLE } from '@mj-biz-apps/credentialing-core';

const SYSTEM = vi.hoisted(() => ({ ID: '5E000000-0000-0000-0000-000000000001', Email: 'system@example.test' }));
const userRoles = vi.hoisted(() => ({ names: [] as string[] }));

vi.mock('@memberjunction/core', () => {
    const runView = {
        async RunView(p: { EntityName: string }) {
            if (p.EntityName === 'MJ: User Roles') {
                return { Success: true, Results: userRoles.names.map((Role) => ({ Role })) };
            }
            return { Success: false, Results: [], ErrorMessage: `unexpected entity ${p.EntityName}` };
        },
    };
    return {
        BaseEntity: class {},
        BaseRemotableOperation: class {},
        EntityInfo: class {},
        UserInfo: class {
            public constructor(_provider: object | null, init: { ID: string; Email: string }) {
                Object.assign(this, init);
            }
        },
        ProviderBase: class {},
        DatabaseProviderBase: class {},
        RemoteOperationError: class extends Error {
            public constructor(
                public readonly Code: string,
                message: string,
            ) {
                super(message);
            }
        },
        LogError: vi.fn(),
        RunView: { FromMetadataProvider: () => runView },
    };
});
vi.mock('@memberjunction/generic-database-provider', () => ({ UserCache: { Instance: { RefreshNow: async () => undefined } } }));
vi.mock('@memberjunction/sqlserver-dataprovider', () => ({ SQLServerDataProvider: class {} }));
vi.mock('../guards/PersonUserLink.js', () => ({ PersonUserLink: { PersonIDForUser: async () => null } }));
vi.mock('../services/CredentialingServices.js', () => ({ CredentialingServices: {} }));

const { UserInfo } = await import('@memberjunction/core');
const { SQLServerDataProvider } = await import('@memberjunction/sqlserver-dataprovider');
const { InvitationSupport, INTERNAL_ACCOUNT_REASON } = await import('../operations/InvitationSupport.js');
const { SPACE_PARTICIPANT_ROLE } = await import('../collaboration/CollaborationCodes.js');

const PROVIDER = new SQLServerDataProvider();
const SYSTEM_USER = new UserInfo(null, SYSTEM);
const USER = { ID: 'C1000000-0000-0000-0000-000000000001', Email: 'contact@example.test', Type: 'User' };

beforeEach(() => {
    userRoles.names = [];
});

describe('InvitationSupport external accounts', () => {
    it('a contact holding Space Participant is still an external account', async () => {
        expect(SPACE_PARTICIPANT_ROLE).toBe('Space Participant');
        userRoles.names = [CREDENTIALING_APPLICANT_ROLE, 'Magic Link Baseline', 'Space Participant'];

        // The re-issue path asks AssertExternalAccount; the re-invite path asks IsInternalAccount through it.
        await expect(InvitationSupport.IsInternalAccount(USER, PROVIDER, SYSTEM_USER)).resolves.toBe(false);
        await expect(InvitationSupport.AssertExternalAccount(USER, PROVIDER, SYSTEM_USER)).resolves.toBeUndefined();
    });

    it('a reviewer who also holds Space Participant is external, and any other role makes the account internal', async () => {
        userRoles.names = [CREDENTIALING_REVIEWER_ROLE, 'space participant'];
        await expect(InvitationSupport.IsInternalAccount(USER, PROVIDER, SYSTEM_USER)).resolves.toBe(false);

        userRoles.names = ['Space Participant', 'Credentialing Staff'];
        await expect(InvitationSupport.IsInternalAccount(USER, PROVIDER, SYSTEM_USER)).resolves.toBe(true);
        await expect(InvitationSupport.AssertExternalAccount(USER, PROVIDER, SYSTEM_USER)).rejects.toThrow(INTERNAL_ACCOUNT_REASON);
    });
});
