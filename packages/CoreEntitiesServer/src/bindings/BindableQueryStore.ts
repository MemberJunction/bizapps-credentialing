import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import { BINDABLE_QUERY_CATEGORY } from '@mj-biz-apps/credentialing-core';

const QUERY_CATEGORIES_ENTITY = 'MJ: Query Categories';
const QUERIES_ENTITY = 'MJ: Queries';
const QUERY_FIELDS_ENTITY = 'MJ: Query Fields';
const QUERY_PARAMETERS_ENTITY = 'MJ: Query Parameters';

/** Saved query metadata in the `Credentialing Bindings` category, read as the system user. */
export interface BindableQueryDetail {
    QueryID: string;
    Name: string;
    Description: string | null;
    SQL: string | null;
    UsesTemplate: boolean;
    Fields: string[];
    Parameters: string[];
    InBindableCategory: boolean;
}

interface RawCategoryRow {
    ID: string;
    Name: string;
    ParentID: string | null;
}

interface RawQueryRow {
    ID: string;
    Name: string;
    Description: string | null;
    CategoryID: string | null;
    SQL: string | null;
    UsesTemplate: boolean;
}

interface RawQueryFieldRow {
    QueryID: string;
    Name: string;
    Sequence: number;
}

interface RawQueryParamRow {
    QueryID: string;
    Name: string;
}

function uuidInList(ids: readonly string[]): string {
    return ids.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
}

/**
 * Reads saved platform queries and their declared fields and parameters as the system user with
 * `BypassCache: true` so renamed fields or new parameters are observed immediately.
 */
export class BindableQueryStore {
    /** Lists every saved query in the `Credentialing Bindings` category with its fields and parameters. */
    public static async ListBindable(
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<BindableQueryDetail[]> {
        const rv = RunView.FromMetadataProvider(provider);
        const catRes = await rv.RunView<RawCategoryRow>(
            {
                EntityName: QUERY_CATEGORIES_ENTITY,
                Fields: ['ID', 'Name', 'ParentID'],
                ResultType: 'simple',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
            },
            system,
        );
        if (!catRes.Success) {
            throw new Error(`Reading bindable query categories failed: ${catRes.ErrorMessage ?? 'unknown error'}`);
        }
        const bindableCatIDs = BindableQueryStore.bindableCategoryIDs(catRes.Results ?? []);
        if (bindableCatIDs.length === 0) {
            return [];
        }

        const qRes = await rv.RunView<RawQueryRow>(
            {
                EntityName: QUERIES_ENTITY,
                ExtraFilter: `CategoryID IN (${uuidInList(bindableCatIDs)})`,
                Fields: ['ID', 'Name', 'Description', 'CategoryID', 'SQL', 'UsesTemplate'],
                OrderBy: 'Name ASC',
                ResultType: 'simple',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
            },
            system,
        );
        if (!qRes.Success) {
            throw new Error(`Reading bindable queries failed: ${qRes.ErrorMessage ?? 'unknown error'}`);
        }
        const queries = qRes.Results ?? [];
        if (queries.length === 0) {
            return [];
        }
        const { fieldsByQuery, paramsByQuery } = await BindableQueryStore.loadFieldsAndParams(
            queries.map((q) => q.ID),
            provider,
            system,
        );
        return queries.map((q) => ({
            QueryID: q.ID,
            Name: q.Name,
            Description: q.Description ?? null,
            SQL: q.SQL ?? null,
            UsesTemplate: Boolean(q.UsesTemplate),
            Fields: fieldsByQuery.get(q.ID.toLowerCase()) ?? [],
            Parameters: paramsByQuery.get(q.ID.toLowerCase()) ?? [],
            InBindableCategory: true,
        }));
    }

    /** Loads metadata for specific `queryIDs`, including whether each sits in `Credentialing Bindings`. */
    public static async LoadByIDs(
        queryIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Map<string, BindableQueryDetail>> {
        const validIDs = Array.from(new Set(queryIDs.filter((id) => IsValidUUID(id))));
        const result = new Map<string, BindableQueryDetail>();
        if (validIDs.length === 0) {
            return result;
        }

        const rv = RunView.FromMetadataProvider(provider);
        const [catRes, qRes] = await rv.RunViews<RawCategoryRow | RawQueryRow>(
            [
                {
                    EntityName: QUERY_CATEGORIES_ENTITY,
                    Fields: ['ID', 'Name', 'ParentID'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                },
                {
                    EntityName: QUERIES_ENTITY,
                    ExtraFilter: `ID IN (${uuidInList(validIDs)})`,
                    Fields: ['ID', 'Name', 'Description', 'CategoryID', 'SQL', 'UsesTemplate'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                },
            ],
            system,
        );
        if (!catRes.Success || !qRes.Success) {
            throw new Error(`Reading query metadata failed: ${catRes.ErrorMessage ?? qRes.ErrorMessage ?? 'unknown error'}`);
        }
        const bindableSet = new Set(
            BindableQueryStore.bindableCategoryIDs((catRes.Results ?? []) as RawCategoryRow[]).map((id) => id.toLowerCase()),
        );
        const queries = (qRes.Results ?? []) as RawQueryRow[];
        if (queries.length === 0) {
            return result;
        }
        const { fieldsByQuery, paramsByQuery } = await BindableQueryStore.loadFieldsAndParams(
            queries.map((q) => q.ID),
            provider,
            system,
        );
        for (const q of queries) {
            result.set(q.ID.toLowerCase(), {
                QueryID: q.ID,
                Name: q.Name,
                Description: q.Description ?? null,
                SQL: q.SQL ?? null,
                UsesTemplate: Boolean(q.UsesTemplate),
                Fields: fieldsByQuery.get(q.ID.toLowerCase()) ?? [],
                Parameters: paramsByQuery.get(q.ID.toLowerCase()) ?? [],
                InBindableCategory: q.CategoryID != null && bindableSet.has(q.CategoryID.toLowerCase()),
            });
        }
        return result;
    }

    private static bindableCategoryIDs(categories: readonly RawCategoryRow[]): string[] {
        const roots = categories.filter(
            (c) => c.Name.trim().toLowerCase() === BINDABLE_QUERY_CATEGORY.toLowerCase(),
        );
        const ids = new Set<string>(roots.map((r) => r.ID.toLowerCase()));
        let added = true;
        while (added) {
            added = false;
            for (const c of categories) {
                if (c.ParentID != null && ids.has(c.ParentID.toLowerCase()) && !ids.has(c.ID.toLowerCase())) {
                    ids.add(c.ID.toLowerCase());
                    added = true;
                }
            }
        }
        return categories.filter((c) => ids.has(c.ID.toLowerCase())).map((c) => c.ID);
    }

    private static async loadFieldsAndParams(
        queryIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<{
        fieldsByQuery: Map<string, string[]>;
        paramsByQuery: Map<string, string[]>;
    }> {
        const inClause = `QueryID IN (${uuidInList(queryIDs)})`;
        const results = await RunView.FromMetadataProvider(provider).RunViews<RawQueryFieldRow | RawQueryParamRow>(
            [
                {
                    EntityName: QUERY_FIELDS_ENTITY,
                    ExtraFilter: inClause,
                    Fields: ['QueryID', 'Name', 'Sequence'],
                    OrderBy: 'Sequence ASC, Name ASC',
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                },
                {
                    EntityName: QUERY_PARAMETERS_ENTITY,
                    ExtraFilter: inClause,
                    Fields: ['QueryID', 'Name'],
                    OrderBy: 'Name ASC',
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                },
            ],
            system,
        );
        if (!results[0].Success || !results[1].Success) {
            throw new Error(
                `Reading query fields and parameters failed: ${results[0].ErrorMessage ?? results[1].ErrorMessage ?? 'unknown error'}`,
            );
        }
        const fieldsByQuery = new Map<string, string[]>();
        for (const f of (results[0].Results ?? []) as RawQueryFieldRow[]) {
            const key = f.QueryID.toLowerCase();
            const list = fieldsByQuery.get(key) ?? [];
            if (!list.includes(f.Name)) {
                list.push(f.Name);
            }
            fieldsByQuery.set(key, list);
        }
        const paramsByQuery = new Map<string, string[]>();
        for (const p of (results[1].Results ?? []) as RawQueryParamRow[]) {
            const key = p.QueryID.toLowerCase();
            const list = paramsByQuery.get(key) ?? [];
            if (!list.includes(p.Name)) {
                list.push(p.Name);
            }
            paramsByQuery.set(key, list);
        }
        return { fieldsByQuery, paramsByQuery };
    }
}
