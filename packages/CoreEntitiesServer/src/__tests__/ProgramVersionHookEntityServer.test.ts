import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EntityInfo, type IMetadataProvider } from '@memberjunction/core';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';

const HOOK_ID = 'D0000000-0000-0000-0000-000000000001';
const VERSION_ID = 'F0000000-0000-0000-0000-000000000001';
const LOADED_AT = '2026-12-08T10:00:00.000Z';

/** The user the fake entities run as; the mocked platform reads only these fields. */
interface FakeUser {
    ID: string;
    Email: string;
}

const CALLER: FakeUser = { ID: 'user-staff', Email: 'staff@example.test' };
const SYSTEM: FakeUser = { ID: 'user-system', Email: 'system@example.test' };

const state = {
    superSaveCount: 0,
    superDeleteCount: 0,
    versionLocks: 0,
    editRefusal: null as string | null,
};

/** The provider base classes the `@memberjunction/core` mock exports; the SQL Server provider mock extends them. */
const fakeProviders = vi.hoisted(() => {
    class DatabaseProviderBase {
        TransactionDepth = 0;
    }
    class ProviderBase extends DatabaseProviderBase {}
    return { DatabaseProviderBase, ProviderBase };
});

vi.mock('@memberjunction/global', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/global')>();
    return {
        ...actual,
        RegisterClass: () => () => {},
    };
});

vi.mock('@memberjunction/core', () => {
    class ValidationResult {
        Success = true;
        Errors: Array<{ Message: string }> = [];
    }
    class ValidationErrorInfo {
        constructor(public Source: string, public Message: string, public Value: unknown) {}
    }
    class BaseEntityResult {
        Errors: Array<{ Message: string }> = [];
        constructor(public Success: boolean, public Message: string, public Type: string) {}
        get CompleteMessage(): string {
            return this.Message;
        }
    }
    class BaseRemotableOperation {}
    class RemoteOperationError extends Error {
        constructor(public ResultCode: string, message: string) {
            super(message);
        }
    }
    const runView = {
        /** The only read these tests reach is the saved row's stale check: the row is there and unchanged. */
        async RunView() {
            return { Success: true, Results: [{ ID: HOOK_ID, __mj_UpdatedAt: LOADED_AT }] };
        },
        async RunViews() {
            return [];
        },
    };
    return {
        BaseEntity: class {},
        EntityInfo: class {},
        BaseEntityResult,
        BaseRemotableOperation,
        RemoteOperationError,
        DatabaseProviderBase: fakeProviders.DatabaseProviderBase,
        ProviderBase: fakeProviders.ProviderBase,
        LogError: vi.fn(),
        RunInEntityTransaction: async <T>(_provider: object, work: () => Promise<T>): Promise<T> => work(),
        RunView: { FromMetadataProvider: () => runView },
        ValidationResult,
        ValidationErrorInfo,
    };
});

vi.mock('@memberjunction/sqlserver-dataprovider', async () => {
    class SQLServerDataProvider extends fakeProviders.ProviderBase {}
    return { SQLServerDataProvider };
});

vi.mock('@memberjunction/generic-database-provider', () => ({
    UserCache: { Instance: { GetSystemUser: () => SYSTEM } },
}));

/** The version's lock and edit rule are VersionTree's own, tested with it; here they only count and answer. */
vi.mock('../guards/VersionTree.js', () => ({
    VersionTree: {
        LockVersion: async (): Promise<void> => {
            state.versionLocks += 1;
        },
        EditRefusal: async (): Promise<string | null> => state.editRefusal,
    },
}));

vi.mock('@mj-biz-apps/credentialing-entities', async () => {
    const sqlServer = await import('@memberjunction/sqlserver-dataprovider');
    const provider = new sqlServer.SQLServerDataProvider();
    class ProgramVersionHookBase {
        ID = HOOK_ID;
        ProgramVersionID = VERSION_ID;
        Name = '  Notify the registrar ';
        IsSaved = false;
        ActiveUser = CALLER;
        ProviderToUse = provider;
        __mj_UpdatedAt: Date | null = new Date(LOADED_AT);
        LatestResult: { CompleteMessage: string } | null = null;
        EntityInfo = { Name: CredentialingEntity.ProgramVersionHook };

        /** Test control: the hook reads as a saved row. */
        SeedLoaded(): void {
            this.IsSaved = true;
        }

        GetFieldByName(name: string) {
            return { Name: name, Dirty: false, OldValue: null };
        }

        RegisterResultHistoryEntry(result: { CompleteMessage: string }) {
            this.LatestResult = result;
        }

        async Save(): Promise<boolean> {
            state.superSaveCount += 1;
            return true;
        }

        async Delete(): Promise<boolean> {
            state.superDeleteCount += 1;
            return true;
        }
    }
    return { mjBizAppsCredentialingProgramVersionHookEntity: ProgramVersionHookBase };
});

import { SQLServerDataProvider } from '@memberjunction/sqlserver-dataprovider';
import { OPERATION_ONLY_REASON } from '@mj-biz-apps/credentialing-core';
import { ProgramVersionHookEntityServer } from '../ProgramVersionHookEntityServer.js';
import { OperationWrite } from '../guards/OperationWrite.js';

/** The entity servers' constructors take the entity's metadata; the fake entity classes above ignore it. */
const ENTITY_INFO = new EntityInfo();

/** What the fake entity class in the `@mj-biz-apps/credentialing-entities` mock above adds for these tests. */
interface FakeEntityControls {
    SeedLoaded(): void;
}

function isFakeEntity(entity: object): entity is FakeEntityControls {
    // A fake holds IsSaved as a plain writable field; a real BaseEntity has only its read-only getter.
    return Object.getOwnPropertyDescriptor(entity, 'IsSaved')?.writable === true && 'SeedLoaded' in entity && typeof entity.SeedLoaded === 'function';
}

/** The fake's test controls on an entity server built over the mocked entity class; throws for any other object. */
function fake(entity: object): FakeEntityControls {
    if (!isFakeEntity(entity)) {
        throw new Error('Expected an entity built over the fake entity class of this test.');
    }
    return entity;
}

function testProvider(): IMetadataProvider {
    return new SQLServerDataProvider();
}

describe('ProgramVersionHookEntityServer', () => {
    beforeEach(() => {
        state.superSaveCount = 0;
        state.superDeleteCount = 0;
        state.versionLocks = 0;
        state.editRefusal = null;
    });

    it('refuses a save outside an operation, for a new hook and for a saved one, before any lock is taken', async () => {
        const hook = new ProgramVersionHookEntityServer(ENTITY_INFO);
        expect(await hook.Save()).toBe(false);
        expect(hook.LatestResult?.CompleteMessage).toBe(OPERATION_ONLY_REASON);

        const saved = new ProgramVersionHookEntityServer(ENTITY_INFO);
        fake(saved).SeedLoaded();
        expect(await saved.Save()).toBe(false);
        expect(saved.LatestResult?.CompleteMessage).toBe(OPERATION_ONLY_REASON);

        expect(state.superSaveCount).toBe(0);
        expect(state.versionLocks).toBe(0);
    });

    it('refuses a delete outside an operation', async () => {
        const hook = new ProgramVersionHookEntityServer(ENTITY_INFO);
        fake(hook).SeedLoaded();
        expect(await hook.Delete()).toBe(false);
        expect(hook.LatestResult?.CompleteMessage).toBe(OPERATION_ONLY_REASON);
        expect(state.superDeleteCount).toBe(0);
        expect(state.versionLocks).toBe(0);
    });

    it('saves inside an operation write, under the version lock, with the name trimmed', async () => {
        const hook = new ProgramVersionHookEntityServer(ENTITY_INFO);
        await OperationWrite.Run(testProvider(), (scope) => scope.Save(hook));
        expect(state.superSaveCount).toBe(1);
        expect(state.versionLocks).toBe(1);
        expect(hook.Name).toBe('Notify the registrar');
    });

    it('deletes inside an operation write, and still refuses on a version that cannot be edited', async () => {
        const hook = new ProgramVersionHookEntityServer(ENTITY_INFO);
        fake(hook).SeedLoaded();
        await OperationWrite.Run(testProvider(), (scope) => scope.Delete(hook));
        expect(state.superDeleteCount).toBe(1);

        state.editRefusal = 'Only a Draft version can be changed.';
        const locked = new ProgramVersionHookEntityServer(ENTITY_INFO);
        fake(locked).SeedLoaded();
        await expect(OperationWrite.Run(testProvider(), (scope) => scope.Delete(locked))).rejects.toThrow('Only a Draft version can be changed.');
        expect(state.superDeleteCount).toBe(1);
    });

    it('is not admitted by another entity\'s operation write', async () => {
        const admitted = new ProgramVersionHookEntityServer(ENTITY_INFO);
        const other = new ProgramVersionHookEntityServer(ENTITY_INFO);
        await OperationWrite.Run(testProvider(), async (scope) => {
            await scope.Save(admitted);
            expect(await other.Save()).toBe(false);
        });
        expect(other.LatestResult?.CompleteMessage).toBe(OPERATION_ONLY_REASON);
        expect(state.superSaveCount).toBe(1);
    });
});
