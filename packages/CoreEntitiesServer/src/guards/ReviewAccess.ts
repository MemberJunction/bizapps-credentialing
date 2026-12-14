import { LogError, RunView, type IMetadataProvider, type RunViewParams, type RunViewResult, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    AssignmentRules,
    CONFLICT_RELATIONSHIP_TYPES,
    ConflictRules,
    CREDENTIALING_APPLICANT_ROLE,
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_REVIEWER_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    NOT_FOUND_REASON,
    type ApplicationStatus,
    type ConflictRelationship,
    type ReviewAudience,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingReviewAssignmentEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { OperationSupport } from '../operations/OperationSupport.js';
import { PersonUserLink } from './PersonUserLink.js';
import { SystemUser } from './SystemUser.js';

type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;
type SubjectEntity = mjBizAppsCredentialingSubjectEntity;
type ProgramVersionEntity = mjBizAppsCredentialingProgramVersionEntity;
type ProgramEntity = mjBizAppsCredentialingProgramEntity;
type ReviewAssignmentEntity = mjBizAppsCredentialingReviewAssignmentEntity;

/** BizApps Committees' membership entity (person, role, term, status, dates). */
const MEMBERSHIPS_ENTITY = 'Committees: Memberships';
/** BizApps Committees' term entity (committee, status, dates). */
const TERMS_ENTITY = 'Committees: Terms';
/** BizApps Common's organization entity (subject party target and parent/child hierarchy). */
const COMMON_ORGANIZATIONS_ENTITY = 'MJ_BizApps_Common: Organizations';
/** BizApps Common's relationship entity (Employee, Board Member, Consultant links). */
const COMMON_RELATIONSHIPS_ENTITY = 'MJ_BizApps_Common: Relationships';

/**
 * The application statuses from which the committee and the signatory have standing: the committee
 * stages and the decided and closed states that follow them (ApplicationLifecycleRules: `Decided` is
 * reached only from `Committee` or `Executive Sign-Off`, `Closed` only from `Decided`).
 */
const COMMITTEE_STAGE_OR_LATER: ReadonlySet<ApplicationStatus> = new Set<ApplicationStatus>(['Committee', 'Executive Sign-Off', 'Decided', 'Closed']);

/**
 * One way a user stands toward an application. A user can hold several; each operation names the
 * audiences it serves ({@link ReviewAccess.Require}).
 */
export type Standing =
    | { Audience: 'Staff' }
    | { Audience: 'Applicant' }
    | { Audience: 'Reviewer'; Assignment: ReviewAssignmentEntity; SectionIDs: string[]; ReviewerNumber: number }
    | { Audience: 'Committee' }
    | { Audience: 'Signatory'; Title: string };

/** An application with its subject, version and program, and every standing the caller holds on it. */
export interface ReviewApplicationAccess {
    Application: ApplicationEntity;
    Subject: SubjectEntity;
    Version: ProgramVersionEntity;
    Program: ProgramEntity;
    /** Never empty: an application the caller has no standing on is refused as not found. */
    Standings: Standing[];
}

/** An ID-only row. */
interface IDRow {
    ID: string;
}

/** A section of a reviewer's assignment. */
interface SectionRow {
    SectionID: string;
}

/** A signatory's printed title. */
interface SignatoryRow {
    Title: string;
}

/** A subject contact's user. */
interface ContactUserRow {
    UserID: string;
}

/** Minimal subject party linkage needed to resolve Common organization conflicts. */
interface SubjectPartyRow {
    ID: string;
    SubjectType: 'Organization' | 'Person';
    PartyEntityID: string | null;
    PartyRecordID: string | null;
}

/** A Common organization row with its parent link. */
interface CommonOrgRow {
    ID: string;
    ParentID: string | null;
}

/** A Common relationship row evaluated by `ConflictRules`. */
interface CommonRelationshipRow {
    FromPersonID: string | null;
    ToOrganizationID: string | null;
    RelationshipType: string;
    Status: string;
}

/** Every row shape the reads of this class return. */
type ReviewAccessRow =
    | ApplicationEntity
    | SubjectEntity
    | ProgramVersionEntity
    | ProgramEntity
    | ReviewAssignmentEntity
    | IDRow
    | SectionRow
    | SignatoryRow
    | ContactUserRow
    | SubjectPartyRow
    | CommonOrgRow
    | CommonRelationshipRow;

/**
 * How every review operation decides who may act on an application (FRD §2.2, BR-13, plan Decision 1).
 *
 * External roles (`Credentialing Reviewer`, `Credentialing Committee`, `Credentialing Applicant` on
 * review data) hold no permission on any review entity, so the caller's own row filter cannot decide
 * for them. Instead the application is read **as the system user**, by its ID only, and the caller's
 * standing is derived from rows that name the caller — the signed-in `UserInfo`, never an ID from the
 * request:
 *
 * - **Staff** — holds `Credentialing Staff` and is a member of the subject's accrediting organization;
 * - **Applicant** — holds `Credentialing Applicant` and is a contact of the subject;
 * - **Reviewer** — holds `Credentialing Reviewer`, has a non-withdrawn assignment on the application,
 *   is not a contact of the subject, and `AssignmentRules.CanOpen` admits it;
 * - **Committee** — holds `Credentialing Committee`, is an active member of the version's deciding
 *   committee in BizApps Committees ({@link IsCommitteeMember}), the application is at `Committee`,
 *   `Executive Sign-Off` or later, and the caller is not a contact of the subject;
 * - **Signatory** — is an active `OrganizationSignatory` of the subject's organization, the application
 *   is at `Committee`, `Executive Sign-Off` or later, and the caller is not a contact of the subject.
 *
 * Imported historical applications (`IsHistorical`) give no reviewer, committee or signatory standing:
 * they never appear on a live surface (BR-16).
 *
 * No standing, a malformed ID and an ID that does not exist all refuse with the same
 * `RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON)`, thrown from the same line. The rows read
 * as the system user go to server code only; each operation returns exactly the fields its audience
 * may see. Every read runs on `provider`, so inside an operation's transaction it sees the operation's
 * own writes. Listed with the other system-user reads in `docs/isolation-read-paths.md`.
 */
export class ReviewAccess {
    /**
     * The application `applicationID` with its subject, version and program, read as the system user,
     * and the standings `user` holds on it; refuses as not found when it holds none.
     */
    public static async Application(applicationID: string, provider: IMetadataProvider, user: UserInfo): Promise<ReviewApplicationAccess> {
        if (applicationID == null || !IsValidUUID(applicationID) || user == null || !IsValidUUID(user.ID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const system = SystemUser.Get('Deciding the standing of a user on an application');
        const app = `'${applicationID}'`;
        const me = `'${user.ID}'`;
        const applications = ReviewAccess.view(CredentialingEntity.Application, provider);
        const subjects = ReviewAccess.view(CredentialingEntity.Subject, provider);
        const versions = ReviewAccess.view(CredentialingEntity.ProgramVersion, provider);
        const assignments = ReviewAccess.view(CredentialingEntity.ReviewAssignment, provider);
        const subjectOfApp = `(SELECT a.SubjectID FROM ${applications} a WHERE a.ID = ${app})`;
        const organizationOfApp = `(SELECT s.AccreditingOrganizationID FROM ${subjects} s INNER JOIN ${applications} a ON a.SubjectID = s.ID WHERE a.ID = ${app})`;
        const params: RunViewParams[] = [
            ReviewAccess.entities(CredentialingEntity.Application, `ID = ${app}`),
            ReviewAccess.entities(CredentialingEntity.Subject, `ID IN ${subjectOfApp}`),
            ReviewAccess.entities(CredentialingEntity.ProgramVersion, `ID IN (SELECT a.ProgramVersionID FROM ${applications} a WHERE a.ID = ${app})`),
            ReviewAccess.entities(
                CredentialingEntity.Program,
                `ID IN (SELECT v.ProgramID FROM ${versions} v INNER JOIN ${applications} a ON a.ProgramVersionID = v.ID WHERE a.ID = ${app})`,
            ),
            ReviewAccess.simple(CredentialingEntity.SubjectContact, `UserID = ${me} AND SubjectID IN ${subjectOfApp}`, ['ID']),
            ReviewAccess.simple(CredentialingEntity.OrganizationMembership, `UserID = ${me} AND AccreditingOrganizationID IN ${organizationOfApp}`, ['ID']),
            ReviewAccess.entities(CredentialingEntity.ReviewAssignment, `ApplicationID = ${app} AND ReviewerUserID = ${me} AND Status <> 'Withdrawn'`),
            ReviewAccess.simple(
                CredentialingEntity.ReviewAssignmentSection,
                `ReviewAssignmentID IN (SELECT ra.ID FROM ${assignments} ra WHERE ra.ApplicationID = ${app} AND ra.ReviewerUserID = ${me} AND ra.Status <> 'Withdrawn')`,
                ['SectionID'],
                true,
            ),
            ReviewAccess.simple(CredentialingEntity.OrganizationSignatory, `UserID = ${me} AND IsActive = 1 AND AccreditingOrganizationID IN ${organizationOfApp}`, ['Title']),
        ];
        const results = await RunView.FromMetadataProvider(provider).RunViews<ReviewAccessRow>(params, system);
        const [application] = ReviewAccess.rowsOf<ApplicationEntity>(results[0], params[0]);
        const [subject] = ReviewAccess.rowsOf<SubjectEntity>(results[1], params[1]);
        const [version] = ReviewAccess.rowsOf<ProgramVersionEntity>(results[2], params[2]);
        const [program] = ReviewAccess.rowsOf<ProgramEntity>(results[3], params[3]);
        if (application == null || subject == null || version == null || program == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const isContact = ReviewAccess.rowsOf<IDRow>(results[4], params[4]).length > 0;
        const isMember = ReviewAccess.rowsOf<IDRow>(results[5], params[5]).length > 0;
        const [assignment] = ReviewAccess.rowsOf<ReviewAssignmentEntity>(results[6], params[6]);
        const sections = ReviewAccess.rowsOf<SectionRow>(results[7], params[7]);
        const [signatory] = ReviewAccess.rowsOf<SignatoryRow>(results[8], params[8]);

        const live = !application.IsHistorical;
        const holdsReviewer = OperationSupport.HoldsRole(user, CREDENTIALING_REVIEWER_ROLE);
        const holdsCommittee = OperationSupport.HoldsRole(user, CREDENTIALING_COMMITTEE_ROLE);
        const needsRelationshipConflictCheck =
            !isContact &&
            live &&
            ((assignment != null && holdsReviewer) ||
                (COMMITTEE_STAGE_OR_LATER.has(application.Status) && (holdsCommittee || signatory != null)));
        const relationshipConflicted = needsRelationshipConflictCheck
            ? (await ReviewAccess.relationshipConflictedUserIDs(subject, provider, system)).has(user.ID.toLowerCase())
            : false;
        const isConflicted = isContact || relationshipConflicted;
        const atCommittee = live && !isConflicted && COMMITTEE_STAGE_OR_LATER.has(application.Status);
        const standings: Standing[] = [];
        if (isMember && OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE)) {
            standings.push({ Audience: 'Staff' });
        }
        if (isContact && OperationSupport.HoldsRole(user, CREDENTIALING_APPLICANT_ROLE)) {
            standings.push({ Audience: 'Applicant' });
        }
        if (
            live &&
            assignment != null &&
            holdsReviewer &&
            AssignmentRules.CanOpen({ Status: assignment.Status, ReviewerIsContactOfSubject: isConflicted, ApplicationStatus: application.Status }).Allowed
        ) {
            standings.push({ Audience: 'Reviewer', Assignment: assignment, SectionIDs: sections.map((s) => s.SectionID), ReviewerNumber: assignment.ReviewerNumber });
        }
        if (atCommittee && holdsCommittee && (await ReviewAccess.IsCommitteeMember(user, version.CommitteeID, provider))) {
            standings.push({ Audience: 'Committee' });
        }
        if (atCommittee && signatory != null) {
            standings.push({ Audience: 'Signatory', Title: signatory.Title });
        }
        if (standings.length === 0) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return { Application: application, Subject: subject, Version: version, Program: program, Standings: standings };
    }

    /** The first of `access`'s standings whose audience is one of `audiences`; refuses as not found when there is none. */
    public static Require(access: ReviewApplicationAccess, ...audiences: ReviewAudience[]): Standing {
        const standing = access.Standings.find((s) => audiences.includes(s.Audience));
        if (standing == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return standing;
    }

    /**
     * Whether `user` is an active member of the BizApps Committees committee `committeeID`, read as
     * the system user: resolves the user's Common person via {@link PersonUserLink.PersonIDForUser}
     * (`User.LinkedEntityID`/`LinkedEntityRecordID` first, then `Person.LinkedUserID`), and checks
     * for a membership whose `Status` is `Active` and whose `EndDate` has not passed, in a term of
     * that committee whose `Status` is `Active` (any role). False for a null committee.
     */
    public static async IsCommitteeMember(user: UserInfo, committeeID: string | null, provider: IMetadataProvider): Promise<boolean> {
        if (committeeID == null || !IsValidUUID(committeeID) || user == null || !IsValidUUID(user.ID)) {
            return false;
        }
        const system = SystemUser.Get('Reading whether a user sits on a committee');
        const personID = await PersonUserLink.PersonIDForUser(user.ID, provider, system);
        if (personID == null) {
            return false;
        }
        const terms = ReviewAccess.view(TERMS_ENTITY, provider);
        const params = ReviewAccess.simple(
            MEMBERSHIPS_ENTITY,
            `Status = 'Active' AND (EndDate IS NULL OR EndDate >= CAST(GETUTCDATE() AS DATE)) ` +
                `AND PersonID = '${personID}' ` +
                `AND TermID IN (SELECT t.ID FROM ${terms} t WHERE t.ParentID = '${committeeID}' AND t.Status = 'Active')`,
            ['ID'],
        );
        const result = await RunView.FromMetadataProvider(provider).RunView<ReviewAccessRow>(params, system);
        return ReviewAccess.rowsOf<IDRow>(result, params).length > 0;
    }

    /** The title `user` signs with for `accreditingOrganizationID` while an active signatory of it, read as the system user; null otherwise. */
    public static async ActiveSignatory(user: UserInfo, accreditingOrganizationID: string, provider: IMetadataProvider): Promise<{ Title: string } | null> {
        if (user == null || !IsValidUUID(user.ID) || !IsValidUUID(accreditingOrganizationID)) {
            return null;
        }
        const system = SystemUser.Get('Reading whether a user signs for an organization');
        const params = ReviewAccess.simple(
            CredentialingEntity.OrganizationSignatory,
            `UserID = '${user.ID}' AND AccreditingOrganizationID = '${accreditingOrganizationID}' AND IsActive = 1`,
            ['Title'],
        );
        const result = await RunView.FromMetadataProvider(provider).RunView<ReviewAccessRow>(params, system);
        const [row] = ReviewAccess.rowsOf<SignatoryRow>(result, params);
        return row == null ? null : { Title: row.Title };
    }

    /**
     * Whether a frozen document of the application is within a reviewer's scope (review plan Task 21,
     * probe P24): cited by the confirmed answer of a standard in one of the reviewer's sections, or the
     * evidence of a current, non-evaluation observation on such a standard (an AI one only where the
     * version shows AI observations to reviewers) — exactly the documents the reviewer's workspace links
     * to. A reviewer reaches no other document of the application; a caller holding any wider standing
     * (Staff, Committee, Signatory) is not asked. Read as the system user, keyed by the one application,
     * subject, version and document; returns only a boolean.
     */
    public static async ReviewerReachesDocument(
        access: ReviewApplicationAccess,
        standing: Extract<Standing, { Audience: 'Reviewer' }>,
        documentID: string,
        provider: IMetadataProvider,
    ): Promise<boolean> {
        if (!IsValidUUID(documentID) || standing.SectionIDs.length === 0 || standing.SectionIDs.some((id) => !IsValidUUID(id))) {
            return false;
        }
        const system = SystemUser.Get('Reading whether a document is in a reviewer\'s scope');
        const v = '[__mj_BizAppsCredentialing]';
        const sections = standing.SectionIDs.map((id) => `'${id}'`).join(', ');
        const inScope = `SELECT ID FROM ${v}.[vwStandards] WHERE ProgramVersionID = '${access.Version.ID}' AND SectionID IN (${sections})`;
        const agentFilter = access.Version.AgentObservationsVisibleToReviewers ? '' : ` AND AuthorType <> 'Agent'`;
        const citationParams = ReviewAccess.simple(
            CredentialingEntity.ResponseCitation,
            `SubjectID = '${access.Subject.ID}' AND EvidenceDocumentID = '${documentID}' AND StandardResponseID IN (SELECT ID FROM ${v}.[vwStandardResponses] WHERE ApplicationID = '${access.Application.ID}' AND StandardID IN (${inScope}))`,
            ['ID'],
        );
        const observationParams = ReviewAccess.simple(
            CredentialingEntity.ReviewObservation,
            `ApplicationID = '${access.Application.ID}' AND EvidenceDocumentID = '${documentID}' AND IsSuperseded = 0 AND EvaluationRunID IS NULL AND StandardID IN (${inScope})${agentFilter}`,
            ['ID'],
        );
        const [citations, observations] = await RunView.FromMetadataProvider(provider).RunViews<ReviewAccessRow>([citationParams, observationParams], system);
        return ReviewAccess.rowsOf<IDRow>(citations, citationParams).length > 0 || ReviewAccess.rowsOf<IDRow>(observations, observationParams).length > 0;
    }

    /**
     * The user IDs (lower-cased) of every contact of `subjectID`, plus (for an Organization subject
     * linked to a Common Organization) any user whose Common Person holds an `Active` `Employee`,
     * `Board Member`, or `Consultant` relationship to the subject's organization, its parent, or its
     * children, read as the system user: the people who may not review, sit on the committee for, or
     * sign for that subject's applications.
     */
    public static async ConflictedUserIDs(subjectID: string, provider: IMetadataProvider): Promise<Set<string>> {
        if (!IsValidUUID(subjectID)) {
            return new Set<string>();
        }
        const system = SystemUser.Get('Reading the conflicts of a subject');
        const contactParams = ReviewAccess.simple(CredentialingEntity.SubjectContact, `SubjectID = '${subjectID}'`, ['UserID'], true);
        const subjectParams = ReviewAccess.simple(
            CredentialingEntity.Subject,
            `ID = '${subjectID}'`,
            ['ID', 'SubjectType', 'PartyEntityID', 'PartyRecordID'],
        );
        const [contactResult, subjectResult] = await RunView.FromMetadataProvider(provider).RunViews<ReviewAccessRow>(
            [contactParams, subjectParams],
            system,
        );
        const conflicted = new Set(ReviewAccess.rowsOf<ContactUserRow>(contactResult, contactParams).map((r) => r.UserID.toLowerCase()));
        const [subject] = ReviewAccess.rowsOf<SubjectPartyRow>(subjectResult, subjectParams);
        if (subject != null) {
            for (const userID of await ReviewAccess.relationshipConflictedUserIDs(subject, provider, system)) {
                conflicted.add(userID);
            }
        }
        return conflicted;
    }

    /**
     * The subjects among `subjectIDs` (lower-cased) that `user` has a relationship conflict with: an
     * Organization subject whose Common organization, its parent or one of its children `user`'s
     * Common Person is an `Active` `Employee`, `Board Member` or `Consultant` of. It is the rule
     * {@link Application} applies to one application, for a list an operation is about to return, so
     * a conflicted reviewer, committee member or signatory does not see the row either. Contacts of a
     * subject are not included: a list excludes those in its own filter.
     */
    public static async RelationshipConflictedSubjectIDs(user: UserInfo, subjectIDs: readonly string[], provider: IMetadataProvider): Promise<Set<string>> {
        const conflicted = new Set<string>();
        const ids = [...new Set(subjectIDs.filter((id) => IsValidUUID(id)).map((id) => id.toLowerCase()))];
        if (ids.length === 0 || user == null || !IsValidUUID(user.ID)) {
            return conflicted;
        }
        const system = SystemUser.Get('Reading the conflicts of listed subjects');
        const subjectParams = ReviewAccess.simple(
            CredentialingEntity.Subject,
            `ID IN (${ids.map((id) => `'${id}'`).join(', ')})`,
            ['ID', 'SubjectType', 'PartyEntityID', 'PartyRecordID'],
            true,
        );
        const subjectResult = await RunView.FromMetadataProvider(provider).RunView<ReviewAccessRow>(subjectParams, system);
        const parties = new Map<string, string>();
        for (const subject of ReviewAccess.rowsOf<SubjectPartyRow>(subjectResult, subjectParams)) {
            const party = ReviewAccess.commonOrganizationOf(subject, provider);
            if (party != null) {
                parties.set(subject.ID.toLowerCase(), party);
            }
        }
        if (parties.size === 0) {
            return conflicted;
        }
        const families = await ReviewAccess.organizationFamilies([...new Set(parties.values())], provider, system);
        const relationships = await ReviewAccess.conflictRelationships([...new Set([...families.values()].flat())], provider, system);
        const personsBySubject = new Map<string, Set<string>>();
        for (const [subjectID, party] of parties) {
            personsBySubject.set(subjectID, ConflictRules.ConflictedPersonIDs(party, families.get(party) ?? [party], relationships));
        }
        const people = [...new Set([...personsBySubject.values()].flatMap((persons) => [...persons]))];
        if (people.length === 0) {
            return conflicted;
        }
        const usersByPerson = await PersonUserLink.UserIDsForPeople(people, provider, system);
        const myPeople = new Set([...usersByPerson].filter(([, userID]) => UUIDsEqual(userID, user.ID)).map(([personID]) => personID.toLowerCase()));
        for (const [subjectID, persons] of personsBySubject) {
            if ([...persons].some((personID) => myPeople.has(personID.toLowerCase()))) {
                conflicted.add(subjectID);
            }
        }
        return conflicted;
    }

    /**
     * Users linked to Common People who hold an active `Employee`, `Board Member`, or `Consultant`
     * relationship to an Organization subject's Common organization, its parent, or its children.
     */
    private static async relationshipConflictedUserIDs(
        subject: { SubjectType: string; PartyEntityID: string | null; PartyRecordID: string | null },
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Set<string>> {
        const party = ReviewAccess.commonOrganizationOf(subject, provider);
        if (party == null) {
            return new Set<string>();
        }
        const organizationFamily = (await ReviewAccess.organizationFamilies([party], provider, system)).get(party) ?? [party];
        const relationships = await ReviewAccess.conflictRelationships(organizationFamily, provider, system);
        const personIDs = ConflictRules.ConflictedPersonIDs(party, organizationFamily, relationships);
        if (personIDs.size === 0) {
            return new Set<string>();
        }
        const usersByPerson = await PersonUserLink.UserIDsForPeople([...personIDs], provider, system);
        const userIDs = new Set<string>();
        for (const userID of usersByPerson.values()) {
            if (IsValidUUID(userID)) {
                userIDs.add(userID.toLowerCase());
            }
        }
        return userIDs;
    }

    /** The Common organization (lower-cased ID) an Organization subject is, or null for any other subject. */
    private static commonOrganizationOf(
        subject: { SubjectType: string; PartyEntityID: string | null; PartyRecordID: string | null },
        provider: IMetadataProvider,
    ): string | null {
        if (subject.SubjectType !== 'Organization' || subject.PartyEntityID == null || subject.PartyRecordID == null || !IsValidUUID(subject.PartyRecordID)) {
            return null;
        }
        const commonOrgEntity = provider.EntityByName(COMMON_ORGANIZATIONS_ENTITY);
        if (commonOrgEntity == null || provider.EntityByName(COMMON_RELATIONSHIPS_ENTITY) == null || !UUIDsEqual(subject.PartyEntityID, commonOrgEntity.ID)) {
            return null;
        }
        return subject.PartyRecordID.toLowerCase();
    }

    /** Each organization of `organizationIDs` (lower-cased) with its family: itself, its parent and its children. One read. */
    private static async organizationFamilies(organizationIDs: readonly string[], provider: IMetadataProvider, system: UserInfo): Promise<Map<string, string[]>> {
        const quoted = organizationIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
        const orgParams = ReviewAccess.simple(COMMON_ORGANIZATIONS_ENTITY, `ID IN (${quoted}) OR ParentID IN (${quoted})`, ['ID', 'ParentID'], true);
        const orgResult = await RunView.FromMetadataProvider(provider).RunView<ReviewAccessRow>(orgParams, system);
        const families = new Map<string, Set<string>>(organizationIDs.map((id) => [id, new Set<string>([id])]));
        for (const row of ReviewAccess.rowsOf<CommonOrgRow>(orgResult, orgParams)) {
            if (!IsValidUUID(row.ID)) {
                continue;
            }
            const id = row.ID.toLowerCase();
            const parentID = row.ParentID != null && IsValidUUID(row.ParentID) ? row.ParentID.toLowerCase() : null;
            if (parentID != null) {
                families.get(id)?.add(parentID);
                families.get(parentID)?.add(id);
            }
        }
        return new Map([...families].map(([id, family]) => [id, [...family]]));
    }

    /** The `Active` conflict-type relationships of people to any organization of `organizationIDs`. One read. */
    private static async conflictRelationships(organizationIDs: readonly string[], provider: IMetadataProvider, system: UserInfo): Promise<ConflictRelationship[]> {
        const familyFilter = organizationIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
        const conflictTypes = CONFLICT_RELATIONSHIP_TYPES.map((t) => `'${EscapeSQLString(t)}'`).join(', ');
        const relParams = ReviewAccess.simple(
            COMMON_RELATIONSHIPS_ENTITY,
            `ToOrganizationID IN (${familyFilter}) AND FromPersonID IS NOT NULL AND Status = 'Active' AND RelationshipType IN (${conflictTypes})`,
            ['FromPersonID', 'ToOrganizationID', 'RelationshipType', 'Status'],
            true,
        );
        const relResult = await RunView.FromMetadataProvider(provider).RunView<ReviewAccessRow>(relParams, system);
        return ReviewAccess.rowsOf<CommonRelationshipRow>(relResult, relParams).map((r) => ({
            FromPersonID: r.FromPersonID,
            ToOrganizationID: r.ToOrganizationID,
            TypeName: r.RelationshipType,
            Status: r.Status,
        }));
    }

    /** The rows a read returned; a read that failed is logged and refuses as not found (the caller learns nothing more). */
    private static rowsOf<T extends ReviewAccessRow>(result: RunViewResult<ReviewAccessRow>, params: RunViewParams): T[] {
        if (result == null || !result.Success) {
            LogError(`ReviewAccess: reading ${params.EntityName} as the system user failed: ${result?.ErrorMessage ?? 'no result'}`);
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return (result.Results ?? []) as T[];
    }

    /** Parameters reading whole rows of `entityName` as entity objects (at most one). */
    private static entities(entityName: string, filter: string): RunViewParams {
        return { EntityName: entityName, ExtraFilter: filter, ResultType: 'entity_object', MaxRows: 1, SkipTotalRowCount: true };
    }

    /** Parameters reading `fields` of `entityName` as simple rows; `all` lifts the row limit. */
    private static simple(entityName: string, filter: string, fields: string[], all: boolean = false): RunViewParams {
        return all
            ? { EntityName: entityName, ExtraFilter: filter, Fields: fields, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true }
            : { EntityName: entityName, ExtraFilter: filter, Fields: fields, ResultType: 'simple', MaxRows: 1, SkipTotalRowCount: true };
    }

    /**
     * The qualified base view of an entity, from the provider's metadata (so no schema is spelled out
     * here). An entity the provider does not know is a deployment fault: it throws, naming the entity.
     */
    private static view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`ReviewAccess needs the entity ${entityName}, and this server's metadata does not hold it.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
