import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EntityInfo, type IMetadataProvider } from '@memberjunction/core';
import { CredentialingEntity, PublicVerificationRules } from '@mj-biz-apps/credentialing-core';

const SUBJECT_ID = 'A0000000-0000-0000-0000-000000000001';
const PROGRAM_ID = 'B0000000-0000-0000-0000-000000000001';
const CREDENTIAL_ID = 'C0000000-0000-0000-0000-000000000001';
/** The user the fake entities run as; the mocked platform reads only these fields. */
interface FakeUser {
    ID: string;
    Email: string;
}

const CALLER: FakeUser = { ID: 'user-staff', Email: 'staff@example.test' };
const SYSTEM: FakeUser = { ID: 'user-system', Email: 'system@example.test' };

interface SuperSaveSnapshot {
    VerificationToken: string | null;
    TokenDirty: boolean;
}

const superSaves: SuperSaveSnapshot[] = [];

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
        async RunView(p: { EntityName: string }) {
            if (p.EntityName === CredentialingEntity.Application) {
                return { Success: true, Results: [{ SubjectID: SUBJECT_ID }] };
            }
            return { Success: true, Results: [] };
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

vi.mock('@mj-biz-apps/credentialing-entities', async () => {
    const sqlServer = await import('@memberjunction/sqlserver-dataprovider');
    const provider = new sqlServer.SQLServerDataProvider();
    class CredentialBase {
        ID = CREDENTIAL_ID;
        SubjectID = SUBJECT_ID;
        ProgramID = PROGRAM_ID;
        IssuingApplicationID: string | null = null;
        CredentialNumber = 'IMP-2026-00001';
        SequenceNumber = 1;
        VersionLabel = '2026';
        Status: 'Active' | 'Expired' | 'Revoked' | 'Suspended' = 'Active';
        IssuingSource: 'Application' | 'Import' = 'Import';
        IsSaved = false;
        ActiveUser = CALLER;
        ProviderToUse = provider;
        LatestResult: { CompleteMessage: string } | null = null;
        EntityInfo = { Name: CredentialingEntity.Credential };
        private verificationToken: string | null = null;
        private readonly fields = new Map<string, { Name: string; Dirty: boolean; OldValue: unknown }>();

        get VerificationToken(): string | null {
            return this.verificationToken;
        }
        set VerificationToken(value: string | null) {
            const old = this.fields.get('VerificationToken')?.OldValue ?? null;
            this.verificationToken = value;
            this.fields.set('VerificationToken', { Name: 'VerificationToken', Dirty: value !== old, OldValue: old });
        }

        SeedLoadedToken(value: string | null): void {
            this.verificationToken = value;
            this.fields.set('VerificationToken', { Name: 'VerificationToken', Dirty: false, OldValue: value });
        }

        MarkDirty(name: string, oldValue: unknown): void {
            this.fields.set(name, { Name: name, Dirty: true, OldValue: oldValue });
        }

        GetFieldByName(name: string) {
            return this.fields.get(name) ?? { Name: name, Dirty: false, OldValue: null };
        }

        RegisterResultHistoryEntry(result: { CompleteMessage: string }) {
            this.LatestResult = result;
        }

        async Save(): Promise<boolean> {
            superSaves.push({
                VerificationToken: this.verificationToken,
                TokenDirty: this.GetFieldByName('VerificationToken').Dirty,
            });
            return true;
        }

        async Delete(): Promise<boolean> {
            return true;
        }
    }
    return { mjBizAppsCredentialingCredentialEntity: CredentialBase };
});

import { SQLServerDataProvider } from '@memberjunction/sqlserver-dataprovider';
import { CredentialEntityServer } from '../CredentialEntityServer.js';
import { OPERATION_ONLY_REASON } from '@mj-biz-apps/credentialing-core';
import { OperationWrite } from '../guards/OperationWrite.js';

/** The entity servers' constructors take the entity's metadata; the fake entity classes above ignore it. */
const ENTITY_INFO = new EntityInfo();

/** What the fake entity classes in the `@mj-biz-apps/credentialing-entities` mock above add for these tests. */
interface FakeEntityControls {
    IsSaved: boolean;
    ActiveUser: FakeUser;
    SeedLoadedToken(value: string | null): void;
}

function isFakeEntity(entity: object): entity is FakeEntityControls {
    // A fake holds IsSaved as a plain writable field; a real BaseEntity has only its read-only getter.
    return Object.getOwnPropertyDescriptor(entity, 'IsSaved')?.writable === true && 'SeedLoadedToken' in entity && typeof entity.SeedLoadedToken === 'function';
}

/** The fake's test controls on an entity server built over the mocked entity classes; throws for any other object. */
function fake(entity: object): FakeEntityControls {
    if (!isFakeEntity(entity)) {
        throw new Error('Expected an entity built over the fake entity classes of this test.');
    }
    return entity;
}

function testProvider(): IMetadataProvider {
    return new SQLServerDataProvider();
}

describe('CredentialEntityServer VerificationToken minting', () => {
    beforeEach(() => {
        superSaves.length = 0;
    });

    it('mints a 64-char hex VerificationToken when a new credential is saved with VerificationToken null (e.g., imported or external)', async () => {
        const entity = new CredentialEntityServer(ENTITY_INFO);
        fake(entity).IsSaved = false;
        entity.VerificationToken = null;

        await OperationWrite.Run(testProvider(), async (scope) => {
            await scope.Save(entity);
        });

        expect(superSaves).toHaveLength(1);
        expect(superSaves[0].TokenDirty).toBe(true);
        expect(PublicVerificationRules.IsValidTokenFormat(superSaves[0].VerificationToken)).toBe(true);
        expect(PublicVerificationRules.IsValidTokenFormat(entity.VerificationToken)).toBe(true);
    });

    it('preserves an explicit VerificationToken already set on a new credential (signing mint)', async () => {
        const explicitToken = 'a'.repeat(64);
        const entity = new CredentialEntityServer(ENTITY_INFO);
        fake(entity).IsSaved = false;
        entity.VerificationToken = explicitToken;

        await OperationWrite.Run(testProvider(), async (scope) => {
            await scope.Save(entity);
        });

        expect(superSaves).toHaveLength(1);
        expect(superSaves[0].VerificationToken).toBe(explicitToken);
        expect(entity.VerificationToken).toBe(explicitToken);
    });

    it('mints a VerificationToken when an existing credential with NULL token is saved once (one-off repair)', async () => {
        const entity = new CredentialEntityServer(ENTITY_INFO);
        fake(entity).IsSaved = true;
        fake(entity).ActiveUser = SYSTEM;
        fake(entity).SeedLoadedToken(null);

        await OperationWrite.Run(testProvider(), async (scope) => {
            await scope.Save(entity);
        });

        expect(superSaves).toHaveLength(1);
        expect(superSaves[0].TokenDirty).toBe(true);
        expect(PublicVerificationRules.IsValidTokenFormat(entity.VerificationToken)).toBe(true);
    });

    it('preserves explicit re-mint on signing and prevents blanking an existing token to null', async () => {
        const oldToken = 'b'.repeat(64);
        const remintedToken = 'c'.repeat(64);

        const signed = new CredentialEntityServer(ENTITY_INFO);
        fake(signed).IsSaved = true;
        fake(signed).SeedLoadedToken(oldToken);
        signed.VerificationToken = remintedToken;

        const blanked = new CredentialEntityServer(ENTITY_INFO);
        fake(blanked).IsSaved = true;
        fake(blanked).SeedLoadedToken(oldToken);
        blanked.VerificationToken = null;

        await OperationWrite.Run(testProvider(), async (scope) => {
            await scope.Save(signed);
            await scope.Save(blanked);
        });

        expect(signed.VerificationToken).toBe(remintedToken);
        expect(blanked.VerificationToken).toBe(oldToken);
    });

    it('refuses saves outside OperationWrite without minting a token', async () => {
        const entity = new CredentialEntityServer(ENTITY_INFO);
        fake(entity).IsSaved = false;
        entity.VerificationToken = null;

        const saved = await entity.Save();

        expect(saved).toBe(false);
        expect(entity.LatestResult?.CompleteMessage).toBe(OPERATION_ONLY_REASON);
        expect(entity.VerificationToken).toBeNull();
        expect(superSaves).toHaveLength(0);
    });
});
