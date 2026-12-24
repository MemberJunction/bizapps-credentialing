import { describe, expect, it } from 'vitest';
import type {
    ApplicantConditionView,
    ApplicationDetail,
    DecisionConditionView,
    DocumentLedger,
    MyCredential,
} from '@mj-biz-apps/credentialing-core';
import {
    ApplicantCredentialFor,
    BuildChipPlan,
    BuildNeedsYou,
    BuildRiskSignals,
    CredentialingTabPlan,
    DriverViewerBand,
    HeaderActionPlan,
    NextDue,
    ResolveViewerBand,
    SharedDueCandidates,
    TeamDueCandidates,
} from '../credentialing-space.model';

const NOW = new Date('2026-12-05T12:00:00Z');

function detail(overrides: Partial<ApplicationDetail['Application']> = {}, extra: Partial<ApplicationDetail> = {}): ApplicationDetail {
    return {
        Application: {
            ApplicationID: 'A1',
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
            SubmittedAt: '2026-11-01T00:00:00Z',
            StageEnteredAt: '2026-12-01T12:00:00Z',
            CommitteeWindowClosesAt: null,
            DecidedAt: null,
            ClosedAt: null,
            WithdrawnAt: null,
            WithdrawalReason: null,
            SubmissionDispatchNote: null,
            RequiresScreening: false,
            RequiresExecutiveApproval: false,
            RequiresGoverningBodyAttestation: false,
            RunningDays: 10,
            PausedDays: 0,
            ReviewersTarget: 2,
            ConfirmedCount: 5,
            StandardCount: 5,
            CanPrefill: false,
            PrimaryAction: null,
            RecordedAttestation: null,
            AttestationStatement: null,
            FrozenDocuments: [],
            ...overrides,
        },
        Contacts: [],
        StageHistory: [],
        Pauses: [],
        Reviewers: [],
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
        ...extra,
    };
}

function staffCondition(overrides: Partial<DecisionConditionView> = {}): DecisionConditionView {
    return {
        ConditionID: 'C1',
        DecisionID: 'D1',
        ApplicationID: 'A1',
        SubjectID: 'S1',
        SubjectName: 'Acme',
        ProgramName: 'Clinic Accreditation',
        CredentialID: null,
        CredentialNumber: null,
        Sequence: 1,
        Body: 'Fix the policy',
        DueOn: '2027-01-01',
        Status: 'Open',
        IsOverdue: false,
        MonitoringApplicationID: null,
        ResolvedByName: null,
        ResolvedAt: null,
        ResolutionNote: null,
        StandardLineageKeys: [],
        StandardCodes: [],
        ...overrides,
    };
}

function applicantCondition(overrides: Partial<ApplicantConditionView> = {}): ApplicantConditionView {
    return {
        ConditionID: 'C1',
        Body: 'Fix the policy',
        DueOn: '2027-01-01',
        Status: 'Open',
        IsOverdue: false,
        StandardCodes: [],
        ResolutionNote: null,
        ResolvedAt: null,
        ...overrides,
    };
}

describe('CredentialingTabPlan', () => {
    it('gives a Shared viewer of an application space only the Shared tabs', () => {
        expect(CredentialingTabPlan('credential-application', 'Shared').map((t) => t.Key)).toEqual([
            'standards',
            'documents',
            'report-response',
            'decision',
        ]);
    });

    it('gives a Team viewer the Shared and the Team tabs', () => {
        expect(CredentialingTabPlan('credential-application', 'Team').map((t) => t.Key)).toEqual([
            'standards',
            'documents',
            'report-response',
            'decision',
            'review',
            'checks',
            'conditions',
            'history',
        ]);
    });

    it('gives the sealed spaces the application summary, the review workspace and meetings, never to Shared', () => {
        for (const code of ['review-panel', 'desk-review-team', 'site-visit-team', 'oral-board']) {
            expect(CredentialingTabPlan(code, 'Team').map((t) => t.Key)).toEqual(['credentialing-application', 'review-workspace', 'meetings']);
            expect(CredentialingTabPlan(code, 'Shared')).toEqual([]);
        }
    });

    it('gives an unknown space type nothing', () => {
        expect(CredentialingTabPlan('committee', 'Team')).toEqual([]);
    });
});

describe('ResolveViewerBand', () => {
    it('follows the seat when there is one', () => {
        expect(ResolveViewerBand('Shared', ['Credentialing Staff'])).toBe('Shared');
        expect(ResolveViewerBand('Team', [])).toBe('Team');
    });

    it('falls back to the roles: staff and admin are Team, everyone else Shared', () => {
        expect(ResolveViewerBand(null, ['credentialing staff'])).toBe('Team');
        expect(ResolveViewerBand(undefined, ['Credentialing Admin'])).toBe('Team');
        expect(ResolveViewerBand(null, ['Credentialing Applicant'])).toBe('Shared');
        expect(ResolveViewerBand(null, [])).toBe('Shared');
    });
});

describe('BuildNeedsYou', () => {
    const ledger: Pick<DocumentLedger, 'Rows'> = {
        Rows: [
            { RequirementID: 'R1', Name: 'Policy manual', Description: null, IsRequired: true, RestrictedAllowed: false, Document: null, Attestation: null, Locked: false, LockedReason: null },
            { RequirementID: 'R2', Name: 'Optional', Description: null, IsRequired: false, RestrictedAllowed: false, Document: null, Attestation: null, Locked: false, LockedReason: null },
            { RequirementID: 'R3', Name: 'Locked', Description: null, IsRequired: true, RestrictedAllowed: false, Document: null, Attestation: null, Locked: true, LockedReason: 'Submitted' },
        ],
    };

    it('lists standards to confirm and required documents on a Draft', () => {
        const items = BuildNeedsYou({
            Application: { ApplicationID: 'A1', Status: 'Draft', ConfirmedCount: 3, StandardCount: 5 },
            Ledger: ledger,
            Conditions: [],
        });
        expect(items.map((i) => [i.Key, i.Label, i.Tab])).toEqual([
            ['confirm-standards', 'Confirm 2 standards', 'standards'],
            ['document:R1', 'Upload Policy manual', 'documents'],
        ]);
    });

    it('asks for the submission once every standard is confirmed', () => {
        const items = BuildNeedsYou({ Application: { ApplicationID: 'A1', Status: 'Draft', ConfirmedCount: 5, StandardCount: 5 }, Ledger: null, Conditions: [] });
        expect(items.map((i) => i.Key)).toEqual(['submit']);
    });

    it('lists the report response with its due date and open conditions', () => {
        const items = BuildNeedsYou({
            Application: { ApplicationID: 'A1', Status: 'Response to Report', ConfirmedCount: 5, StandardCount: 5 },
            Ledger: null,
            Conditions: [applicantCondition({ IsOverdue: true }), applicantCondition({ ConditionID: 'C2', Status: 'Met' })],
            ReportResponseDueOn: '2026-12-20',
        });
        expect(items.map((i) => i.Key)).toEqual(['report-response', 'condition:C1']);
        expect(items[0].Detail).toBe('Due Dec 20, 2026');
        expect(items[1].Tone).toBe('danger');
        expect(items[1].Detail).toContain('Overdue');
    });

    it('lists the information request', () => {
        const items = BuildNeedsYou({ Application: { ApplicationID: 'A1', Status: 'Info Requested', ConfirmedCount: 5, StandardCount: 5 }, Ledger: null, Conditions: [] });
        expect(items.map((i) => i.Key)).toEqual(['info-requested']);
    });
});

describe('ApplicantCredentialFor', () => {
    const credential = (id: string, program: string, issued: string, withDecision = true): MyCredential => ({
        CredentialID: id,
        ProgramName: program,
        CredentialNumber: `N-${id}`,
        Status: 'Active',
        Standing: 'Full',
        StandingLabel: 'Full',
        IssuedOn: issued,
        ExpiresOn: '2030-01-01',
        Cycle: null,
        Decision: withDecision ? { Outcome: 'Approved', EffectiveDate: issued, Recommendations: [], HasLetter: true } : null,
        DecisionID: withDecision ? `D-${id}` : null,
        RenewalApplicationID: null,
        VerificationURL: null,
    });

    it('is null before a decision', () => {
        expect(ApplicantCredentialFor([credential('1', 'Clinic', '2026-01-01')], { ProgramName: 'Clinic', Status: 'In Review' })).toBeNull();
    });

    it('picks the newest decided credential of the program', () => {
        const picked = ApplicantCredentialFor(
            [credential('1', 'Clinic', '2025-01-01'), credential('2', 'clinic ', '2026-06-01'), credential('3', 'Other', '2026-07-01'), credential('4', 'Clinic', '2026-08-01', false)],
            { ProgramName: 'Clinic', Status: 'Decided' },
        );
        expect(picked?.CredentialID).toBe('2');
    });
});

describe('BuildRiskSignals', () => {
    it('is Low when nothing is open', () => {
        const risk = BuildRiskSignals(detail({}, { Reviewers: [
            { ReviewAssignmentID: 'r1', ReviewerNumber: 1, ReviewerName: 'R', Status: 'In Progress', DueAt: '2027-01-01', ConflictAttestedAt: null },
            { ReviewAssignmentID: 'r2', ReviewerNumber: 2, ReviewerName: 'R2', Status: 'Complete', DueAt: '2026-01-01', ConflictAttestedAt: null },
        ] }), [], NOW);
        expect(risk).toMatchObject({ Level: 'Low', ReviewersActive: 2, ReviewersOverdue: 0, CoverageLabel: '2 of 2 reviewers' });
    });

    it('is Medium for open checks, a paused clock, or missing reviewers', () => {
        const checks = detail({}, {
            Reviewers: [],
            Checks: [{ ID: 'k', Name: 'Sanctions', StageCode: 'Submitted', Result: 'Needs Review', Summary: null, RecordedAt: '2026-12-01', OverriddenAt: null, OverrideReason: null }],
        });
        const risk = BuildRiskSignals(checks, [], NOW);
        expect(risk.OpenChecks).toBe(1);
        expect(risk.Level).toBe('Medium');

        const paused = BuildRiskSignals(detail({ PausedDays: 4 }, { Pauses: [{ ClockPauseID: 'p', Reason: 'r', PausedByName: 's', PausedAt: '2026-12-01', ResumedByName: null, ResumedAt: null, PausedDays: 4 }] }), [], NOW);
        expect(paused).toMatchObject({ ClockPaused: true, PausedDays: 4, Level: 'Medium' });
    });

    it('is High for overdue reviews, tasks or conditions', () => {
        const risk = BuildRiskSignals(
            detail({}, {
                Reviewers: [{ ReviewAssignmentID: 'r1', ReviewerNumber: 1, ReviewerName: 'R', Status: 'Assigned', DueAt: '2026-12-01', ConflictAttestedAt: null }],
                StaffTasks: [{ ID: 't', Name: 'Call', Instructions: null, DueAt: '2026-12-02', Status: 'Open' }],
            }),
            [staffCondition({ IsOverdue: true }), staffCondition({ ConditionID: 'C2', Status: 'Met' })],
            NOW,
        );
        expect(risk).toMatchObject({ Level: 'High', ReviewersOverdue: 1, OverdueTasks: 1, OpenConditions: 1, OverdueConditions: 1 });
    });
});

describe('due dates', () => {
    it('NextDue picks the earliest dated item', () => {
        expect(NextDue([{ Label: 'a', At: null }, { Label: 'b', At: '2027-02-01' }, { Label: 'c', At: '2027-01-01' }, { Label: 'd', At: 'nope' }])).toEqual({ Label: 'c', At: '2027-01-01' });
        expect(NextDue([])).toBeNull();
    });

    it('Shared candidates hold open conditions and the report response only', () => {
        const out = SharedDueCandidates([applicantCondition(), applicantCondition({ ConditionID: 'x', Status: 'Waived', DueOn: '2026-01-01' })], '2026-12-20');
        expect(out).toEqual([
            { Label: 'Condition due', At: '2027-01-01' },
            { Label: 'Report response due', At: '2026-12-20' },
        ]);
    });

    it('Team candidates add the committee window, open reviews and tasks', () => {
        const out = TeamDueCandidates(
            detail({ CommitteeWindowClosesAt: '2027-03-01' }, {
                Reviewers: [
                    { ReviewAssignmentID: 'r1', ReviewerNumber: 1, ReviewerName: 'R', Status: 'Assigned', DueAt: '2026-12-10', ConflictAttestedAt: null },
                    { ReviewAssignmentID: 'r2', ReviewerNumber: 2, ReviewerName: 'R', Status: 'Complete', DueAt: '2026-12-01', ConflictAttestedAt: null },
                ],
                StaffTasks: [{ ID: 't', Name: 'Call', Instructions: null, DueAt: '2026-12-08', Status: 'Open' }],
            }),
            [staffCondition()],
        );
        expect(NextDue(out)).toEqual({ Label: 'Task due', At: '2026-12-08' });
        expect(out.map((c) => c.Label)).toEqual(['Committee window closes', 'Review due', 'Task due', 'Condition due']);
    });
});

describe('BuildChipPlan', () => {
    it('shows the stage chip to Team only', () => {
        const base = { Status: 'In Review' as const, StageEnteredAt: '2026-12-01T12:00:00Z', Due: null, Now: NOW };
        expect(BuildChipPlan({ ...base, Band: 'Shared' }).map((c) => c.Key)).toEqual(['status']);
        const team = BuildChipPlan({ ...base, Band: 'Team' });
        expect(team.map((c) => c.Key)).toEqual(['status', 'stage']);
        expect(team[1].Label).toBe('Stage: In Review · 4d');
    });

    it('marks an overdue due date', () => {
        const chips = BuildChipPlan({ Band: 'Shared', Status: 'Decided', StageEnteredAt: null, Due: { Label: 'Condition due', At: '2026-12-01' }, Now: NOW });
        expect(chips.map((c) => [c.Key, c.Variant])).toEqual([['status', 'ok'], ['due', 'warn']]);
        expect(chips[1].Label).toBe('Overdue: Dec 1, 2026');
    });
});

describe('HeaderActionPlan', () => {
    it('gives an applicant Submit on a Draft and Respond to report when one is owed', () => {
        expect(HeaderActionPlan({ Band: 'Shared', Status: 'Draft', IsApplicantContact: true, CanAssign: false })).toEqual(['submit']);
        expect(HeaderActionPlan({ Band: 'Shared', Status: 'Response to Report', IsApplicantContact: true, CanAssign: false })).toEqual(['respond-report']);
        expect(HeaderActionPlan({ Band: 'Shared', Status: 'In Review', IsApplicantContact: true, CanAssign: true })).toEqual([]);
    });

    it('never gives a Shared viewer a staff action', () => {
        expect(HeaderActionPlan({ Band: 'Shared', Status: 'Committee', IsApplicantContact: false, CanAssign: true })).toEqual([]);
    });

    it('gives staff assign, create team and record decision by status', () => {
        expect(HeaderActionPlan({ Band: 'Team', Status: 'In Review', IsApplicantContact: false, CanAssign: true })).toEqual(['assign-reviewer', 'create-team', 'record-decision']);
        expect(HeaderActionPlan({ Band: 'Team', Status: 'Committee', IsApplicantContact: false, CanAssign: false })).toEqual(['record-decision']);
        expect(HeaderActionPlan({ Band: 'Team', Status: 'Draft', IsApplicantContact: false, CanAssign: false })).toEqual([]);
    });

    it('gives nothing before the status is known', () => {
        expect(HeaderActionPlan({ Band: 'Team', Status: null, IsApplicantContact: false, CanAssign: true })).toEqual([]);
    });
});

describe('DriverViewerBand', () => {
    it('follows the loaded bundle', () => {
        expect(DriverViewerBand('credential-application', 'Shared', ['Credentialing Staff'])).toBe('Shared');
        expect(DriverViewerBand('review-panel', 'Shared', [])).toBe('Shared');
    });

    it('before the bundle: Team in a sealed space, by role in the application space', () => {
        expect(DriverViewerBand('oral-board', null, ['Credentialing Reviewer'])).toBe('Team');
        expect(DriverViewerBand('credential-application', null, ['Credentialing Reviewer'])).toBe('Shared');
        expect(DriverViewerBand('credential-application', null, ['Credentialing Staff'])).toBe('Team');
    });
});
