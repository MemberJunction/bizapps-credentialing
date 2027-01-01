import { describe, expect, it } from 'vitest';
import type { ApplicationDetail, MyAssignment, ReviewWorkspace, TeamSpaceKind } from '@mj-biz-apps/credentialing-core';
import {
    ApplicationIDForSpace,
    BuildReviewerSpaceTabView,
    BuildStaffSpaceTabView,
    EMPTY_TEAM_SPACES_MESSAGE,
    FormatTeamSpaceActionLabel,
    TEAM_SPACE_KIND_LABELS,
    TeamSpaceKindLabel,
} from '../application-space-tab.model';

function sampleDetail(): ApplicationDetail {
    return {
        Application: {
            ApplicationID: 'APP-1',
            SubjectID: 'SUB-1',
            SubjectName: 'Northside Clinic',
            SubjectType: 'Organization',
            ProgramID: 'PRG-1',
            ProgramName: 'Accreditation 2026',
            VersionLabel: 'v2',
            OrganizationName: 'Sample Accrediting Body A',
            SubjectNoun: 'organization',
            Status: 'In Review',
            IsRenewal: true,
            IsHistorical: false,
            SubmittedAt: '2026-11-01T10:00:00.000Z',
            StageEnteredAt: '2026-11-05T14:00:00.000Z',
            CommitteeWindowClosesAt: '2026-11-28T00:00:00.000Z',
            DecidedAt: null,
            ClosedAt: null,
            WithdrawnAt: null,
            WithdrawalReason: null,
            SubmissionDispatchNote: null,
            RequiresScreening: false,
            RequiresExecutiveApproval: true,
            RequiresGoverningBodyAttestation: false,
            RunningDays: 8,
            PausedDays: 1,
            ReviewersTarget: 2,
            ConfirmedCount: 4,
            StandardCount: 5,
            CanPrefill: false,
            PrimaryAction: 'Send to committee',
            RecordedAttestation: null,
            AttestationStatement: null,
            FrozenDocuments: [],
        },
        Contacts: [],
        StageHistory: [],
        Pauses: [],
        Reviewers: [
            {
                ReviewAssignmentID: 'RA-1',
                ReviewerNumber: 1,
                ReviewerName: 'Dr. Rivera',
                Status: 'In Progress',
                DueAt: '2026-11-24T23:59:59.000Z',
                ConflictAttestedAt: '2026-11-06T09:00:00.000Z',
            },
        ],
        Objections: [],
        Sections: [],
        Checks: [],
        HookRuns: [],
        AssessmentReviews: [],
        PanelVote: null,
        VisitInterviews: [],
        VisitInterviewTopics: [],
        VisitInterviewTopicsUnavailable: false,
        StaffTasks: [
            {
                ID: 'ST-1',
                Name: 'Confirm insurance certificate',
                Instructions: null,
                DueAt: '2026-11-22T12:00:00.000Z',
                Status: 'Open',
            },
            {
                ID: 'ST-2',
                Name: 'Completed task',
                Instructions: null,
                DueAt: '2026-11-10T12:00:00.000Z',
                Status: 'Done',
            },
        ],
    };
}

function sampleWorkspace(): ReviewWorkspace {
    return {
        Header: {
            ProgramName: 'Accreditation 2026',
            VersionLabel: 'v2',
            SubjectLabel: 'Northside Clinic',
            Status: 'In Review',
            ConflictAttestedAt: '2026-11-06T09:00:00.000Z',
            Audience: 'Reviewer',
            CanPost: true,
            CannotPostReason: null,
            IsRenewal: false,
            AIReview: { State: 'Complete', Message: null, CanRequest: true },
        },
        Sections: [
            { SectionID: 'SEC-1', Number: '1', Name: 'Governance', InScope: true },
            { SectionID: 'SEC-2', Number: '2', Name: 'Safety', InScope: false },
        ],
        Standards: [],
    };
}

function sampleAssignment(): MyAssignment {
    return {
        ReviewAssignmentID: 'RA-1',
        ApplicationID: 'APP-1',
        ProgramName: 'Accreditation 2026',
        VersionLabel: 'v2',
        IsRenewal: false,
        SubjectLabel: 'Northside Clinic',
        Sections: [],
        DueAt: '2026-11-24T23:59:59.000Z',
        Status: 'In Progress',
        ConflictAttestedAt: '2026-11-06T09:00:00.000Z',
        InternalMessagesSinceLastVisit: 0,
    };
}

describe('application-space-tab.model', () => {
    it('defines Kind labels for all five team space kinds and the empty state message', () => {
        const kinds: TeamSpaceKind[] = ['Application', 'Review panel', 'Desk review team', 'Site visit team', 'Oral board'];
        expect(kinds.map((k) => TeamSpaceKindLabel(k))).toEqual([
            'Application',
            'Review panel',
            'Desk review team',
            'Site visit team',
            'Oral board',
        ]);
        expect(TEAM_SPACE_KIND_LABELS).toEqual({
            Application: 'Application',
            'Review panel': 'Review panel',
            'Desk review team': 'Desk review team',
            'Site visit team': 'Site visit team',
            'Oral board': 'Oral board',
        });
        expect(EMPTY_TEAM_SPACES_MESSAGE).toBe('You have no team space on this application yet.');
    });

    it('formats Open team space button labels for single and multiple spaces', () => {
        expect(
            FormatTeamSpaceActionLabel({ SpaceID: 'S-1', Kind: 'Review panel', Name: 'Panel' }, 1),
        ).toBe('Open team space');
        expect(
            FormatTeamSpaceActionLabel({ SpaceID: 'S-1', Kind: 'Application', Name: 'App' }, 2),
        ).toBe('Open team space (Application)');
        expect(
            FormatTeamSpaceActionLabel({ SpaceID: 'S-2', Kind: 'Review panel', Name: 'Panel' }, 2),
        ).toBe('Open team space (Review panel)');
    });

    it('application space id is the application id', () => {
        const appID = 'A1111111-1111-1111-1111-111111111111';
        // The application space is its own root, so its ID is the application's (IS-A).
        expect(ApplicationIDForSpace({ ID: appID, RootParentID: appID })).toBe(appID);
        expect(ApplicationIDForSpace({ ID: appID, RootParentID: null })).toBe(appID);
        // The review panel and every team space sit under it, so their root is the application.
        expect(ApplicationIDForSpace({ ID: 'D1111111-1111-1111-1111-111111111111', RootParentID: appID })).toBe(appID);
        expect(ApplicationIDForSpace({ ID: '  ', RootParentID: ' ' })).toBeNull();
    });

    it('projects staff ApplicationDetail with status, stage, due dates and Pipeline link', () => {
        const view = BuildStaffSpaceTabView(sampleDetail());
        expect(view.Audience).toBe('Staff');
        expect(view.ApplicationID).toBe('APP-1');
        expect(view.SubjectLabel).toBe('Northside Clinic');
        expect(view.ProgramName).toBe('Accreditation 2026');
        expect(view.VersionLabel).toBe('v2');
        expect(view.Status).toBe('In Review');
        expect(view.Stage).toBe('In Review');
        expect(view.IsRenewal).toBe(true);
        expect(view.ReturnNavLabel).toBe('Pipeline');
        expect(view.DueDates.map((d) => d.Label)).toEqual([
            'Committee window closes',
            'Reviewer 1 (Dr. Rivera) due',
            'Task due: Confirm insurance certificate',
        ]);
        expect(view.InScopeSections).toEqual([]);
    });

    it('projects reviewer ReviewWorkspace with status, stage, due date and Workspace link', () => {
        const view = BuildReviewerSpaceTabView('APP-1', sampleWorkspace(), sampleAssignment());
        expect(view.Audience).toBe('Reviewer');
        expect(view.ApplicationID).toBe('APP-1');
        expect(view.Status).toBe('In Review');
        expect(view.Stage).toBe('In Review');
        expect(view.ReturnNavLabel).toBe('Workspace');
        expect(view.InScopeSections).toEqual(['1. Governance']);
        expect(view.DueDates.map((d) => d.Label)).toEqual(['Review due']);
        expect(view.DueDates[0].Value).not.toBe('No due date set');
    });
});
