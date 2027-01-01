/**
 * Review teams panel inside the Pipeline detail view (Phase 3 Task 19).
 *
 * Shows the application's review teams (`Desk Review`, `Site Visit`, `Oral Board`) with members
 * ordered by role (`Chair`, `Member`, `Observer`, `Trainee`), lets staff create teams (gating
 * `Site Visit` on the stage plan and `Oral Board` until assessments ship), assign unassigned
 * reviewers into a team, change a member's role (enforcing one active Chair), or dissolve a team.
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import {
    CreateReviewTeamOperation,
    DissolveReviewTeamOperation,
    ReviewTeamRules,
    SetAssignmentRoleOperation,
    TEAM_ROLES,
    type ApplicationStatus,
    type DetailReviewerView,
    type DetailReviewTeamView,
    type TeamKind,
    type TeamRole,
} from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../studio-messages';
import { type TeamKindOption, TeamsPanelModel } from './teams-panel.model';

@Component({
    standalone: true,
    selector: 'bizapps-cred-teams-panel',
    imports: [FormsModule, MJAlertComponent, MJButtonDirective],
    templateUrl: './teams-panel.component.html',
    styleUrls: ['./teams-panel.component.scss'],
})
export class TeamsPanelComponent extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly pendingMemberAssignmentByTeam = new Map<string, string>();

    @Input() public ApplicationID: string | null = null;
    @Input() public ApplicationStatus: ApplicationStatus | null = null;
    @Input() public SiteVisitEnabled = false;
    @Input() public OralBoardEnabled = false;
    @Input() public Teams: readonly DetailReviewTeamView[] = [];
    @Input() public Reviewers: readonly DetailReviewerView[] = [];

    @Output() public readonly Changed = new EventEmitter<void>();

    public readonly Roles: readonly TeamRole[] = TEAM_ROLES;

    public NewTeamName = '';
    public NewTeamKind: TeamKind = 'Desk Review';
    public BusyKey: string | null = null;
    public ErrorMessage = '';

    public get KindOptions(): TeamKindOption[] {
        return TeamsPanelModel.KindOptions(this.SiteVisitEnabled, this.OralBoardEnabled);
    }

    public get SortedTeams(): DetailReviewTeamView[] {
        return TeamsPanelModel.SortTeams(this.Teams);
    }

    public get UnassignedReviewers(): DetailReviewerView[] {
        return TeamsPanelModel.UnassignedReviewers(this.Reviewers);
    }

    public get CanManage(): boolean {
        return TeamsPanelModel.CanManageTeams(this.ApplicationStatus);
    }

    public CanEditTeam(team: DetailReviewTeamView): boolean {
        return this.CanManage && TeamsPanelModel.CanEditTeam(team);
    }

    public PendingAssignmentFor(teamID: string): string {
        return this.pendingMemberAssignmentByTeam.get(teamID) ?? '';
    }

    public SetPendingAssignmentFor(teamID: string, assignmentID: string): void {
        this.pendingMemberAssignmentByTeam.set(teamID, assignmentID);
    }

    public async CreateTeam(): Promise<void> {
        if (this.ApplicationID == null || this.BusyKey != null) {
            return;
        }
        const name = this.NewTeamName.trim();
        const rule = ReviewTeamRules.CanCreate({
            ApplicationStatus: this.ApplicationStatus ?? 'In Review',
            Kind: this.NewTeamKind,
            Name: name,
            SiteVisitEnabled: this.SiteVisitEnabled,
            OralBoardEnabled: this.OralBoardEnabled,
        });
        if (!rule.Allowed) {
            this.ErrorMessage = rule.Reason;
            this.cdr.markForCheck();
            return;
        }

        this.BusyKey = 'create';
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new CreateReviewTeamOperation().Execute(
                {
                    ApplicationID: this.ApplicationID,
                    Kind: this.NewTeamKind,
                    Name: name,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not create this review team.',
                    'save',
                );
                return;
            }
            this.NewTeamName = '';
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async ChangeMemberRole(assignmentID: string, role: TeamRole): Promise<void> {
        if (this.BusyKey != null) {
            return;
        }
        this.BusyKey = `role:${assignmentID}`;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new SetAssignmentRoleOperation().Execute(
                {
                    ReviewAssignmentID: assignmentID,
                    Role: role,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not change this member role.',
                    'save',
                );
                return;
            }
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async AddUnassignedToTeam(team: DetailReviewTeamView): Promise<void> {
        const assignmentID = this.PendingAssignmentFor(team.ReviewTeamID).trim();
        if (!assignmentID || this.BusyKey != null) {
            return;
        }
        this.BusyKey = `add:${team.ReviewTeamID}`;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new SetAssignmentRoleOperation().Execute(
                {
                    ReviewAssignmentID: assignmentID,
                    ReviewTeamID: team.ReviewTeamID,
                    Role: 'Member',
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not add this reviewer to the team.',
                    'save',
                );
                return;
            }
            this.pendingMemberAssignmentByTeam.delete(team.ReviewTeamID);
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async RemoveMemberFromTeam(assignmentID: string): Promise<void> {
        if (this.BusyKey != null) {
            return;
        }
        this.BusyKey = `remove:${assignmentID}`;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new SetAssignmentRoleOperation().Execute(
                {
                    ReviewAssignmentID: assignmentID,
                    ReviewTeamID: null,
                    Role: 'Member',
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not remove this member from the team.',
                    'save',
                );
                return;
            }
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async DissolveTeam(team: DetailReviewTeamView): Promise<void> {
        if (this.BusyKey != null) {
            return;
        }
        this.BusyKey = `dissolve:${team.ReviewTeamID}`;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new DissolveReviewTeamOperation().Execute(
                { ReviewTeamID: team.ReviewTeamID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not dissolve this team.',
                    'save',
                );
                return;
            }
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }
}
