/**
 * The organization accreditation world (layering plan Task 27):
 *
 * - Seeds `Sample Facility Accreditation` (`SFA`) in OrgA (`ProgramType = 'Accreditation'`,
 *   `SubjectType = 'Organization'`, Active `2026`, CommitteeA, all five optional stages enabled:
 *   `Screening`, `Site Visit`, `Team Report`, `Response to Report` with a 14-day response window,
 *   and `Executive Sign-Off`).
 * - Seeds two Organization subjects of its own (never touching existing world subjects):
 *   1. `Sample Accreditation Facility` (`applicant.facility@example.test`, persona
 *      `applicant-facility`), with Common organization + active child site `Sample Accreditation
 *      Facility — East Campus`, ready for end-to-end invite -> submit -> review -> site visit ->
 *      team report -> response -> committee -> sign -> monitoring walks.
 *   2. `Sample Conditioned Facility` (`applicant.conditioned@example.test`), with Common
 *      organization + active child site `Sample Conditioned Facility — West Wing` and a completed
 *      accreditation lifecycle (`Site Visit` team, `SiteVisit` Completed, `TeamReport` Released,
 *      `ReportResponse`, `Decision` Signed with `"Accredited with conditions"`, `DecisionCondition`
 *      Open linked to standard `1.1`, `Credential` `SFA-2026-00001` `Conditional` with
 *      `CredentialScope`).
 *
 * Every step is idempotent: re-running `LoadWorld` / `seed:dev` finds all rows and writes nothing.
 */
import type { BaseEntity, UserInfo } from '@memberjunction/core';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonOrganizationEntity } from '@mj-biz-apps/common-entities';
import {
    CredentialingEntity,
    CredentialRules,
    CycleRules,
    type OptionalStage,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCredentialScopeEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingDecisionConditionEntity,
    mjBizAppsCredentialingDecisionConditionStandardEntity,
    mjBizAppsCredentialingDecisionEntity,
    mjBizAppsCredentialingDecisionScopeEntity,
    mjBizAppsCredentialingOrganizationReviewerEntity,
    mjBizAppsCredentialingProgramVersionStageEntity,
    mjBizAppsCredentialingReportResponseEntity,
    mjBizAppsCredentialingReviewAssignmentEntity,
    mjBizAppsCredentialingReviewAssignmentSectionEntity,
    mjBizAppsCredentialingReviewTeamEntity,
    mjBizAppsCredentialingSiteVisitEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
    mjBizAppsCredentialingTeamReportEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave } from '../wire.js';
import { GetApplicantWorldWriter, type ApplicantWorldScope } from './applicant-world.js';
import type { ProgramTree, ProgramTreeSpec } from './program-tree.js';
import type { WorldCommittee, WorldData, WorldOrganization, WorldUsers } from './world.js';

export const ACCREDITATION_PROGRAM_NAME = 'Sample Facility Accreditation';
export const ACCREDITATION_FACILITY_NAME = 'Sample Accreditation Facility';
export const ACCREDITATION_FACILITY_SITE_NAME = 'Sample Accreditation Facility — East Campus';
export const ACCREDITATION_CONDITIONED_NAME = 'Sample Conditioned Facility';
export const ACCREDITATION_CONDITIONED_SITE_NAME = 'Sample Conditioned Facility — West Wing';
export const APPLICANT_FACILITY_EMAIL = 'applicant.facility@example.test';
export const APPLICANT_CONDITIONED_EMAIL = 'applicant.conditioned@example.test';
export const REVIEWER_FACILITY_EMAIL = 'reviewer.facility@example.test';

const COMMON_ORGANIZATIONS_ENTITY = 'MJ_BizApps_Common: Organizations';
const APPLICANT_ROLE = 'Credentialing Applicant';
const REVIEWER_ROLE = 'Credentialing Reviewer';
const COMMITTEE_ROLE = 'Credentialing Committee';
const SIGNATORY_A_EMAIL = 'signatory.a@example.test';
const SIGNATORY_A_TITLE = 'Executive Director';

const ALL_OPTIONAL_STAGES: readonly { StageCode: OptionalStage; WindowDays: number | null }[] = [
    { StageCode: 'Screening', WindowDays: null },
    { StageCode: 'Site Visit', WindowDays: null },
    { StageCode: 'Team Report', WindowDays: null },
    { StageCode: 'Response to Report', WindowDays: 14 },
    { StageCode: 'Executive Sign-Off', WindowDays: null },
];

export interface WorldAccreditationOrganization {
    SubjectID: string;
    DisplayName: string;
    CommonOrganizationID: string;
    ChildSiteOrganizationID: string;
    ChildSiteName: string;
    ContactUser: UserInfo;
}

export interface WorldAccreditation {
    WalkFacility: WorldAccreditationOrganization;
    ConditionedFacility: WorldAccreditationOrganization;
    ConditionedApplicationID: string;
    ConditionedReviewTeamID: string;
    ConditionedSiteVisitID: string;
    ConditionedTeamReportID: string;
    ConditionedReportResponseID: string;
    ConditionedDecisionID: string;
    ConditionedConditionID: string;
    ConditionedCredentialID: string;
    ConditionedCredentialNumber: string;
}

export interface AccreditationWorldHelpers {
    EnsureUser(ctx: IntegrationCheckContext, email: string, lastName: string, roleNames: readonly string[], firstName: string): Promise<UserInfo>;
    EnsureCredentialingApplication(ctx: IntegrationCheckContext, user: UserInfo): Promise<void>;
}

/** Program specification for `Sample Facility Accreditation` (Organization subjects, Active 2026). */
export function AccreditationProgramSpec(orgA: WorldOrganization, committee: WorldCommittee): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: orgA.ID,
        Program: {
            Name: ACCREDITATION_PROGRAM_NAME,
            ProgramType: 'Accreditation',
            SubjectType: 'Organization',
            SubjectNoun: 'facility',
            CredentialPrefix: 'SFA',
            Description: 'Sample organization accreditation program with all optional stages enabled.',
        },
        Version: { Label: '2026', CommitteeID: committee.ID },
        Sections: [
            {
                Number: '1',
                Name: 'Governance',
                Sequence: 1,
                Standards: [
                    {
                        Code: '1.1',
                        Statement: 'The facility maintains a documented governing body and safety oversight charter.',
                        ResponseType: 'Narrative',
                        Sequence: 1,
                    },
                    {
                        Code: '1.2',
                        Statement: 'The facility attests that all licensed clinical directors hold current credentials.',
                        ResponseType: 'Attestation',
                        Sequence: 2,
                    },
                ],
            },
            {
                Number: '2',
                Name: 'Facility Operations',
                Sequence: 2,
                Standards: [
                    {
                        Code: '2.1',
                        Statement: 'The facility describes its infection-control and incident-reporting procedures.',
                        ResponseType: 'Narrative',
                        Sequence: 1,
                    },
                ],
            },
        ],
        DocumentRequirements: [
            { Name: 'Facility safety manual', IsRequired: false, SensitivityPolicy: 'Normal', Sequence: 1 },
        ],
    };
}

/**
 * Enables all five optional stages (`Screening`, `Site Visit`, `Team Report`, `Response to Report`
 * with a 14-day window, and `Executive Sign-Off`) on the Draft version before activation.
 */
export async function ConfigureAccreditationVersion(ctx: IntegrationCheckContext, tree: ProgramTree): Promise<void> {
    const existing = await FindRows<{ StageCode: string }>(
        ctx,
        CredentialingEntity.ProgramVersionStage,
        `ProgramVersionID = '${Quote(tree.Version.ID)}'`,
        ['StageCode'],
    );
    const present = new Set(existing.map((r) => r.StageCode));
    for (const stage of ALL_OPTIONAL_STAGES) {
        if (present.has(stage.StageCode)) continue;
        const row = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingProgramVersionStageEntity>(
            CredentialingEntity.ProgramVersionStage,
            ctx.User,
        );
        row.NewRecord();
        row.ProgramVersionID = tree.Version.ID;
        row.StageCode = stage.StageCode;
        row.WindowDays = stage.WindowDays;
        await RequireSave(row, `stage ${stage.StageCode} for ${ACCREDITATION_PROGRAM_NAME}`);
    }
    tree.Version.RequiresScreening = true;
    tree.Version.RequiresExecutiveApproval = true;
    tree.Version.PassiveApprovalWindowDays = 14;
    tree.Version.CredentialTermMonths = 36;
    tree.Version.RenewalLeadDays = 180;
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

function utcToday(): Date {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function addDaysUtc(base: Date, days: number): Date {
    return new Date(base.getTime() + days * 86_400_000);
}

interface FoundOrgSubject {
    Subject: { ID: string; PartyRecordID: string | null } | null;
    CommonOrgID: string | null;
    ChildSiteID: string | null;
    HasContact: boolean;
}

async function findOrgSubject(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    displayName: string,
    siteName: string,
    contactUserID: string,
): Promise<FoundOrgSubject> {
    const subjects = await FindRows<{ ID: string; PartyRecordID: string | null }>(
        ctx,
        CredentialingEntity.Subject,
        `AccreditingOrganizationID = '${Quote(accreditingOrganizationID)}' AND DisplayName = '${Quote(displayName)}'`,
        ['ID', 'PartyRecordID'],
    );
    const subject = subjects[0] ?? null;
    const orgs = await FindRows<{ ID: string }>(
        ctx,
        COMMON_ORGANIZATIONS_ENTITY,
        `Name = '${Quote(displayName)}'`,
        ['ID'],
    );
    const commonOrgID = subject?.PartyRecordID ?? orgs[0]?.ID ?? null;
    const childSites =
        commonOrgID == null
            ? []
            : await FindRows<{ ID: string }>(
                  ctx,
                  COMMON_ORGANIZATIONS_ENTITY,
                  `ParentID = '${Quote(commonOrgID)}' AND Name = '${Quote(siteName)}' AND Status = 'Active'`,
                  ['ID'],
              );
    const contacts =
        subject == null
            ? []
            : await FindRows<{ ID: string }>(
                  ctx,
                  CredentialingEntity.SubjectContact,
                  `SubjectID = '${Quote(subject.ID)}' AND UserID = '${Quote(contactUserID)}'`,
                  ['ID'],
              );
    return {
        Subject: subject,
        CommonOrgID: commonOrgID,
        ChildSiteID: childSites[0]?.ID ?? null,
        HasContact: contacts.length > 0,
    };
}

async function ensureOrganizationSubject(
    ctx: IntegrationCheckContext,
    spec: {
        AccreditingOrganizationID: string;
        DisplayName: string;
        SiteName: string;
        Email: string;
        ContactUser: UserInfo;
        InvitedBy: UserInfo;
    },
): Promise<WorldAccreditationOrganization> {
    const orgEntity = ctx.Provider.EntityByName(COMMON_ORGANIZATIONS_ENTITY);
    Assert(orgEntity != null, `${COMMON_ORGANIZATIONS_ENTITY} entity is registered`);

    let found = await findOrgSubject(ctx, spec.AccreditingOrganizationID, spec.DisplayName, spec.SiteName, spec.ContactUser.ID);
    const complete =
        found.Subject != null &&
        found.Subject.PartyRecordID != null &&
        found.CommonOrgID != null &&
        found.ChildSiteID != null &&
        found.HasContact;

    if (!complete) {
        const writer = GetApplicantWorldWriter();
        if (writer == null) {
            throw new Error(
                `The accreditation world (${spec.DisplayName}) is incomplete, and it is written only on the server transport: run ` +
                    `MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-15 - Applicant world" first.`,
            );
        }
        const system = writer.WriterUser();
        await writer.Run(ctx.Provider, async (scope: ApplicantWorldScope) => {
            let parentOrgID = found.CommonOrgID;
            if (parentOrgID == null) {
                const parentOrg = await newRecord<mjBizAppsCommonOrganizationEntity>(ctx, COMMON_ORGANIZATIONS_ENTITY, system);
                parentOrg.Name = spec.DisplayName;
                parentOrg.Email = spec.Email;
                parentOrg.Status = 'Active';
                await scope.Save(parentOrg);
                parentOrgID = parentOrg.ID;
            }
            if (found.ChildSiteID == null) {
                const siteOrg = await newRecord<mjBizAppsCommonOrganizationEntity>(ctx, COMMON_ORGANIZATIONS_ENTITY, system);
                siteOrg.Name = spec.SiteName;
                siteOrg.ParentID = parentOrgID;
                siteOrg.Status = 'Active';
                await scope.Save(siteOrg);
            }
            let subjectID = found.Subject?.ID ?? null;
            if (subjectID == null) {
                const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, system);
                subject.AccreditingOrganizationID = spec.AccreditingOrganizationID;
                subject.SubjectType = 'Organization';
                subject.DisplayName = spec.DisplayName;
                subject.PrimaryEmail = spec.Email;
                subject.Status = 'Active';
                subject.PartyEntityID = orgEntity.ID;
                subject.PartyRecordID = parentOrgID;
                await scope.Save(subject);
                subjectID = subject.ID;
            } else if (found.Subject != null && found.Subject.PartyRecordID == null) {
                const subject = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(CredentialingEntity.Subject, system);
                Assert(await subject.Load(found.Subject.ID), `loading subject ${spec.DisplayName}`);
                subject.PartyEntityID = orgEntity.ID;
                subject.PartyRecordID = parentOrgID;
                await scope.Save(subject);
            }
            if (!found.HasContact) {
                await writer.LockSubject(subjectID, ctx.Provider);
                const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, system);
                contact.SubjectID = subjectID;
                contact.UserID = spec.ContactUser.ID;
                contact.ContactRole = 'Primary';
                contact.InvitedByUserID = spec.InvitedBy.ID;
                contact.LastInvitedAt = new Date();
                await scope.Save(contact);
            }
        });
        found = await findOrgSubject(ctx, spec.AccreditingOrganizationID, spec.DisplayName, spec.SiteName, spec.ContactUser.ID);
        Assert(
            found.Subject != null && found.CommonOrgID != null && found.ChildSiteID != null && found.HasContact,
            `${spec.DisplayName} is complete after writing`,
        );
    }

    return {
        SubjectID: found.Subject!.ID,
        DisplayName: spec.DisplayName,
        CommonOrganizationID: found.CommonOrgID!,
        ChildSiteOrganizationID: found.ChildSiteID!,
        ChildSiteName: spec.SiteName,
        ContactUser: spec.ContactUser,
    };
}

async function ensureFacilityReviewer(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    reviewer: UserInfo,
    invitedBy: UserInfo,
): Promise<void> {
    const existing = await FindRows<{ ID: string }>(
        ctx,
        CredentialingEntity.OrganizationReviewer,
        `AccreditingOrganizationID = '${Quote(accreditingOrganizationID)}' AND UserID = '${Quote(reviewer.ID)}'`,
        ['ID'],
    );
    if (existing.length > 0) return;

    const writer = GetApplicantWorldWriter();
    if (writer == null) {
        throw new Error(
            `The accreditation world reviewer is incomplete, and it is written only on the server transport: run ` +
                `MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-15 - Applicant world" first.`,
        );
    }
    const system = writer.WriterUser();
    await writer.Run(ctx.Provider, async (scope) => {
        const row = await newRecord<mjBizAppsCredentialingOrganizationReviewerEntity>(ctx, CredentialingEntity.OrganizationReviewer, system);
        row.AccreditingOrganizationID = accreditingOrganizationID;
        row.UserID = reviewer.ID;
        row.IsActive = true;
        row.InvitedByUserID = invitedBy.ID;
        await scope.Save(row);
    });
}

interface ConditionedSeedResult {
    ApplicationID: string;
    ReviewTeamID: string;
    SiteVisitID: string;
    TeamReportID: string;
    ReportResponseID: string;
    DecisionID: string;
    ConditionID: string;
    CredentialID: string;
    CredentialNumber: string;
}

async function findConditionedSeed(
    ctx: IntegrationCheckContext,
    program: ProgramTree,
    facility: WorldAccreditationOrganization,
): Promise<ConditionedSeedResult | null> {
    const creds = await FindRows<{ ID: string; CredentialNumber: string; IssuingApplicationID: string | null }>(
        ctx,
        CredentialingEntity.Credential,
        `SubjectID = '${Quote(facility.SubjectID)}' AND ProgramID = '${Quote(program.Program.ID)}'`,
        ['ID', 'CredentialNumber', 'IssuingApplicationID'],
    );
    if (creds.length === 0) {
        return null;
    }
    const appID = creds[0].IssuingApplicationID ?? '';
    Assert(appID.length > 0, 'Sample Conditioned Facility credential has IssuingApplicationID');
    const [teams, visits, reports, decisions] = await Promise.all([
        FindRows<{ ID: string }>(ctx, CredentialingEntity.ReviewTeam, `ApplicationID = '${Quote(appID)}' AND Kind = 'Site Visit'`, ['ID']),
        FindRows<{ ID: string }>(ctx, CredentialingEntity.SiteVisit, `ApplicationID = '${Quote(appID)}'`, ['ID']),
        FindRows<{ ID: string }>(ctx, CredentialingEntity.TeamReport, `ApplicationID = '${Quote(appID)}'`, ['ID']),
        FindRows<{ ID: string }>(ctx, CredentialingEntity.Decision, `ApplicationID = '${Quote(appID)}'`, ['ID']),
    ]);
    Assert(
        teams.length === 1 && visits.length === 1 && reports.length === 1 && decisions.length === 1,
        'Sample Conditioned Facility accreditation artifacts exist',
    );
    const [responses, conditions] = await Promise.all([
        FindRows<{ ID: string }>(ctx, CredentialingEntity.ReportResponse, `TeamReportID = '${Quote(reports[0].ID)}'`, ['ID']),
        FindRows<{ ID: string }>(ctx, CredentialingEntity.DecisionCondition, `DecisionID = '${Quote(decisions[0].ID)}'`, ['ID']),
    ]);
    Assert(responses.length === 1 && conditions.length >= 1, 'Sample Conditioned Facility response and condition exist');
    return {
        ApplicationID: appID,
        ReviewTeamID: teams[0].ID,
        SiteVisitID: visits[0].ID,
        TeamReportID: reports[0].ID,
        ReportResponseID: responses[0].ID,
        DecisionID: decisions[0].ID,
        ConditionID: conditions[0].ID,
        CredentialID: creds[0].ID,
        CredentialNumber: creds[0].CredentialNumber,
    };
}

async function ensureConditionedSeed(
    ctx: IntegrationCheckContext,
    program: ProgramTree,
    facility: WorldAccreditationOrganization,
    facilityReviewer: UserInfo,
    signatory: UserInfo,
    staffA: UserInfo,
): Promise<ConditionedSeedResult> {
    const existing = await findConditionedSeed(ctx, program, facility);
    if (existing != null) {
        return existing;
    }
    const writer = GetApplicantWorldWriter();
    if (writer == null) {
        throw new Error(
            `The accreditation world (${facility.DisplayName}) is incomplete, and it is written only on the server transport: run ` +
                `MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-15 - Applicant world" first.`,
        );
    }

    const outcomes = await FindRows<{ ID: string; Code: string }>(
        ctx,
        CredentialingEntity.ProgramOutcome,
        `ProgramID = '${Quote(program.Program.ID)}' AND Code = 'accredited-with-conditions'`,
        ['ID', 'Code'],
    );
    Assert(outcomes.length === 1, `${ACCREDITATION_PROGRAM_NAME} has outcome accredited-with-conditions`);
    const conditionalOutcomeID = outcomes[0].ID;

    const system = writer.WriterUser();
    const today = utcToday();
    const issuedOn = addDaysUtc(today, -30);
    const expiresOn = CredentialRules.ExpiresOn(issuedOn, 36);
    const conditionDueOn = addDaysUtc(today, 90);
    const credentialNumber = CredentialRules.Number(program.Program.CredentialPrefix, program.Version.Label, 1);
    const firstStandard = program.Sections[0].Standards[0];

    return writer.Run(ctx.Provider, async (scope) => {
        await writer.LockSubject(facility.SubjectID, ctx.Provider);

        const app = await newRecord<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, system);
        app.SubjectID = facility.SubjectID;
        app.ProgramVersionID = program.Version.ID;
        app.Kind = 'Initial';
        app.Status = 'Decided';
        app.IsHistorical = false;
        app.SubmittedAt = addDaysUtc(issuedOn, -20);
        app.SubmissionDispatchedAt = app.SubmittedAt;
        app.SubmittedByUserID = facility.ContactUser.ID;
        app.StageEnteredAt = issuedOn;
        app.DecidedAt = issuedOn;
        await scope.Save(app);

        for (const standard of program.Sections.flatMap((s) => s.Standards)) {
            const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, system);
            resp.ApplicationID = app.ID;
            resp.StandardID = standard.ID;
            resp.SubjectID = facility.SubjectID;
            resp.Status = 'Confirmed';
            resp.AuthorType = 'Human';
            resp.SelfAssessment = 'Met';
            resp.ResponseText = `${standard.Code}: confirmed facility governance and operations response.`;
            resp.ConfirmedByUserID = facility.ContactUser.ID;
            resp.ConfirmedAt = addDaysUtc(issuedOn, -21);
            await scope.Save(resp);
        }

        const team = await newRecord<mjBizAppsCredentialingReviewTeamEntity>(ctx, CredentialingEntity.ReviewTeam, system);
        team.ApplicationID = app.ID;
        team.SubjectID = facility.SubjectID;
        team.Kind = 'Site Visit';
        team.Name = 'Facility Site Visit Team';
        team.Status = 'Complete';
        await scope.Save(team);

        const assignment = await newRecord<mjBizAppsCredentialingReviewAssignmentEntity>(ctx, CredentialingEntity.ReviewAssignment, system);
        assignment.ApplicationID = app.ID;
        assignment.SubjectID = facility.SubjectID;
        assignment.ReviewerUserID = facilityReviewer.ID;
        assignment.ReviewerNumber = 1;
        assignment.ReviewTeamID = team.ID;
        assignment.Role = 'Chair';
        assignment.Status = 'Complete';
        assignment.AssignedByUserID = staffA.ID;
        assignment.ConflictAttestedAt = addDaysUtc(issuedOn, -15);
        await scope.Save(assignment);

        const assignSection = await newRecord<mjBizAppsCredentialingReviewAssignmentSectionEntity>(ctx, CredentialingEntity.ReviewAssignmentSection, system);
        assignSection.ReviewAssignmentID = assignment.ID;
        assignSection.SectionID = program.Sections[0].Section.ID;
        assignSection.SubjectID = facility.SubjectID;
        await scope.Save(assignSection);

        const visit = await newRecord<mjBizAppsCredentialingSiteVisitEntity>(ctx, CredentialingEntity.SiteVisit, system);
        visit.ApplicationID = app.ID;
        visit.SubjectID = facility.SubjectID;
        visit.ReviewTeamID = team.ID;
        visit.StartsAt = addDaysUtc(issuedOn, -12);
        visit.EndsAt = new Date(visit.StartsAt.getTime() + 4 * 3600_000);
        visit.Format = 'On Site';
        visit.Location = facility.ChildSiteName;
        visit.Agenda = 'Facility safety walkthrough and governance review.';
        visit.Status = 'Completed';
        visit.CompletedAt = visit.EndsAt;
        await scope.Save(visit);

        const report = await newRecord<mjBizAppsCredentialingTeamReportEntity>(ctx, CredentialingEntity.TeamReport, system);
        report.ApplicationID = app.ID;
        report.SubjectID = facility.SubjectID;
        report.ReviewTeamID = team.ID;
        report.Body = 'The site visit team confirmed core clinical safety practices with one follow-up condition on quarterly audit reporting.';
        report.Status = 'Released';
        report.SubmittedByUserID = facilityReviewer.ID;
        report.SubmittedAt = addDaysUtc(issuedOn, -10);
        report.ReleasedByUserID = staffA.ID;
        report.ReleasedAt = addDaysUtc(issuedOn, -9);
        await scope.Save(report);

        const response = await newRecord<mjBizAppsCredentialingReportResponseEntity>(ctx, CredentialingEntity.ReportResponse, system);
        response.TeamReportID = report.ID;
        response.ApplicationID = app.ID;
        response.SubjectID = facility.SubjectID;
        response.Body = 'We accept the site visit findings and will submit our quarterly infection-control audit report.';
        response.SubmittedByUserID = facility.ContactUser.ID;
        response.SubmittedAt = addDaysUtc(issuedOn, -5);
        await scope.Save(response);

        const decision = await newRecord<mjBizAppsCredentialingDecisionEntity>(ctx, CredentialingEntity.Decision, system);
        decision.ApplicationID = app.ID;
        decision.SubjectID = facility.SubjectID;
        decision.Status = 'Draft';
        decision.Outcome = 'Approved';
        decision.ProgramOutcomeID = conditionalOutcomeID;
        decision.EffectiveDate = issuedOn;
        decision.Conditions = 'Submit quarterly infection-control audit protocol.';
        decision.LetterText = 'This letter confirms that your application for Sample Facility Accreditation has been approved. You are Accredited with conditions.';
        await scope.Save(decision);

        const condition = await newRecord<mjBizAppsCredentialingDecisionConditionEntity>(ctx, CredentialingEntity.DecisionCondition, system);
        condition.DecisionID = decision.ID;
        condition.SubjectID = facility.SubjectID;
        condition.Sequence = 1;
        condition.Body = 'Submit quarterly infection-control audit protocol.';
        condition.DueOn = conditionDueOn;
        condition.Status = 'Open';
        await scope.Save(condition);

        const condStd = await newRecord<mjBizAppsCredentialingDecisionConditionStandardEntity>(ctx, CredentialingEntity.DecisionConditionStandard, system);
        condStd.DecisionConditionID = condition.ID;
        condStd.SubjectID = facility.SubjectID;
        condStd.StandardLineageKey = firstStandard.LineageKey;
        await scope.Save(condStd);

        const decScope = await newRecord<mjBizAppsCredentialingDecisionScopeEntity>(ctx, CredentialingEntity.DecisionScope, system);
        decScope.DecisionID = decision.ID;
        decScope.SubjectID = facility.SubjectID;
        decScope.OrganizationID = facility.ChildSiteOrganizationID;
        decScope.Label = facility.ChildSiteName;
        await scope.Save(decScope);

        decision.Status = 'Signed';
        decision.SignedByUserID = signatory.ID;
        decision.SignedAt = issuedOn;
        decision.SignerName = `${signatory.FirstName ?? 'Signatory'} ${signatory.LastName ?? 'A'}`.trim();
        decision.SignerTitle = SIGNATORY_A_TITLE;
        await scope.Save(decision);

        const credential = await newRecord<mjBizAppsCredentialingCredentialEntity>(ctx, CredentialingEntity.Credential, system);
        credential.SubjectID = facility.SubjectID;
        credential.ProgramID = program.Program.ID;
        credential.IssuingApplicationID = app.ID;
        credential.CredentialNumber = credentialNumber;
        credential.SequenceNumber = 1;
        credential.VersionLabel = program.Version.Label;
        credential.Status = 'Active';
        credential.Standing = 'Conditional';
        credential.IssuedOn = issuedOn;
        credential.ExpiresOn = expiresOn;
        credential.IssuingSource = 'Application';
        await scope.Save(credential);

        const credScope = await newRecord<mjBizAppsCredentialingCredentialScopeEntity>(ctx, CredentialingEntity.CredentialScope, system);
        credScope.CredentialID = credential.ID;
        credScope.SubjectID = facility.SubjectID;
        credScope.OrganizationID = facility.ChildSiteOrganizationID;
        credScope.Label = facility.ChildSiteName;
        await scope.Save(credScope);

        const window = CycleRules.Window(expiresOn, 180, issuedOn);
        const cycle = await newRecord<mjBizAppsCredentialingCycleEntity>(ctx, CredentialingEntity.Cycle, system);
        cycle.CredentialID = credential.ID;
        cycle.SubjectID = facility.SubjectID;
        cycle.WindowOpensOn = window.OpensOn;
        cycle.WindowClosesOn = window.ClosesOn;
        cycle.Status = 'Pending';
        await scope.Save(cycle);

        return {
            ApplicationID: app.ID,
            ReviewTeamID: team.ID,
            SiteVisitID: visit.ID,
            TeamReportID: report.ID,
            ReportResponseID: response.ID,
            DecisionID: decision.ID,
            ConditionID: condition.ID,
            CredentialID: credential.ID,
            CredentialNumber: credential.CredentialNumber,
        };
    });
}

/**
 * Ensures the accreditation world (`Sample Facility Accreditation` + its two Organization subjects
 * and conditioned credential lifecycle) exists, idempotently. Never modifies existing world subjects.
 */
export async function EnsureAccreditationWorld(
    ctx: IntegrationCheckContext,
    helpers: AccreditationWorldHelpers,
    users: WorldUsers,
    data: WorldData,
): Promise<WorldAccreditation> {
    const ensure = async (email: string, lastName: string, role: string, firstName: string): Promise<UserInfo> => {
        const user = await helpers.EnsureUser(ctx, email, lastName, [role], firstName);
        await helpers.EnsureCredentialingApplication(ctx, user);
        return user;
    };

    const facilityContact = await ensure(APPLICANT_FACILITY_EMAIL, 'Facility', APPLICANT_ROLE, 'Applicant');
    const conditionedContact = await ensure(APPLICANT_CONDITIONED_EMAIL, 'Conditioned', APPLICANT_ROLE, 'Applicant');
    const facilityReviewer = await ensure(REVIEWER_FACILITY_EMAIL, 'Facility', REVIEWER_ROLE, 'Reviewer');
    const signatory = await ensure(SIGNATORY_A_EMAIL, 'A', COMMITTEE_ROLE, 'Signatory');

    await ensureFacilityReviewer(ctx, data.OrgA.ID, facilityReviewer, users.StaffA);

    const walkFacility = await ensureOrganizationSubject(ctx, {
        AccreditingOrganizationID: data.OrgA.ID,
        DisplayName: ACCREDITATION_FACILITY_NAME,
        SiteName: ACCREDITATION_FACILITY_SITE_NAME,
        Email: APPLICANT_FACILITY_EMAIL,
        ContactUser: facilityContact,
        InvitedBy: users.StaffA,
    });
    const conditionedFacility = await ensureOrganizationSubject(ctx, {
        AccreditingOrganizationID: data.OrgA.ID,
        DisplayName: ACCREDITATION_CONDITIONED_NAME,
        SiteName: ACCREDITATION_CONDITIONED_SITE_NAME,
        Email: APPLICANT_CONDITIONED_EMAIL,
        ContactUser: conditionedContact,
        InvitedBy: users.StaffA,
    });
    const seeded = await ensureConditionedSeed(
        ctx,
        data.AccreditationProgram,
        conditionedFacility,
        facilityReviewer,
        signatory,
        users.StaffA,
    );

    return {
        WalkFacility: walkFacility,
        ConditionedFacility: conditionedFacility,
        ConditionedApplicationID: seeded.ApplicationID,
        ConditionedReviewTeamID: seeded.ReviewTeamID,
        ConditionedSiteVisitID: seeded.SiteVisitID,
        ConditionedTeamReportID: seeded.TeamReportID,
        ConditionedReportResponseID: seeded.ReportResponseID,
        ConditionedDecisionID: seeded.DecisionID,
        ConditionedConditionID: seeded.ConditionID,
        ConditionedCredentialID: seeded.CredentialID,
        ConditionedCredentialNumber: seeded.CredentialNumber,
    };
}
