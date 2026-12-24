import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClassRegistration, MJGlobal } from '@memberjunction/global';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { NULL_WORK_LOGGER } from '@memberjunction/work-queue-core';
import { BaseWorkHandler, WorkQueueHost, type WorkQueueExecutorSource, type WorkQueueHostEngine } from '@memberjunction/work-queue-engine';
import { MakeUser } from './support/TestDoubles.js';
import { CredentialingServices, type RegisteredServices } from '../services/CredentialingServices.js';
import { GATED_WORK_HANDLERS, QueueHandlerGate } from '../queue/QueueHandlerGate.js';
import { NOTIFICATION_DELIVERY_HANDLER } from '../queue/NotificationDeliveryHandler.js';
import { READING_HANDLER } from '../queue/ReadingHandler.js';
import { REVIEW_RUN_HANDLER } from '../queue/ReviewRunHandler.js';

/** The ClassFactory's BaseWorkHandler registrations, in memory (the real factory has no way to remove one). */
let registered: Map<string, unknown>;
let registeredServices: Set<keyof RegisteredServices>;

/** A real registration of `subClass` under `key`, as the ClassFactory hands it back. */
function registration(key: string, subClass: unknown): ClassRegistration {
    const result = new ClassRegistration();
    result.BaseClass = BaseWorkHandler;
    result.SubClass = subClass;
    result.RootClass = BaseWorkHandler;
    result.Key = key;
    result.Priority = 0;
    return result;
}

function notUsed(): Error {
    return new Error('not used by the gate tests');
}

/** An engine with no transports or subscriptions; the gate only asks a host whether it started and to reconcile. */
const IDLE_ENGINE: WorkQueueHostEngine = {
    Transports: [],
    Topics: [],
    Subscriptions: [],
    GetDriver: async () => {
        throw notUsed();
    },
    BuildSubscriptionBinding: () => {
        throw notUsed();
    },
    OnPublished: () => () => undefined,
    NotifyDeadLettered: () => undefined,
};

/** An executor that runs nothing: the gate never reaches SQL. */
const IDLE_EXECUTOR: WorkQueueExecutorSource = {
    PlatformKey: 'sqlserver',
    MJCoreSchemaName: '__mj',
    get Dialect(): WorkQueueExecutorSource['Dialect'] {
        throw notUsed();
    },
    QuoteIdentifier: (name: string) => `[${name}]`,
    BuildParameterPlaceholder: (index: number) => `@p${index}`,
    ExecuteSQL: async () => {
        throw notUsed();
    },
    BeginEntityTransaction: async () => {
        throw notUsed();
    },
    CreateIndependentInstance: async () => {
        throw notUsed();
    },
};

/** A real, never-started work-queue host over the idle engine and executor; tests spy on IsStarted and Reconcile. */
function idleHost(): WorkQueueHost {
    return new WorkQueueHost(
        { InstanceID: 'gate-test', Subscriptions: [], IdlePollMinMs: 10, IdlePollMaxMs: 20, ShutdownDrainMs: 0, SweeperIntervalMs: 0, ReconcileIntervalMs: 0 },
        IDLE_ENGINE,
        MakeUser('SYSTEM'),
        IDLE_EXECUTOR,
        NULL_WORK_LOGGER,
        { ProviderSource: { CreateProvider: async () => new EntitiesOnlyProvider([]) } },
    );
}

beforeEach(() => {
    registered = new Map();
    registeredServices = new Set();
    const factory = MJGlobal.Instance.ClassFactory;
    vi.spyOn(factory, 'GetRegistration').mockImplementation((baseClass: unknown, key?: string | null) =>
        baseClass === BaseWorkHandler && key != null && registered.has(key) ? registration(key, registered.get(key)) : null,
    );
    vi.spyOn(factory, 'Register').mockImplementation((baseClass: unknown, subClass: unknown, key: string | null = null) => {
        if (baseClass === BaseWorkHandler && key != null) registered.set(key, subClass);
    });
    vi.spyOn(CredentialingServices, 'IsRegistered').mockImplementation((name) => registeredServices.has(name));
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('QueueHandlerGate', () => {
    it('registers no handler, so no subscription starts, while a service it needs is missing', () => {
        registeredServices = new Set(['Providers', 'Recognizer', 'Reader', 'Notifier']);
        expect(QueueHandlerGate.Sync()).toEqual([NOTIFICATION_DELIVERY_HANDLER]);
        expect(registered.has(READING_HANDLER)).toBe(false);
        expect(registered.has(REVIEW_RUN_HANDLER)).toBe(false);
    });

    it('registers a handler once its last service arrives, once, and asks a started host to reconcile', () => {
        const reconcile = vi.fn(async () => undefined);
        const host = idleHost();
        vi.spyOn(host, 'IsStarted', 'get').mockReturnValue(true);
        vi.spyOn(host, 'Reconcile').mockImplementation(reconcile);
        vi.spyOn(WorkQueueHost, 'Active', 'get').mockReturnValue(host);
        registeredServices = new Set(['Providers', 'Recognizer', 'Reader']);
        QueueHandlerGate.Install();
        expect(registered.has(READING_HANDLER)).toBe(false);
        expect(reconcile).not.toHaveBeenCalled();

        // The evidence store registers when its route extension starts, after the other services.
        registeredServices.add('Store');
        CredentialingServices.Register({});
        expect(registered.get(READING_HANDLER)).toBe(GATED_WORK_HANDLERS.find((g) => g.Key === READING_HANDLER)?.Handler);
        expect(reconcile).toHaveBeenCalledTimes(1);

        CredentialingServices.Register({});
        expect(reconcile).toHaveBeenCalledTimes(1);
    });

    it('names every service each handler\'s work calls', () => {
        expect(Object.fromEntries(GATED_WORK_HANDLERS.map((g) => [g.Key, g.Needs]))).toEqual({
            [NOTIFICATION_DELIVERY_HANDLER]: ['Providers', 'Notifier'],
            [READING_HANDLER]: ['Providers', 'Store', 'Recognizer', 'Reader'],
            [REVIEW_RUN_HANDLER]: ['Providers', 'Reviewer'],
        });
    });
});
