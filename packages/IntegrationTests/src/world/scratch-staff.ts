import { CompositeKey, LogError, type UserInfo } from '@memberjunction/core';
import { Assert, IntegrationCheckRegistry, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingOrganizationMembershipEntity } from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave } from '../wire.js';

type MembershipEntity = mjBizAppsCredentialingOrganizationMembershipEntity;

/**
 * The memberships this process gave scratch staff in a world organization, removed when their
 * bundle ends ({@link RegisterScratchStaffCleanup}).
 *
 * Why: a check that makes its own staff user and adds it to OrgA (whose programs it builds on) used
 * to leave the membership behind, so every run widened OrgA's staff by a few users. Every
 * staff-addressed event fans out to all of an organization's staff, so OrgA's 125 leftover members
 * multiplied each notification by 126 (92,523 outbox rows, 96,356 in-app notifications and 385,757
 * record changes on the dev instance by 2026-11-19).
 */
const added: { ID: string; Label: string }[] = [];

/**
 * Makes `user` a member of the organization `organizationID` for the rest of its bundle: creates the
 * membership as `ctx.User` (nothing when it exists already) and records it for removal by the
 * bundle's teardown.
 */
export async function AddScratchStaffMembership(ctx: IntegrationCheckContext, organizationID: string, user: UserInfo, label: string): Promise<void> {
    const found = await FindRows<{ ID: string }>(
        ctx,
        CredentialingEntity.OrganizationMembership,
        `AccreditingOrganizationID = '${Quote(organizationID)}' AND UserID = '${Quote(user.ID)}'`,
        ['ID'],
    );
    if (found.length > 0) {
        if (!added.some((a) => a.ID.toLowerCase() === found[0].ID.toLowerCase())) {
            added.push({ ID: found[0].ID, Label: label });
        }
        return;
    }
    const membership = await ctx.Provider.GetEntityObject<MembershipEntity>(CredentialingEntity.OrganizationMembership, ctx.User);
    membership.NewRecord();
    membership.AccreditingOrganizationID = organizationID;
    membership.UserID = user.ID;
    await RequireSave(membership, `membership of ${label}`);
    added.push({ ID: membership.ID, Label: label });
}

/**
 * Deletes every membership {@link AddScratchStaffMembership} recorded, through the entity's own delete
 * as `ctx.User` (an administrator's path; Record Changes on). Returns how many it removed.
 */
export async function RemoveScratchStaffMemberships(ctx: IntegrationCheckContext): Promise<number> {
    let removed = 0;
    while (added.length > 0) {
        const next = added[added.length - 1];
        const membership = await ctx.Provider.GetEntityObject<MembershipEntity>(CredentialingEntity.OrganizationMembership, ctx.User);
        if (await membership.InnerLoad(CompositeKey.FromID(next.ID))) {
            Assert(await membership.Delete(), `removing the membership of ${next.Label}: ${membership.LatestResult?.CompleteMessage ?? 'no reason given'}`);
            removed++;
        }
        added.pop();
    }
    return removed;
}

/**
 * Registers, for each of `bundles`, a teardown that removes the scratch staff memberships its checks
 * added. The driver runs a bundle's teardown in a `finally`, so a failing check removes them too.
 * A teardown never throws (`BundleLifecycle`); a membership it cannot remove is logged, and the
 * world loader's {@link RepairWorldMemberships} removes it on the next load.
 */
export function RegisterScratchStaffCleanup(bundles: readonly string[]): void {
    for (const bundle of bundles) {
        IntegrationCheckRegistry.Instance.RegisterLifecycle(bundle, {
            Setup: async () => undefined,
            Teardown: async (ctx: IntegrationCheckContext) => {
                try {
                    await RemoveScratchStaffMemberships(ctx);
                } catch (err: unknown) {
                    LogError(`Removing scratch staff memberships failed: ${err instanceof Error ? err.message : String(err)}`);
                }
            },
        });
    }
}

/** A world organization and the users the world makes its staff. */
export interface WorldOrganizationMembers {
    OrganizationID: string;
    Label: string;
    UserIDs: readonly string[];
}

/**
 * Idempotently removes every membership of a world organization whose user is not one the world
 * makes its staff (what a check left behind before it cleaned up after itself, or a teardown that
 * could not finish), through the entity's own delete as `ctx.User`. When every world organization
 * already holds exactly its staff, nothing is written. Returns how many it removed.
 */
export async function RepairWorldMemberships(ctx: IntegrationCheckContext, organizations: readonly WorldOrganizationMembers[]): Promise<number> {
    let removed = 0;
    for (const organization of organizations) {
        const allowed = new Set(organization.UserIDs.map((id) => id.toLowerCase()));
        const rows = await FindRows<{ ID: string; UserID: string }>(
            ctx,
            CredentialingEntity.OrganizationMembership,
            `AccreditingOrganizationID = '${Quote(organization.OrganizationID)}'`,
            ['ID', 'UserID'],
        );
        for (const row of rows) {
            if (allowed.has(row.UserID.toLowerCase())) {
                continue;
            }
            const membership = await ctx.Provider.GetEntityObject<MembershipEntity>(CredentialingEntity.OrganizationMembership, ctx.User);
            Assert(await membership.InnerLoad(CompositeKey.FromID(row.ID)), `loading stray membership ${row.ID} of ${organization.Label}`);
            Assert(await membership.Delete(), `removing stray membership ${row.ID} of ${organization.Label}: ${membership.LatestResult?.CompleteMessage ?? 'no reason given'}`);
            removed++;
        }
    }
    return removed;
}
