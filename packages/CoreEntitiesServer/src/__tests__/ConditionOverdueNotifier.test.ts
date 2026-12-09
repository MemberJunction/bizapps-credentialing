import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { ConditionOverdueNotifier } from '../decisions/ConditionOverdueNotifier.js';

const CONDITION_ID = 'C1000000-0000-4000-8000-000000000001';
const DECISION_ID = 'D1000000-0000-4000-8000-000000000001';
const APP_ID = 'A1000000-0000-4000-8000-000000000001';
const SUBJECT_ID = 'B1000000-0000-4000-8000-000000000001';
const ORG_ID = 'E1000000-0000-4000-8000-000000000001';
const VERSION_ID = 'F1000000-0000-4000-8000-000000000001';
const STAFF_USER_ID = '91000000-0000-4000-8000-000000000001';
const SYSTEM = { ID: '00000000-0000-4000-8000-000000000001', Email: 'system@example.test', UserRoles: [] };

const db = {
    condition: {
        ID: CONDITION_ID,
        DecisionID: DECISION_ID,
        Status: 'Open',
        DueOn: '2026-11-19',
        Body: 'Submit updated staffing plan.',
    },
    decision: {
        ID: DECISION_ID,
        ApplicationID: APP_ID,
        Status: 'Signed',
    },
    savedLogs: [] as Array<{ EventKey: string; UserID: string; TypeName: string }>,
};

/** The provider base classes the `@memberjunction/core` mock exports; the SQL Server provider mock extends them. */
const fakeProviders = vi.hoisted(() => {
    class DatabaseProviderBase {
        TransactionDepth = 0;
    }
    class ProviderBase extends DatabaseProviderBase {}
    return { DatabaseProviderBase, ProviderBase };
});

vi.mock('@memberjunction/core', () => {
    class BaseRemotableOperation {}
    class RemoteOperationError extends Error {
        constructor(public ResultCode: string, message: string) {
            super(message);
        }
    }
    const runView = {
        async RunView(p: { EntityName: string; ExtraFilter?: string }) {
            switch (p.EntityName) {
                case CredentialingEntity.DecisionCondition:
                    return { Success: true, Results: [db.condition] };
                case CredentialingEntity.Decision:
                    return { Success: true, Results: [db.decision] };
                case CredentialingEntity.OrganizationMembership:
                    return { Success: true, Results: [{ UserID: STAFF_USER_ID }] };
                case CredentialingEntity.NotificationLog: {
                    const filter = (p.ExtraFilter ?? '').toLowerCase();
                    const likeMatch = /like '([^']+)%'/.exec(filter);
                    if (likeMatch != null) {
                        const prefix = likeMatch[1];
                        return {
                            Success: true,
                            Results: db.savedLogs.filter((l) => l.EventKey.toLowerCase().startsWith(prefix)),
                        };
                    }
                    return {
                        Success: true,
                        Results: db.savedLogs.filter((l) => filter.includes(l.EventKey.toLowerCase())),
                    };
                }
                default:
                    return { Success: true, Results: [] };
            }
        },
        async RunViews(params: Array<{ EntityName: string; ExtraFilter?: string }>) {
            return Promise.all(
                params.map(async (p) => {
                    switch (p.EntityName) {
                        case CredentialingEntity.Application:
                            return {
                                Success: true,
                                Results: [{ ID: APP_ID, SubjectID: SUBJECT_ID, Status: 'Decided', ProgramVersionID: VERSION_ID }],
                            };
                        case CredentialingEntity.Subject:
                            return {
                                Success: true,
                                Results: [{ DisplayName: 'Northwind Clinic', AccreditingOrganizationID: ORG_ID }],
                            };
                        case CredentialingEntity.ProgramVersion:
                            return {
                                Success: true,
                                Results: [{ Label: '2026', Program: 'Facility Accreditation', CommitteeID: null }],
                            };
                        default:
                            return { Success: true, Results: [] };
                    }
                }),
            );
        },
    };
    return {
        BaseEntity: class {},
        BaseRemotableOperation,
        RemoteOperationError,
        DatabaseProviderBase: fakeProviders.DatabaseProviderBase,
        ProviderBase: fakeProviders.ProviderBase,
        LogError: vi.fn(),
        RunInEntityTransaction: async <T>(_p: object, work: () => Promise<T>): Promise<T> => work(),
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

// The outbox publishes each new row to MJ's work queue in the operation's transaction; this test checks the rows.
// LiveWork reads MJ's terminal graph statuses from ai-core-plus, which would load core-entities over the core mock above.
vi.mock('@memberjunction/ai-core-plus', () => ({ TERMINAL_TASK_GRAPH_STATUSES: ['Complete', 'Failed', 'Cancelled', 'Skipped', 'Blocked'] }));

vi.mock('../queue/CredentialingWorkQueue.js', () => ({
    CREDENTIALING_TOPICS: { Notifications: 'credentialing.notifications', Reading: 'credentialing.reading', ReviewRuns: 'credentialing.review-runs' },
    CredentialingWorkQueue: { Publish: vi.fn(async () => undefined) },
}));

vi.mock('../guards/AuthoringLock.js', () => ({
    AuthoringLock: {
        ForApplication: vi.fn(async () => undefined),
    },
}));

vi.mock('../guards/OperationWrite.js', () => ({
    OperationWrite: {
        Run: async <T>(provider: object, work: (scope: object) => Promise<T>): Promise<T> => {
            const scope = {
                Provider: provider,
                Save: async (row: { EventKey?: string; UserID?: string; TypeName?: string }) => {
                    if (row.EventKey != null && row.UserID != null && row.TypeName != null) {
                        db.savedLogs.push({ EventKey: row.EventKey, UserID: row.UserID, TypeName: row.TypeName });
                    }
                },
                Delete: async () => undefined,
                CacheParentSubject: () => undefined,
            };
            return work(scope);
        },
    },
}));

const { SQLServerDataProvider } = await import('@memberjunction/sqlserver-dataprovider');
const provider: Parameters<typeof ConditionOverdueNotifier.Notify>[1] = new SQLServerDataProvider();
// Provide GetEntityObject + EntityByName for Notifications.Queue / OperationSupport.NewRecord
Object.assign(provider, {
    EntityByName: (name: string) => ({ SchemaName: '__mj_BizAppsCredentialing', BaseView: name.replace(/[^A-Za-z0-9]/g, '') }),
    GetEntityObject: async () => ({ NewRecord: () => true }),
});

describe('ConditionOverdueNotifier', () => {
    beforeEach(() => {
        db.condition = {
            ID: CONDITION_ID,
            DecisionID: DECISION_ID,
            Status: 'Open',
            DueOn: '2026-11-19',
            Body: 'Submit updated staffing plan.',
        };
        db.decision = { ID: DECISION_ID, ApplicationID: APP_ID, Status: 'Signed' };
        db.savedLogs = [];
        ConditionOverdueNotifier.Seams.Now = () => new Date('2026-11-20T08:00:00.000Z');
    });

    it('notifies organization staff at most once per condition per day, and notifies again the next day', async () => {
        const first = await ConditionOverdueNotifier.Notify(CONDITION_ID, provider);
        expect(first.Notified).toBe(true);
        expect(db.savedLogs).toHaveLength(1);
        expect(db.savedLogs[0].TypeName).toBe('Condition overdue');

        // Second run on the same UTC day writes nothing.
        const second = await ConditionOverdueNotifier.Notify(CONDITION_ID, provider);
        expect(second.Notified).toBe(false);
        expect(db.savedLogs).toHaveLength(1);

        // Next UTC day notifies again while still Open.
        ConditionOverdueNotifier.Seams.Now = () => new Date('2026-11-21T08:00:00.000Z');
        const third = await ConditionOverdueNotifier.Notify(CONDITION_ID, provider);
        expect(third.Notified).toBe(true);
        expect(db.savedLogs).toHaveLength(2);
    });

    it('skips conditions that are not Open, not overdue, or on an unsigned decision', async () => {
        db.condition.DueOn = '2026-11-20';
        expect((await ConditionOverdueNotifier.Notify(CONDITION_ID, provider)).Notified).toBe(false);

        db.condition.DueOn = '2026-11-19';
        db.condition.Status = 'Waived';
        expect((await ConditionOverdueNotifier.Notify(CONDITION_ID, provider)).Notified).toBe(false);

        db.condition.Status = 'Open';
        db.decision.Status = 'Draft';
        expect((await ConditionOverdueNotifier.Notify(CONDITION_ID, provider)).Notified).toBe(false);
        expect(db.savedLogs).toHaveLength(0);
    });
});
