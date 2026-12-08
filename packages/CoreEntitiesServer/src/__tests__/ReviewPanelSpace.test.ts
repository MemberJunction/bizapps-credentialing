import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { EnsureSpaceForRecordParams } from '@mj-biz-apps/collaboration-core-entities-server';
import { FAKE_PROVIDER } from './support/FakeSpaceRecord.js';

const APP_ID = 'A0000000-0000-0000-0000-000000000001';
const SYSTEM = vi.hoisted(() => ({ ID: '5E000000-0000-0000-0000-000000000001', Email: 'system@example.test' }));

interface ViewParams {
    EntityName: string;
    ExtraFilter?: string;
    Fields?: string[];
}

/**
 * A fake transaction and the application lock taken in it: the lock is held until the transaction that took it ends,
 * as `sp_getapplock` with `@LockOwner = 'Transaction'` is.
 */
const tx = vi.hoisted(async () => {
    const { AsyncLocalStorage } = await import('node:async_hooks');
    const storage = new AsyncLocalStorage<{ releases: Array<() => void> }>();
    const tails = new Map<string, Promise<void>>();
    const log: string[] = [];
    return {
        log,
        async Lock(resource: string): Promise<void> {
            const store = storage.getStore();
            if (store == null) {
                throw new Error('The application lock was taken outside a transaction.');
            }
            const before = tails.get(resource) ?? Promise.resolve();
            let release: () => void = () => {};
            const held = new Promise<void>((resolve) => {
                release = resolve;
            });
            tails.set(resource, before.then(() => held));
            await before;
            log.push(`lock ${resource}`);
            store.releases.push(release);
        },
        async InTransaction<T>(work: () => Promise<T>): Promise<T> {
            const store = { releases: [] as Array<() => void> };
            try {
                return await storage.run(store, work);
            } finally {
                for (const release of store.releases) {
                    release();
                }
            }
        },
    };
});

/** Panels anchored to applications, as `EnsureSpaceForRecord` keeps them: it looks, yields, then creates. */
const panels = vi.hoisted(() => ({ byApplication: new Map<string, string>(), created: [] as string[], params: [] as Array<{ name: string | undefined; role: string | undefined; inherits: boolean | undefined; type: string; entity: string; user: string }> }));

const fakeProviders = vi.hoisted(() => {
    class DatabaseProviderBase {
        TransactionDepth = 0;
    }
    class ProviderBase extends DatabaseProviderBase {}
    return { DatabaseProviderBase, ProviderBase };
});

vi.mock('@memberjunction/core', () => {
    class UserInfo {
        public constructor(_provider: object | null, init: { ID: string; Email: string }) {
            Object.assign(this, init);
        }
    }
    const runView = {
        async RunView(p: ViewParams) {
            if (p.EntityName === 'MJ_BizApps_Collaboration: Spaces') {
                return { Success: true, Results: [{ ID: APP_ID, Name: 'Northfield College — Institutional Accreditation' }] };
            }
            return { Success: false, Results: [], ErrorMessage: `unexpected entity ${p.EntityName}` };
        },
    };
    return {
        BaseEntity: class {},
        BaseRemotableOperation: class {},
        UserInfo,
        DatabaseProviderBase: fakeProviders.DatabaseProviderBase,
        ProviderBase: fakeProviders.ProviderBase,
        LogError: vi.fn(),
        RunView: { FromMetadataProvider: () => runView },
    };
});

vi.mock('@memberjunction/sqlserver-dataprovider', () => {
    class SQLServerDataProvider extends fakeProviders.ProviderBase {}
    return { SQLServerDataProvider };
});

vi.mock('../guards/AuthoringLock.js', () => ({
    AuthoringLock: {
        ForApplication: async (id: string) => (await tx).Lock(`application ${id}`),
    },
}));

vi.mock('../collaboration/SpaceOwnerSeat.js', () => ({
    SpaceOwnerSeat: {
        Ensure: vi.fn(async (spaceID: string, system: { ID: string }) => {
            (await tx).log.push(`owner seat ${spaceID} as ${system.ID}`);
        }),
    },
}));

vi.mock('@mj-biz-apps/collaboration-core-entities-server', () => ({
    EnsureSpaceForRecord: async (params: EnsureSpaceForRecordParams) => {
        panels.params.push({
            name: params.spaceName,
            role: params.anchorRole,
            inherits: params.inheritsMembership,
            type: params.typeCode,
            entity: params.entityName,
            user: params.contextUser.ID,
        });
        const found = panels.byApplication.get(params.recordId);
        await new Promise((resolve) => setTimeout(resolve, 5));
        if (found != null) {
            return { ID: found };
        }
        const id = `panel-${panels.created.length + 1}`;
        panels.created.push(id);
        panels.byApplication.set(params.recordId, id);
        return { ID: id };
    },
}));

const { ReviewPanelSpace } = await import('../collaboration/ReviewPanelSpace.js');
const { UserInfo } = await import('@memberjunction/core');
const system = new UserInfo(null, { ID: SYSTEM.ID, Email: SYSTEM.Email });

describe('ReviewPanelSpace.Ensure', () => {
    beforeEach(async () => {
        panels.byApplication.clear();
        panels.created.length = 0;
        panels.params.length = 0;
        (await tx).log.length = 0;
    });

    it('team saved before any panel creates the panel once under the application lock', async () => {
        const { InTransaction, log } = await tx;
        const [first, second] = await Promise.all([
            InTransaction(() => ReviewPanelSpace.Ensure(APP_ID, system, FAKE_PROVIDER)),
            InTransaction(() => ReviewPanelSpace.Ensure(APP_ID, system, FAKE_PROVIDER)),
        ]);

        expect(panels.created).toEqual(['panel-1']);
        expect(first).toBe('panel-1');
        expect(second).toBe('panel-1');
        expect(log).toEqual([
            `lock application ${APP_ID}`,
            `owner seat ${APP_ID} as ${SYSTEM.ID}`,
            `lock application ${APP_ID}`,
            `owner seat ${APP_ID} as ${SYSTEM.ID}`,
        ]);
    });

    it('creates the panel as the system user, anchored to the application as its review panel, with no inherited membership', async () => {
        const { InTransaction } = await tx;

        await InTransaction(() => ReviewPanelSpace.Ensure(APP_ID, system, FAKE_PROVIDER));

        expect(panels.params).toEqual([
            {
                name: 'Northfield College — Institutional Accreditation (Review Panel)',
                role: 'review-panel',
                inherits: false,
                type: 'review-panel',
                entity: 'MJ_BizApps_Credentialing: Applications',
                user: SYSTEM.ID,
            },
        ]);
    });

    it('returns the existing panel without creating another', async () => {
        const { InTransaction } = await tx;
        panels.byApplication.set(APP_ID, 'panel-existing');

        expect(await InTransaction(() => ReviewPanelSpace.Ensure(APP_ID, system, FAKE_PROVIDER))).toBe('panel-existing');
        expect(panels.created).toEqual([]);
    });
});
