import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EntityInfo, type IMetadataProvider } from '@memberjunction/core';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';

/**
 * F-028: the parent reads of the child-row guards (`ReviewRow.IsHistoricalApplication`,
 * `ApplicantRow.SubjectOfParent`) run as the system user. Under Collaboration's Visible Spaces filter an
 * organization staff member who has no seat yet (added after the application's last reconcile) cannot
 * read the parent Application, yet the operation (`ReviewAccess`) already authorized the write.
 */

const APP_ID = 'A0000000-0000-0000-0000-000000000001';
const SUBJECT_ID = 'B0000000-0000-0000-0000-000000000001';
const OTHER_SUBJECT_ID = 'B0000000-0000-0000-0000-000000000002';
const STANDARD_ID = 'C0000000-0000-0000-0000-000000000001';

/** The user the fake entities run as; the mocked platform reads only these fields. */
interface FakeUser {
    ID: string;
    Email: string;
}

/** Staff of the organization, added after the last reconcile: no seat on the application's space. */
const UNSEATED_STAFF: FakeUser = { ID: 'user-new-staff', Email: 'new-staff@example.test' };
const SYSTEM: FakeUser = { ID: 'user-system', Email: 'system@example.test' };

const state = {
    saves: 0,
    /** The users the parent Application was read as. */
    readers: [] as string[],
};

const fakeProviders = vi.hoisted(() => {
    class DatabaseProviderBase {
        TransactionDepth = 0;
    }
    class ProviderBase extends DatabaseProviderBase {}
    return { DatabaseProviderBase, ProviderBase };
});

vi.mock('@memberjunction/global', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/global')>();
    return { ...actual, RegisterClass: () => () => {} };
});

vi.mock('@memberjunction/core', () => {
    class BaseEntityResult {
        Errors: Array<{ Message: string }> = [];
        constructor(public Success: boolean, public Message: string, public Type: string) {}
        get CompleteMessage(): string {
            return this.Message;
        }
    }
    class RemoteOperationError extends Error {
        constructor(public ResultCode: string, message: string) {
            super(message);
        }
    }
    const runView = {
        // The Visible Spaces filter: only a seated user (here, only the system user) reads the application.
        async RunView(p: { EntityName: string }, user: FakeUser) {
            if (p.EntityName === CredentialingEntity.Application) {
                state.readers.push(user.ID);
                if (user.ID !== SYSTEM.ID) {
                    return { Success: true, Results: [] };
                }
                return { Success: true, Results: [{ SubjectID: SUBJECT_ID, IsHistorical: false }] };
            }
            return { Success: true, Results: [] };
        },
    };
    return {
        BaseEntity: class {},
        EntityInfo: class {},
        BaseEntityResult,
        BaseRemotableOperation: class {},
        RemoteOperationError,
        DatabaseProviderBase: fakeProviders.DatabaseProviderBase,
        ProviderBase: fakeProviders.ProviderBase,
        LogError: vi.fn(),
        RunInEntityTransaction: async <T>(_provider: object, work: () => Promise<T>): Promise<T> => work(),
        RunView: { FromMetadataProvider: () => runView },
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
    /** What both fakes share: the platform surface the guards read. */
    class FakeRow {
        IsSaved = false;
        ActiveUser = UNSEATED_STAFF;
        ProviderToUse = provider;
        LatestResult: { CompleteMessage: string } | null = null;
        EntityInfo = { Name: 'fake' };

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
            state.saves += 1;
            return true;
        }

        async Delete(): Promise<boolean> {
            return true;
        }
    }
    class AssessmentResultBase extends FakeRow {
        ApplicationID = APP_ID;
        SubjectID = SUBJECT_ID;
        StandardID = STANDARD_ID;
        HookRunID: string | null = null;
        Score: number | null = 0.5;
        override EntityInfo = { Name: CredentialingEntity.AssessmentResult };
    }
    class StandardResponseBase extends FakeRow {
        ApplicationID = APP_ID;
        SubjectID = '';
        StandardID = STANDARD_ID;
        override EntityInfo = { Name: CredentialingEntity.StandardResponse };
    }
    return {
        mjBizAppsCredentialingAssessmentResultEntity: AssessmentResultBase,
        mjBizAppsCredentialingStandardResponseEntity: StandardResponseBase,
    };
});

import { SQLServerDataProvider } from '@memberjunction/sqlserver-dataprovider';
import { AssessmentResultEntityServer } from '../AssessmentResultEntityServer.js';
import { StandardResponseEntityServer } from '../StandardResponseEntityServer.js';
import { OperationWrite } from '../guards/OperationWrite.js';

const ENTITY_INFO = new EntityInfo();

function testProvider(): IMetadataProvider {
    return new SQLServerDataProvider();
}

/** The fake's `SeedLoaded` control on an entity built over the mocked entity classes. */
function seedLoaded(entity: object): void {
    if (!('SeedLoaded' in entity) || typeof entity.SeedLoaded !== 'function') {
        throw new Error('Expected an entity built over the fake entity classes of this test.');
    }
    entity.SeedLoaded();
}

describe('child-row guards read the parent as the system user', () => {
    beforeEach(() => {
        state.saves = 0;
        state.readers = [];
    });

    it('staff added to the organization can update a review row before any reconcile runs', async () => {
        const row = new AssessmentResultEntityServer(ENTITY_INFO);
        seedLoaded(row);
        row.Score = 0.9;

        await OperationWrite.Run(testProvider(), async (scope) => {
            await scope.Save(row);
        });

        expect(state.saves).toBe(1);
        expect(state.readers).toEqual([SYSTEM.ID]);
    });

    it('staff added to the organization can create an applicant-data child row before any reconcile runs', async () => {
        const row = new StandardResponseEntityServer(ENTITY_INFO);
        row.SubjectID = OTHER_SUBJECT_ID;

        await OperationWrite.Run(testProvider(), async (scope) => {
            await scope.Save(row);
        });

        expect(state.saves).toBe(1);
        expect(row.SubjectID).toBe(SUBJECT_ID);
        expect(state.readers).toEqual([SYSTEM.ID]);
    });
});
