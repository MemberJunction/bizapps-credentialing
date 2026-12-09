import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EntityInfo, type IMetadataProvider } from '@memberjunction/core';
import { CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';

const APP_ID = 'A0000000-0000-0000-0000-000000000001';
const APP_ID_2 = 'A0000000-0000-0000-0000-000000000002';
const SUBJECT_ID = 'B0000000-0000-0000-0000-000000000001';
const SUBJECT_ID_2 = 'B0000000-0000-0000-0000-000000000002';
const STANDARD_ID = 'C0000000-0000-0000-0000-000000000001';
const STANDARD_ID_2 = 'C0000000-0000-0000-0000-000000000002';
const HOOK_RUN_ID = 'D0000000-0000-0000-0000-000000000001';
const HOOK_RUN_ID_2 = 'D0000000-0000-0000-0000-000000000002';
const RESULT_ID = 'E0000000-0000-0000-0000-000000000001';
/** The user the fake entities run as; the mocked platform reads only these fields. */
interface FakeUser {
    ID: string;
    Email: string;
}

const CALLER: FakeUser = { ID: 'user-staff', Email: 'staff@example.test' };
const SYSTEM: FakeUser = { ID: 'user-system', Email: 'system@example.test' };

const state = {
    isHistorical: false,
    appExists: true,
    superSaveCount: 0,
    superDeleteCount: 0,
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
        async RunView(p: { EntityName: string; Fields?: string[] }) {
            if (p.EntityName === CredentialingEntity.Application) {
                if (!state.appExists) {
                    return { Success: true, Results: [] };
                }
                return {
                    Success: true,
                    Results: [{ SubjectID: SUBJECT_ID, IsHistorical: state.isHistorical }],
                };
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
    class AssessmentResultBase {
        ID = RESULT_ID;
        ApplicationID = APP_ID;
        SubjectID = '';
        StandardID = STANDARD_ID;
        Source = 'Oral Board';
        ExternalReference: string | null = null;
        RubricEvaluationID: string | null = null;
        Score: number | null = 0.85;
        Passed = true;
        RecordedAt = new Date('2026-12-08T10:00:00Z');
        RecordedByUserID: string | null = null;
        HookRunID: string | null = HOOK_RUN_ID;
        IsCurrent = true;
        IsSaved = false;
        ActiveUser = CALLER;
        ProviderToUse = provider;
        LatestResult: { CompleteMessage: string } | null = null;
        EntityInfo = { Name: CredentialingEntity.AssessmentResult };
        private readonly fields = new Map<string, { Name: string; Dirty: boolean; OldValue: unknown }>();

        MarkDirty(name: string, oldValue: unknown): void {
            this.fields.set(name, { Name: name, Dirty: true, OldValue: oldValue });
        }

        SeedLoaded(): void {
            this.IsSaved = true;
            this.SubjectID = SUBJECT_ID;
            this.fields.clear();
        }

        GetFieldByName(name: string) {
            return this.fields.get(name) ?? { Name: name, Dirty: false, OldValue: null };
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
    return { mjBizAppsCredentialingAssessmentResultEntity: AssessmentResultBase };
});

import { SQLServerDataProvider } from '@memberjunction/sqlserver-dataprovider';
import { AssessmentResultEntityServer } from '../AssessmentResultEntityServer.js';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { OPERATION_ONLY_REASON } from '@mj-biz-apps/credentialing-core';
import { OperationWrite } from '../guards/OperationWrite.js';

/** The entity servers' constructors take the entity's metadata; the fake entity classes above ignore it. */
const ENTITY_INFO = new EntityInfo();

/** What the fake entity classes in the `@mj-biz-apps/credentialing-entities` mock above add for these tests. */
interface FakeEntityControls {
    SeedLoaded(): void;
    MarkDirty(name: string, oldValue: unknown): void;
}

function isFakeEntity(entity: object): entity is FakeEntityControls {
    // A fake holds IsSaved as a plain writable field; a real BaseEntity has only its read-only getter.
    return Object.getOwnPropertyDescriptor(entity, 'IsSaved')?.writable === true && 'MarkDirty' in entity && typeof entity.MarkDirty === 'function' && 'SeedLoaded' in entity && typeof entity.SeedLoaded === 'function';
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

describe('AssessmentResultEntityServer', () => {
    beforeEach(() => {
        state.isHistorical = false;
        state.appExists = true;
        state.superSaveCount = 0;
        state.superDeleteCount = 0;
    });

    it('refuses Save and Delete outside OperationWrite', async () => {
        const entity = new AssessmentResultEntityServer(ENTITY_INFO);
        expect(await entity.Save()).toBe(false);
        expect(entity.LatestResult?.CompleteMessage).toBe(OPERATION_ONLY_REASON);
        expect(state.superSaveCount).toBe(0);

        expect(await entity.Delete()).toBe(false);
        expect(entity.LatestResult?.CompleteMessage).toBe(OPERATION_ONLY_REASON);
        expect(state.superDeleteCount).toBe(0);
    });

    it('copies SubjectID from parent Application on new record inside OperationWrite', async () => {
        const entity = new AssessmentResultEntityServer(ENTITY_INFO);
        entity.SubjectID = SUBJECT_ID_2;
        await OperationWrite.Run(testProvider(), async (scope) => {
            await scope.Save(entity);
        });
        expect(state.superSaveCount).toBe(1);
        expect(entity.SubjectID).toBe(SUBJECT_ID);
    });

    it('refuses new record when parent Application is unreadable', async () => {
        state.appExists = false;
        const entity = new AssessmentResultEntityServer(ENTITY_INFO);
        await expect(
            OperationWrite.Run(testProvider(), async (scope) => {
                await scope.Save(entity);
            }),
        ).rejects.toThrow(NOT_FOUND_REASON);
        expect(state.superSaveCount).toBe(0);
    });

    it('restores immutable columns on update while allowing IsCurrent to change', async () => {
        const entity = new AssessmentResultEntityServer(ENTITY_INFO);
        fake(entity).SeedLoaded();
        entity.ApplicationID = APP_ID_2;
        fake(entity).MarkDirty('ApplicationID', APP_ID);
        entity.SubjectID = SUBJECT_ID_2;
        fake(entity).MarkDirty('SubjectID', SUBJECT_ID);
        entity.StandardID = STANDARD_ID_2;
        fake(entity).MarkDirty('StandardID', STANDARD_ID);
        entity.HookRunID = HOOK_RUN_ID_2;
        fake(entity).MarkDirty('HookRunID', HOOK_RUN_ID);
        entity.IsCurrent = false;
        fake(entity).MarkDirty('IsCurrent', true);

        await OperationWrite.Run(testProvider(), async (scope) => {
            await scope.Save(entity);
        });
        expect(state.superSaveCount).toBe(1);
        expect(entity.ApplicationID).toBe(APP_ID);
        expect(entity.SubjectID).toBe(SUBJECT_ID);
        expect(entity.StandardID).toBe(STANDARD_ID);
        expect(entity.HookRunID).toBe(HOOK_RUN_ID);
        expect(entity.IsCurrent).toBe(false);
    });

    it('refuses update and delete on a historical application', async () => {
        state.isHistorical = true;
        const entity = new AssessmentResultEntityServer(ENTITY_INFO);
        fake(entity).SeedLoaded();
        entity.IsCurrent = false;
        fake(entity).MarkDirty('IsCurrent', true);

        await expect(
            OperationWrite.Run(testProvider(), async (scope) => {
                await scope.Save(entity);
            }),
        ).rejects.toThrow(IMPORTED_RECORD_REASON);
        expect(state.superSaveCount).toBe(0);

        await expect(
            OperationWrite.Run(testProvider(), async (scope) => {
                await scope.Delete(entity);
            }),
        ).rejects.toThrow(IMPORTED_RECORD_REASON);
        expect(state.superDeleteCount).toBe(0);
    });
});
