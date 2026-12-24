import { BaseEntity, EntityInfo, RunView, type RunViewResult } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';

/** A successful view result holding `rows`. */
export function ViewResult<T extends object>(rows: T[]): RunViewResult<T> {
    return { Success: true, Results: rows, RowCount: rows.length, TotalRowCount: rows.length, ExecutionTime: 0, ErrorMessage: '', UserViewRunID: '' };
}

/** A real RunView over a provider that knows no entities; spy on its `RunView`/`RunViews` to serve rows. */
export function TestRunView(): RunView {
    return RunView.FromMetadataProvider(new EntitiesOnlyProvider([]));
}

/** A value a loaded test row may hold in one column. */
export type TestFieldValue = string | number | boolean | Date | null;

function fieldTypeOf(value: TestFieldValue): string {
    if (typeof value === 'number') return 'decimal';
    if (typeof value === 'boolean') return 'bit';
    if (value instanceof Date) return 'datetimeoffset';
    return 'nvarchar';
}

/**
 * A real generated entity loaded with `row`, over an `EntityInfo` that holds exactly the row's columns, so a test hands
 * code the entity class it reads without a cast. The values are loaded (`LoadFromData`) and the non-key columns are
 * writable; `valueLists` gives a column its CHECK-constraint values (`EntityFieldValues`).
 */
export function LoadedEntity<T extends BaseEntity>(
    entityClass: new (entity: EntityInfo) => T,
    entityName: string,
    row: Record<string, TestFieldValue>,
    valueLists: Record<string, string[]> = {},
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
            EntityFieldValues: (valueLists[name] ?? []).map((listValue, listIndex) => ({
                ID: `${entityName}.${name}.${listIndex}`,
                Value: listValue,
                Sequence: listIndex + 1,
            })),
        })),
    });
    const entity = new entityClass(info);
    entity.LoadFromData(row);
    return entity;
}
