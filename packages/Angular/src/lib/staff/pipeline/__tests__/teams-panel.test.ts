import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CreateReviewTeamOperation,
    DissolveReviewTeamOperation,
    SetAssignmentRoleOperation,
    type DetailReviewerView,
    type DetailReviewTeamView,
} from '@mj-biz-apps/credentialing-core';
import { TeamsPanelComponent } from '../teams-panel.component';
import { TeamsPanelModel } from '../teams-panel.model';

function makeTeam(overrides: Partial<DetailReviewTeamView> = {}): DetailReviewTeamView {
    return {
        ReviewTeamID: 'TEAM-1',
        Kind: 'Site Visit',
        Name: 'East Site Visit',
        Status: 'Active',
        Members: [
            {
                ReviewAssignmentID: 'ASN-1',
                ReviewerNumber: 1,
                ReviewerName: 'Reviewer A',
                Status: 'Assigned',
                Role: 'Chair',
            },
            {
                ReviewAssignmentID: 'ASN-2',
                ReviewerNumber: 2,
                ReviewerName: 'Reviewer B',
                Status: 'In Progress',
                Role: 'Member',
            },
        ],
        ...overrides,
    };
}

function makeReviewer(overrides: Partial<DetailReviewerView> = {}): DetailReviewerView {
    return {
        ReviewAssignmentID: 'ASN-3',
        ReviewerNumber: 3,
        ReviewerName: 'Reviewer C',
        Status: 'Assigned',
        DueAt: null,
        ConflictAttestedAt: null,
        ReviewTeamID: null,
        Role: 'Member',
        ...overrides,
    };
}

function createComponent(): TeamsPanelComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new TeamsPanelComponent());
}

describe('TeamsPanelModel', () => {
    it('disables Site Visit when the stage is off and gates Oral Board on a rubric-backed assessment', () => {
        expect(TeamsPanelModel.KindOptions(false, false)).toEqual([
            { Kind: 'Desk Review', Label: 'Desk Review', Enabled: true, DisabledReason: null },
            {
                Kind: 'Site Visit',
                Label: 'Site Visit',
                Enabled: false,
                DisabledReason: 'Turn on the Site Visit stage for this version first.',
            },
            {
                Kind: 'Oral Board',
                Label: 'Oral Board',
                Enabled: false,
                DisabledReason: 'Add a During Review assessment standard with a rubric to this version first.',
            },
        ]);

        expect(TeamsPanelModel.KindOptions(true, true).find((k) => k.Kind === 'Site Visit')).toEqual({
            Kind: 'Site Visit',
            Label: 'Site Visit',
            Enabled: true,
            DisabledReason: null,
        });

        expect(TeamsPanelModel.KindOptions(false, true).find((k) => k.Kind === 'Oral Board')).toEqual({
            Kind: 'Oral Board',
            Label: 'Oral Board',
            Enabled: true,
            DisabledReason: null,
        });
    });

    it('sorts Active teams before Complete and Dissolved, and members with Chair first', () => {
        const sorted = TeamsPanelModel.SortTeams([
            makeTeam({ ReviewTeamID: 'T-DIS', Name: 'Old Visit', Status: 'Dissolved' }),
            makeTeam({ ReviewTeamID: 'T-COM', Name: 'Done Desk', Status: 'Complete' }),
            makeTeam({
                ReviewTeamID: 'T-ACT',
                Name: 'Active Team',
                Status: 'Active',
                Members: [
                    { ReviewAssignmentID: 'A2', ReviewerNumber: 2, ReviewerName: 'B', Status: 'Assigned', Role: 'Trainee' },
                    { ReviewAssignmentID: 'A1', ReviewerNumber: 1, ReviewerName: 'A', Status: 'Assigned', Role: 'Chair' },
                    { ReviewAssignmentID: 'A3', ReviewerNumber: 3, ReviewerName: 'C', Status: 'Assigned', Role: 'Member' },
                ],
            }),
        ]);

        expect(sorted.map((t) => t.ReviewTeamID)).toEqual(['T-ACT', 'T-COM', 'T-DIS']);
        expect(sorted[0].Members.map((m) => m.Role)).toEqual(['Chair', 'Member', 'Trainee']);
    });

    it('filters unassigned non-withdrawn reviewers and detects active chair', () => {
        const unassigned = TeamsPanelModel.UnassignedReviewers([
            makeReviewer({ ReviewAssignmentID: 'A1', ReviewTeamID: 'TEAM-1' }),
            makeReviewer({ ReviewAssignmentID: 'A2', ReviewTeamID: null, Status: 'Withdrawn' }),
            makeReviewer({ ReviewAssignmentID: 'A3', ReviewTeamID: null, Status: 'Assigned' }),
        ]);
        expect(unassigned.map((r) => r.ReviewAssignmentID)).toEqual(['A3']);
        expect(TeamsPanelModel.HasActiveChair(makeTeam())).toBe(true);
        expect(
            TeamsPanelModel.HasActiveChair(
                makeTeam({
                    Members: [
                        { ReviewAssignmentID: 'A1', ReviewerNumber: 1, ReviewerName: 'A', Status: 'Assigned', Role: 'Member' },
                    ],
                }),
            ),
        ).toBe(false);
    });
});

describe('TeamsPanelComponent', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('creates a review team and emits Changed', async () => {
        const spy = vi.spyOn(CreateReviewTeamOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { ReviewTeamID: 'TEAM-NEW' },
        });
        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        comp.ApplicationStatus = 'In Review';
        comp.SiteVisitEnabled = true;
        comp.NewTeamKind = 'Site Visit';
        comp.NewTeamName = '  West Team  ';

        let changed = 0;
        comp.Changed.subscribe(() => {
            changed += 1;
        });

        await comp.CreateTeam();

        expect(spy).toHaveBeenCalledWith(
            { ApplicationID: 'APP-1', Kind: 'Site Visit', Name: 'West Team' },
            expect.anything(),
        );
        expect(comp.NewTeamName).toBe('');
        expect(comp.ErrorMessage).toBe('');
        expect(changed).toBe(1);
    });

    it('shows refusal message when setting a second chair fails and emits Changed on success', async () => {
        const spy = vi
            .spyOn(SetAssignmentRoleOperation.prototype, 'Execute')
            .mockResolvedValueOnce({
                Success: false,
                ResultCode: 'REFUSED',
                ErrorMessage: "This team already has a chair. Change the current chair's role first.",
            })
            .mockResolvedValueOnce({
                Success: true,
                ResultCode: 'OK',
                Output: { ReviewAssignmentID: 'ASN-2', ReviewTeamID: 'TEAM-1', Role: 'Chair' },
            });
        const comp = createComponent();
        comp.ApplicationID = 'APP-1';

        let changed = 0;
        comp.Changed.subscribe(() => {
            changed += 1;
        });

        await comp.ChangeMemberRole('ASN-2', 'Chair');
        expect(comp.ErrorMessage).toBe("This team already has a chair. Change the current chair's role first.");
        expect(changed).toBe(0);

        await comp.ChangeMemberRole('ASN-2', 'Chair');
        expect(spy).toHaveBeenCalledTimes(2);
        expect(comp.ErrorMessage).toBe('');
        expect(changed).toBe(1);
    });

    it('dissolves an active team and emits Changed', async () => {
        const spy = vi.spyOn(DissolveReviewTeamOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { ReviewTeamID: 'TEAM-1', Status: 'Dissolved' },
        });
        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        const team = makeTeam();

        let changed = 0;
        comp.Changed.subscribe(() => {
            changed += 1;
        });

        await comp.DissolveTeam(team);
        expect(spy).toHaveBeenCalledWith({ ReviewTeamID: 'TEAM-1' }, expect.anything());
        expect(changed).toBe(1);
    });
});
