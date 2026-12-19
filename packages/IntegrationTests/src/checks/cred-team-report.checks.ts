/**
 * `cred-team-report` — server-transport checks for layering plan Task 22 (`CRD-39 - Team report`):
 * chair-only save & submit, release before submit refused, leaving `Team Report` requires Released,
 * Review Focus 5 applicant projection / workspace / notification leak test (`ReviewerLabels.Scan`),
 * applicant response freezing cited documents (`ApplicationDocument.ReportResponseID`) without moving
 * stage, `Team report released` & `Response received` notifications, `Response to Report` window
 * gating (`CanLeaveResponseStage`), and cross-org / cross-role isolation.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { BaseEntity, UserInfo } from '@memberjunction/core';
import type { MJFileEntity } from '@memberjunction/core-entities';
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import {
    AdvanceApplicationOperation,
    AssignReviewerOperation,
    CreateCommitteeOperation,
    CreateReviewTeamOperation,
    CredentialingEntity,
    GetApplicationWorkspaceOperation,
    GetMySubjectsOperation,
    GetTeamReportOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    PostObservationOperation,
    ReleaseTeamReportOperation,
    ReviewerLabels,
    SaveStagePlanOperation,
    SaveTeamReportOperation,
    SetCommitteeMemberOperation,
    SubmitApplicationOperation,
    SubmitReportResponseOperation,
    SubmitTeamReportOperation,
    TeamReportRules,
    type ApplicationStatus,
} from '@mj-biz-apps/credentialing-core';
import {
    DocumentFreeze,
    OperationWrite,
    PipelineSeams,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationDocumentEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingNotificationLogEntity,
    mjBizAppsCredentialingOrganizationReviewerEntity,
    mjBizAppsCredentialingReportResponseEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
    mjBizAppsCredentialingTeamReportEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave } from '../wire.js';
import {
    APPLICANT_ROLE,
    COMMITTEE_TYPE_NAME,
    COMMITTEE_TYPES_ENTITY,
    EnsureUser,
    GetOrLoadWorld,
} from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree } from '../world/program-tree.js';
import { REVIEWER_ROLE } from '../world/review-world.js';
import { IdentityNeedles } from './anonymity.js';

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function sys(): UserInfo {
    return SystemUser.Get('cred-team-report checks');
}

function expectOk<T>(
    res: { Success: boolean; ResultCode?: string; ErrorMessage?: string; Output?: T | null },
    label: string,
): T {
    Assert(res.Success && res.Output != null, `${label}: ${res.ResultCode ?? ''} ${res.ErrorMessage ?? ''}`);
    return res.Output;
}

function expectRefused(
    res: { Success: boolean; ResultCode?: string; ErrorMessage?: string },
    label: string,
    expectedSubstring?: string,
): string {
    Assert(!res.Success, `${label}: expected refusal, but succeeded`);
    const msg = res.ErrorMessage ?? '';
    if (expectedSubstring !== undefined) {
        Assert(
            msg.includes(expectedSubstring),
            `${label}: expected "${expectedSubstring}" in error "${msg}"`,
        );
    }
    return msg;
}

async function newRecord<T extends BaseEntity>(
    ctx: IntegrationCheckContext,
    entityName: string,
    user: UserInfo = sys(),
): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

interface ReportProgramSetup {
    Tree: ProgramTree;
    CommitteeID: string;
}

async function scratchReportProgram(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    staff: UserInfo,
    responseWindowDays: number,
): Promise<ReportProgramSetup> {
    const h = hex();
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: accreditingOrganizationID,
            Program: {
                Name: `Report Program ${h}`,
                ProgramType: 'Accreditation',
                SubjectType: 'Organization',
                SubjectNoun: 'organization',
                CredentialPrefix: `TR${h.slice(0, 6).toUpperCase()}`,
            },
            Version: {
                Label: '2026',
                CommitteeID: null,
            },
            Sections: [
                {
                    Number: '1',
                    Name: 'Governance',
                    Sequence: 1,
                    Standards: [
                        {
                            Code: '1.1',
                            Statement: `Accreditation governance standard 1.1 (${h}).`,
                            ResponseType: 'Narrative',
                            Sequence: 1,
                        },
                    ],
                },
            ],
            DocumentRequirements: [],
        },
        ctx.User,
    );

    const types = await FindRows<{ ID: string }>(
        ctx,
        COMMITTEE_TYPES_ENTITY,
        `Name = '${Quote(COMMITTEE_TYPE_NAME)}'`,
        ['ID'],
    );
    Assert(types.length > 0, `committee type '${COMMITTEE_TYPE_NAME}' exists`);
    const createdCommittee = expectOk(
        await new CreateCommitteeOperation().Execute(
            {
                ProgramID: tree.Program.ID,
                Name: `Review Body ${h}`,
                CommitteeTypeID: types[0].ID,
            },
            { provider: ctx.Provider, user: staff },
        ),
        'CreateCommittee for scratch team-report ProgramVersion',
    );

    expectOk(
        await new SaveStagePlanOperation().Execute(
            {
                ProgramVersionID: tree.Version.ID,
                Stages: [
                    { StageCode: 'Team Report', WindowDays: null },
                    { StageCode: 'Response to Report', WindowDays: responseWindowDays },
                ],
                DecisionMode: 'Passive Window',
                AIPreReviewOnSubmit: false,
            },
            { provider: ctx.Provider, user: staff },
        ),
        'SaveStagePlan with Team Report & Response to Report',
    );

    Assert(await tree.Version.Load(tree.Version.ID), 'Reload ProgramVersion after SaveStagePlan');
    tree.Version.CommitteeID = createdCommittee.CommitteeID;
    tree.Version.Status = 'Active';
    await RequireSave(tree.Version, 'activating scratch team-report ProgramVersion');
    return { Tree: tree, CommitteeID: createdCommittee.CommitteeID };
}

async function scratchSubmittedApp(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    staff: UserInfo,
    tree: ProgramTree,
): Promise<{ SubjectID: string; ApplicationID: string; Applicant: UserInfo }> {
    const h = hex();
    const applicant = await EnsureUser(
        ctx,
        `report.app.${h}@example.test`,
        `Applicant${h}`,
        [APPLICANT_ROLE],
        `SubjectOrg${h}`,
    );
    const system = sys();

    let subjectID = '';
    let applicationID = '';
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(
            ctx,
            CredentialingEntity.Subject,
            system,
        );
        subject.AccreditingOrganizationID = accreditingOrganizationID;
        subject.SubjectType = 'Organization';
        subject.DisplayName = `Report Subject ${h}`;
        subject.PrimaryEmail = applicant.Email;
        subject.Status = 'Active';
        await scope.Save(subject);
        subjectID = subject.ID;

        const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(
            ctx,
            CredentialingEntity.SubjectContact,
            system,
        );
        contact.SubjectID = subject.ID;
        contact.UserID = applicant.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = staff.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const app = await newRecord<mjBizAppsCredentialingApplicationEntity>(
            ctx,
            CredentialingEntity.Application,
            system,
        );
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = 'Draft' as ApplicationStatus;
        app.Kind = 'Initial';
        await scope.Save(app);
        applicationID = app.ID;

        for (const std of tree.Sections[0].Standards) {
            const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(
                ctx,
                CredentialingEntity.StandardResponse,
                system,
            );
            resp.ApplicationID = app.ID;
            resp.SubjectID = subject.ID;
            resp.StandardID = std.ID;
            resp.Status = 'Confirmed';
            resp.ResponseText = `Confirmed governance answer ${h}.`;
            resp.SelfAssessment = 'Met';
            resp.AuthorType = 'Human';
            resp.ConfirmedByUserID = applicant.ID;
            resp.ConfirmedAt = new Date();
            await scope.Save(resp);
        }
    });

    expectOk(
        await new SubmitApplicationOperation().Execute(
            { ApplicationID: applicationID, Attestation: null },
            { provider: ctx.Provider, user: applicant },
        ),
        'SubmitApplication for scratch team-report app',
    );

    return { SubjectID: subjectID, ApplicationID: applicationID, Applicant: applicant };
}

async function scratchOrgReviewer(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    firstName: string,
    lastName: string,
    email: string,
    invitedByUserID: string,
): Promise<UserInfo> {
    const reviewer = await EnsureUser(ctx, email, firstName, [REVIEWER_ROLE], lastName);
    const system = sys();
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const orgRev = await newRecord<mjBizAppsCredentialingOrganizationReviewerEntity>(
            ctx,
            CredentialingEntity.OrganizationReviewer,
            system,
        );
        orgRev.AccreditingOrganizationID = accreditingOrganizationID;
        orgRev.UserID = reviewer.ID;
        orgRev.IsActive = true;
        orgRev.InvitedByUserID = invitedByUserID;
        await scope.Save(orgRev);
    });
    return reviewer;
}

async function createScratchEvidenceDocument(
    ctx: IntegrationCheckContext,
    subjectID: string,
    uploadedByUserID: string,
    fileName: string,
): Promise<string> {
    const system = sys();
    const providers = await FindRows<{ ID: string }>(
        ctx,
        'MJ: File Storage Providers',
        `Name = 'External URL'`,
        ['ID'],
        system,
    );
    Assert(providers.length === 1, 'External URL storage provider exists');

    const bytes = Buffer.from(`%PDF-1.4\n% ${fileName} ${randomUUID()}\n%%EOF\n`, 'latin1');
    const file = await newRecord<MJFileEntity>(ctx, 'MJ: Files', system);
    file.Name = fileName;
    file.ContentType = 'application/pdf';
    file.ProviderID = providers[0].ID;
    file.ProviderKey = `credentialing-evidence/team-report-test/${randomUUID()}/${fileName}`;
    file.Status = 'Uploaded';
    await RequireSave(file, 'save scratch MJ: Files for report response');

    let docID = '';
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const doc = await newRecord<mjBizAppsCredentialingEvidenceDocumentEntity>(
            ctx,
            CredentialingEntity.EvidenceDocument,
            system,
        );
        doc.SubjectID = subjectID;
        doc.DocumentRequirementID = null;
        doc.SupersedesDocumentID = null;
        doc.FileID = file.ID;
        doc.FileName = fileName;
        doc.ContentType = 'application/pdf';
        doc.SizeBytes = bytes.length;
        doc.ContentHash = createHash('sha256').update(bytes).digest('hex');
        doc.ExtractedText = `Extracted corrective policy evidence for ${fileName}.`;
        doc.TextStatus = 'Extracted';
        doc.TextNote = null;
        doc.PageCount = 1;
        doc.ReadingStatus = 'Not Applicable';
        doc.ReadingAttempts = 0;
        doc.Status = 'Current';
        doc.UploadedByUserID = uploadedByUserID;
        doc.UploadedAt = new Date();
        await scope.Save(doc);
        docID = doc.ID;
    });
    return docID;
}

async function insertFindingObservation(
    ctx: IntegrationCheckContext,
    applicationID: string,
    standardID: string,
    authorUserID: string,
    body: string,
    severity: 'High' | 'Medium' | 'Low' = 'High',
): Promise<string> {
    const system = sys();
    let obsID = '';
    await OperationWrite.Run(ctx.Provider, async (scope) => {
        const obs = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(
            ctx,
            CredentialingEntity.ReviewObservation,
            system,
        );
        obs.ApplicationID = applicationID;
        obs.StandardID = standardID;
        obs.AuthorType = 'Human';
        obs.AuthorUserID = authorUserID;
        obs.ObservationType = 'Finding';
        obs.Severity = severity;
        obs.Body = body;
        obs.Lane = 'Internal';
        obs.Status = 'Open';
        obs.IsSuperseded = false;
        obs.IsAutomatedResult = false;
        await scope.Save(obs);
        obsID = obs.ID;
    });
    return obsID;
}

function advanceApp(
    ctx: IntegrationCheckContext,
    applicationID: string,
    to: ApplicationStatus,
    expectedStatus: ApplicationStatus,
    user: UserInfo,
) {
    return new AdvanceApplicationOperation().Execute(
        { ApplicationID: applicationID, To: to, ExpectedStatus: expectedStatus },
        { provider: ctx.Provider, user },
    );
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-team-report.1',
        Name: 'member cannot submit or save; release before submit is refused; leaving Team Report requires Released; release notifies contacts',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const h = hex();
            const { Tree: tree } = await scratchReportProgram(ctx, world.OrgA.ID, world.StaffA, 7);
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);

            expectOk(
                await advanceApp(ctx, app.ApplicationID, 'In Review', 'Submitted', world.StaffA),
                'Submitted -> In Review',
            );

            const team = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Desk Review', Name: `Panel ${h}` },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CreateReviewTeam',
            );

            const chair = await scratchOrgReviewer(
                ctx,
                world.OrgA.ID,
                `AlphaLead${h}`,
                `ReviewerOne${h}`,
                `t22.lead.${h}@example.test`,
                world.StaffA.ID,
            );
            const member = await scratchOrgReviewer(
                ctx,
                world.OrgA.ID,
                `BetaPeer${h}`,
                `ReviewerTwo${h}`,
                `t22.peer.${h}@example.test`,
                world.StaffA.ID,
            );

            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: chair.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign chair',
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: member.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Member',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign member',
            );

            const includedObsID = await insertFindingObservation(
                ctx,
                app.ApplicationID,
                tree.Sections[0].Standards[0].ID,
                chair.ID,
                `Governance charter lacks annual review evidence (${h}).`,
                'High',
            );

            expectOk(
                await advanceApp(ctx, app.ApplicationID, 'Team Report', 'In Review', world.StaffA),
                'In Review -> Team Report',
            );

            // Non-chair member cannot save.
            const memberSave = await new SaveTeamReportOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ReviewTeamID: team.ReviewTeamID,
                    Body: 'Unauthorized member draft.',
                    ObservationIDs: [includedObsID],
                },
                { provider: ctx.Provider, user: member },
            );
            expectRefused(memberSave, 'Member cannot save report', "Only the team's chair can edit the report.");

            // Chair saves draft report.
            const saved = expectOk(
                await new SaveTeamReportOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: team.ReviewTeamID,
                        Body: `Summary of governance findings for ${h}.`,
                        ObservationIDs: [includedObsID],
                    },
                    { provider: ctx.Provider, user: chair },
                ),
                'Chair SaveTeamReport',
            );
            AssertEqual(saved.Status, 'Draft', 'Saved team report starts in Draft');

            // Member cannot submit.
            const memberSubmit = await new SubmitTeamReportOperation().Execute(
                { TeamReportID: saved.TeamReportID },
                { provider: ctx.Provider, user: member },
            );
            expectRefused(memberSubmit, 'Member cannot submit report', "Only the team's chair can submit the report.");

            // Release before submit is refused with exact sentence.
            const earlyRelease = await new ReleaseTeamReportOperation().Execute(
                { TeamReportID: saved.TeamReportID },
                { provider: ctx.Provider, user: world.StaffA },
            );
            expectRefused(
                earlyRelease,
                'Release before submit refused',
                'The chair has not submitted the report yet.',
            );

            // Leaving Team Report while report is still Draft is refused.
            const leaveBeforeRelease = await advanceApp(
                ctx,
                app.ApplicationID,
                'Response to Report',
                'Team Report',
                world.StaffA,
            );
            expectRefused(leaveBeforeRelease, 'Cannot leave Team Report before release');

            // Chair submits report.
            const submitted = expectOk(
                await new SubmitTeamReportOperation().Execute(
                    { TeamReportID: saved.TeamReportID },
                    { provider: ctx.Provider, user: chair },
                ),
                'Chair SubmitTeamReport',
            );
            AssertEqual(submitted.Status, 'Submitted', 'Submitted report has Status = Submitted');

            // Re-saving after Submit is refused.
            const editAfterSubmit = await new SaveTeamReportOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ReviewTeamID: team.ReviewTeamID,
                    Body: 'Attempted late edit.',
                    ObservationIDs: [includedObsID],
                },
                { provider: ctx.Provider, user: chair },
            );
            expectRefused(editAfterSubmit, 'Cannot edit after submit');

            // Staff cannot advance out of Team Report until Released.
            const leaveBeforeReleaseSubmitted = await advanceApp(
                ctx,
                app.ApplicationID,
                'Response to Report',
                'Team Report',
                world.StaffA,
            );
            expectRefused(leaveBeforeReleaseSubmitted, 'Cannot leave Team Report when Submitted but not Released');

            // Staff releases submitted report.
            const released = expectOk(
                await new ReleaseTeamReportOperation().Execute(
                    { TeamReportID: saved.TeamReportID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Staff ReleaseTeamReport',
            );
            AssertEqual(released.Status, 'Released', 'Released report has Status = Released');
            Assert(released.ResponseDueOn != null, 'Released report sets ResponseDueOn');

            // Notification queued for applicant contacts.
            const notes = await FindRows<mjBizAppsCredentialingNotificationLogEntity>(
                ctx,
                CredentialingEntity.NotificationLog,
                `EventKey LIKE 'team-report-released:${Quote(saved.TeamReportID.toLowerCase())}:%'`,
                ['UserID', 'TypeName', 'Title', 'Body'],
                sys(),
            );
            AssertEqual(notes.length, 1, 'Team report released notification queued for applicant contact');
            AssertEqual(notes[0]?.TypeName, 'Team report released', 'Notification type name matches');
            Assert(UUIDsEqual(notes[0]?.UserID, app.Applicant.ID), 'Notification targets the applicant contact');

            // Staff can now advance Team Report -> Response to Report.
            const moved = expectOk(
                await advanceApp(ctx, app.ApplicationID, 'Response to Report', 'Team Report', world.StaffA),
                'Team Report -> Response to Report',
            );
            AssertEqual(moved.Status, 'Response to Report', 'Application moved to Response to Report');
        },
    },
    {
        Id: 'cred-team-report.2',
        Name: 'applicant report projection, workspace and notifications pass ReviewerLabels.Scan for identities, Chair and unincluded Internal observations',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const h = hex();
            const { Tree: tree, CommitteeID: committeeID } = await scratchReportProgram(
                ctx,
                world.OrgA.ID,
                world.StaffA,
                7,
            );
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);

            const chairFirst = `Quentin${h}`;
            const chairLast = `Vance${h}`;
            const chair = await scratchOrgReviewer(
                ctx,
                world.OrgA.ID,
                chairFirst,
                chairLast,
                `quentin.vance.${h}@example.test`,
                world.StaffA.ID,
            );
            const memberFirst = `Miriam${h}`;
            const memberLast = `Solis${h}`;
            const member = await scratchOrgReviewer(
                ctx,
                world.OrgA.ID,
                memberFirst,
                memberLast,
                `miriam.solis.${h}@example.test`,
                world.StaffA.ID,
            );

            const committeeEmail = `committee.t22.${h}@example.test`;
            const committeeFirst = `Gideon${h}`;
            const committeeLast = `Holt${h}`;
            const committeeMember = await EnsureUser(
                ctx,
                committeeEmail,
                committeeFirst,
                [],
                committeeLast,
            );
            expectOk(
                await new SetCommitteeMemberOperation().Execute(
                    {
                        CommitteeID: committeeID,
                        Email: committeeEmail,
                        FirstName: committeeFirst,
                        LastName: committeeLast,
                        Active: true,
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Seat committee member on report program',
            );

            expectOk(
                await advanceApp(ctx, app.ApplicationID, 'In Review', 'Submitted', world.StaffA),
                'Submitted -> In Review',
            );

            const team = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Desk Review', Name: `Panel ${h}` },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CreateReviewTeam',
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: chair.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign chair',
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: member.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Member',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign member',
            );

            const includedBody = `Board conflict-of-interest policy needs signed annual attestations (${h}).`;
            const unincludedInternalBody = `UNINCLUDED_INTERNAL_SECRET_OBSERVATION_${h}_DO_NOT_LEAK`;

            const includedObsID = await insertFindingObservation(
                ctx,
                app.ApplicationID,
                tree.Sections[0].Standards[0].ID,
                chair.ID,
                includedBody,
                'High',
            );
            // Excluded internal-lane finding and internal-lane commentary.
            await insertFindingObservation(
                ctx,
                app.ApplicationID,
                tree.Sections[0].Standards[0].ID,
                member.ID,
                unincludedInternalBody,
                'Low',
            );
            const excludedComment = await new PostObservationOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    StandardID: tree.Sections[0].Standards[0].ID,
                    Body: `INTERNAL_COMMENTARY_MARKER_${h}`,
                },
                { provider: ctx.Provider, user: member },
            );
            Assert(excludedComment.Success, 'Internal commentary observation posted');

            expectOk(
                await advanceApp(ctx, app.ApplicationID, 'Team Report', 'In Review', world.StaffA),
                'In Review -> Team Report',
            );

            const saved = expectOk(
                await new SaveTeamReportOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: team.ReviewTeamID,
                        Body: `Consolidated review team narrative for cycle ${h}.`,
                        ObservationIDs: [includedObsID],
                    },
                    { provider: ctx.Provider, user: chair },
                ),
                'Save report',
            );
            expectOk(
                await new SubmitTeamReportOperation().Execute(
                    { TeamReportID: saved.TeamReportID },
                    { provider: ctx.Provider, user: chair },
                ),
                'Submit report',
            );
            expectOk(
                await new ReleaseTeamReportOperation().Execute(
                    { TeamReportID: saved.TeamReportID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Release report',
            );

            // Applicant surfaces under test: projection, notifications, workspace, subject summary.
            const reportProj = expectOk(
                await new GetTeamReportOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetTeamReport as Applicant',
            );
            AssertEqual(reportProj.Audience, 'Applicant', 'Applicant gets Applicant projection');
            if (reportProj.Audience === 'Applicant') {
                Assert(reportProj.Report != null, 'Released report is present');
                AssertEqual(reportProj.Report?.AuthorLabel, 'Review team', 'AuthorLabel is strictly "Review team"');
                AssertEqual(reportProj.Report?.Findings.length, 1, 'Only included finding appears');
                AssertEqual(reportProj.Report?.Findings[0]?.Body, includedBody, 'Included finding body matches');
            }

            const workspace = expectOk(
                await new GetApplicationWorkspaceOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'GetApplicationWorkspace as Applicant',
            );

            const subjects = expectOk(
                await new GetMySubjectsOperation().Execute({}, { provider: ctx.Provider, user: app.Applicant }),
                'GetMySubjects as Applicant',
            );
            const appEntry = subjects.Subjects
                .flatMap((s) => s.Applications)
                .find((a) => UUIDsEqual(a.ApplicationID, app.ApplicationID));
            AssertEqual(appEntry?.HasReleasedTeamReport, true, 'GetMySubjects marks HasReleasedTeamReport');

            const applicantNotifications = await FindRows<mjBizAppsCredentialingNotificationLogEntity>(
                ctx,
                CredentialingEntity.NotificationLog,
                `UserID = '${Quote(app.Applicant.ID)}'`,
                ['TypeName', 'Title', 'Body', 'Target'],
                sys(),
            );
            const userNotifications = await FindRows<{
                Title: string;
                Message: string;
                ResourceConfiguration: string;
                ResourceRecordID: string;
            }>(
                ctx,
                'MJ: User Notifications',
                `UserID = '${Quote(app.Applicant.ID)}'`,
                ['Title', 'Message', 'ResourceConfiguration', 'ResourceRecordID'],
                app.Applicant,
            );

            const forbidden = [
                ...IdentityNeedles(
                    {
                        ID: chair.ID,
                        Email: chair.Email,
                        Name: chair.Name,
                        FirstName: chairFirst,
                        LastName: chairLast,
                    },
                    {
                        ID: member.ID,
                        Email: member.Email,
                        Name: member.Name,
                        FirstName: memberFirst,
                        LastName: memberLast,
                    },
                    {
                        ID: world.StaffA.ID,
                        Email: world.StaffA.Email,
                        Name: world.StaffA.Name,
                        FirstName: world.StaffA.FirstName,
                        LastName: world.StaffA.LastName,
                    },
                    {
                        ID: committeeMember.ID,
                        Email: committeeMember.Email,
                        Name: committeeMember.Name,
                        FirstName: committeeFirst,
                        LastName: committeeLast,
                    },
                ),
                'Chair',
                unincludedInternalBody,
                `INTERNAL_COMMENTARY_MARKER_${h}`,
                saved.TeamReportID,
                includedObsID,
            ];

            const projectionHits = ReviewerLabels.Scan(reportProj, forbidden);
            AssertEqual(
                projectionHits.length,
                0,
                `Applicant team report projection leaked: ${projectionHits.join('; ')}`,
            );

            const notificationHits = ReviewerLabels.Scan(
                { Log: applicantNotifications, Inbox: userNotifications },
                forbidden,
            );
            AssertEqual(
                notificationHits.length,
                0,
                `Applicant notifications leaked: ${notificationHits.join('; ')}`,
            );

            const workspaceHits = ReviewerLabels.Scan(workspace, forbidden);
            AssertEqual(
                workspaceHits.length,
                0,
                `Applicant workspace leaked: ${workspaceHits.join('; ')}`,
            );
        },
    },
    {
        Id: 'cred-team-report.3',
        Name: 'applicant response freezes cited documents via ReportResponseID, notifies staff, and does not move stage',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const h = hex();
            const { Tree: tree } = await scratchReportProgram(ctx, world.OrgA.ID, world.StaffA, 14);
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);
            const docID = await createScratchEvidenceDocument(
                ctx,
                app.SubjectID,
                app.Applicant.ID,
                `corrective-action-${h}.pdf`,
            );

            expectOk(
                await advanceApp(ctx, app.ApplicationID, 'In Review', 'Submitted', world.StaffA),
                'Submitted -> In Review',
            );
            const team = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Desk Review', Name: `Panel ${h}` },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CreateReviewTeam',
            );
            const chair = await scratchOrgReviewer(
                ctx,
                world.OrgA.ID,
                `RespChair${h}`,
                `Tester${h}`,
                `t22.resp.chair.${h}@example.test`,
                world.StaffA.ID,
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: chair.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign chair',
            );
            expectOk(
                await advanceApp(ctx, app.ApplicationID, 'Team Report', 'In Review', world.StaffA),
                'In Review -> Team Report',
            );

            const saved = expectOk(
                await new SaveTeamReportOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: team.ReviewTeamID,
                        Body: `Team findings requiring applicant evidence (${h}).`,
                        ObservationIDs: [],
                    },
                    { provider: ctx.Provider, user: chair },
                ),
                'Save report',
            );
            expectOk(
                await new SubmitTeamReportOperation().Execute(
                    { TeamReportID: saved.TeamReportID },
                    { provider: ctx.Provider, user: chair },
                ),
                'Submit report',
            );
            expectOk(
                await new ReleaseTeamReportOperation().Execute(
                    { TeamReportID: saved.TeamReportID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Release report',
            );

            // Response refused while still at Team Report.
            const beforeStage = await new SubmitReportResponseOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    Body: 'Early response before stage opens.',
                    DocumentIDs: [docID],
                },
                { provider: ctx.Provider, user: app.Applicant },
            );
            expectRefused(beforeStage, 'SubmitReportResponse refused before Response to Report');

            expectOk(
                await advanceApp(ctx, app.ApplicationID, 'Response to Report', 'Team Report', world.StaffA),
                'Team Report -> Response to Report',
            );

            const respOut = expectOk(
                await new SubmitReportResponseOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        Body: `Adopted updated charter review cadence (${h}).`,
                        DocumentIDs: [docID, docID],
                    },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'SubmitReportResponse',
            );
            AssertEqual(respOut.DocumentNames.length, 1, 'Duplicate DocumentIDs deduplicated');
            AssertEqual(respOut.DocumentNames[0], `corrective-action-${h}.pdf`, 'Cited document name returned');

            // Submitting the response must NOT move the application's stage.
            const appRows = await FindRows<mjBizAppsCredentialingApplicationEntity>(
                ctx,
                CredentialingEntity.Application,
                `ID = '${Quote(app.ApplicationID)}'`,
                ['ID', 'Status'],
                sys(),
            );
            AssertEqual(appRows[0]?.Status, 'Response to Report', 'Stage remains Response to Report after response');

            // Verify ReportResponse and frozen ApplicationDocument row with ReportResponseID.
            const respRows = await FindRows<mjBizAppsCredentialingReportResponseEntity>(
                ctx,
                CredentialingEntity.ReportResponse,
                `TeamReportID = '${Quote(saved.TeamReportID)}'`,
                ['ID', 'Body', 'SubmittedByUserID'],
                sys(),
            );
            AssertEqual(respRows.length, 1, 'One ReportResponse row persisted');
            const freezeRows = await FindRows<mjBizAppsCredentialingApplicationDocumentEntity>(
                ctx,
                CredentialingEntity.ApplicationDocument,
                `ReportResponseID = '${Quote(respRows[0].ID)}'`,
                ['ID', 'ApplicationID', 'EvidenceDocumentID', 'ReportResponseID'],
                sys(),
            );
            AssertEqual(freezeRows.length, 1, 'Cited document frozen into ApplicationDocument with ReportResponseID');
            Assert(UUIDsEqual(freezeRows[0]?.EvidenceDocumentID, docID), 'ApplicationDocument names cited document');
            const freezeStatuses = await DocumentFreeze.Statuses('EvidenceDocumentID', docID, ctx.Provider, sys());
            AssertEqual(freezeStatuses.includes('Response to Report'), true, 'DocumentFreeze reports Response to Report');

            // Staff receives 'Response received' notification.
            const staffNotes = await FindRows<mjBizAppsCredentialingNotificationLogEntity>(
                ctx,
                CredentialingEntity.NotificationLog,
                `EventKey LIKE 'report-response-received:${Quote(respRows[0].ID.toLowerCase())}:%'`,
                ['UserID', 'TypeName'],
                sys(),
            );
            Assert(staffNotes.length >= 1, 'At least one Response received notification queued for org staff');
            AssertEqual(staffNotes[0]?.TypeName, 'Response received', 'Notification type is Response received');

            // Duplicate response refused.
            const duplicate = await new SubmitReportResponseOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    Body: 'Second response attempt.',
                    DocumentIDs: [],
                },
                { provider: ctx.Provider, user: app.Applicant },
            );
            expectRefused(duplicate, 'Second response refused');

            // Staff can see the response and can advance immediately once a response exists.
            const staffView = expectOk(
                await new GetTeamReportOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Staff GetTeamReport after response',
            );
            AssertEqual(staffView.Audience, 'Staff', 'Staff projection');
            if (staffView.Audience === 'Staff') {
                Assert(staffView.Reports[0]?.Response != null, 'Staff sees applicant response');
                AssertEqual(
                    staffView.Reports[0]?.Response?.DocumentNames[0],
                    `corrective-action-${h}.pdf`,
                    'Staff sees cited document name',
                );
            }
            const nextFromResponse = expectOk(
                await advanceApp(ctx, app.ApplicationID, 'Committee', 'Response to Report', world.StaffA),
                'Response to Report -> Committee once responded',
            );
            AssertEqual(nextFromResponse.Status, 'Committee', 'Moved to Committee');
        },
    },
    {
        Id: 'cred-team-report.4',
        Name: 'Response to Report refuses leaving before window with no response and advances after window passes without response',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const h = hex();
            const windowDays = 5;
            const { Tree: tree } = await scratchReportProgram(ctx, world.OrgA.ID, world.StaffA, windowDays);
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);

            expectOk(
                await advanceApp(ctx, app.ApplicationID, 'In Review', 'Submitted', world.StaffA),
                'Submitted -> In Review',
            );
            const team = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Desk Review', Name: `Window Team ${h}` },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CreateReviewTeam',
            );
            const chair = await scratchOrgReviewer(
                ctx,
                world.OrgA.ID,
                `WinChair${h}`,
                `Tester${h}`,
                `t22.win.chair.${h}@example.test`,
                world.StaffA.ID,
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: chair.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign chair',
            );
            expectOk(
                await advanceApp(ctx, app.ApplicationID, 'Team Report', 'In Review', world.StaffA),
                'In Review -> Team Report',
            );

            const releasedClock = new Date('2027-03-01T12:00:00.000Z');
            const prevNow = PipelineSeams.Seams.Now;
            try {
                PipelineSeams.Seams.Now = () => releasedClock;
                const saved = expectOk(
                    await new SaveTeamReportOperation().Execute(
                        {
                            ApplicationID: app.ApplicationID,
                            ReviewTeamID: team.ReviewTeamID,
                            Body: `Findings for window test ${h}.`,
                            ObservationIDs: [],
                        },
                        { provider: ctx.Provider, user: chair },
                    ),
                    'Save report',
                );
                expectOk(
                    await new SubmitTeamReportOperation().Execute(
                        { TeamReportID: saved.TeamReportID },
                        { provider: ctx.Provider, user: chair },
                    ),
                    'Submit report',
                );
                const released = expectOk(
                    await new ReleaseTeamReportOperation().Execute(
                        { TeamReportID: saved.TeamReportID },
                        { provider: ctx.Provider, user: world.StaffA },
                    ),
                    'Release report',
                );
                const expectedDue = TeamReportRules.ResponseDue(releasedClock, windowDays);
                AssertEqual(
                    released.ResponseDueOn,
                    expectedDue.toISOString(),
                    'ResponseDueOn matches TeamReportRules.ResponseDue',
                );

                expectOk(
                    await advanceApp(ctx, app.ApplicationID, 'Response to Report', 'Team Report', world.StaffA),
                    'Team Report -> Response to Report',
                );

                // Before window expires and with no response, leaving Response to Report is refused.
                PipelineSeams.Seams.Now = () => new Date(releasedClock.getTime() + 2 * 86_400_000);
                const earlyLeave = await advanceApp(
                    ctx,
                    app.ApplicationID,
                    'Committee',
                    'Response to Report',
                    world.StaffA,
                );
                expectRefused(earlyLeave, 'Leave before window refused', 'The applicant has until ');

                // Once the window passes with no response, leaving Response to Report succeeds.
                PipelineSeams.Seams.Now = () => new Date(expectedDue.getTime() + 60_000);
                const afterWindow = expectOk(
                    await advanceApp(ctx, app.ApplicationID, 'Committee', 'Response to Report', world.StaffA),
                    'Leave after window with no response succeeds',
                );
                AssertEqual(afterWindow.Status, 'Committee', 'Application moved to Committee after window passed');
            } finally {
                PipelineSeams.Seams.Now = prevNow;
            }
        },
    },
    {
        Id: 'cred-team-report.5',
        Name: 'cross-org, cross-role isolation and peer-anonymized reviewer report view; leaves one Team Report app open',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const h = hex();
            const { Tree: tree } = await scratchReportProgram(ctx, world.OrgA.ID, world.StaffA, 7);
            const app = await scratchSubmittedApp(ctx, world.OrgA.ID, world.StaffA, tree);

            expectOk(
                await advanceApp(ctx, app.ApplicationID, 'In Review', 'Submitted', world.StaffA),
                'Submitted -> In Review',
            );
            const team = expectOk(
                await new CreateReviewTeamOperation().Execute(
                    { ApplicationID: app.ApplicationID, Kind: 'Desk Review', Name: `Iso Team ${h}` },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'CreateReviewTeam',
            );
            const chair = await scratchOrgReviewer(
                ctx,
                world.OrgA.ID,
                `IsoChair${h}`,
                `Last${h}`,
                `t22.iso.chair.${h}@example.test`,
                world.StaffA.ID,
            );
            const peer = await scratchOrgReviewer(
                ctx,
                world.OrgA.ID,
                `IsoPeer${h}`,
                `Last${h}`,
                `t22.iso.peer.${h}@example.test`,
                world.StaffA.ID,
            );

            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: chair.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Chair',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign chair',
            );
            expectOk(
                await new AssignReviewerOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewerUserID: peer.ID,
                        SectionIDs: [tree.Sections[0].Section.ID],
                        DueAt: null,
                        ReviewTeamID: team.ReviewTeamID,
                        Role: 'Member',
                    },
                    { provider: ctx.Provider, user: world.StaffA },
                ),
                'Assign peer',
            );

            const obsID = await insertFindingObservation(
                ctx,
                app.ApplicationID,
                tree.Sections[0].Standards[0].ID,
                chair.ID,
                `Peer-attributed finding ${h}.`,
                'Low',
            );

            expectOk(
                await advanceApp(ctx, app.ApplicationID, 'Team Report', 'In Review', world.StaffA),
                'In Review -> Team Report',
            );

            const saved = expectOk(
                await new SaveTeamReportOperation().Execute(
                    {
                        ApplicationID: app.ApplicationID,
                        ReviewTeamID: team.ReviewTeamID,
                        Body: `Open stage report ${h}.`,
                        ObservationIDs: [obsID],
                    },
                    { provider: ctx.Provider, user: chair },
                ),
                'Chair saves report',
            );

            // Reviewer peer sees anonymized team report view without Chair real name/email/ID.
            const peerView = expectOk(
                await new GetTeamReportOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: peer },
                ),
                'Peer GetTeamReport',
            );
            AssertEqual(peerView.Audience, 'Reviewer', 'Peer gets Reviewer projection');
            if (peerView.Audience === 'Reviewer') {
                Assert(peerView.TeamReport != null, 'Peer sees own team report view');
                AssertEqual(peerView.TeamReport?.MyRole, 'Member', 'Peer sees Member role');
                const chairNeedles = IdentityNeedles({
                    ID: chair.ID,
                    Email: chair.Email,
                    Name: chair.Name,
                    FirstName: `IsoChair${h}`,
                    LastName: `Last${h}`,
                });
                const peerLeaks = ReviewerLabels.Scan(peerView, chairNeedles);
                AssertEqual(peerLeaks.length, 0, `Reviewer projection leaks chair identity: ${peerLeaks.join('; ')}`);
            }

            // Cross-org staff refused as Not Found.
            const staffBRead = await new GetTeamReportOperation().Execute(
                { ApplicationID: app.ApplicationID },
                { provider: ctx.Provider, user: world.StaffB },
            );
            expectRefused(staffBRead, 'StaffB GetTeamReport refused', NOT_FOUND_REASON);

            const staffBRelease = await new ReleaseTeamReportOperation().Execute(
                { TeamReportID: saved.TeamReportID },
                { provider: ctx.Provider, user: world.StaffB },
            );
            expectRefused(staffBRelease, 'StaffB ReleaseTeamReport refused', NOT_FOUND_REASON);

            // Applicant cannot see Draft report yet (Report: null), and cannot call reviewer/staff ops.
            const appView = expectOk(
                await new GetTeamReportOperation().Execute(
                    { ApplicationID: app.ApplicationID },
                    { provider: ctx.Provider, user: app.Applicant },
                ),
                'Applicant GetTeamReport while Draft',
            );
            AssertEqual(appView.Audience, 'Applicant', 'Applicant audience');
            if (appView.Audience === 'Applicant') {
                AssertEqual(appView.Report, null, 'Applicant sees null before Release');
            }

            const appSave = await new SaveTeamReportOperation().Execute(
                {
                    ApplicationID: app.ApplicationID,
                    ReviewTeamID: team.ReviewTeamID,
                    Body: 'Applicant attempt.',
                    ObservationIDs: [],
                },
                { provider: ctx.Provider, user: app.Applicant },
            );
            Assert(!appSave.Success && appSave.ResultCode !== OPERATION_REFUSED, 'Applicant role refused SaveTeamReport');

            // Confirm TeamReport row remains in DB in Team Report status for probe-isolation P21.
            const dbReports = await FindRows<mjBizAppsCredentialingTeamReportEntity>(
                ctx,
                CredentialingEntity.TeamReport,
                `ID = '${Quote(saved.TeamReportID)}'`,
                ['ID', 'Status'],
                sys(),
            );
            AssertEqual(dbReports[0]?.Status, 'Draft', 'Draft team report persisted cleanly');
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
