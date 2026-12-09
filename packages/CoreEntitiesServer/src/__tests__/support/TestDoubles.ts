import { EntityInfo, UserInfo, UserRoleInfo, type BaseEntity, type RunViewResult } from '@memberjunction/core';
import { NULL_WORK_LOGGER, type WorkContext, type WorkJson, type WorkLogger, type WorkMessage } from '@memberjunction/work-queue-core';

/**
 * A real `UserInfo` for tests: the ID, email and role names the code under test reads. Use only where
 * `@memberjunction/core` is not mocked.
 */
export function MakeUser(id: string, email = `${id.toLowerCase()}@example.test`, roles: string[] = []): UserInfo {
    return new UserInfo(null, {
        ID: id,
        Email: email,
        UserRoles: roles.map((role) => new UserRoleInfo({ UserID: id, Role: role })),
    });
}

/** A real `EntityInfo` carrying only the identity and view fields a test's code reads. */
export function MakeEntityInfo(name: string, fields: { ID?: string; SchemaName?: string; BaseView?: string } = {}): EntityInfo {
    return new EntityInfo({ Name: name, ...fields });
}

/** A successful `RunViewResult` over the given rows. */
export function ViewRows<T>(rows: T[]): RunViewResult<T> {
    return {
        Success: true,
        Results: rows,
        RowCount: rows.length,
        TotalRowCount: rows.length,
        ExecutionTime: 0,
        ErrorMessage: '',
        UserViewRunID: '',
    };
}

/** A complete `WorkMessage` around `payload`, as a queue delivers it. */
export function MakeWorkMessage<T extends WorkJson>(payload: T | null, topic = 'credentialing.test'): WorkMessage<T> {
    return {
        MessageID: 'MSG-1',
        Topic: topic,
        Attributes: {},
        Payload: payload,
        PublishedAt: '2026-11-24T12:00:00.000Z',
    };
}

/** A complete `WorkContext` for one delivery attempt; `Heartbeat` reports the lease as still held. */
export function MakeWorkContext(attempt = 1, maxAttempts = 3, log: WorkLogger = NULL_WORK_LOGGER): WorkContext {
    return {
        SubscriptionName: 'credentialing.test',
        DeliveryID: 'DELIVERY-1',
        Attempt: attempt,
        MaxAttempts: maxAttempts,
        IsReplay: false,
        Signal: new AbortController().signal,
        Heartbeat: async () => true,
        Log: log,
    };
}

/** The field values a test gives an entity: any subset of its typed properties. */
export type EntityValues<T extends BaseEntity> = { [K in keyof T]?: T[K] };

function sqlTypeOf(value: unknown): string {
    if (value instanceof Date) return 'datetimeoffset';
    if (typeof value === 'number') return 'int';
    if (typeof value === 'boolean') return 'bit';
    return 'nvarchar';
}

/**
 * A real generated entity of class `ctor`, built over an `EntityInfo` that declares exactly the fields in `values`
 * (types inferred from the values), as a new record with those values set through its typed properties.
 */
export function MakeEntity<T extends BaseEntity>(ctor: new (entity: EntityInfo) => T, entityName: string, values: EntityValues<T>): T {
    const info = new EntityInfo({
        Name: entityName,
        Fields: Object.entries(values).map(([name, value]) => ({
            Name: name,
            Type: sqlTypeOf(value),
            AllowsNull: true,
            // Writable through the typed setters, as an API-updatable column is.
            AllowUpdateAPI: true,
            IsPrimaryKey: name === 'ID',
        })),
    });
    const entity = new ctor(info);
    entity.NewRecord();
    return Object.assign(entity, values);
}
