import { describe, expect, it, vi } from 'vitest';
import type { ApplicationDetail, MyApplication, MySubject } from '@mj-biz-apps/credentialing-core';
import { LoadCredentialingSpaceBundle, type CredentialingSpaceDataSource } from '../credentialing-space-bundle';
import type { SpaceViewerBand } from '../credentialing-space.model';

const APP_ID = 'AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA';
const PANEL_ID = 'DDDDDDDD-DDDD-DDDD-DDDD-DDDDDDDDDDDD';
const NOW = new Date('2026-12-05T12:00:00Z');

function application(status: MyApplication['Status']): MyApplication {
    return {
        ApplicationID: APP_ID.toLowerCase(),
        ProgramName: 'Clinic Accreditation',
        VersionLabel: 'v1',
        OrganizationName: 'Board',
        SubjectNoun: 'clinic',
        Status: status,
        SubmittedAt: null,
        ConfirmedCount: 1,
        StandardCount: 3,
        IsRenewal: false,
        RenewalBanner: null,
    };
}

function staffDetail(): ApplicationDetail {
    return {
        Application: {
            ApplicationID: APP_ID,
            SubjectID: 'S1',
            SubjectName: 'Acme Clinic',
            SubjectType: 'Organization',
            ProgramID: 'P1',
            ProgramName: 'Clinic Accreditation',
            VersionLabel: 'v1',
            OrganizationName: 'Board',
            SubjectNoun: 'clinic',
            Status: 'In Review',
            IsRenewal: false,
            IsHistorical: false,
            SubmittedAt: null,
            StageEnteredAt: '2026-12-01T00:00:00Z',
            CommitteeWindowClosesAt: null,
            DecidedAt: null,
            ClosedAt: null,
            WithdrawnAt: null,
            WithdrawalReason: null,
            SubmissionDispatchNote: null,
            RequiresScreening: false,
            RequiresExecutiveApproval: false,
            RequiresGoverningBodyAttestation: false,
            RunningDays: 3,
            PausedDays: 0,
            ReviewersTarget: 1,
            ConfirmedCount: 3,
            StandardCount: 3,
            CanPrefill: false,
            PrimaryAction: null,
            RecordedAttestation: null,
            AttestationStatement: null,
            FrozenDocuments: [],
        },
        Contacts: [],
        StageHistory: [],
        Pauses: [],
        Reviewers: [{ ReviewAssignmentID: 'r', ReviewerNumber: 1, ReviewerName: 'Dr Who', Status: 'Assigned', DueAt: null, ConflictAttestedAt: null }],
        Objections: [],
        Sections: [],
        Checks: [],
        HookRuns: [],
        AssessmentReviews: [],
        PanelVote: null,
        StaffTasks: [],
        VisitInterviews: [],
        VisitInterviewTopics: [],
        VisitInterviewTopicsUnavailable: false,
    };
}

interface FakeOptions {
    seat: SpaceViewerBand | null;
    roles: string[];
    subjects?: MySubject[];
    rootParentID?: string | null;
    spaceID?: string;
}

function fakeSource(opts: FakeOptions): CredentialingSpaceDataSource & { detailCalls: () => number } {
    const getDetail = vi.fn(async () => staffDetail());
    return {
        ReadSpace: async (id) => ({ ID: id, RootParentID: opts.rootParentID ?? null }),
        ReadSeatBand: async () => opts.seat,
        RoleNames: () => opts.roles,
        GetMySubjects: async () => opts.subjects ?? [],
        GetDocumentLedger: async () => null,
        GetMyCredentials: async () => [],
        GetReportResponseDueOn: async () => '2026-12-20',
        GetApplicationDetail: getDetail,
        GetConditions: async () => [],
        detailCalls: () => getDetail.mock.calls.length,
    };
}

describe('LoadCredentialingSpaceBundle', () => {
    it('gives an applicant their own application, the needs-you list, and no staff data', async () => {
        const source = fakeSource({
            seat: 'Shared',
            roles: ['Credentialing Applicant'],
            subjects: [{ SubjectID: 'S1', DisplayName: 'Acme Clinic', SubjectType: 'Organization', Applications: [application('Response to Report')] }],
        });
        const bundle = await LoadCredentialingSpaceBundle(source, APP_ID, 'credential-application', NOW);
        expect(bundle).toMatchObject({ ApplicationID: APP_ID, ViewerBand: 'Shared', CanSeeTeamSide: false, IsApplicantContact: true, Status: 'Response to Report', Staff: null, Risk: null });
        expect(bundle.Applicant?.ReportResponseDueOn).toBe('2026-12-20');
        expect(bundle.NeedsYou.map((i) => i.Key)).toEqual(['report-response']);
        expect(source.detailCalls()).toBe(0);
    });

    it('never reads staff data for a Shared seat, even for a staff role holder', async () => {
        const source = fakeSource({ seat: 'Shared', roles: ['Credentialing Staff'] });
        const bundle = await LoadCredentialingSpaceBundle(source, APP_ID, 'credential-application', NOW);
        expect(bundle.ViewerBand).toBe('Shared');
        expect(bundle.Staff).toBeNull();
        expect(source.detailCalls()).toBe(0);
    });

    it('gives a Team viewer the staff detail and the risk signals', async () => {
        const source = fakeSource({ seat: 'Team', roles: ['Credentialing Staff'] });
        const bundle = await LoadCredentialingSpaceBundle(source, APP_ID, 'credential-application', NOW);
        expect(bundle).toMatchObject({ ViewerBand: 'Team', CanSeeTeamSide: true, Status: 'In Review', SubjectName: 'Acme Clinic', CanAssign: true, IsApplicantContact: false });
        expect(bundle.Staff?.Detail.Reviewers).toHaveLength(1);
        expect(bundle.Risk?.CoverageLabel).toBe('1 of 1 reviewers');
    });

    it('resolves a sealed team space to its application through the root parent', async () => {
        const source = fakeSource({ seat: 'Team', roles: ['Credentialing Reviewer'], rootParentID: APP_ID });
        const bundle = await LoadCredentialingSpaceBundle(source, PANEL_ID, 'review-panel', NOW);
        expect(bundle.ApplicationID).toBe(APP_ID);
        expect(bundle.Applicant).toBeNull();
    });

    it('treats an unseated non-staff viewer as Shared', async () => {
        const source = fakeSource({ seat: null, roles: [] });
        const bundle = await LoadCredentialingSpaceBundle(source, APP_ID, 'credential-application', NOW);
        expect(bundle.ViewerBand).toBe('Shared');
        expect(source.detailCalls()).toBe(0);
    });

    it('reports a failed read without throwing', async () => {
        const source = fakeSource({ seat: 'Team', roles: ['Credentialing Staff'] });
        source.GetApplicationDetail = async () => {
            throw new Error('boom');
        };
        const bundle = await LoadCredentialingSpaceBundle(source, APP_ID, 'credential-application', NOW);
        expect(bundle.LoadError).toBe('boom');
        expect(bundle.Staff).toBeNull();
    });
});
