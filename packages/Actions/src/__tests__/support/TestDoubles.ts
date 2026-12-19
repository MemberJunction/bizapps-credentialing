import { RunActionParams, type ActionParam } from '@memberjunction/actions-base';
import { BaseEntity, EntityInfo, UserInfo, UserRoleInfo, type IMetadataProvider, type RunViewResult } from '@memberjunction/core';

/** A real `UserInfo` holding the given roles (by name), as the user cache would build it. */
export function TestUser(id: string, email: string, roles: string[] = []): UserInfo {
    return new UserInfo(null, { ID: id, Email: email, UserRoles: roles.map((role) => new UserRoleInfo({ Role: role })) });
}

/** A real `RunActionParams` for an action run: the caller, its parameters and (optionally) the provider. */
export function ActionParamsFor(user: UserInfo, params: ActionParam[], provider?: IMetadataProvider): RunActionParams {
    const run = new RunActionParams();
    run.ContextUser = user;
    run.Params = params;
    run.Filters = [];
    run.Provider = provider;
    return run;
}

/** A successful view result holding `rows`, for a `vi.spyOn(provider, 'RunView')` stand-in. */
export function ViewResult<T extends object>(rows: T[]): RunViewResult<T> {
    return { Success: true, Results: rows, RowCount: rows.length, TotalRowCount: rows.length, ExecutionTime: 0, ErrorMessage: '', UserViewRunID: '' };
}

/** A value a loaded test row may hold in one column. */
export type TestFieldValue = string | number | boolean | Date | null;

function fieldTypeOf(value: TestFieldValue): string {
    if (typeof value === 'number') return 'int';
    if (typeof value === 'boolean') return 'bit';
    if (value instanceof Date) return 'datetimeoffset';
    return 'nvarchar';
}

/**
 * A real generated entity loaded with `row`, over an `EntityInfo` that holds exactly the row's columns, so a test hands
 * code the entity class it reads without a cast. The values are loaded (`LoadFromData`) and the non-key columns are
 * writable; give the row every column the code under test reads.
 */
export function LoadedEntity<T extends BaseEntity>(
    entityClass: new (entity: EntityInfo) => T,
    entityName: string,
    row: Record<string, TestFieldValue>,
): T {
    const info = new EntityInfo({
        ID: `${entityName} (test)`,
        Name: entityName,
        Fields: Object.entries(row).map(([name, value], index) => ({
            ID: `${entityName}.${name}`,
            Name: name,
            Type: fieldTypeOf(value),
            Sequence: index + 1,
            AllowsNull: true,
            AllowUpdateAPI: true,
            IsPrimaryKey: name === 'ID',
        })),
    });
    const entity = new entityClass(info);
    entity.LoadFromData(row);
    return entity;
}
