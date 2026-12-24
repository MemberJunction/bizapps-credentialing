/**
 * The world's two date steps for the release verification's browser walk (`docs/verification/`): the
 * programs staff build by hand in Organization A for that walk are named with {@link WALK_PROGRAM_PREFIX}.
 * Neither step can happen on the day in the product, and no development-only operation exists for them:
 *
 * - **the committee window passes** — a passive window is at least one day (`VersionSettingsRules`), so
 *   every walk application at `Committee` with its window still open has it closed, as the gate's and the
 *   issuance window are (`review-world.ts`);
 * - **the renewal window opens** — a credential issued on the day has its renewal window years away, so
 *   every `Pending` cycle of an `Active` walk credential whose window opens after today is moved to open
 *   today, and one pass of the renewal sweep runs over those credentials (server transport only), which
 *   opens the cycle and creates the renewal with its answers carried forward, as the renewal world does.
 *
 * Each is a direct write through the operation-only writer, Record Changes on, and only when due: a load
 * with no walk program, or nothing due, writes nothing. The client harness (`seed:dev`) has no writer and
 * skips both steps.
 */
import type { UserInfo } from '@memberjunction/core';
import { CompositeKey } from '@memberjunction/core';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingApplicationEntity, mjBizAppsCredentialingCycleEntity } from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote } from '../wire.js';
import { GetApplicantWorldWriter } from './applicant-world.js';

/** The name prefix of the programs built by hand for the release verification's browser walk. */
export const WALK_PROGRAM_PREFIX = 'Walk ';

/** What one walk step did. */
export interface WalkWorldCounts {
    WindowsClosed: number;
    RenewalWindowsOpened: number;
}

const SCHEMA = '[__mj_BizAppsCredentialing]';

function walkVersions(organizationID: string): string {
    return (
        `SELECT v.ID FROM ${SCHEMA}.[vwProgramVersions] v JOIN ${SCHEMA}.[vwPrograms] p ON p.ID = v.ProgramID ` +
        `WHERE p.AccreditingOrganizationID = '${Quote(organizationID)}' AND p.Name LIKE '${Quote(WALK_PROGRAM_PREFIX)}%'`
    );
}

function walkPrograms(organizationID: string): string {
    return `SELECT p.ID FROM ${SCHEMA}.[vwPrograms] p WHERE p.AccreditingOrganizationID = '${Quote(organizationID)}' AND p.Name LIKE '${Quote(WALK_PROGRAM_PREFIX)}%'`;
}

/** Today's date at 00:00 UTC (a cycle's window dates are UTC days). */
function utcToday(): Date {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}


/** Closes the committee window of every walk application at `Committee` whose window is still open. */
async function closeWalkWindows(ctx: IntegrationCheckContext, organizationID: string): Promise<number> {
    const due = await FindRows<{ ID: string }>(
        ctx,
        CredentialingEntity.Application,
        `Status = 'Committee' AND IsHistorical = 0 AND (CommitteeWindowClosesAt IS NULL OR CommitteeWindowClosesAt > GETUTCDATE()) AND ProgramVersionID IN (${walkVersions(organizationID)})`,
        ['ID'],
    );
    const writer = GetApplicantWorldWriter();
    if (due.length === 0 || writer == null) {
        return 0;
    }
    const user: UserInfo = writer.WriterUser();
    for (const row of due) {
        await writer.Run(ctx.Provider, async (scope) => {
            const application = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(CredentialingEntity.Application, user);
            Assert(await application.InnerLoad(CompositeKey.FromID(row.ID)), `loading walk application ${row.ID}`);
            const closesAt = application.CommitteeWindowClosesAt;
            if (closesAt == null || closesAt.getTime() > Date.now()) {
                application.CommitteeWindowClosesAt = new Date(Date.now() - 60_000);
                await scope.Save(application);
            }
        });
    }
    return due.length;
}

/**
 * Moves every `Pending` cycle of an `Active` walk credential whose window opens after today to open
 * today, then runs one renewal sweep pass over those credentials.
 */
async function openWalkRenewalWindows(ctx: IntegrationCheckContext, organizationID: string): Promise<number> {
    const today = utcToday();
    const due = await FindRows<{ ID: string; CredentialID: string }>(
        ctx,
        CredentialingEntity.Cycle,
        `Status = 'Pending' AND WindowOpensOn > CAST(GETUTCDATE() AS DATE) AND CredentialID IN ` +
            `(SELECT c.ID FROM ${SCHEMA}.[vwCredentials] c WHERE c.Status = 'Active' AND c.ProgramID IN (${walkPrograms(organizationID)}))`,
        ['ID', 'CredentialID'],
    );
    const writer = GetApplicantWorldWriter();
    if (due.length === 0 || writer == null) {
        return 0;
    }
    const user: UserInfo = writer.WriterUser();
    for (const row of due) {
        await writer.Run(ctx.Provider, async (scope) => {
            const cycle = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingCycleEntity>(CredentialingEntity.Cycle, user);
            Assert(await cycle.InnerLoad(CompositeKey.FromID(row.ID)), `loading walk cycle ${row.ID}`);
            if (cycle.Status === 'Pending' && cycle.WindowOpensOn.getTime() > today.getTime()) {
                cycle.WindowOpensOn = today;
                await scope.Save(cycle);
            }
        });
    }
    const sweep = writer.RunRenewalSweep;
    if (sweep != null) {
        await sweep(new Date(), due.map((r) => r.CredentialID));
    }
    return due.length;
}

/** Runs the walk's two date steps for `organizationID` (Organization A); a no-op when nothing is due. */
export async function EnsureWalkWorld(ctx: IntegrationCheckContext, organizationID: string): Promise<WalkWorldCounts> {
    return {
        WindowsClosed: await closeWalkWindows(ctx, organizationID),
        RenewalWindowsOpened: await openWalkRenewalWindows(ctx, organizationID),
    };
}
