/**
 * `cred-applicant-world` (`CRD-15 - Applicant world`) — verifies the full B2 applicant world
 * (five subjects across OrgA and OrgB, party records, contacts, roles, application grants, Draft
 * applications on Active versions, reading sources), proves reloading `LoadWorld` creates nothing, and
 * holds every world subject to exactly its world applications and credentials (review plan Task 14).
 *
 * Server transport (`mj test run --name "CRD-15 - Applicant world"`), because the applicant world is
 * written on the server transport through `OperationWrite`. Every RunView passes `IgnoreMaxRows: true`.
 */
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import { CREDENTIALING_APPLICANT_ROLE, CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { CountRows, FindRows, Quote } from '../wire.js';
import { GetOrLoadWorld, LoadWorld } from '../world/load-world.js';
import type { CredentialingWorld, WorldSubject } from '../world/world.js';

interface StoredSubjectRow {
    ID: string;
    AccreditingOrganizationID: string;
    SubjectType: string;
    DisplayName: string;
    PrimaryEmail: string;
    Status: string;
    PartyEntityID: string | null;
    PartyRecordID: string | null;
}

interface StoredContactRow {
    ID: string;
    UserID: string;
    ContactRole: string;
}

const COUNTED_WORLD_ENTITIES: readonly string[] = [
    CredentialingEntity.Subject,
    CredentialingEntity.SubjectContact,
    CredentialingEntity.Application,
    CredentialingEntity.StandardResponse,
    CredentialingEntity.EvidenceDocument,
    CredentialingEntity.ResponseSource,
    CredentialingEntity.AccreditingOrganization,
    CredentialingEntity.Program,
    CredentialingEntity.ProgramVersion,
    CredentialingEntity.Section,
    CredentialingEntity.Standard,
    CredentialingEntity.DocumentRequirement,
    CredentialingEntity.ProgramVersionStage,
    CredentialingEntity.ProgramOutcome,
    CredentialingEntity.ReviewTeam,
    CredentialingEntity.SiteVisit,
    CredentialingEntity.TeamReport,
    CredentialingEntity.ReportResponse,
    CredentialingEntity.Decision,
    CredentialingEntity.DecisionCondition,
    CredentialingEntity.Credential,
    CredentialingEntity.CredentialScope,
    'MJ: Users',
    'MJ: User Roles',
    'MJ: User Applications',
    'MJ_BizApps_Common: People',
    'MJ_BizApps_Common: Organizations',
    'Committees: Committees',
];

async function verifySubjectShape(
    ctx: IntegrationCheckContext,
    subject: WorldSubject,
    expectedOrgID: string,
    expectedVersionID: string,
    expectedResponseCount: number,
    expectedContactEmails: readonly string[],
    otherContactUserIDs: readonly string[] = [],
): Promise<void> {
    const peopleEntityID = ctx.Provider.EntityByName('MJ_BizApps_Common: People')?.ID ?? '';
    Assert(peopleEntityID.length > 0, 'MJ_BizApps_Common: People entity is registered');

    const rows = await FindRows<StoredSubjectRow>(
        ctx,
        CredentialingEntity.Subject,
        `ID = '${Quote(subject.ID)}'`,
        ['ID', 'AccreditingOrganizationID', 'SubjectType', 'DisplayName', 'PrimaryEmail', 'Status', 'PartyEntityID', 'PartyRecordID'],
    );
    AssertEqual(rows.length, 1, `one Subject row for ${subject.DisplayName}`);
    const row = rows[0];
    Assert(UUIDsEqual(row.AccreditingOrganizationID, expectedOrgID), `${subject.DisplayName} organization`);
    AssertEqual(row.SubjectType, 'Person', `${subject.DisplayName} subject type`);
    AssertEqual(row.Status, 'Active', `${subject.DisplayName} status`);
    Assert(row.PartyEntityID != null && UUIDsEqual(row.PartyEntityID, peopleEntityID), `${subject.DisplayName} PartyEntityID is People`);
    Assert(row.PartyRecordID != null && row.PartyRecordID.length > 0, `${subject.DisplayName} PartyRecordID is set`);

    const people = await FindRows<{ ID: string }>(ctx, 'MJ_BizApps_Common: People', `ID = '${Quote(row.PartyRecordID)}'`, ['ID']);
    AssertEqual(people.length, 1, `${subject.DisplayName} Common person exists`);

    const contacts = await FindRows<StoredContactRow>(
        ctx,
        CredentialingEntity.SubjectContact,
        `SubjectID = '${Quote(subject.ID)}'`,
        ['ID', 'UserID', 'ContactRole'],
    );
    AssertEqual(contacts.length, expectedContactEmails.length + otherContactUserIDs.length, `${subject.DisplayName} contact count`);
    for (const userID of otherContactUserIDs) {
        Assert(contacts.some((c) => UUIDsEqual(c.UserID, userID)), `${subject.DisplayName} has the contact row of user ${userID}`);
    }
    AssertEqual(subject.Contacts.length, expectedContactEmails.length, `${subject.DisplayName} world contact list length`);

    const appRows = await FindRows<{ ID: string; Status: string; IsHistorical: boolean }>(
        ctx,
        CredentialingEntity.Application,
        `SubjectID = '${Quote(subject.ID)}' AND ProgramVersionID = '${Quote(expectedVersionID)}' AND Status = 'Draft' AND IsHistorical = 0`,
        ['ID', 'Status', 'IsHistorical'],
    );
    AssertEqual(appRows.length, 1, `${subject.DisplayName} has one Draft application on expected version`);
    Assert(UUIDsEqual(appRows[0].ID, subject.ApplicationID), `${subject.DisplayName} ApplicationID matches`);

    const responses = await FindRows<{ ID: string; Status: string }>(
        ctx,
        CredentialingEntity.StandardResponse,
        `ApplicationID = '${Quote(subject.ApplicationID)}'`,
        ['ID', 'Status'],
    );
    AssertEqual(responses.length, expectedResponseCount, `${subject.DisplayName} response count`);

    const apps = await FindRows<{ ID: string }>(ctx, 'MJ: Applications', `Name = 'Credentialing'`, ['ID']);
    AssertEqual(apps.length, 1, 'Credentialing application exists');
    const credAppID = apps[0].ID;

    for (const [index, email] of expectedContactEmails.entries()) {
        const contactUser = subject.Contacts[index];
        AssertEqual(contactUser.Email.toLowerCase(), email.toLowerCase(), `${subject.DisplayName} contact ${index} email`);
        Assert(
            contactUser.UserRoles.some((r) => r.Role === CREDENTIALING_APPLICANT_ROLE),
            `${email} holds ${CREDENTIALING_APPLICANT_ROLE}`,
        );
        const match = contacts.find((c) => UUIDsEqual(c.UserID, contactUser.ID));
        Assert(match != null, `${email} has SubjectContact row on ${subject.DisplayName}`);
        AssertEqual(match.ContactRole, index === 0 ? 'Primary' : 'Staff', `${email} ContactRole on ${subject.DisplayName}`);

        const userApps = await FindRows<{ ID: string }>(
            ctx,
            'MJ: User Applications',
            `UserID = '${Quote(contactUser.ID)}' AND ApplicationID = '${Quote(credAppID)}' AND IsActive = 1`,
            ['ID'],
        );
        AssertEqual(userApps.length, 1, `${email} has active Credentialing application row`);
    }
}

async function verifyProgramsAndSources(ctx: IntegrationCheckContext, world: CredentialingWorld): Promise<void> {
    AssertEqual(world.ApplicantProgram.Version.Status, 'Active', 'Sample Applicant Program 2026 is Active');
    AssertEqual(world.ApplicantProgramB.Version.Status, 'Active', 'Sample Program B Applicants 2026 is Active');
    AssertEqual(world.LargeProgram.Version.Status, 'Active', 'Sample Large Program 2026 is Active');
    AssertEqual(world.EvidenceProgram.Version.Status, 'Active', 'Sample Evidence Program 2026 is Active');
    AssertEqual(world.ReadingProgram.Version.Status, 'Active', 'Sample Reading Program 2026 is Active');

    const readingSources = await FindRows<{ ID: string; StandardID: string; SourceType: string }>(
        ctx,
        CredentialingEntity.ResponseSource,
        `ProgramVersionID = '${Quote(world.ReadingProgram.Version.ID)}'`,
        ['ID', 'StandardID', 'SourceType'],
    );
    AssertEqual(readingSources.length, 2, 'Sample Reading Program has 2 Document Extraction sources (R.1 and R.2)');
    Assert(readingSources.every((s) => s.SourceType === 'Document Extraction'), 'all reading sources are Document Extraction');

    const two = world.Applicants.SubjectTwo;
    Assert(two.LargeApplicationID != null, 'Sample Applicant Two has a LargeApplicationID');
    const largeResponses = await CountRows(
        ctx,
        CredentialingEntity.StandardResponse,
        `ApplicationID = '${Quote(two.LargeApplicationID!)}'`,
    );
    AssertEqual(largeResponses, 150, 'Sample Applicant Two LargeProgram application has 150 responses');
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-applicant-world.1',
        Name: 'applicant world has expected subjects, party records, contacts, grants, Active versions, Draft applications and reading sources',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            await verifyProgramsAndSources(ctx, world);
            // The review world (plan Task 3) adds reviewer-conflicted as a further contact of Sample Applicant One.
            await verifySubjectShape(
                ctx,
                world.Applicants.SubjectOne,
                world.OrgA.ID,
                world.ApplicantProgram.Version.ID,
                3,
                ['applicant.a@example.test', 'applicant.two@example.test'],
                [world.Review.ReviewerConflicted.ID],
            );
            await verifySubjectShape(ctx, world.Applicants.SubjectTwo, world.OrgA.ID, world.ApplicantProgram.Version.ID, 3, [
                'applicant.b@example.test',
                'applicant.two@example.test',
            ]);
            await verifySubjectShape(ctx, world.Applicants.SubjectOrgB, world.OrgB.ID, world.ApplicantProgramB.Version.ID, 2, [
                'applicant.orgb@example.test',
            ]);
            await verifySubjectShape(ctx, world.Applicants.SubjectEvidence, world.OrgA.ID, world.EvidenceProgram.Version.ID, 2, [
                'applicant.evidence@example.test',
            ]);
            await verifySubjectShape(ctx, world.Applicants.SubjectReading, world.OrgA.ID, world.ReadingProgram.Version.ID, 3, [
                'applicant.reading@example.test',
            ]);
        },
    },
    {
        Id: 'cred-applicant-world.2',
        Name: 're-running LoadWorld creates no new rows in any world or applicant-data table',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            await GetOrLoadWorld(ctx);
            const beforeCounts: number[] = [];
            for (const entityName of COUNTED_WORLD_ENTITIES) {
                beforeCounts.push(await CountRows(ctx, entityName, ''));
            }

            await LoadWorld(ctx);

            for (const [i, entityName] of COUNTED_WORLD_ENTITIES.entries()) {
                const after = await CountRows(ctx, entityName, '');
                AssertEqual(after, beforeCounts[i], `${entityName} row count unchanged after reload`);
            }
        },
    },
    {
        Id: 'cred-applicant-world.3',
        Name: 'each world applicant persona (and reviewer-conflicted) is a SubjectContact of only its expected world subjects',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const expected: { Label: string; UserID: string; SubjectIDs: string[] }[] = [
                { Label: world.ApplicantA.Email, UserID: world.ApplicantA.ID, SubjectIDs: [world.Applicants.SubjectOne.ID] },
                {
                    Label: world.Applicants.SubjectTwo.Contacts[0].Email,
                    UserID: world.Applicants.SubjectTwo.Contacts[0].ID,
                    SubjectIDs: [world.Applicants.SubjectTwo.ID],
                },
                {
                    Label: world.ApplicantTwo.Email,
                    UserID: world.ApplicantTwo.ID,
                    SubjectIDs: [world.Applicants.SubjectOne.ID, world.Applicants.SubjectTwo.ID],
                },
                {
                    Label: world.Applicants.SubjectOrgB.Contacts[0].Email,
                    UserID: world.Applicants.SubjectOrgB.Contacts[0].ID,
                    SubjectIDs: [world.Applicants.SubjectOrgB.ID],
                },
                {
                    Label: world.Applicants.SubjectEvidence.Contacts[0].Email,
                    UserID: world.Applicants.SubjectEvidence.Contacts[0].ID,
                    SubjectIDs: [world.Applicants.SubjectEvidence.ID],
                },
                {
                    Label: world.Applicants.SubjectReading.Contacts[0].Email,
                    UserID: world.Applicants.SubjectReading.Contacts[0].ID,
                    SubjectIDs: [world.Applicants.SubjectReading.ID],
                },
                {
                    Label: world.Review.ReviewerConflicted.Email,
                    UserID: world.Review.ReviewerConflicted.ID,
                    SubjectIDs: [world.Applicants.SubjectOne.ID],
                },
            ];
            for (const entry of expected) {
                const rows = await FindRows<{ SubjectID: string }>(
                    ctx,
                    CredentialingEntity.SubjectContact,
                    `UserID = '${Quote(entry.UserID)}'`,
                    ['SubjectID'],
                );
                const actualIDs = [...new Set(rows.map((r) => r.SubjectID.toLowerCase()))].sort();
                const expectedIDs = [...new Set(entry.SubjectIDs.map((id) => id.toLowerCase()))].sort();
                AssertEqual(
                    rows.length,
                    expectedIDs.length,
                    `${entry.Label} has ${expectedIDs.length} SubjectContact row(s) (found ${rows.length})`,
                );
                AssertEqual(
                    actualIDs.join(','),
                    expectedIDs.join(','),
                    `${entry.Label} SubjectContact SubjectIDs match expected world subjects`,
                );
            }
        },
    },
    {
        Id: 'cred-applicant-world.4',
        Name: 'each world subject holds exactly its world applications; Sample Applicant One holds its two renewal-world credentials (each with one renewal per open cycle) and at most the one credential its issuance signature issued',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const { SubjectOne, SubjectTwo, SubjectOrgB, SubjectEvidence, SubjectReading } = world.Applicants;
            const renewalCredentials = [world.Renewals.InWindow, world.Renewals.Lapsed];
            const renewalApplicationIDs = await worldRenewalApplications(ctx, renewalCredentials.map((c) => c.CredentialID));
            const expected: { Subject: WorldSubject; Applications: string[] }[] = [
                {
                    Subject: SubjectOne,
                    Applications: [
                        SubjectOne.ApplicationID,
                        world.Review.InReviewApplicationID,
                        world.Review.IssuanceApplicationID,
                        ...renewalCredentials.map((c) => c.IssuingApplicationID),
                        ...renewalApplicationIDs,
                    ],
                },
                { Subject: SubjectTwo, Applications: [SubjectTwo.ApplicationID, SubjectTwo.LargeApplicationID ?? '', world.Review.CommitteeApplicationID] },
                { Subject: SubjectOrgB, Applications: [SubjectOrgB.ApplicationID] },
                { Subject: SubjectEvidence, Applications: [SubjectEvidence.ApplicationID] },
                { Subject: SubjectReading, Applications: [SubjectReading.ApplicationID] },
            ];
            for (const entry of expected) {
                const rows = await FindRows<{ ID: string }>(ctx, CredentialingEntity.Application, `SubjectID = '${Quote(entry.Subject.ID)}' AND IsHistorical = 0`, ['ID']);
                AssertEqual(
                    rows.map((r) => r.ID.toLowerCase()).sort().join(','),
                    entry.Applications.map((id) => id.toLowerCase()).sort().join(','),
                    `${entry.Subject.DisplayName} holds exactly its world applications`,
                );
                if (entry.Subject !== SubjectOne) {
                    AssertEqual(await CountRows(ctx, CredentialingEntity.Credential, `SubjectID = '${Quote(entry.Subject.ID)}'`), 0, `${entry.Subject.DisplayName} holds no credential`);
                }
            }

            const [application] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.Application, `ID = '${Quote(world.Review.IssuanceApplicationID)}'`, ['Status']);
            const [decision] = await FindRows<{ Status: string; Outcome: string | null; LetterFileID: string | null }>(
                ctx,
                CredentialingEntity.Decision,
                `ID = '${Quote(world.Review.IssuanceDecisionID)}'`,
                ['Status', 'Outcome', 'LetterFileID'],
            );
            Assert(application != null && decision != null, 'the issuance application and decision exist');
            const allCredentials = await FindRows<{ ID: string; ProgramID: string; IssuingApplicationID: string | null }>(
                ctx,
                CredentialingEntity.Credential,
                `SubjectID = '${Quote(SubjectOne.ID)}'`,
                ['ID', 'ProgramID', 'IssuingApplicationID'],
            );
            for (const [label, worldCredential, program] of [
                ['in its renewal window', world.Renewals.InWindow, world.RenewalProgram],
                ['past its expiry', world.Renewals.Lapsed, world.LapsedProgram],
            ] as const) {
                const row = allCredentials.find((c) => UUIDsEqual(c.ID, worldCredential.CredentialID));
                Assert(row != null && UUIDsEqual(row.ProgramID, program.Program.ID), `Sample Applicant One holds its credential ${label} on ${program.Program.Name}`);
            }
            const credentials = allCredentials.filter((c) => !renewalCredentials.some((r) => UUIDsEqual(r.CredentialID, c.ID)));
            if (decision.Status === 'With Executive') {
                AssertEqual(application.Status, 'Executive Sign-Off', 'awaiting signature at Executive Sign-Off');
                AssertEqual(credentials.length, 0, 'Sample Applicant One holds no credential before the signature');
                return;
            }
            AssertEqual(decision.Status, 'Signed', 'the issuance decision is With Executive or Signed');
            Assert(application.Status === 'Decided' || application.Status === 'Closed', `a signed issuance application is Decided or Closed (found ${application.Status})`);
            AssertEqual(credentials.length, 1, 'Sample Applicant One holds exactly the one credential its signature issued');
            Assert(UUIDsEqual(credentials[0].ProgramID, world.IssuanceProgram.Program.ID), 'on Sample Issuance Program');
            Assert(UUIDsEqual(credentials[0].IssuingApplicationID, world.Review.IssuanceApplicationID), 'issued from the issuance application');
            Assert(decision.LetterFileID != null, 'its letter is stored');
        },
    },
    {
        Id: 'cred-applicant-world.5',
        Name: "the renewal world after its sweep pass: the credential in its window Active with its cycle Open and a Draft renewal carrying its answers Prefilled; the lapsed one Expired with its renewal still open",
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            for (const [label, worldCredential, expectedStatus] of [
                ['in its window', world.Renewals.InWindow, 'Active'],
                ['past its expiry', world.Renewals.Lapsed, 'Expired'],
            ] as const) {
                const [credential] = await FindRows<{ Status: string; CredentialNumber: string }>(ctx, CredentialingEntity.Credential, `ID = '${Quote(worldCredential.CredentialID)}'`, ['Status', 'CredentialNumber']);
                AssertEqual(credential?.Status, expectedStatus, `the credential ${label} is ${expectedStatus}`);
                const cycles = await FindRows<{ ID: string; Status: string }>(ctx, CredentialingEntity.Cycle, `CredentialID = '${Quote(worldCredential.CredentialID)}' AND Status <> 'Closed'`, ['ID', 'Status']);
                AssertEqual(cycles.map((c) => c.Status).join(','), 'Open', `the credential ${label} has its one cycle Open`);
                const [renewal] = await FindRows<{ ID: string; Status: string; IsRenewal: boolean }>(ctx, CredentialingEntity.Application, `CycleID = '${Quote(cycles[0].ID)}' AND IsHistorical = 0`, ['ID', 'Status', 'IsRenewal']);
                Assert(renewal != null && Boolean(renewal.IsRenewal), `the credential ${label} has its renewal`);
                const responses = await FindRows<{ Status: string; SourceType: string | null }>(ctx, CredentialingEntity.StandardResponse, `ApplicationID = '${Quote(renewal.ID)}'`, ['Status', 'SourceType']);
                Assert(responses.length === 2, `the renewal ${label} has one response per standard`);
                if (renewal.Status === 'Draft') {
                    Assert(
                        responses.every((r) => r.Status === 'Confirmed' || (r.Status === 'Prefilled' && r.SourceType === 'Prior Response')),
                        `the renewal ${label} holds its carried answers (Prefilled from the prior application, or confirmed since)`,
                    );
                }
            }
        },
    },
    {
        Id: 'cred-applicant-world.6',
        Name: 'the world organizations have exactly their world staff: OrgA staff-a, OrgB staff-b (no scratch staff a check left behind)',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            for (const [organization, staff] of [
                [world.OrgA, world.StaffA],
                [world.OrgB, world.StaffB],
            ] as const) {
                const members = await FindRows<{ UserID: string }>(
                    ctx,
                    CredentialingEntity.OrganizationMembership,
                    `AccreditingOrganizationID = '${Quote(organization.ID)}'`,
                    ['UserID'],
                );
                AssertEqual(members.length, 1, `${organization.Name} has exactly one member (found ${members.length})`);
                Assert(UUIDsEqual(members[0].UserID, staff.ID), `${organization.Name}'s one member is ${staff.Email}`);
            }
        },
    },
    {
        Id: 'cred-applicant-world.7',
        Name: 'accreditation world seeds Sample Facility Accreditation (Organization subjects, all optional stages on, Site Visit team, conditions) idempotently',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const programs = await FindRows<{ ID: string; ProgramType: string; SubjectType: string; CredentialPrefix: string }>(
                ctx,
                CredentialingEntity.Program,
                `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}' AND Name = 'Sample Facility Accreditation'`,
                ['ID', 'ProgramType', 'SubjectType', 'CredentialPrefix'],
            );
            AssertEqual(programs.length, 1, 'Sample Facility Accreditation exists in OrgA');
            AssertEqual(programs[0].ProgramType, 'Accreditation', 'ProgramType is Accreditation');
            AssertEqual(programs[0].SubjectType, 'Organization', 'SubjectType is Organization');
            AssertEqual(programs[0].CredentialPrefix, 'SFA', 'CredentialPrefix is SFA');

            const versions = await FindRows<{ ID: string; Status: string; RequiresScreening: boolean; RequiresExecutiveApproval: boolean }>(
                ctx,
                CredentialingEntity.ProgramVersion,
                `ProgramID = '${Quote(programs[0].ID)}' AND Label = '2026'`,
                ['ID', 'Status', 'RequiresScreening', 'RequiresExecutiveApproval'],
            );
            AssertEqual(versions.length, 1, 'Sample Facility Accreditation has version 2026');
            AssertEqual(versions[0].Status, 'Active', 'version 2026 is Active');
            Assert(Boolean(versions[0].RequiresScreening), 'RequiresScreening is true');
            Assert(Boolean(versions[0].RequiresExecutiveApproval), 'RequiresExecutiveApproval is true');

            const stages = await FindRows<{ StageCode: string; WindowDays: number | null }>(
                ctx,
                CredentialingEntity.ProgramVersionStage,
                `ProgramVersionID = '${Quote(versions[0].ID)}'`,
                ['StageCode', 'WindowDays'],
            );
            const stageCodes = stages.map((s) => s.StageCode).sort();
            AssertEqual(
                stageCodes.join(','),
                ['Executive Sign-Off', 'Response to Report', 'Screening', 'Site Visit', 'Team Report'].join(','),
                'all 5 optional stages enabled',
            );
            const responseStage = stages.find((s) => s.StageCode === 'Response to Report');
            Assert(responseStage != null && responseStage.WindowDays != null && responseStage.WindowDays >= 1, 'Response to Report has WindowDays');

            const orgEntityID = ctx.Provider.EntityByName('MJ_BizApps_Common: Organizations')?.ID ?? '';
            Assert(orgEntityID.length > 0, 'MJ_BizApps_Common: Organizations registered');

            for (const displayName of ['Sample Accreditation Facility', 'Sample Conditioned Facility']) {
                const subs = await FindRows<{ ID: string; SubjectType: string; PartyEntityID: string | null; PartyRecordID: string | null }>(
                    ctx,
                    CredentialingEntity.Subject,
                    `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}' AND DisplayName = '${Quote(displayName)}'`,
                    ['ID', 'SubjectType', 'PartyEntityID', 'PartyRecordID'],
                );
                AssertEqual(subs.length, 1, `${displayName} exists`);
                AssertEqual(subs[0].SubjectType, 'Organization', `${displayName} is Organization`);
                Assert(subs[0].PartyEntityID != null && UUIDsEqual(subs[0].PartyEntityID, orgEntityID), `${displayName} PartyEntityID is Organizations`);
                Assert(subs[0].PartyRecordID != null && subs[0].PartyRecordID.length > 0, `${displayName} has PartyRecordID`);
                const childSites = await FindRows<{ ID: string }>(
                    ctx,
                    'MJ_BizApps_Common: Organizations',
                    `ParentID = '${Quote(subs[0].PartyRecordID)}'`,
                    ['ID'],
                );
                Assert(childSites.length >= 1, `${displayName} has at least one child site organization`);
            }

            const conditionedSub = await FindRows<{ ID: string }>(
                ctx,
                CredentialingEntity.Subject,
                `AccreditingOrganizationID = '${Quote(world.OrgA.ID)}' AND DisplayName = 'Sample Conditioned Facility'`,
                ['ID'],
            );
            const conditionedApps = await FindRows<{ ID: string; Status: string }>(
                ctx,
                CredentialingEntity.Application,
                `SubjectID = '${Quote(conditionedSub[0].ID)}' AND ProgramVersionID = '${Quote(versions[0].ID)}' AND IsHistorical = 0`,
                ['ID', 'Status'],
            );
            AssertEqual(conditionedApps.length, 1, 'Sample Conditioned Facility has one application');
            const teams = await FindRows<{ ID: string; Kind: string; Status: string }>(
                ctx,
                CredentialingEntity.ReviewTeam,
                `ApplicationID = '${Quote(conditionedApps[0].ID)}' AND Kind = 'Site Visit'`,
                ['ID', 'Kind', 'Status'],
            );
            AssertEqual(teams.length, 1, 'Sample Conditioned Facility has a Site Visit team');
            const visits = await FindRows<{ ID: string; Status: string }>(
                ctx,
                CredentialingEntity.SiteVisit,
                `ApplicationID = '${Quote(conditionedApps[0].ID)}'`,
                ['ID', 'Status'],
            );
            AssertEqual(visits.length, 1, 'Sample Conditioned Facility has a SiteVisit');
            AssertEqual(visits[0].Status, 'Completed', 'SiteVisit is Completed');

            const reports = await FindRows<{ ID: string; Status: string }>(
                ctx,
                CredentialingEntity.TeamReport,
                `ApplicationID = '${Quote(conditionedApps[0].ID)}'`,
                ['ID', 'Status'],
            );
            AssertEqual(reports.length, 1, 'Sample Conditioned Facility has a TeamReport');
            AssertEqual(reports[0].Status, 'Released', 'TeamReport is Released');

            const decisions = await FindRows<{ ID: string; Status: string }>(
                ctx,
                CredentialingEntity.Decision,
                `ApplicationID = '${Quote(conditionedApps[0].ID)}'`,
                ['ID', 'Status'],
            );
            AssertEqual(decisions.length, 1, 'Sample Conditioned Facility has a Decision');
            AssertEqual(decisions[0].Status, 'Signed', 'Decision is Signed');

            const conditions = await FindRows<{ ID: string; Status: string }>(
                ctx,
                CredentialingEntity.DecisionCondition,
                `DecisionID = '${Quote(decisions[0].ID)}'`,
                ['ID', 'Status'],
            );
            Assert(conditions.length >= 1, 'Sample Conditioned Facility has at least one DecisionCondition');

            const credentials = await FindRows<{ ID: string; Standing: string; Status: string }>(
                ctx,
                CredentialingEntity.Credential,
                `SubjectID = '${Quote(conditionedSub[0].ID)}' AND ProgramID = '${Quote(programs[0].ID)}'`,
                ['ID', 'Standing', 'Status'],
            );
            AssertEqual(credentials.length, 1, 'Sample Conditioned Facility has one SFA credential');
            AssertEqual(credentials[0].Standing, 'Conditional', 'Credential Standing is Conditional');
        },
    },
];

/**
 * The renewal applications of the world's renewal credentials: exactly one per cycle the sweep opened
 * (none before a pass has run), each a renewal bound to that cycle.
 */
async function worldRenewalApplications(ctx: IntegrationCheckContext, credentialIDs: readonly string[]): Promise<string[]> {
    const ids: string[] = [];
    for (const credentialID of credentialIDs) {
        const cycles = await FindRows<{ ID: string; Status: string }>(ctx, CredentialingEntity.Cycle, `CredentialID = '${Quote(credentialID)}'`, ['ID', 'Status']);
        for (const cycle of cycles) {
            const apps = await FindRows<{ ID: string; IsRenewal: boolean }>(ctx, CredentialingEntity.Application, `CycleID = '${Quote(cycle.ID)}' AND IsHistorical = 0`, ['ID', 'IsRenewal']);
            Assert(apps.length <= 1, `a world renewal cycle has at most one application (found ${apps.length})`);
            if (cycle.Status === 'Open') {
                AssertEqual(apps.length, 1, 'an open world renewal cycle has its one renewal application');
            }
            for (const app of apps) {
                Assert(Boolean(app.IsRenewal), 'a cycle application is a renewal');
                ids.push(app.ID);
            }
        }
    }
    return ids;
}

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
