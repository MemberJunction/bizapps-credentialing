import { createHash } from 'node:crypto';
import { CompositeKey, type BaseEntity, type UserInfo } from '@memberjunction/core';
import type { MJFileEntity } from '@memberjunction/core-entities';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import type { mjBizAppsCommitteesMembershipEntity, mjBizAppsCommitteesTermEntity } from '@mj-biz-apps/committees-entities';
import {
    ComposeLetterOperation,
    CredentialingEntity,
    SaveDecisionOperation,
    SaveRecommendationsOperation,
    SendToExecutiveOperation,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationDocumentEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingEvaluationRunEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingOrganizationReviewerEntity,
    mjBizAppsCredentialingOrganizationSignatoryEntity,
    mjBizAppsCredentialingResponseCitationEntity,
    mjBizAppsCredentialingReviewAssignmentEntity,
    mjBizAppsCredentialingReviewAssignmentSectionEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave } from '../wire.js';
import { GetApplicantWorldWriter, type ApplicantWorldScope, type ApplicantWorldWriter } from './applicant-world.js';
import type { ProgramTree } from './program-tree.js';
import type { WorldApplicants, WorldCommittee, WorldData, WorldReview, WorldUsers } from './world.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type StandardResponseEntity = mjBizAppsCredentialingStandardResponseEntity;

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const TERMS_ENTITY = 'Committees: Terms';
const MEMBERSHIPS_ENTITY = 'Committees: Memberships';
const COMMITTEE_ROLES_ENTITY = 'Committees: Roles';
/** A role shipped in BizApps Committees' own seed data. */
const COMMITTEE_MEMBER_ROLE = 'Member';
/** The term every world committee member sits in. */
const WORLD_TERM_NAME = 'Sample term from 2026';
const WORLD_TERM_START = new Date('2026-01-01T00:00:00Z');

export const REVIEWER_ROLE = 'Credentialing Reviewer';
export const COMMITTEE_ROLE = 'Credentialing Committee';
export const REVIEWER_A_EMAIL = 'reviewer.a@example.test';
export const REVIEWER_B_EMAIL = 'reviewer.b@example.test';
export const REVIEWER_CONFLICTED_EMAIL = 'reviewer.conflicted@example.test';
export const COMMITTEE_A_EMAIL = 'committee.a@example.test';
export const COMMITTEE_B_EMAIL = 'committee.b@example.test';
export const COMMITTEE_ORG_B_EMAIL = 'committee.orgb@example.test';
export const SIGNATORY_A_EMAIL = 'signatory.a@example.test';
/** The title printed under signatory-a's signature. */
export const SIGNATORY_A_TITLE = 'Executive Director';

/** How the review world reaches the user and application-row helpers of the loader (no import cycle). */
export interface ReviewWorldHelpers {
    EnsureUser(ctx: IntegrationCheckContext, email: string, lastName: string, roleNames: readonly string[], firstName: string): Promise<UserInfo>;
    EnsureCredentialingApplication(ctx: IntegrationCheckContext, user: UserInfo): Promise<void>;
}

/** A new entity object of `entityName` for `user`. */
async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

/** The writer of the operation-only rows, or the error a client-harness load gets when one is missing. */
function requireWriter(what: string): ApplicantWorldWriter {
    const writer = GetApplicantWorldWriter();
    if (writer == null) {
        throw new Error(
            `The review world (${what}) is incomplete, and it is written only on the server transport: run ` +
                `MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-17 - Review isolation" first.`,
        );
    }
    return writer;
}

/**
 * The Common person of `user` (BizApps Committees seats people, not users): the person linked to the
 * user, else the person of the user's email (then linked), else a new linked person. Written as the
 * context user, as B1's world writes CommitteeA.
 */
async function ensureLinkedPerson(ctx: IntegrationCheckContext, user: UserInfo): Promise<string> {
    const linked = await FindRows<{ ID: string }>(ctx, PEOPLE_ENTITY, `LinkedUserID = '${Quote(user.ID)}'`, ['ID']);
    if (linked.length > 0) {
        return linked[0].ID;
    }
    const person = await ctx.Provider.GetEntityObject<mjBizAppsCommonPersonEntity>(PEOPLE_ENTITY, ctx.User);
    const byEmail = await FindRows<{ ID: string }>(ctx, PEOPLE_ENTITY, `Email = '${Quote(user.Email)}' AND LinkedUserID IS NULL`, ['ID']);
    if (byEmail.length > 0) {
        Assert(await person.Load(byEmail[0].ID), `loading the person of ${user.Email}`);
    } else {
        person.NewRecord();
        person.FirstName = user.FirstName ?? 'Sample';
        person.LastName = user.LastName ?? 'Person';
        person.Email = user.Email;
    }
    person.LinkedUserID = user.ID;
    await RequireSave(person, `the person of ${user.Email}`);
    return person.ID;
}

/**
 * The world term of `committee` (Active, from 2026, open-ended), found or created as the context user.
 * A term is a child space of its committee; the Committees term entity fills its space type and owner.
 */
async function ensureTerm(ctx: IntegrationCheckContext, committee: WorldCommittee): Promise<string> {
    const filter = `ParentID = '${Quote(committee.ID)}' AND Name = '${Quote(WORLD_TERM_NAME)}'`;
    const found = await FindRows<{ ID: string }>(ctx, TERMS_ENTITY, filter, ['ID']);
    if (found.length > 0) {
        return found[0].ID;
    }
    const term = await newRecord<mjBizAppsCommitteesTermEntity>(ctx, TERMS_ENTITY, ctx.User);
    term.ParentID = committee.ID;
    term.Name = WORLD_TERM_NAME;
    term.StartedAt = WORLD_TERM_START;
    term.Status = 'Active';
    await RequireSave(term, `the world term of ${committee.Name}`);
    return term.ID;
}

/**
 * Makes `user` an active member of `committee` the way BizApps Committees records one: the user's
 * linked Common person holds an `Active` membership, with role `Member`, in an `Active` term of the
 * committee (docs/dev-instance.md, "Committee standing").
 */
async function ensureMembership(ctx: IntegrationCheckContext, user: UserInfo, committee: WorldCommittee): Promise<void> {
    const personID = await ensureLinkedPerson(ctx, user);
    const termID = await ensureTerm(ctx, committee);
    const filter = `PersonID = '${Quote(personID)}' AND TermID = '${Quote(termID)}' AND Status = 'Active'`;
    if ((await FindRows<{ ID: string }>(ctx, MEMBERSHIPS_ENTITY, filter, ['ID'])).length > 0) {
        return;
    }
    const roles = await FindRows<{ ID: string }>(ctx, COMMITTEE_ROLES_ENTITY, `Name = '${COMMITTEE_MEMBER_ROLE}'`, ['ID']);
    Assert(roles.length === 1, `expected the Committees seed role '${COMMITTEE_MEMBER_ROLE}', found ${roles.length}`);
    const membership = await newRecord<mjBizAppsCommitteesMembershipEntity>(ctx, MEMBERSHIPS_ENTITY, ctx.User);
    membership.PersonID = personID;
    membership.RoleID = roles[0].ID;
    membership.TermID = termID;
    membership.StartDate = WORLD_TERM_START;
    membership.Status = 'Active';
    await RequireSave(membership, `the membership of ${user.Email} in ${committee.Name}`);
}

/**
 * Makes `user` an active member of `committee` (as {@link ensureMembership}); for checks that need a
 * scratch committee member, never a world persona.
 */
export function EnsureCommitteeMembership(ctx: IntegrationCheckContext, user: UserInfo, committee: WorldCommittee): Promise<void> {
    return ensureMembership(ctx, user, committee);
}

/** Every standard ID of a program tree. */
function standardIDsOf(program: ProgramTree): string[] {
    return program.Sections.flatMap((s) => s.Standards.map((st) => st.ID));
}

/**
 * The application of `subjectID` on the review program's version at `status`, with one response per
 * standard, found or created through the operation-only writer. The world writes the stage directly
 * (no lifecycle operation exists yet that moves an application past submission); the applications are
 * otherwise exactly what a submission leaves.
 */
async function ensureApplicationAt(
    ctx: IntegrationCheckContext,
    subjectID: string,
    program: ProgramTree,
    status: ApplicationEntity['Status'],
    submittedBy: UserInfo,
): Promise<string> {
    const filter = `SubjectID = '${Quote(subjectID)}' AND ProgramVersionID = '${Quote(program.Version.ID)}' AND IsHistorical = 0`;
    const found = await FindRows<{ ID: string; Status: string; CommitteeWindowClosesAt: Date | string | null }>(
        ctx,
        CredentialingEntity.Application,
        filter,
        ['ID', 'Status', 'CommitteeWindowClosesAt'],
    );
    if (found.length > 0) {
        Assert(found[0].Status === status, `the review world application of subject ${subjectID} is ${status} (found ${found[0].Status})`);
        if (status === 'Committee' && found[0].CommitteeWindowClosesAt == null) {
            const writer = requireWriter('the Committee application window');
            const user = writer.WriterUser();
            await writer.Run(ctx.Provider, async (scope) => {
                const application = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, user);
                if (await application.InnerLoad(CompositeKey.FromID(found[0].ID))) {
                    application.CommitteeWindowClosesAt = new Date(Date.now() + 5 * 60_000);
                    await scope.Save(application);
                }
            });
        }
        return found[0].ID;
    }
    const writer = requireWriter(`the ${status} application`);
    const user = writer.WriterUser();
    return writer.Run(ctx.Provider, async (scope) => {
        const application = await newRecord<ApplicationEntity>(ctx, CredentialingEntity.Application, user);
        application.SubjectID = subjectID;
        application.ProgramVersionID = program.Version.ID;
        application.Status = status;
        application.IsHistorical = false;
        application.SubmittedAt = WORLD_TERM_START;
        // The world writes the state after the submission was handled: recorded as dispatched, so a running
        // MJAPI's durable dispatch (ApplicationEvents.Redispatch) does not start a live submission review that
        // supersedes the world's sample observations.
        application.SubmissionDispatchedAt = WORLD_TERM_START;
        application.SubmittedByUserID = submittedBy.ID;
        application.StageEnteredAt = new Date();
        if (status === 'Committee') {
            application.CommitteeWindowClosesAt = new Date(Date.now() + 5 * 60_000);
        }
        await scope.Save(application);
        for (const standardID of standardIDsOf(program)) {
            const response = await newRecord<StandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, user);
            response.ApplicationID = application.ID;
            response.StandardID = standardID;
            response.SubjectID = subjectID;
            response.ResponseText = 'Sample confirmed answer.';
            response.Status = 'Confirmed';
            response.AuthorType = 'Human';
            response.LastEditedByUserID = submittedBy.ID;
            response.ConfirmedByUserID = submittedBy.ID;
            response.ConfirmedAt = WORLD_TERM_START;
            await scope.Save(response);
        }
        return application.ID;
    });
}

/** The assignment of `reviewer` on `applicationID` with `sectionIDs`, found or created; returns its ID. */
async function ensureAssignment(
    ctx: IntegrationCheckContext,
    applicationID: string,
    reviewer: UserInfo,
    reviewerNumber: number,
    sectionIDs: readonly string[],
    assignedBy: UserInfo,
): Promise<string> {
    const filter = `ApplicationID = '${Quote(applicationID)}' AND ReviewerUserID = '${Quote(reviewer.ID)}' AND Status <> 'Withdrawn'`;
    const found = await FindRows<{ ID: string }>(ctx, CredentialingEntity.ReviewAssignment, filter, ['ID']);
    if (found.length > 0) {
        return found[0].ID;
    }
    const writer = requireWriter(`the assignment of ${reviewer.Email}`);
    const user = writer.WriterUser();
    return writer.Run(ctx.Provider, async (scope) => {
        const assignment = await newRecord<mjBizAppsCredentialingReviewAssignmentEntity>(ctx, CredentialingEntity.ReviewAssignment, user);
        assignment.ApplicationID = applicationID;
        assignment.ReviewerUserID = reviewer.ID;
        assignment.ReviewerNumber = reviewerNumber;
        assignment.Status = 'Assigned';
        assignment.AssignedByUserID = assignedBy.ID;
        await scope.Save(assignment);
        for (const sectionID of sectionIDs) {
            const section = await newRecord<mjBizAppsCredentialingReviewAssignmentSectionEntity>(ctx, CredentialingEntity.ReviewAssignmentSection, user);
            section.ReviewAssignmentID = assignment.ID;
            section.SectionID = sectionID;
            await scope.Save(section);
        }
        return assignment.ID;
    });
}

/** Adds `user` as a (non-primary) contact of `subjectID` under the subject lock, unless it already is one. */
async function ensureContact(ctx: IntegrationCheckContext, subjectID: string, user: UserInfo, invitedBy: UserInfo): Promise<void> {
    const filter = `SubjectID = '${Quote(subjectID)}' AND UserID = '${Quote(user.ID)}'`;
    if ((await FindRows<{ ID: string }>(ctx, CredentialingEntity.SubjectContact, filter, ['ID'])).length > 0) {
        return;
    }
    const writer = requireWriter(`the contact ${user.Email}`);
    const writerUser = writer.WriterUser();
    await writer.Run(ctx.Provider, async (scope: ApplicantWorldScope) => {
        await writer.LockSubject(subjectID, ctx.Provider);
        const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, writerUser);
        contact.SubjectID = subjectID;
        contact.UserID = user.ID;
        contact.ContactRole = 'Staff';
        contact.InvitedByUserID = invitedBy.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);
    });
}

/** signatory-a's active `OrganizationSignatory` row in `accreditingOrganizationID`, found or created. */
async function ensureSignatory(ctx: IntegrationCheckContext, accreditingOrganizationID: string, user: UserInfo): Promise<string> {
    const filter = `AccreditingOrganizationID = '${Quote(accreditingOrganizationID)}' AND UserID = '${Quote(user.ID)}'`;
    const found = await FindRows<{ ID: string; IsActive: boolean }>(ctx, CredentialingEntity.OrganizationSignatory, filter, ['ID', 'IsActive']);
    if (found.length > 0) {
        Assert(found[0].IsActive === true, `${user.Email} is an active signatory`);
        return found[0].ID;
    }
    const writer = requireWriter(`the signatory ${user.Email}`);
    const writerUser = writer.WriterUser();
    return writer.Run(ctx.Provider, async (scope) => {
        const signatory = await newRecord<mjBizAppsCredentialingOrganizationSignatoryEntity>(ctx, CredentialingEntity.OrganizationSignatory, writerUser);
        signatory.AccreditingOrganizationID = accreditingOrganizationID;
        signatory.UserID = user.ID;
        signatory.Title = SIGNATORY_A_TITLE;
        signatory.IsActive = true;
        await scope.Save(signatory);
        return signatory.ID;
    });
}

/** Ensures `user` is an active `OrganizationReviewer` of `accreditingOrganizationID` (idempotent). */
async function ensureOrganizationReviewer(
    ctx: IntegrationCheckContext,
    accreditingOrganizationID: string,
    user: UserInfo,
    invitedBy: UserInfo,
): Promise<string> {
    const filter = `AccreditingOrganizationID = '${Quote(accreditingOrganizationID)}' AND UserID = '${Quote(user.ID)}'`;
    const found = await FindRows<{ ID: string; IsActive: boolean }>(ctx, CredentialingEntity.OrganizationReviewer, filter, ['ID', 'IsActive']);
    if (found.length > 0 && found[0].IsActive) {
        return found[0].ID;
    }
    const writer = requireWriter(`the organization reviewer ${user.Email}`);
    const writerUser = writer.WriterUser();
    if (found.length > 0) {
        await writer.Run(ctx.Provider, async (scope) => {
            const row = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingOrganizationReviewerEntity>(
                CredentialingEntity.OrganizationReviewer,
                writerUser,
            );
            Assert(await row.Load(found[0].ID), `loading organization reviewer ${user.Email}`);
            row.IsActive = true;
            await scope.Save(row);
        });
        return found[0].ID;
    }
    return writer.Run(ctx.Provider, async (scope) => {
        const row = await newRecord<mjBizAppsCredentialingOrganizationReviewerEntity>(
            ctx,
            CredentialingEntity.OrganizationReviewer,
            writerUser,
        );
        row.AccreditingOrganizationID = accreditingOrganizationID;
        row.UserID = user.ID;
        row.IsActive = true;
        row.InvitedByUserID = invitedBy.ID;
        await scope.Save(row);
        return row.ID;
    });
}

const REVIEW_DOC_FILE_NAME = 'governance-policy.pdf';
const REVIEW_DOC_EXCERPT = 'The practice maintains a written governance policy reviewed annually by the board of directors.';
const REVIEW_DOC_TEXT =
    `Section 1: Governance Policy.\n${REVIEW_DOC_EXCERPT}\nSection 2: Complaints.\nAll client complaints are logged upon receipt.`;
const REVIEW_FINDING_BODY = 'The submitted governance policy does not specify an effective date.';
const REVIEW_COMMENT_BODY = 'Annual board review cadence is clearly documented.';
const REVIEW_SUPERSEDED_BODY = 'Superseded sample finding from an earlier pass.';
const REVIEW_EVAL_BODY = 'Evaluation lane sample finding.';
const REVIEW_AUTOMATED_BODY = 'Automated result: Met.';

function buildSamplePdfBytes(): Buffer {
    const body = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >> endobj\nxref\n0 4\n0000000000 65535 f \ntrailer << /Root 1 0 R /Size 4 >>\nstartxref\n178\n%%EOF\n`;
    return Buffer.from(body, 'latin1');
}

async function ensureReviewFrozenDocument(
    ctx: IntegrationCheckContext,
    subjectID: string,
    applicationID: string,
    program: ProgramTree,
    uploadedBy: UserInfo,
): Promise<string> {
    const existingLinks = await FindRows<{ EvidenceDocumentID: string | null }>(
        ctx,
        CredentialingEntity.ApplicationDocument,
        `ApplicationID = '${Quote(applicationID)}' AND EvidenceDocumentID IS NOT NULL`,
        ['EvidenceDocumentID'],
    );
    const linkedDocID = existingLinks.find((l) => l.EvidenceDocumentID != null)?.EvidenceDocumentID;
    if (linkedDocID != null) {
        return linkedDocID;
    }
    const writer = requireWriter('the frozen review document');
    const user = writer.WriterUser();
    const pdfBytes = buildSamplePdfBytes();
    const hash = createHash('sha256').update(pdfBytes).digest('hex');

    let fileID: string;
    if (writer.StoreEvidenceFile != null && process.env.CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT?.trim()) {
        const stored = await writer.StoreEvidenceFile(pdfBytes, REVIEW_DOC_FILE_NAME, 'application/pdf');
        fileID = stored.FileID;
    } else {
        const providers = await FindRows<{ ID: string }>(ctx, 'MJ: File Storage Providers', `Name = 'External URL'`, ['ID']);
        Assert(providers.length > 0, 'External URL storage provider exists');
        const file = await newRecord<MJFileEntity>(ctx, 'MJ: Files', ctx.User);
        file.Name = REVIEW_DOC_FILE_NAME;
        file.ContentType = 'application/pdf';
        file.ProviderID = providers[0].ID;
        file.ProviderKey = `credentialing-evidence/world/${REVIEW_DOC_FILE_NAME}`;
        file.Status = 'Uploaded';
        await RequireSave(file, 'world review file');
        fileID = file.ID;
    }

    const reqID = program.DocumentRequirements[0]?.ID ?? null;
    const std1 = program.Sections[0].Standards[0];
    const startOffset = REVIEW_DOC_TEXT.indexOf(REVIEW_DOC_EXCERPT);
    const endOffset = startOffset + REVIEW_DOC_EXCERPT.length;

    return writer.Run(ctx.Provider, async (scope) => {
        const doc = await newRecord<mjBizAppsCredentialingEvidenceDocumentEntity>(ctx, CredentialingEntity.EvidenceDocument, user);
        doc.SubjectID = subjectID;
        doc.DocumentRequirementID = reqID;
        doc.FileID = fileID;
        doc.FileName = REVIEW_DOC_FILE_NAME;
        doc.ContentType = 'application/pdf';
        doc.SizeBytes = pdfBytes.length;
        doc.ContentHash = hash;
        doc.ExtractedText = REVIEW_DOC_TEXT;
        doc.TextStatus = 'Extracted';
        doc.PageCount = 1;
        doc.ReadingStatus = 'Complete';
        doc.Status = 'Current';
        doc.UploadedByUserID = uploadedBy.ID;
        doc.UploadedAt = WORLD_TERM_START;
        await scope.Save(doc);

        const link = await newRecord<mjBizAppsCredentialingApplicationDocumentEntity>(ctx, CredentialingEntity.ApplicationDocument, user);
        link.ApplicationID = applicationID;
        link.SubjectID = subjectID;
        link.EvidenceDocumentID = doc.ID;
        link.FrozenAt = WORLD_TERM_START;
        await scope.Save(link);

        const responses = await FindRows<{ ID: string }>(
            ctx,
            CredentialingEntity.StandardResponse,
            `ApplicationID = '${Quote(applicationID)}' AND StandardID = '${Quote(std1.ID)}'`,
            ['ID'],
        );
        if (responses.length > 0) {
            const citation = await newRecord<mjBizAppsCredentialingResponseCitationEntity>(ctx, CredentialingEntity.ResponseCitation, user);
            citation.StandardResponseID = responses[0].ID;
            citation.SubjectID = subjectID;
            citation.EvidenceDocumentID = doc.ID;
            citation.SourceLabel = REVIEW_DOC_FILE_NAME;
            citation.PageReference = 'Page 1';
            citation.Excerpt = REVIEW_DOC_EXCERPT;
            citation.StartOffset = startOffset;
            citation.EndOffset = endOffset;
            await scope.Save(citation);
        }

        return doc.ID;
    });
}

async function ensureReviewObservations(
    ctx: IntegrationCheckContext,
    applicationID: string,
    program: ProgramTree,
    frozenDocID: string,
    staffA: UserInfo,
): Promise<{ FindingID: string; CommentID: string; AutomatedResultID: string }> {
    const existing = await FindRows<{ ID: string; ObservationType: string; IsAutomatedResult: boolean; IsSuperseded: boolean; EvaluationRunID: string | null }>(
        ctx,
        CredentialingEntity.ReviewObservation,
        `ApplicationID = '${Quote(applicationID)}' AND AuthorType = 'Agent'`,
        ['ID', 'ObservationType', 'IsAutomatedResult', 'IsSuperseded', 'EvaluationRunID'],
    );
    const finding = existing.find((o) => o.ObservationType === 'Finding' && !o.IsSuperseded && o.EvaluationRunID == null);
    const comment = existing.find((o) => o.ObservationType === 'Comment' && !o.IsAutomatedResult && !o.IsSuperseded && o.EvaluationRunID == null);
    const automated = existing.find((o) => o.IsAutomatedResult);
    if (finding != null && comment != null && automated != null) {
        return { FindingID: finding.ID, CommentID: comment.ID, AutomatedResultID: automated.ID };
    }

    const writer = requireWriter('the sample AI review observations');
    const user = writer.WriterUser();
    const std1 = program.Sections[0].Standards[0];
    const std2 = program.Sections[0].Standards[1];
    const startOffset = REVIEW_DOC_TEXT.indexOf(REVIEW_DOC_EXCERPT);
    const endOffset = startOffset + REVIEW_DOC_EXCERPT.length;

    return writer.Run(ctx.Provider, async (scope) => {
        const evalRun = await newRecord<mjBizAppsCredentialingEvaluationRunEntity>(ctx, CredentialingEntity.EvaluationRun, user);
        evalRun.ProgramVersionID = program.Version.ID;
        evalRun.StartedByUserID = staffA.ID;
        evalRun.Status = 'Complete';
        evalRun.ConfigurationHash = '0'.repeat(64);
        await scope.Save(evalRun);

        const obsFinding = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, user);
        obsFinding.ApplicationID = applicationID;
        obsFinding.StandardID = std1.ID;
        obsFinding.AuthorType = 'Agent';
        obsFinding.AgentName = 'Standards Reviewer';
        obsFinding.ObservationType = 'Finding';
        obsFinding.Severity = 'Medium';
        obsFinding.Confidence = 0.86;
        obsFinding.Body = REVIEW_FINDING_BODY;
        obsFinding.Reasoning = 'Reviewed governance-policy.pdf and confirmed the policy statement is present, but no effective date or version number appears in the excerpt.';
        obsFinding.Lane = 'Internal';
        obsFinding.Status = 'Open';
        obsFinding.Verdict = 'Deficient';
        obsFinding.EvidenceDocumentID = frozenDocID;
        obsFinding.Excerpt = REVIEW_DOC_EXCERPT;
        obsFinding.StartOffset = startOffset;
        obsFinding.EndOffset = endOffset;
        await scope.Save(obsFinding);

        const obsComment = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, user);
        obsComment.ApplicationID = applicationID;
        obsComment.StandardID = std2.ID;
        obsComment.AuthorType = 'Agent';
        obsComment.AgentName = 'Standards Reviewer';
        obsComment.ObservationType = 'Comment';
        obsComment.Severity = 'Low';
        obsComment.Confidence = 0.94;
        obsComment.Body = REVIEW_COMMENT_BODY;
        obsComment.Reasoning = 'The response confirms yearly review by the governing board.';
        obsComment.Lane = 'Internal';
        obsComment.Status = 'Open';
        obsComment.Verdict = 'Met';
        await scope.Save(obsComment);

        const obsSuperseded = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, user);
        obsSuperseded.ApplicationID = applicationID;
        obsSuperseded.StandardID = std1.ID;
        obsSuperseded.AuthorType = 'Agent';
        obsSuperseded.AgentName = 'Standards Reviewer';
        obsSuperseded.ObservationType = 'Finding';
        obsSuperseded.Severity = 'Medium';
        obsSuperseded.Confidence = 0.72;
        obsSuperseded.Body = REVIEW_SUPERSEDED_BODY;
        obsSuperseded.Lane = 'Internal';
        obsSuperseded.Status = 'Open';
        obsSuperseded.Verdict = 'Deficient';
        obsSuperseded.IsSuperseded = true;
        await scope.Save(obsSuperseded);

        const obsEval = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, user);
        obsEval.ApplicationID = applicationID;
        obsEval.StandardID = std1.ID;
        obsEval.AuthorType = 'Agent';
        obsEval.AgentName = 'Standards Reviewer';
        obsEval.ObservationType = 'Finding';
        obsEval.Severity = 'Medium';
        obsEval.Confidence = 0.81;
        obsEval.Body = REVIEW_EVAL_BODY;
        obsEval.Lane = 'Internal';
        obsEval.Status = 'Open';
        obsEval.Verdict = 'Deficient';
        obsEval.EvaluationRunID = evalRun.ID;
        await scope.Save(obsEval);

        const obsAuto = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, user);
        obsAuto.ApplicationID = applicationID;
        obsAuto.StandardID = std2.ID;
        obsAuto.AuthorType = 'Agent';
        obsAuto.AgentName = 'Standards Reviewer';
        obsAuto.ObservationType = 'Comment';
        obsAuto.Severity = 'Low';
        obsAuto.Confidence = 0.98;
        obsAuto.Body = REVIEW_AUTOMATED_BODY;
        obsAuto.Reasoning = 'Standard criteria satisfied automatically.';
        obsAuto.Lane = 'Internal';
        obsAuto.Status = 'Open';
        obsAuto.Verdict = 'Met';
        obsAuto.IsAutomatedResult = true;
        await scope.Save(obsAuto);

        return { FindingID: obsFinding.ID, CommentID: obsComment.ID, AutomatedResultID: obsAuto.ID };
    });
}

/** The letter-relevant facts of the world's issuance decision (fixed, so a rebuilt world prints the same letter). */
const ISSUANCE_EFFECTIVE_DATE = '2026-12-01';
const ISSUANCE_RECOMMENDATION = 'Review the written safety policy with all staff each year.';

/** What a call of a world operation answered. */
interface WorldOperationResult {
    Success: boolean;
    ResultCode?: string;
    ErrorMessage?: string;
}

function requireOperation<T extends WorldOperationResult>(result: T, what: string): T {
    Assert(result.Success, `the review world could not ${what}: ${result.ResultCode ?? ''} ${result.ErrorMessage ?? ''}`);
    return result;
}

/**
 * `Sample Applicant One`'s application on `Sample Issuance Program`, carried to `Executive Sign-Off`
 * with a decision `With Executive` (review plan Task 14): what signatory-a signs in the browser and
 * applicant-a then downloads. The application is written as the other world applications are
 * ({@link ensureApplicationAt}); its committee window is written already closed by the system user
 * (the one direct write: a window cannot pass in a load); everything after is the staff member's own
 * operations — `SaveDecision`, `SaveRecommendations`, `ComposeLetter`, `SendToExecutive`. Idempotent:
 * a decision `With Executive` or `Signed` (a later run, after the walk) is left alone, with everything
 * its signature issued; a decision a signatory returned to Draft is sent again.
 */
async function ensureIssuanceApplication(
    ctx: IntegrationCheckContext,
    subjectID: string,
    program: ProgramTree,
    applicant: UserInfo,
    staff: UserInfo,
): Promise<{ ApplicationID: string; DecisionID: string }> {
    const filter = `SubjectID = '${Quote(subjectID)}' AND ProgramVersionID = '${Quote(program.Version.ID)}' AND IsHistorical = 0`;
    const found = await FindRows<{ ID: string }>(ctx, CredentialingEntity.Application, filter, ['ID']);
    const applicationID = found[0]?.ID ?? (await ensureApplicationAt(ctx, subjectID, program, 'Committee', applicant));
    const decisions = await FindRows<{ ID: string; Status: string }>(ctx, CredentialingEntity.Decision, `ApplicationID = '${Quote(applicationID)}'`, ['ID', 'Status']);
    if (decisions[0] != null && decisions[0].Status !== 'Draft') {
        return { ApplicationID: applicationID, DecisionID: decisions[0].ID };
    }
    await closeCommitteeWindow(ctx, applicationID);
    const opts = { provider: ctx.Provider, user: staff };
    const drafted = requireOperation(
        await new SaveDecisionOperation().Execute({ ApplicationID: applicationID, Outcome: 'Approved', Conditions: null, EffectiveDate: ISSUANCE_EFFECTIVE_DATE, LetterText: null }, opts),
        'draft the issuance decision',
    ).Output;
    Assert(drafted != null, 'the issuance decision was drafted');
    requireOperation(
        await new SaveRecommendationsOperation().Execute({ DecisionID: drafted.DecisionID, Items: [{ Body: ISSUANCE_RECOMMENDATION, IsIncluded: true }] }, opts),
        'save the issuance recommendation',
    );
    const letter = requireOperation(await new ComposeLetterOperation().Execute({ DecisionID: drafted.DecisionID }, opts), 'compose the issuance letter').Output;
    Assert(letter != null, 'the issuance letter was composed');
    requireOperation(
        await new SaveDecisionOperation().Execute(
            { ApplicationID: applicationID, Outcome: 'Approved', Conditions: null, EffectiveDate: ISSUANCE_EFFECTIVE_DATE, LetterText: letter.LetterText },
            opts,
        ),
        'save the issuance letter',
    );
    requireOperation(await new SendToExecutiveOperation().Execute({ DecisionID: drafted.DecisionID }, opts), 'send the issuance decision to the executive');
    return { ApplicationID: applicationID, DecisionID: drafted.DecisionID };
}

/** An application's committee window (the issuance application's, a gate application's), closed a minute ago unless it has already passed. */
async function closeCommitteeWindow(ctx: IntegrationCheckContext, applicationID: string): Promise<void> {
    const writer = requireWriter('a committee window');
    const user = writer.WriterUser();
    await writer.Run(ctx.Provider, async (scope) => {
        const application = await ctx.Provider.GetEntityObject<ApplicationEntity>(CredentialingEntity.Application, user);
        Assert(await application.InnerLoad(CompositeKey.FromID(applicationID)), `loading application ${applicationID}`);
        const closesAt = application.CommitteeWindowClosesAt;
        if (closesAt == null || closesAt.getTime() > Date.now()) {
            application.CommitteeWindowClosesAt = new Date(Date.now() - 60_000);
            await scope.Save(application);
        }
    });
}

/**
 * Closes the committee window of every application of the gate program (`Sample Gate Program`) that is
 * at `Committee` with its window still open: the passive window cannot pass on the day it opens (at
 * least one day, `VersionSettingsRules`), so this is the world's step in the isolation probe's
 * lifecycle (review plan Task 21, P23), written as the issuance window is ({@link closeCommitteeWindow}):
 * the one direct write, through the operation-only writer, Record Changes on. Everything before and
 * after it is the product's own operations, called by the probe as its scratch people.
 */
async function closeGateWindows(ctx: IntegrationCheckContext, program: ProgramTree): Promise<number> {
    const due = await FindRows<{ ID: string }>(
        ctx,
        CredentialingEntity.Application,
        `ProgramVersionID = '${Quote(program.Version.ID)}' AND Status = 'Committee' AND IsHistorical = 0 AND (CommitteeWindowClosesAt IS NULL OR CommitteeWindowClosesAt > GETUTCDATE())`,
        ['ID'],
    );
    for (const row of due) {
        await closeCommitteeWindow(ctx, row.ID);
    }
    return due.length;
}

/**
 * The review world (plan Task 3): two reviewers, a reviewer who is also a contact of `Sample
 * Applicant One`, two active members of CommitteeA and one of CommitteeB (BizApps Committees rows
 * written as the context user, as B1's world writes CommitteeA), signatory-a of OrgA, and on `Sample
 * Review Program` an `In Review` application of `Sample Applicant One` (reviewer-a assigned to its
 * first section; reviewer-conflicted given an assignment directly, as no operation could) and a
 * `Committee` application of `Sample Applicant Two`, and on `Sample Issuance Program` an application of
 * `Sample Applicant One` awaiting signatory-a's signature (review plan Task 14). Every credentialing row
 * goes through the operation-only writer or the operations; a reload creates nothing.
 */
export async function EnsureReviewWorld(
    ctx: IntegrationCheckContext,
    helpers: ReviewWorldHelpers,
    users: WorldUsers,
    data: WorldData,
    applicants: WorldApplicants,
): Promise<WorldReview> {
    const ensure = async (email: string, lastName: string, role: string, firstName: string): Promise<UserInfo> => {
        const user = await helpers.EnsureUser(ctx, email, lastName, [role], firstName);
        await helpers.EnsureCredentialingApplication(ctx, user);
        return user;
    };
    const reviewerA = await ensure(REVIEWER_A_EMAIL, 'A', REVIEWER_ROLE, 'Reviewer');
    const reviewerB = await ensure(REVIEWER_B_EMAIL, 'B', REVIEWER_ROLE, 'Reviewer');
    const reviewerConflicted = await ensure(REVIEWER_CONFLICTED_EMAIL, 'Conflicted', REVIEWER_ROLE, 'Reviewer');
    const committeeA = await ensure(COMMITTEE_A_EMAIL, 'A', COMMITTEE_ROLE, 'Committee');
    const committeeB = await ensure(COMMITTEE_B_EMAIL, 'B', COMMITTEE_ROLE, 'Committee');
    const committeeOrgB = await ensure(COMMITTEE_ORG_B_EMAIL, 'Org B', COMMITTEE_ROLE, 'Committee');
    const signatoryA = await ensure(SIGNATORY_A_EMAIL, 'A', COMMITTEE_ROLE, 'Signatory');

    await ensureMembership(ctx, committeeA, data.CommitteeA);
    await ensureMembership(ctx, committeeB, data.CommitteeA);
    await ensureMembership(ctx, committeeOrgB, data.CommitteeB);
    const signatoryID = await ensureSignatory(ctx, data.OrgA.ID, signatoryA);
    await ensureOrganizationReviewer(ctx, data.OrgA.ID, reviewerA, users.StaffA);
    await ensureOrganizationReviewer(ctx, data.OrgA.ID, reviewerB, users.StaffA);
    await ensureOrganizationReviewer(ctx, data.OrgA.ID, reviewerConflicted, users.StaffA);

    const { SubjectOne, SubjectTwo } = applicants;
    await ensureContact(ctx, SubjectOne.ID, reviewerConflicted, users.StaffA);
    const program = data.ReviewProgram;
    if (!program.Version.AgentObservationsVisibleToReviewers) {
        program.Version.AgentObservationsVisibleToReviewers = true;
        await RequireSave(program.Version, 'enabling AgentObservationsVisibleToReviewers on Sample Review Program');
    }
    const inReview = await ensureApplicationAt(ctx, SubjectOne.ID, program, 'In Review', SubjectOne.Contacts[0]);
    const atCommittee = await ensureApplicationAt(ctx, SubjectTwo.ID, program, 'Committee', SubjectTwo.Contacts[0]);
    const firstSection = [program.Sections[0].Section.ID];
    const secondSection = [program.Sections[1].Section.ID];
    const reviewerAAssignment = await ensureAssignment(ctx, inReview, reviewerA, 1, firstSection, users.StaffA);
    const conflictedAssignment = await ensureAssignment(ctx, inReview, reviewerConflicted, 2, secondSection, users.StaffA);
    const frozenDocID = await ensureReviewFrozenDocument(ctx, SubjectOne.ID, inReview, program, SubjectOne.Contacts[0]);
    const obs = await ensureReviewObservations(ctx, inReview, program, frozenDocID, users.StaffA);
    const issuance = await ensureIssuanceApplication(ctx, SubjectOne.ID, data.IssuanceProgram, SubjectOne.Contacts[0], users.StaffA);
    await closeGateWindows(ctx, data.GateProgram);
    return {
        ReviewerA: reviewerA,
        ReviewerB: reviewerB,
        ReviewerConflicted: reviewerConflicted,
        CommitteeMemberA: committeeA,
        CommitteeMemberB: committeeB,
        CommitteeMemberOrgB: committeeOrgB,
        SignatoryA: signatoryA,
        SignatoryAID: signatoryID,
        InReviewApplicationID: inReview,
        CommitteeApplicationID: atCommittee,
        ReviewerAAssignmentID: reviewerAAssignment,
        ReviewerASectionIDs: firstSection,
        ConflictedAssignmentID: conflictedAssignment,
        ReviewFrozenDocumentID: frozenDocID,
        ReviewFindingID: obs.FindingID,
        ReviewCommentID: obs.CommentID,
        ReviewAutomatedResultID: obs.AutomatedResultID,
        IssuanceApplicationID: issuance.ApplicationID,
        IssuanceDecisionID: issuance.DecisionID,
    };
}
