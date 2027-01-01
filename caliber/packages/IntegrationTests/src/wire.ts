import { BaseEntity, CompositeKey, RunView, UserInfo, UserRoleInfo, type IMetadataProvider } from '@memberjunction/core';
import type { MJUserEntity, MJUserRoleEntity } from '@memberjunction/core-entities';
import { EscapeSQLString } from '@memberjunction/global';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';

/** Escapes a value for a single-quoted SQL literal in an ExtraFilter. */
export function Quote(value: string): string {
    return EscapeSQLString(value);
}

/** A RunView bound to the run's provider. */
export function View(ctx: IntegrationCheckContext): RunView {
    return RunView.FromMetadataProvider(ctx.Provider);
}

/** Saves the entity, throwing the save's complete message when it fails. */
export async function RequireSave(entity: BaseEntity, label: string): Promise<void> {
    const saved = await entity.Save();
    Assert(saved, `${label} save failed: ${entity.LatestResult?.CompleteMessage ?? 'unknown'}`);
}

/** A new entity object of `entityName` acting as `user`. */
export async function NewRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

/** Loads one record by ID as `asUser` (default: the context user), throwing when it does not load. */
export async function LoadEntity<T extends BaseEntity>(
    ctx: IntegrationCheckContext,
    entityName: string,
    id: string,
    asUser?: UserInfo,
    provider?: IMetadataProvider,
): Promise<T> {
    const entity = await (provider ?? ctx.Provider).GetEntityObject<T>(entityName, asUser ?? ctx.User);
    Assert(await entity.InnerLoad(CompositeKey.FromID(id)), `${entityName} ${id} did not load`);
    return entity;
}

/** A simple RunView as `asUser` (default: the context user), fresh from the database; throws when it fails. */
export async function FindRows<T extends object>(
    ctx: IntegrationCheckContext,
    entityName: string,
    filter: string,
    fields: string[],
    asUser?: UserInfo,
): Promise<T[]> {
    const res = await View(ctx).RunView<T>(
        { EntityName: entityName, ExtraFilter: filter, Fields: fields, IgnoreMaxRows: true, BypassCache: true, ResultType: 'simple' },
        asUser ?? ctx.User,
    );
    Assert(res.Success, `RunView ${entityName} failed: ${res.ErrorMessage ?? 'unknown'}`);
    return res.Results ?? [];
}

interface UserRow {
    ID: string;
    Name: string;
    FirstName: string | null;
    LastName: string | null;
    Title: string | null;
    Email: string;
    Type: string;
    IsActive: boolean;
}

interface UserRoleRow {
    ID: string;
    UserID: string;
    RoleID: string;
    User: string;
    Role: string;
}

/** Loads a user with its roles, built the way MJServer builds a cached user. */
export async function LoadUserInfo(ctx: IntegrationCheckContext, email: string): Promise<UserInfo> {
    const schema = ctx.Schema ?? '__mj';
    const quoted = Quote(email.trim());
    const [users, roles] = await Promise.all([
        FindRows<UserRow>(ctx, 'MJ: Users', `LOWER(Email) = LOWER('${quoted}')`, ['ID', 'Name', 'FirstName', 'LastName', 'Title', 'Email', 'Type', 'IsActive']),
        FindRows<UserRoleRow>(
            ctx,
            'MJ: User Roles',
            `UserID IN (SELECT ID FROM [${schema}].[vwUsers] WHERE LOWER(Email) = LOWER('${quoted}'))`,
            ['ID', 'UserID', 'RoleID', 'User', 'Role'],
        ),
    ]);
    Assert(users.length === 1, `Expected 1 MJ: Users row for '${email}', found ${users.length}`);
    return new UserInfo(ctx.Provider, { ...users[0], UserRoles: roles.map((r) => new UserRoleInfo(r)) });
}

/** Finds or creates an active user with `email` holding each of `roleNames`, and returns it with its roles. */
export async function EnsureUser(
    ctx: IntegrationCheckContext,
    email: string,
    firstName: string,
    lastName: string,
    roleNames: readonly string[],
): Promise<UserInfo> {
    const found = await FindRows<{ ID: string }>(ctx, 'MJ: Users', `Email = '${Quote(email)}'`, ['ID']);
    let userID = found[0]?.ID;
    if (userID == null) {
        const user = await NewRecord<MJUserEntity>(ctx, 'MJ: Users', ctx.User);
        user.Name = email;
        user.Email = email;
        user.FirstName = firstName;
        user.LastName = lastName;
        user.Type = 'User';
        user.IsActive = true;
        await RequireSave(user, `user ${email}`);
        userID = user.ID;
    }
    for (const roleName of roleNames) {
        await ensureUserRole(ctx, userID, roleName);
    }
    return LoadUserInfo(ctx, email);
}

async function ensureUserRole(ctx: IntegrationCheckContext, userID: string, roleName: string): Promise<void> {
    const roles = await FindRows<{ ID: string }>(ctx, 'MJ: Roles', `Name = '${Quote(roleName)}'`, ['ID']);
    Assert(roles.length === 1, `expected the role '${roleName}', found ${roles.length}`);
    const grants = await FindRows<{ ID: string }>(ctx, 'MJ: User Roles', `UserID = '${Quote(userID)}' AND RoleID = '${Quote(roles[0].ID)}'`, ['ID']);
    if (grants.length > 0) {
        return;
    }
    const grant = await NewRecord<MJUserRoleEntity>(ctx, 'MJ: User Roles', ctx.User);
    grant.UserID = userID;
    grant.RoleID = roles[0].ID;
    await RequireSave(grant, `role ${roleName} for user ${userID}`);
}
