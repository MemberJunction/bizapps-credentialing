import type { BaseEntity, UserInfo } from '@memberjunction/core';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import { CredentialingEntity, CredentialRules, CycleRules } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingStandardResponseEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote } from '../wire.js';
import { GetApplicantWorldWriter } from './applicant-world.js';
import type { ProgramTree, ProgramTreeSpec } from './program-tree.js';
import type { WorldCommittee, WorldOrganization, WorldSubject } from './world.js';

/** The program of the world credential whose renewal window is open (review plan Task 15). */
export const RENEWAL_PROGRAM_NAME = 'Sample Renewal Program';
/** The program of the world credential already past its expiry. */
export const LAPSED_PROGRAM_NAME = 'Sample Lapsed Program';

/** The term, lead and reminders of both renewal-world versions. */
export const RENEWAL_WORLD_TERM_MONTHS = 36;
export const RENEWAL_WORLD_LEAD_DAYS = 180;

/** One renewal-world credential of `Sample Applicant One`. */
export interface WorldRenewalCredential {
    CredentialID: string;
    CredentialNumber: string;
    IssuingApplicationID: string;
}

/** The renewal world: two credentials of `Sample Applicant One`, written once with dates relative to the first load. */
export interface WorldRenewals {
    /** On `Sample Renewal Program`: issued 34 months before the first load, so its window (180 days before expiry) is open. */
    InWindow: WorldRenewalCredential;
    /** On `Sample Lapsed Program`: issued 37 months before the first load, so it is a month past its expiry. */
    Lapsed: WorldRenewalCredential;
}

/** The specification of a renewal-world program: version `2026`, two standards (`1.1` Manual, `1.2` Prefill). */
export function RenewalWorldProgramSpec(org: WorldOrganization, committee: WorldCommittee, name: string, prefix: string): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: org.ID,
        Program: { Name: name, ProgramType: 'Recognition', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: prefix },
        Version: { Label: '2026', CommitteeID: committee.ID },
        Sections: [
            {
                Number: '1',
                Name: 'Practice',
                Sequence: 1,
                Standards: [
                    { Code: '1.1', Statement: 'The practice keeps a written incident log.', ResponseType: 'Narrative', IntakeMode: 'Manual', Sequence: 1 },
                    { Code: '1.2', Statement: 'Staff complete safety training every year.', ResponseType: 'Narrative', IntakeMode: 'Prefill', Sequence: 2 },
                ],
            },
        ],
        DocumentRequirements: [],
    };
}

/** What a renewal-world version is set to before activation (no executive approval, carry-forward on). */
export function ConfigureRenewalWorldVersion(tree: ProgramTree): void {
    tree.Version.RequiresExecutiveApproval = false;
    tree.Version.CredentialTermMonths = RENEWAL_WORLD_TERM_MONTHS;
    tree.Version.RenewalLeadDays = RENEWAL_WORLD_LEAD_DAYS;
    tree.Version.ExpiryReminderLeadDays = '90,30';
    tree.Version.AutoCarryForwardOnRenewal = true;
}

function utcToday(): Date {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

/**
 * `subject`'s credential on `program`, issued `monthsAgo` months before the first load: found when it
 * exists (a later load leaves it, and what the sweep did to it, alone); otherwise written in one
 * operation write as the system user — the decided application it was issued from with a confirmed
 * answer to every standard, the credential (`{PREFIX}-2026-00001`) and its Pending cycle — the one
 * direct write of the renewal world, as no operation issues a credential dated in the past.
 */
async function ensureCredential(ctx: IntegrationCheckContext, subject: WorldSubject, program: ProgramTree, monthsAgo: number): Promise<WorldRenewalCredential> {
    const found = await FindRows<{ ID: string; CredentialNumber: string; IssuingApplicationID: string | null }>(
        ctx,
        CredentialingEntity.Credential,
        `SubjectID = '${Quote(subject.ID)}' AND ProgramID = '${Quote(program.Program.ID)}'`,
        ['ID', 'CredentialNumber', 'IssuingApplicationID'],
    );
    if (found.length > 0) {
        Assert(found.length === 1 && found[0].IssuingApplicationID != null, `${program.Program.Name}: Sample Applicant One holds exactly its one world credential`);
        return { CredentialID: found[0].ID, CredentialNumber: found[0].CredentialNumber, IssuingApplicationID: found[0].IssuingApplicationID ?? '' };
    }
    const writer = GetApplicantWorldWriter();
    if (writer == null) {
        throw new Error(
            `The renewal world credential on ${program.Program.Name} is written only on the server transport: run ` +
                `MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-15 - Applicant world" first.`,
        );
    }
    const user = writer.WriterUser();
    const issuedOn = CredentialRules.ExpiresOn(utcToday(), -monthsAgo);
    const expiresOn = CredentialRules.ExpiresOn(issuedOn, RENEWAL_WORLD_TERM_MONTHS);
    const number = CredentialRules.Number(program.Program.CredentialPrefix, program.Version.Label, 1);
    return writer.Run(ctx.Provider, async (scope) => {
        await writer.LockSubject(subject.ID, ctx.Provider);
        const application = await newRecord<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, user);
        application.SubjectID = subject.ID;
        application.ProgramVersionID = program.Version.ID;
        application.Status = 'Decided';
        application.IsHistorical = false;
        application.SubmittedAt = new Date(issuedOn.getTime() - 45 * 86_400_000);
        // Decided long ago: its submission was handled then (see review-world.ts), so MJAPI's durable dispatch leaves it alone.
        application.SubmissionDispatchedAt = application.SubmittedAt;
        application.SubmittedByUserID = subject.Contacts[0].ID;
        application.StageEnteredAt = issuedOn;
        application.DecidedAt = issuedOn;
        await scope.Save(application);
        for (const standard of program.Sections.flatMap((s) => s.Standards)) {
            const response = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, user);
            response.ApplicationID = application.ID;
            response.StandardID = standard.ID;
            response.SubjectID = subject.ID;
            response.Status = 'Confirmed';
            response.AuthorType = 'Human';
            response.ResponseText = `${standard.Code}: our ${program.Program.Name} answer, confirmed when the credential was issued.`;
            response.ConfirmedByUserID = subject.Contacts[0].ID;
            response.ConfirmedAt = new Date(issuedOn.getTime() - 50 * 86_400_000);
            await scope.Save(response);
        }
        const credential = await newRecord<mjBizAppsCredentialingCredentialEntity>(ctx, CredentialingEntity.Credential, user);
        credential.SubjectID = subject.ID;
        credential.ProgramID = program.Program.ID;
        credential.IssuingApplicationID = application.ID;
        credential.CredentialNumber = number;
        credential.SequenceNumber = 1;
        credential.VersionLabel = program.Version.Label;
        credential.Status = 'Active';
        credential.IssuedOn = issuedOn;
        credential.ExpiresOn = expiresOn;
        credential.IssuingSource = 'Application';
        await scope.Save(credential);
        const window = CycleRules.Window(expiresOn, RENEWAL_WORLD_LEAD_DAYS, issuedOn);
        const cycle = await newRecord<mjBizAppsCredentialingCycleEntity>(ctx, CredentialingEntity.Cycle, user);
        cycle.CredentialID = credential.ID;
        cycle.SubjectID = subject.ID;
        cycle.WindowOpensOn = window.OpensOn;
        cycle.WindowClosesOn = window.ClosesOn;
        cycle.Status = 'Pending';
        cycle.OpenedAt = null;
        cycle.ClosedAt = null;
        cycle.LastReminderLeadDays = null;
        await scope.Save(cycle);
        return { CredentialID: credential.ID, CredentialNumber: number, IssuingApplicationID: application.ID };
    });
}

/**
 * The renewal world (review plan Task 15): `Sample Applicant One`'s credential on `Sample Renewal
 * Program` inside its renewal window and its credential on `Sample Lapsed Program` past its expiry,
 * then one pass of the renewal sweep over those two credentials (server transport only), which opens
 * both cycles, creates both renewals with their answers carried forward, expires the lapsed one and
 * queues the reminder that is due. A later load finds everything and the pass does nothing new.
 */
export async function EnsureRenewalWorld(ctx: IntegrationCheckContext, subjectOne: WorldSubject, renewalProgram: ProgramTree, lapsedProgram: ProgramTree): Promise<WorldRenewals> {
    const inWindow = await ensureCredential(ctx, subjectOne, renewalProgram, 34);
    const lapsed = await ensureCredential(ctx, subjectOne, lapsedProgram, 37);
    const sweep = GetApplicantWorldWriter()?.RunRenewalSweep;
    if (sweep != null) {
        await sweep(new Date(), [inWindow.CredentialID, lapsed.CredentialID]);
    }
    return { InWindow: inWindow, Lapsed: lapsed };
}
