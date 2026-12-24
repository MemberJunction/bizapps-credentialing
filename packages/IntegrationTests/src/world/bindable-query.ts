import type { BaseEntity } from '@memberjunction/core';
import type {
    MJQueryCategoryEntity,
    MJQueryEntity,
    MJQueryParameterEntity,
} from '@memberjunction/core-entities';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import { BINDABLE_QUERY_CATEGORY } from '@mj-biz-apps/credentialing-core';
import { FindRows, Quote, RequireSave } from '../wire.js';

const QUERY_CATEGORIES_ENTITY = 'MJ: Query Categories';
const QUERIES_ENTITY = 'MJ: Queries';
const QUERY_FIELDS_ENTITY = 'MJ: Query Fields';
const QUERY_PARAMETERS_ENTITY = 'MJ: Query Parameters';

export const WORLD_BINDABLE_QUERY_NAME = 'Sample Person Record';
export const WORLD_BINDABLE_QUERY_SQL = `SELECT ID, FirstName, LastName, Email, Title
FROM [__mj_BizAppsCommon].[vwPeople]
WHERE ID = {{ PartyID | sqlString }}`;
export const WORLD_BINDABLE_PARTY_PARAM = 'PartyID';
export const WORLD_BINDABLE_FIELDS = ['ID', 'FirstName', 'LastName', 'Email', 'Title'] as const;

export interface WorldBindableQuery {
    CategoryID: string;
    QueryID: string;
    Name: string;
    PartyParameter: string;
    Fields: readonly string[];
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, ctx.User);
    entity.NewRecord();
    return entity;
}

/**
 * Ensures the bindable category (`Credentialing Bindings`) and the world's saved host query over
 * BizApps Common people records exist, written as the context user (dev owner / system user).
 * Instance data for the test world, never shipped metadata.
 */
export async function EnsureWorldBindableQuery(ctx: IntegrationCheckContext): Promise<WorldBindableQuery> {
    let categories = await FindRows<{ ID: string }>(
        ctx,
        QUERY_CATEGORIES_ENTITY,
        `Name = '${Quote(BINDABLE_QUERY_CATEGORY)}' AND ParentID IS NULL`,
        ['ID'],
    );
    let categoryID = categories[0]?.ID;
    if (categoryID == null) {
        const cat = await newRecord<MJQueryCategoryEntity>(ctx, QUERY_CATEGORIES_ENTITY);
        cat.Name = BINDABLE_QUERY_CATEGORY;
        cat.UserID = ctx.User.ID;
        cat.Description = 'Saved platform queries available for Credentialing host-query data bindings.';
        await RequireSave(cat, `query category ${BINDABLE_QUERY_CATEGORY}`);
        categoryID = cat.ID;
    }

    const existing = await FindRows<{ ID: string; SQL: string | null; AuditQueryRuns: boolean; Status: string }>(
        ctx,
        QUERIES_ENTITY,
        `Name = '${Quote(WORLD_BINDABLE_QUERY_NAME)}' AND CategoryID = '${Quote(categoryID)}'`,
        ['ID', 'SQL', 'AuditQueryRuns', 'Status'],
    );
    let queryID = existing[0]?.ID;
    if (queryID == null) {
        const q = await newRecord<MJQueryEntity>(ctx, QUERIES_ENTITY);
        q.Name = WORLD_BINDABLE_QUERY_NAME;
        q.CategoryID = categoryID;
        q.Description = 'Reads profile fields for a person party record in BizApps Common.';
        q.SQL = WORLD_BINDABLE_QUERY_SQL;
        q.UsesTemplate = true;
        q.Status = 'Approved';
        q.AuditQueryRuns = true;
        await RequireSave(q, `bindable query ${WORLD_BINDABLE_QUERY_NAME}`);
        queryID = q.ID;
    } else if (
        (existing[0].SQL ?? '').trim() !== WORLD_BINDABLE_QUERY_SQL.trim() ||
        !existing[0].AuditQueryRuns ||
        existing[0].Status !== 'Approved'
    ) {
        const q = await ctx.Provider.GetEntityObject<MJQueryEntity>(QUERIES_ENTITY, ctx.User);
        Assert(await q.Load(queryID), `loading bindable query ${queryID}`);
        q.SQL = WORLD_BINDABLE_QUERY_SQL;
        q.UsesTemplate = true;
        q.Status = 'Approved';
        q.AuditQueryRuns = true;
        await RequireSave(q, `updating bindable query ${WORLD_BINDABLE_QUERY_NAME}`);
    }

    const params = await FindRows<{ ID: string; IsRequired: boolean; ValidationFilters: string | null }>(
        ctx,
        QUERY_PARAMETERS_ENTITY,
        `QueryID = '${Quote(queryID)}' AND Name = '${Quote(WORLD_BINDABLE_PARTY_PARAM)}'`,
        ['ID', 'IsRequired', 'ValidationFilters'],
    );
    const wantedFilters = JSON.stringify([{ name: 'required' }, { name: 'sqlsafe' }]);
    if (params.length === 0) {
        const p = await newRecord<MJQueryParameterEntity>(ctx, QUERY_PARAMETERS_ENTITY);
        p.QueryID = queryID;
        p.Name = WORLD_BINDABLE_PARTY_PARAM;
        p.Type = 'string';
        p.IsRequired = true;
        p.ValidationFilters = wantedFilters;
        p.Description = 'UUID of the BizApps Common person record.';
        await RequireSave(p, `parameter ${WORLD_BINDABLE_PARTY_PARAM} on ${WORLD_BINDABLE_QUERY_NAME}`);
    } else if (!params[0].IsRequired || params[0].ValidationFilters !== wantedFilters) {
        const p = await ctx.Provider.GetEntityObject<MJQueryParameterEntity>(QUERY_PARAMETERS_ENTITY, ctx.User);
        Assert(await p.Load(params[0].ID), `loading parameter ${params[0].ID}`);
        p.Type = 'string';
        p.IsRequired = true;
        p.ValidationFilters = wantedFilters;
        await RequireSave(p, `updating parameter ${WORLD_BINDABLE_PARTY_PARAM}`);
    }

    const fields = await FindRows<{ Name: string }>(
        ctx,
        QUERY_FIELDS_ENTITY,
        `QueryID = '${Quote(queryID)}'`,
        ['Name'],
    );
    const fieldNames = fields.map((f) => f.Name);
    Assert(
        WORLD_BINDABLE_FIELDS.every((f) => fieldNames.includes(f)),
        `${WORLD_BINDABLE_QUERY_NAME} extracted expected fields (${fieldNames.join(', ')})`,
    );

    return {
        CategoryID: categoryID,
        QueryID: queryID,
        Name: WORLD_BINDABLE_QUERY_NAME,
        PartyParameter: WORLD_BINDABLE_PARTY_PARAM,
        Fields: fieldNames,
    };
}
