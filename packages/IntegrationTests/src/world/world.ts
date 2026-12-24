import type { UserInfo } from '@memberjunction/core';
import type { WorldAccreditation } from './accreditation-world.js';
import type { WorldBindableQuery } from './bindable-query.js';
import type { ProgramTree } from './program-tree.js';
import type { WorldRenewals } from './renewal-world.js';
import type { WorldReplay } from './replay-world.js';

/** An accrediting organization of the world, with the BizApps Common organization it stands for. */
export interface WorldOrganization {
    ID: string;
    Name: string;
    /** The BizApps Common `Organization` row behind this accrediting organization. */
    OrganizationID: string;
}

/** A BizApps Committees committee of the world. */
export interface WorldCommittee {
    ID: string;
    Name: string;
}

/**
 * The users every credentialing check can act as. Each holds exactly the roles named here: no world
 * user holds `Developer` or `UI` beside a credentialing role, because a role with an unfiltered grant
 * exempts its holder from every other role's row filter on that entity
 * (`EntityInfo.UserExemptFromRowLevelSecurity`), which would hide an isolation defect.
 */
export interface WorldUsers {
    /** Staff member of OrgA (`staff.a@example.test`, `Credentialing Staff`). */
    StaffA: UserInfo;
    /** Staff member of OrgB (`staff.b@example.test`, `Credentialing Staff`). */
    StaffB: UserInfo;
    /** Holds `Credentialing Staff` and no organization membership (`staff.none@example.test`). */
    StaffNoMembership: UserInfo;
    /** The credentialing administrator who sets up organizations (`admin@example.test`, `Credentialing Admin`). */
    Admin: UserInfo;
    /** Holds only the platform `UI` role (`ui.only@example.test`). */
    UIOnly: UserInfo;
    /**
     * Holds only `Credentialing Applicant` (`applicant.a@example.test`); the contact of
     * `Sample Applicant One` (see {@link WorldApplicants}).
     */
    ApplicantA: UserInfo;
    /**
     * Holds only `Credentialing Applicant` (`applicant.two@example.test`); contact of both
     * `Sample Applicant One` and `Sample Applicant Two`.
     */
    ApplicantTwo: UserInfo;
}

/** A subject of the world with its contacts and its Draft application on its organization's Active version. */
export interface WorldSubject {
    ID: string;
    DisplayName: string;
    AccreditingOrganizationID: string;
    /** The subject's contacts, in the order they were added; the first is the primary contact. */
    Contacts: UserInfo[];
    /** The Draft application on the organization's sample Active version. */
    ApplicationID: string;
    /** The ID of every response of that application (one per standard of the version). */
    ResponseIDs: string[];
    /** Optional Draft application on `Sample Large Program` (150 standards) for Sample Applicant Two. */
    LargeApplicationID?: string;
}

/**
 * The applicant world. Written by `EnsureApplicantWorld` as the system user inside the server's
 * operation-only write path, so it holds only states an operation could create: each subject has a
 * party record, its contacts were invited by staff of its organization, and its Draft application is
 * on an Active version of its own organization with one Empty response per standard.
 */
export interface WorldApplicants {
    /** `Sample Applicant One` in OrgA; contacts ApplicantA (`applicant.a@example.test`) and `applicant.two@example.test`. */
    SubjectOne: WorldSubject;
    /** `Sample Applicant Two` in OrgA; contact `applicant.b@example.test`. */
    SubjectTwo: WorldSubject;
    /** `Sample Applicant Org B` in OrgB; contact `applicant.orgb@example.test`. */
    SubjectOrgB: WorldSubject;
    /**
     * `Sample Evidence Applicant` in OrgA; contact `applicant.evidence@example.test`; its Draft
     * application is on `Sample Evidence Program` 2026. Evidence checks upload and attest for it.
     */
    SubjectEvidence: WorldSubject;
    /**
     * `Sample Reading Applicant` in OrgA; contact `applicant.reading@example.test`; its Draft
     * application is on `Sample Reading Program` 2026. Reading checks and the reading persona use it.
     */
    SubjectReading: WorldSubject;
}

/**
 * The review world (plan Task 3, `review-world.ts`). Each user holds exactly one credentialing role
 * and nothing else.
 */
export interface WorldReview {
    /** `reviewer.a@example.test`, `Credentialing Reviewer`; assigned to the first section of {@link InReviewApplicationID}. */
    ReviewerA: UserInfo;
    /** `reviewer.b@example.test`, `Credentialing Reviewer`; no assignment. */
    ReviewerB: UserInfo;
    /**
     * `reviewer.conflicted@example.test`, `Credentialing Reviewer`, and a contact (no applicant role)
     * of `Sample Applicant One`; given an assignment on {@link InReviewApplicationID} directly by the
     * world, as no operation would.
     */
    ReviewerConflicted: UserInfo;
    /** `committee.a@example.test`, `Credentialing Committee`; an active member of CommitteeA. */
    CommitteeMemberA: UserInfo;
    /** `committee.b@example.test`, `Credentialing Committee`; an active member of CommitteeA. */
    CommitteeMemberB: UserInfo;
    /** `committee.orgb@example.test`, `Credentialing Committee`; an active member of CommitteeB only. */
    CommitteeMemberOrgB: UserInfo;
    /** `signatory.a@example.test`, `Credentialing Committee`; the active signatory of OrgA. */
    SignatoryA: UserInfo;
    /** signatory-a's `OrganizationSignatory` row. */
    SignatoryAID: string;
    /** `Sample Applicant One`'s application on `Sample Review Program` 2026, at `In Review`. */
    InReviewApplicationID: string;
    /** `Sample Applicant Two`'s application on `Sample Review Program` 2026, at `Committee`. */
    CommitteeApplicationID: string;
    /** reviewer-a's assignment on the In Review application. */
    ReviewerAAssignmentID: string;
    /** The sections of reviewer-a's assignment (the program's first section). */
    ReviewerASectionIDs: string[];
    /** reviewer-conflicted's assignment on the In Review application (the program's second section). */
    ConflictedAssignmentID: string;
    /** Frozen evidence document on the In Review application for review workspace checks. */
    ReviewFrozenDocumentID: string;
    /** Open AI Finding citing the frozen evidence document on Standard 1.1. */
    ReviewFindingID: string;
    /** Open AI Comment on Standard 1.2. */
    ReviewCommentID: string;
    /** Open AI automated result on Standard 1.2. */
    ReviewAutomatedResultID: string;
    /** `Sample Applicant One`'s application on `Sample Issuance Program` 2026, carried to `Executive Sign-Off` (later `Decided`, once signed). */
    IssuanceApplicationID: string;
    /** Its decision: `With Executive` until signatory-a signs it, then `Signed` (left alone from then on). */
    IssuanceDecisionID: string;
}

/** The organizations, committee and sample program the checks read. */
export interface WorldData {
    OrgA: WorldOrganization;
    OrgB: WorldOrganization;
    /** A committee owned by OrgA's Common organization. */
    CommitteeA: WorldCommittee;
    /** A committee owned by OrgB's Common organization (the deciding committee of OrgB's Active version). */
    CommitteeB: WorldCommittee;
    /**
     * `Sample Certified Practitioner` in OrgA, with its Draft version `2027`. Read-only to checks:
     * a check that changes a program makes its own with `MakeScratchProgram`.
     */
    SampleProgram: ProgramTree;
    /**
     * `Placeholder Organization Program (sample data)` in OrgA, with its Draft version `2027`.
     * Read-only to checks.
     */
    PlaceholderProgram: ProgramTree;
    /** `Sample Program B` in OrgB, StaffB's organization, with its Draft version `2027`. Read-only to checks. */
    ProgramB: ProgramTree;
    /**
     * `Sample Applicant Program` in OrgA with its **Active** version `2026` (deciding committee
     * CommitteeA): "the sample Active version" the applicant world and the invitation tasks use.
     * Read-only to checks.
     */
    ApplicantProgram: ProgramTree;
    /** `Sample Program B Applicants` in OrgB with its Active version `2026` (CommitteeB). Read-only to checks. */
    ApplicantProgramB: ProgramTree;
    /** `Sample Large Program` in OrgA with Active version `2026` (10 sections × 15 standards = 150). Read-only to checks. */
    LargeProgram: ProgramTree;
    /**
     * `Sample Evidence Program` in OrgA with Active version `2026`: one `Normal` and one
     * `Restricted Allowed` document requirement. Read-only to checks.
     */
    EvidenceProgram: ProgramTree;
    /**
     * `Sample Reading Program` in OrgA with Active version `2026`: standards `R.1` (Prefill) and `R.2`
     * (Locate) bound by a `Document Extraction` source to the requirement `Safety policy`, `R.3`
     * (Manual) unbound, and a requirement `Other record` no standard is bound to. Read-only to checks.
     */
    ReadingProgram: ProgramTree;
    /**
     * `Sample Review Program` in OrgA with Active version `2026` (deciding committee CommitteeA): two
     * sections of two standards each. The review world's applications are on it. Read-only to checks.
     */
    ReviewProgram: ProgramTree;
    /** `Sample Issuance Program` in OrgA, Active version `2026` (CommitteeA, executive approval on). Read-only to checks. */
    IssuanceProgram: ProgramTree;
    /** `Sample Gate Committee`, owned by OrgA's Common organization; the gate program's deciding committee. No world person sits on it. */
    GateCommittee: WorldCommittee;
    /**
     * `Sample Gate Program` in OrgA, Active version `2026` (Sample Gate Committee, executive approval on):
     * the isolation probe's lifecycle (review plan Task 21). No world subject applies to it; each world
     * load closes the committee window of its applications at `Committee`. Read-only to checks.
     */
    GateProgram: ProgramTree;
    /** Saved query in category `Credentialing Bindings` over Common people records (Task 9). */
    BindableQuery: WorldBindableQuery;
    /** `Sample Renewal Program` in OrgA, Active version `2026` (no executive approval, carry-forward on). Read-only to checks. */
    RenewalProgram: ProgramTree;
    /** `Sample Lapsed Program` in OrgA, Active version `2026` (as `Sample Renewal Program`). Read-only to checks. */
    LapsedProgram: ProgramTree;
    /** `Sample Replay Program` in OrgA, Active version `2026`: three standards, the replay world's history (review plan Task 17). Read-only to checks. */
    ReplayProgram: ProgramTree;
    /** `Sample Facility Accreditation` in OrgA, Active version `2026` (Organization subjects, all optional stages on). Read-only to checks. */
    AccreditationProgram: ProgramTree;
}

/** Everything a credentialing check can rely on existing. */
export interface CredentialingWorld extends WorldUsers, WorldData {
    Loaded: boolean;
    Applicants: WorldApplicants;
    Review: WorldReview;
    /** `Sample Applicant One`'s two renewal-world credentials (review plan Task 15). Read-only to checks. */
    Renewals: WorldRenewals;
    /** The two historical applications of `Sample Replay Program` with past reviewers' comments (review plan Task 17). Read-only to checks. */
    Replay: WorldReplay;
    /** The organization accreditation world (layering plan Task 27). */
    Accreditation: WorldAccreditation;
}

let current: CredentialingWorld | null = null;

export function SetWorld(world: CredentialingWorld): void {
    current = world;
}

export function GetWorld(): CredentialingWorld | null {
    return current;
}

export function World(): CredentialingWorld {
    if (!current) {
        throw new Error('CredentialingWorld has not been loaded. Call GetOrLoadWorld(ctx) first.');
    }
    return current;
}
