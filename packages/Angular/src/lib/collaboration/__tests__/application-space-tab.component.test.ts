import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RunView } from '@memberjunction/core';
import { ApplicationManager } from '@memberjunction/ng-base-application';
import { NavigationService } from '@memberjunction/ng-shared';
import {
    GetApplicationDetailOperation,
    GetMyAssignmentsOperation,
    GetReviewWorkspaceOperation,
    type ApplicationDetail,
    type MyAssignment,
    type ReviewWorkspace,
} from '@mj-biz-apps/credentialing-core';
import { CredentialingRole } from '../../application/area-nav';
import { StandingService, type StandingDataSource } from '../../shared/standing.service';
import { TestRunView, ViewResult } from '../../__tests__/support/TestDoubles';
import { ApplicationSpaceTabComponent } from '../application-space-tab.component';

/** A standing source with no user and no rows; the tests spy on the service's Load instead. */
const NO_STANDING_SOURCE: StandingDataSource = {
    CurrentUser: null,
    RunViews: async () => [],
};

function createComponent(options: {
    appManager?: Partial<ApplicationManager>;
    navigation?: Partial<NavigationService>;
} = {}): ApplicationSpaceTabComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const providers = [
        { provide: ChangeDetectorRef, useValue: cdr },
        ...(options.appManager ? [{ provide: ApplicationManager, useValue: options.appManager }] : []),
        ...(options.navigation ? [{ provide: NavigationService, useValue: options.navigation }] : []),
    ];
    const injector = Injector.create({ providers });
    return runInInjectionContext(injector, () => new ApplicationSpaceTabComponent());
}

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
            OrganizationName: 'Body A',
            SubjectNoun: 'organization',
            Status: 'In Review',
            IsRenewal: false,
            IsHistorical: false,
            SubmittedAt: '2026-11-01T00:00:00.000Z',
            StageEnteredAt: '2026-11-02T00:00:00.000Z',
            CommitteeWindowClosesAt: '2026-11-28T00:00:00.000Z',
            DecidedAt: null,
            ClosedAt: null,
            WithdrawnAt: null,
            WithdrawalReason: null,
            SubmissionDispatchNote: null,
            RequiresScreening: false,
            RequiresExecutiveApproval: true,
            RequiresGoverningBodyAttestation: false,
            RunningDays: 5,
            PausedDays: 0,
            ReviewersTarget: 2,
            ConfirmedCount: 1,
            StandardCount: 2,
            CanPrefill: false,
            PrimaryAction: 'Send to committee',
            RecordedAttestation: null,
            AttestationStatement: null,
            FrozenDocuments: [],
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
    };
}

function sampleWorkspace(): ReviewWorkspace {
    return {
        Header: {
            ProgramName: 'Accreditation 2026',
            VersionLabel: 'v2',
            SubjectLabel: 'Northside Clinic',
            Status: 'In Review',
            ConflictAttestedAt: '2026-11-05T00:00:00.000Z',
            Audience: 'Reviewer',
            CanPost: true,
            CannotPostReason: null,
            IsRenewal: false,
            AIReview: { State: 'Complete', Message: null, CanRequest: true },
        },
        Sections: [{ SectionID: 'SEC-1', Number: '1', Name: 'Governance', InScope: true }],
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
        DueAt: '2026-11-25T00:00:00.000Z',
        Status: 'In Progress',
        ConflictAttestedAt: '2026-11-05T00:00:00.000Z',
        InternalMessagesSinceLastVisit: 0,
    };
}

describe('ApplicationSpaceTabComponent', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        StandingService.ClearCache();
    });

    it('loads GetApplicationDetail for staff and navigates back to Credentialing Pipeline', async () => {
        const switchToApp = vi.fn().mockResolvedValue(undefined);
        const credApp = { ID: 'CRED-APP-ID', Name: 'Credentialing' };
        const comp = createComponent({
            appManager: {
                GetAppByName: vi.fn().mockReturnValue(credApp),
                GetAppByPath: vi.fn(),
                GetAuthorizedSystemApps: vi.fn().mockReturnValue([]),
            },
            navigation: { SwitchToApp: switchToApp },
        });
        comp.SpaceId = 'SPACE-1';

        const rv = TestRunView();
        vi.spyOn(rv, 'RunView').mockResolvedValue(ViewResult([{ ID: 'SPACE-1', RootParentID: 'APP-1' }]));
        vi.spyOn(RunView, 'FromMetadataProvider').mockReturnValue(rv);
        const standing = new StandingService(NO_STANDING_SOURCE);
        vi.spyOn(standing, 'Load').mockResolvedValue({
                RoleNames: [CredentialingRole.Staff],
                StaffOrganizations: [{ ID: 'ORG-1', Name: 'Body A' }],
                OrganizationCount: null,
                SubjectCount: 0,
            });
        vi.spyOn(StandingService, 'ForProvider').mockReturnValue(standing);
        const detailSpy = vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleDetail(),
        });
        const wsSpy = vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute');

        comp.ngOnInit();
        await vi.waitFor(() => expect(comp.View).not.toBeNull());

        expect(rv.RunView).toHaveBeenCalledWith(
            expect.objectContaining({ EntityName: 'MJ_BizApps_Collaboration: Spaces', ExtraFilter: "ID = 'SPACE-1'" }),
        );
        expect(detailSpy).toHaveBeenCalledWith({ ApplicationID: 'APP-1' }, expect.any(Object));
        expect(wsSpy).not.toHaveBeenCalled();
        expect(comp.View?.Audience).toBe('Staff');
        expect(comp.View?.ReturnNavLabel).toBe('Pipeline');

        await comp.OpenInCredentialing();
        expect(switchToApp).toHaveBeenCalledWith('CRED-APP-ID', 'Pipeline', { applicationId: 'APP-1' });
    });

    it('loads GetReviewWorkspace for reviewer and navigates back to Credentialing Workspace', async () => {
        const switchToApp = vi.fn().mockResolvedValue(undefined);
        const credApp = { ID: 'CRED-APP-ID', Name: 'Credentialing' };
        const comp = createComponent({
            appManager: {
                GetAppByName: vi.fn().mockReturnValue(credApp),
                GetAppByPath: vi.fn(),
                GetAuthorizedSystemApps: vi.fn().mockReturnValue([]),
            },
            navigation: { SwitchToApp: switchToApp },
        });
        comp.SpaceId = 'SPACE-2';

        const rv = TestRunView();
        vi.spyOn(rv, 'RunView').mockResolvedValue(ViewResult([{ ID: 'SPACE-1', RootParentID: 'APP-1' }]));
        vi.spyOn(RunView, 'FromMetadataProvider').mockReturnValue(rv);
        const standing = new StandingService(NO_STANDING_SOURCE);
        vi.spyOn(standing, 'Load').mockResolvedValue({
                RoleNames: [CredentialingRole.Reviewer],
                StaffOrganizations: [],
                OrganizationCount: null,
                SubjectCount: 0,
            });
        vi.spyOn(StandingService, 'ForProvider').mockReturnValue(standing);
        const detailSpy = vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute');
        const wsSpy = vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleWorkspace(),
        });
        vi.spyOn(GetMyAssignmentsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Assignments: [sampleAssignment()], ReactionsThisCycle: 0 },
        });

        comp.ngOnInit();
        await vi.waitFor(() => expect(comp.View).not.toBeNull());

        expect(detailSpy).not.toHaveBeenCalled();
        expect(wsSpy).toHaveBeenCalledWith({ ApplicationID: 'APP-1', SectionID: null }, expect.any(Object));
        expect(comp.View?.Audience).toBe('Reviewer');
        expect(comp.View?.ReturnNavLabel).toBe('Workspace');
        expect(comp.View?.DueDates).toHaveLength(1);

        await comp.OpenInCredentialing();
        expect(switchToApp).toHaveBeenCalledWith('CRED-APP-ID', 'Workspace', { applicationId: 'APP-1' });
    });
});
