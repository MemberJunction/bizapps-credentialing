import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProviderType, type BaseEntity, type IMetadataProvider, type RunViewParams, type RunViewResult, type UserInfo } from '@memberjunction/core';
import {
    CREDENTIALING_ACTION_CARD_DRIVER_KEY,
    CREDENTIALING_NOTIFICATION_TYPES,
    CredentialingEntity,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { CatalogueTypeNames, NOTIFICATION_TYPE_PREFIX } from '../notify/NotificationCatalogue.js';
import {
    NotificationActionCompletion,
    USER_NOTIFICATIONS_ENTITY,
} from '../notify/NotificationActionCompletion.js';
import { AcknowledgeNotificationServerOperation } from '../operations/AcknowledgeNotificationServerOperation.js';

interface MetadataNotificationTypeRow {
    fields: {
        Name: string;
        Description: string;
        DefaultInApp: boolean;
        DefaultEmail: boolean;
        DefaultSMS: boolean;
        AllowUserPreference: boolean;
        Icon: string;
        Color: string;
        AutoExpireDays?: number;
        Priority: number;
        DefaultPriority?: string;
        DefaultNeedsAction?: boolean;
        CardDriverClass?: string | null;
        WrapInBrandKit?: boolean;
    };
    primaryKey: {
        ID: string;
    };
}

const APP_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_USER_ID = '33333333-3333-4333-8333-333333333333';
const NOTIF_ID = '44444444-4444-4444-8444-444444444444';

function makeFakeUser(id: string): UserInfo {
    return { ID: id, Name: 'Test User', Email: 'test@example.com', UserRoles: [] } as unknown as UserInfo;
}

function serverContext(provider: IMetadataProvider, user: UserInfo) {
    return { provider, user, emitProgress: () => {} };
}

function makeFakeNotificationEntity(
    initial: Record<string, unknown>,
    options: { fields?: string[]; saveResult?: boolean } = {},
): BaseEntity & { Data: Record<string, unknown>; SaveCalls: number } {
    const data: Record<string, unknown> = { ...initial };
    const entity = {
        Data: data,
        SaveCalls: 0,
        EntityInfo: {
            Fields: (options.fields ?? ['ID', 'UserID', 'NotificationTypeID', 'ResourceConfiguration', 'ActionCompletedAt', 'Unread', 'ReadAt']).map(
                (Name) => ({ Name }),
            ),
        },
        LatestResult: { CompleteMessage: options.saveResult === false ? 'Save rejected' : '' },
        Get(field: string): unknown {
            return data[field];
        },
        Set(field: string, value: unknown): void {
            data[field] = value;
        },
        async Save(): Promise<boolean> {
            entity.SaveCalls++;
            return options.saveResult ?? true;
        },
    };
    return entity as unknown as BaseEntity & { Data: Record<string, unknown>; SaveCalls: number };
}

function makeMockProvider(
    handler: (params: RunViewParams) => Promise<Partial<RunViewResult<unknown>>> | Partial<RunViewResult<unknown>>,
): IMetadataProvider & { GetEntityObjectCalls: number } {
    const provider = {
        ProviderType: ProviderType.Database,
        GetEntityObjectCalls: 0,
        async RunView<T>(params: RunViewParams): Promise<RunViewResult<T>> {
            const res = await handler(params);
            return {
                Success: res.Success ?? true,
                Results: (res.Results ?? []) as T[],
                RowCount: (res.Results ?? []).length,
                TotalRowCount: (res.Results ?? []).length,
                ExecutionTime: 1,
                ErrorMessage: res.ErrorMessage ?? '',
                UserViewRunID: '',
            };
        },
        async GetEntityObject(): Promise<unknown> {
            provider.GetEntityObjectCalls++;
            throw new Error('Must never call GetEntityObject for MJ: User Notifications');
        },
    };
    return provider as unknown as IMetadataProvider & { GetEntityObjectCalls: number };
}

beforeEach(() => {
    vi.spyOn(SystemUser, 'Get').mockReturnValue(makeFakeUser('99999999-9999-4999-8999-999999999991'));
});

afterEach(() => {
    vi.restoreAllMocks();
    NotificationActionCompletion.Seams.Now = undefined;
    NotificationActionCompletion.Seams.OnStamp = undefined;
});

describe('metadata/user-notification-types/.credentialing-notification-types.json (Wave 4B Edge 10)', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const file = join(here, '..', '..', '..', '..', 'metadata', 'user-notification-types', '.credentialing-notification-types.json');
    const rows: MetadataNotificationTypeRow[] = JSON.parse(readFileSync(file, 'utf8'));

    it('contains all 23 existing types with exact IDs, DefaultEmail: false, WrapInBrandKit: true, and Edge 10 fields', () => {
        expect(rows).toHaveLength(23);
        const byId = new Map(rows.map((r) => [r.primaryKey.ID.toUpperCase(), r]));
        expect(byId.size).toBe(23);

        for (const descriptor of CREDENTIALING_NOTIFICATION_TYPES) {
            const row = byId.get(descriptor.ID.toUpperCase());
            expect(row, `Missing metadata row for ${descriptor.FullName}`).toBeDefined();
            expect(row!.fields.Name).toBe(descriptor.FullName);
            expect(row!.fields.DefaultInApp).toBe(true);
            expect(row!.fields.DefaultEmail).toBe(false);
            expect(row!.fields.DefaultSMS).toBe(false);
            expect(row!.fields.AllowUserPreference).toBe(true);
            expect(row!.fields.Icon).toBe(descriptor.Icon);
            expect(row!.fields.Color).toBe(descriptor.Color);
            const expectedExpireDays =
                descriptor.FullName === 'Credentialing: Credential expiring'
                    ? 180
                    : descriptor.DefaultNeedsAction
                      ? 90
                      : 30;
            expect(row!.fields.AutoExpireDays).toBe(expectedExpireDays);
            expect(row!.fields.DefaultPriority).toBe(descriptor.DefaultPriority);
            expect(row!.fields.DefaultNeedsAction).toBe(descriptor.DefaultNeedsAction);
            expect(row!.fields.WrapInBrandKit).toBe(true);
            if (descriptor.CardDriverClass != null) {
                expect(row!.fields.CardDriverClass).toBe(CREDENTIALING_ACTION_CARD_DRIVER_KEY);
            } else {
                expect(row!.fields.CardDriverClass).toBeUndefined();
            }
        }
    });

    it('matches every type name produced by NotificationCatalogue', () => {
        const names = new Set(rows.map((r) => r.fields.Name));
        for (const shortName of CatalogueTypeNames()) {
            expect(names.has(`${NOTIFICATION_TYPE_PREFIX}${shortName}`), shortName).toBe(true);
        }
    });
});

describe('NotificationActionCompletion', () => {
    it('stamps ActionCompletedAt via RunView entity_object without ever calling GetEntityObject', async () => {
        const fixedNow = new Date('2027-03-01T15:00:00.000Z');
        NotificationActionCompletion.Seams.Now = () => fixedNow;

        const row1 = makeFakeNotificationEntity({ ID: NOTIF_ID, ActionCompletedAt: null });
        const capturedFilters: string[] = [];
        const provider = makeMockProvider((params) => {
            expect(params.EntityName).toBe(USER_NOTIFICATIONS_ENTITY);
            expect(params.ResultType).toBe('entity_object');
            capturedFilters.push(typeof params.ExtraFilter === 'string' ? params.ExtraFilter : '');
            return { Success: true, Results: [row1] };
        });

        const count = await NotificationActionCompletion.StampCompleted({
            ResourceRecordID: APP_ID,
            NotificationTypeNames: ['Credentialing: Review assigned'],
            UserID: USER_ID,
            Provider: provider,
            ContextUser: makeFakeUser(USER_ID),
        });

        expect(count).toBe(1);
        expect(provider.GetEntityObjectCalls).toBe(0);
        expect(row1.Data['ActionCompletedAt']).toEqual(fixedNow);
        expect(row1.SaveCalls).toBe(1);
        expect(capturedFilters[0]).toContain(`ResourceRecordID = '${APP_ID}'`);
        expect(capturedFilters[0]).toContain('ActionCompletedAt IS NULL');
        expect(capturedFilters[0]).toContain(`NotificationTypeID IN ('2A403A5B-21C6-4389-815B-A402DDB99E9E')`);
        expect(capturedFilters[0]).toContain(`UserID = '${USER_ID}'`);
    });

    it('gracefully returns 0 on pre-Edge-10 schemas where ActionCompletedAt column is missing', async () => {
        const provider = makeMockProvider(() => ({
            Success: false,
            ErrorMessage: "Invalid column name 'ActionCompletedAt'.",
        }));

        const count = await NotificationActionCompletion.StampCompleted({
            ResourceRecordID: APP_ID,
            NotificationTypeNames: ['Credentialing: Info requested'],
            Provider: provider,
            ContextUser: makeFakeUser(USER_ID),
        });
        expect(count).toBe(0);
    });

    it('rejects non-UUID ResourceRecordID or UserID without issuing any query', async () => {
        const runViewSpy = vi.fn();
        const provider = makeMockProvider((p) => {
            runViewSpy(p);
            return { Success: true, Results: [] };
        });

        expect(
            await NotificationActionCompletion.StampCompleted({
                ResourceRecordID: "'; DROP TABLE UserNotification; --",
                Provider: provider,
                ContextUser: makeFakeUser(USER_ID),
            }),
        ).toBe(0);
        expect(
            await NotificationActionCompletion.StampCompleted({
                ResourceRecordID: APP_ID,
                UserID: 'not-a-uuid',
                Provider: provider,
                ContextUser: makeFakeUser(USER_ID),
            }),
        ).toBe(0);
        expect(runViewSpy).not.toHaveBeenCalled();
    });

    it('StampIfNoneOpen skips stamping when open domain records still exist and stamps when zero remain', async () => {
        let openRows: Array<{ ID: string }> = [{ ID: APP_ID }];
        const notifRow = makeFakeNotificationEntity({ ID: NOTIF_ID, ActionCompletedAt: null });
        const provider = makeMockProvider((params) => {
            if (params.EntityName === CredentialingEntity.ReviewMessage) {
                return { Success: true, Results: openRows };
            }
            return { Success: true, Results: [notifRow] };
        });

        const first = await NotificationActionCompletion.StampIfNoneOpen(
            { EntityName: CredentialingEntity.ReviewMessage, OpenFilter: `ApplicationID = '${APP_ID}' AND ReleaseState = 'Held'` },
            {
                ResourceRecordID: APP_ID,
                NotificationTypeNames: ['Credentialing: Message awaiting release'],
                Provider: provider,
                ContextUser: makeFakeUser(USER_ID),
            },
        );
        expect(first).toBe(0);
        expect(notifRow.SaveCalls).toBe(0);

        openRows = [];
        const second = await NotificationActionCompletion.StampIfNoneOpen(
            { EntityName: CredentialingEntity.ReviewMessage, OpenFilter: `ApplicationID = '${APP_ID}' AND ReleaseState = 'Held'` },
            {
                ResourceRecordID: APP_ID,
                NotificationTypeNames: ['Credentialing: Message awaiting release'],
                Provider: provider,
                ContextUser: makeFakeUser(USER_ID),
            },
        );
        expect(second).toBe(1);
        expect(notifRow.SaveCalls).toBe(1);
    });

    it('StampConditionNotMetForCredential stamps both issuing application and linked monitoring applications', async () => {
        const monitoringAppId = '66666666-6666-4666-8666-666666666666';
        const decisionId = '77777777-7777-4777-8777-777777777777';
        const stampedAppIds: string[] = [];
        const provider = makeMockProvider((params) => {
            if (params.EntityName === CredentialingEntity.Decision) {
                return { Success: true, Results: [{ ID: decisionId }] };
            }
            if (params.EntityName === CredentialingEntity.DecisionCondition) {
                return { Success: true, Results: [{ MonitoringApplicationID: monitoringAppId }] };
            }
            if (params.EntityName === USER_NOTIFICATIONS_ENTITY) {
                const filter = typeof params.ExtraFilter === 'string' ? params.ExtraFilter : '';
                const match = /ResourceRecordID = '([^']+)'/.exec(filter);
                if (match) stampedAppIds.push(match[1]);
                return { Success: true, Results: [makeFakeNotificationEntity({ ID: NOTIF_ID, ActionCompletedAt: null })] };
            }
            return { Success: true, Results: [] };
        });

        const total = await NotificationActionCompletion.StampConditionNotMetForCredential(APP_ID, provider);
        expect(total).toBe(2);
        expect(stampedAppIds).toEqual([APP_ID, monitoringAppId]);
    });

    it('IsCauseAlreadyResolved detects already-resolved causes before late outbox delivery', async () => {
        const provider = makeMockProvider((params) => {
            if (params.EntityName === CredentialingEntity.Application) {
                return { Success: true, Results: [{ Status: 'In Review' }] };
            }
            if (params.EntityName === CredentialingEntity.ReviewAssignment) {
                return { Success: true, Results: [] }; // Reviewer already completed assignment
            }
            return { Success: true, Results: [] };
        });

        const reviewResolved = await NotificationActionCompletion.IsCauseAlreadyResolved(
            'Credentialing: Review assigned',
            { Screen: 'Workspace', ApplicationID: APP_ID },
            USER_ID,
            provider,
            makeFakeUser(USER_ID),
        );
        expect(reviewResolved).toBe(true);

        const infoResolved = await NotificationActionCompletion.IsCauseAlreadyResolved(
            'Credentialing: Info requested',
            { Screen: 'My Applications', ApplicationID: APP_ID },
            USER_ID,
            provider,
            makeFakeUser(USER_ID),
        );
        expect(infoResolved).toBe(true);
    });
});

describe('AcknowledgeNotificationServerOperation', () => {
    it('stamps ActionCompletedAt and Unread=false for the owning user on a credentialing notification', async () => {
        const fixedNow = new Date('2027-03-02T09:00:00.000Z');
        NotificationActionCompletion.Seams.Now = () => fixedNow;

        const row = makeFakeNotificationEntity({
            ID: NOTIF_ID,
            UserID: USER_ID,
            NotificationTypeID: 'EBE3ABDB-1F4B-463C-900B-AD14290794D3',
            ResourceConfiguration: JSON.stringify({
                Entity: CredentialingEntity.Application,
                CredentialingTarget: { Screen: 'Pipeline', ApplicationID: APP_ID },
            }),
            ActionCompletedAt: null,
            Unread: true,
            ReadAt: null,
        });
        const provider = makeMockProvider((params) => {
            expect(params.ExtraFilter).toContain(`ID = '${NOTIF_ID}'`);
            expect(params.ExtraFilter).toContain(`UserID = '${USER_ID}'`);
            return { Success: true, Results: [row] };
        });

        const op = new AcknowledgeNotificationServerOperation();
        const result = await op.ExecuteServer(
            { NotificationID: NOTIF_ID, MarkRead: true },
            serverContext(provider, makeFakeUser(USER_ID)),
        );

        expect(result.Success).toBe(true);
        expect(result.Output).toEqual({
            NotificationID: NOTIF_ID,
            ActionCompletedAt: fixedNow.toISOString(),
            AlreadyCompleted: false,
        });
        expect(row.Data['ActionCompletedAt']).toEqual(fixedNow);
        expect(row.Data['Unread']).toBe(false);
        expect(row.Data['ReadAt']).toEqual(fixedNow);
        expect(row.SaveCalls).toBe(1);
        expect(provider.GetEntityObjectCalls).toBe(0);
    });

    it('is idempotent when ActionCompletedAt is already stamped', async () => {
        const existing = '2027-03-01T10:00:00.000Z';
        const row = makeFakeNotificationEntity({
            ID: NOTIF_ID,
            UserID: USER_ID,
            NotificationTypeID: '2A403A5B-21C6-4389-815B-A402DDB99E9E',
            ActionCompletedAt: existing,
            Unread: false,
        });
        const provider = makeMockProvider(() => ({ Success: true, Results: [row] }));

        const op = new AcknowledgeNotificationServerOperation();
        const result = await op.ExecuteServer({ NotificationID: NOTIF_ID }, serverContext(provider, makeFakeUser(USER_ID)));

        expect(result.Success).toBe(true);
        expect(result.Output).toEqual({
            NotificationID: NOTIF_ID,
            ActionCompletedAt: existing,
            AlreadyCompleted: true,
        });
        expect(row.SaveCalls).toBe(0);
    });

    it('refuses horizontal privilege escalation when row belongs to another user or is not a credentialing notification', async () => {
        const otherUsersRow = makeFakeNotificationEntity({
            ID: NOTIF_ID,
            UserID: OTHER_USER_ID,
            NotificationTypeID: '2A403A5B-21C6-4389-815B-A402DDB99E9E',
            ActionCompletedAt: null,
        });
        const providerOtherUser = makeMockProvider(() => ({ Success: true, Results: [otherUsersRow] }));
        const op = new AcknowledgeNotificationServerOperation();
        const resOther = await op.ExecuteServer(
            { NotificationID: NOTIF_ID },
            serverContext(providerOtherUser, makeFakeUser(USER_ID)),
        );
        expect(resOther.Success).toBe(false);
        expect(resOther.ResultCode).toBe('REFUSED');
        expect(otherUsersRow.SaveCalls).toBe(0);

        const foreignAppRow = makeFakeNotificationEntity({
            ID: NOTIF_ID,
            UserID: USER_ID,
            NotificationTypeID: '99999999-9999-4999-8999-999999999999',
            ResourceConfiguration: JSON.stringify({ Entity: 'SomeOtherApp: Entity' }),
            ActionCompletedAt: null,
        });
        const providerForeign = makeMockProvider(() => ({ Success: true, Results: [foreignAppRow] }));
        const resForeign = await op.ExecuteServer(
            { NotificationID: NOTIF_ID },
            serverContext(providerForeign, makeFakeUser(USER_ID)),
        );
        expect(resForeign.Success).toBe(false);
        expect(resForeign.ResultCode).toBe('REFUSED');
        expect(foreignAppRow.SaveCalls).toBe(0);

        const resUnauth = await op.ExecuteServer(
            { NotificationID: NOTIF_ID },
            serverContext(providerForeign, makeFakeUser('not-a-uuid')),
        );
        expect(resUnauth.Success).toBe(false);
        expect(resUnauth.ResultCode).toBe('FORBIDDEN');
    });
});
