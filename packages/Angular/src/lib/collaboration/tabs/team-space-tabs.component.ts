/**
 * Team-band tabs of an application space (staff only): `Review`, `Checks`, `Conditions` and `History`. Each hosts the
 * staff application detail's existing panels over the bundle's `GetApplicationDetail`, and shows nothing but a lock to
 * a viewer who cannot see the Team band.
 */
import { Component } from '@angular/core';
import { RegisterClass } from '@memberjunction/global';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJButtonDirective, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { BaseSpaceTab } from '@mj-biz-apps/collaboration-ng-widgets';
import { ReviewWorkspacePage } from '../../review/workspace/review-workspace.page';
import { RecordHistoryComponent } from '../../shared/record-history/record-history.component';
import { ChecksPanelComponent } from '../../staff/pipeline/checks-panel.component';
import { SiteVisitPanelComponent } from '../../staff/pipeline/site-visit-panel.component';
import { TeamsPanelComponent } from '../../staff/pipeline/teams-panel.component';
import { CredentialingTabKey, FormatShortDate } from '../credentialing-space.model';
import { CREDENTIALING_TAB_STYLES, CredentialingSpaceTabBase } from './credentialing-space-tab-base';

const TEAM_ONLY_MESSAGE = 'This tab is for the program staff.';

/** `Review`: review status, reviewer assignments, review teams and site visits. */
@RegisterClass(BaseSpaceTab, 'credentialing:review')
@Component({
    standalone: true,
    selector: 'bizapps-cred-review-space-tab',
    imports: [SharedGenericModule, MJButtonDirective, MJEmptyStateComponent, TeamsPanelComponent, SiteVisitPanelComponent],
    template: `
        <div class="cred-tab">
            @if (Loading) {
                <mj-loading Text="Loading the review..."></mj-loading>
            } @else if (!CanSeeTeamSide) {
                <mj-empty-state Icon="fa-solid fa-lock" [Message]="TeamOnly" Role="status"></mj-empty-state>
            } @else if (Bundle?.Staff; as staff) {
                <section class="cred-tab__section" aria-label="Review status">
                    <div class="cred-tab__row">
                        <h3 class="cred-tab__title">{{ staff.Detail.Application.Status }}</h3>
                        <div class="cred-tab__actions">
                            @if (Bundle?.CanAssign) {
                                <button mjButton Variant="primary" type="button" (click)="AssignReviewer()">Assign reviewer</button>
                            }
                            <button mjButton Variant="outline" type="button" (click)="OpenPipeline()">Open in Pipeline</button>
                        </div>
                    </div>
                    <p class="cred-tab__muted">
                        {{ staff.Detail.Application.ConfirmedCount }} of {{ staff.Detail.Application.StandardCount }} standards confirmed
                        @if (staff.Detail.Application.RunningDays !== null) { · {{ staff.Detail.Application.RunningDays }} running days }
                        @if (staff.Detail.Application.PausedDays > 0) { · {{ staff.Detail.Application.PausedDays }} paused }
                    </p>
                </section>
                <section class="cred-tab__section" aria-label="Reviewer assignments">
                    <h3 class="cred-tab__title">Reviewers ({{ staff.Detail.Reviewers.length }} / {{ staff.Detail.Application.ReviewersTarget }})</h3>
                    @if (staff.Detail.Reviewers.length === 0) {
                        <p class="cred-tab__muted">No reviewers assigned yet.</p>
                    } @else {
                        <ul class="cred-tab__list">
                            @for (rev of staff.Detail.Reviewers; track rev.ReviewAssignmentID) {
                                <li class="cred-tab__row">
                                    <span><strong>Reviewer {{ rev.ReviewerNumber }} — {{ rev.ReviewerName }}</strong></span>
                                    <span class="cred-tab__muted">
                                        {{ rev.Status }}
                                        @if (rev.DueAt) { · Due {{ Date(rev.DueAt) }} }
                                        @if (rev.ConflictAttestedAt) { · Conflict attested }
                                    </span>
                                </li>
                            }
                        </ul>
                    }
                </section>
                <bizapps-cred-teams-panel
                    [Provider]="ProviderToUse"
                    [ApplicationID]="staff.Detail.Application.ApplicationID"
                    [ApplicationStatus]="staff.Detail.Application.Status"
                    [SiteVisitEnabled]="staff.Detail.Application.SiteVisitEnabled ?? false"
                    [OralBoardEnabled]="staff.Detail.Application.OralBoardEnabled ?? false"
                    [Teams]="staff.Detail.Teams ?? []"
                    [Reviewers]="staff.Detail.Reviewers"
                    (Changed)="Reload()">
                </bizapps-cred-teams-panel>
                @if (staff.Detail.Application.SiteVisitEnabled || (staff.Detail.SiteVisits?.length ?? 0) > 0 || staff.Detail.VisitInterviews.length > 0) {
                    <bizapps-cred-site-visit-panel
                        [Provider]="ProviderToUse"
                        [ApplicationID]="staff.Detail.Application.ApplicationID"
                        [ApplicationStatus]="staff.Detail.Application.Status"
                        [SiteVisitEnabled]="staff.Detail.Application.SiteVisitEnabled ?? false"
                        [Teams]="staff.Detail.Teams ?? []"
                        [SiteVisits]="staff.Detail.SiteVisits ?? []"
                        [Interviews]="staff.Detail.VisitInterviews"
                        [Topics]="staff.Detail.VisitInterviewTopics"
                        [TopicsUnavailable]="staff.Detail.VisitInterviewTopicsUnavailable"
                        (Changed)="Reload()">
                    </bizapps-cred-site-visit-panel>
                }
            } @else {
                <mj-empty-state Icon="fa-solid fa-clipboard-check" Message="The staff detail of this application could not be loaded." Role="status"></mj-empty-state>
            }
        </div>
    `,
    styles: [CREDENTIALING_TAB_STYLES],
})
export class ReviewSpaceTabComponent extends CredentialingSpaceTabBase {
    public readonly TeamOnly = TEAM_ONLY_MESSAGE;

    public Date(iso: string | null): string {
        return FormatShortDate(iso) ?? '';
    }

    public AssignReviewer(): void {
        if (this.Bundle?.ApplicationID) {
            void this.data.OpenPipelineSection(this.Bundle.ApplicationID, 'assign');
        }
    }

    public OpenPipeline(): void {
        if (this.Bundle?.ApplicationID) {
            void this.data.OpenPipelineSection(this.Bundle.ApplicationID, null);
        }
    }
}

/** `Checks`: the application's checks, hook runs and staff tasks, with override and re-run. */
@RegisterClass(BaseSpaceTab, 'credentialing:checks')
@Component({
    standalone: true,
    selector: 'bizapps-cred-checks-space-tab',
    imports: [SharedGenericModule, MJEmptyStateComponent, ChecksPanelComponent],
    template: `
        <div class="cred-tab">
            @if (Loading) {
                <mj-loading Text="Loading checks..."></mj-loading>
            } @else if (!CanSeeTeamSide) {
                <mj-empty-state Icon="fa-solid fa-lock" [Message]="TeamOnly" Role="status"></mj-empty-state>
            } @else if (Bundle?.Staff; as staff) {
                <bizapps-cred-checks-panel
                    [Provider]="ProviderToUse"
                    [ApplicationID]="staff.Detail.Application.ApplicationID"
                    [Checks]="staff.Detail.Checks"
                    [HookRuns]="staff.Detail.HookRuns"
                    [StaffTasks]="staff.Detail.StaffTasks"
                    [HasMissingGateRun]="staff.Detail.HasMissingGateRun ?? false"
                    (Changed)="Reload()"
                    (RefreshRequested)="Reload()">
                </bizapps-cred-checks-panel>
            } @else {
                <mj-empty-state Icon="fa-solid fa-shield-halved" Message="The checks of this application could not be loaded." Role="status"></mj-empty-state>
            }
        </div>
    `,
    styles: [CREDENTIALING_TAB_STYLES],
})
export class ChecksSpaceTabComponent extends CredentialingSpaceTabBase {
    public readonly TeamOnly = TEAM_ONLY_MESSAGE;
}

/** `Conditions`: the decision conditions with status and due dates; changes go through the Decision tab. */
@RegisterClass(BaseSpaceTab, 'credentialing:conditions')
@Component({
    standalone: true,
    selector: 'bizapps-cred-conditions-space-tab',
    imports: [SharedGenericModule, MJButtonDirective, MJEmptyStateComponent],
    template: `
        <div class="cred-tab">
            @if (Loading) {
                <mj-loading Text="Loading conditions..."></mj-loading>
            } @else if (!CanSeeTeamSide) {
                <mj-empty-state Icon="fa-solid fa-lock" [Message]="TeamOnly" Role="status"></mj-empty-state>
            } @else if (Bundle?.Staff; as staff) {
                <section class="cred-tab__section" aria-label="Decision conditions">
                    <div class="cred-tab__row">
                        <h3 class="cred-tab__title">Conditions ({{ staff.Conditions.length }})</h3>
                        <button mjButton Variant="outline" type="button" (click)="OpenDecision()">Open the decision</button>
                    </div>
                    @if (staff.Conditions.length === 0) {
                        <p class="cred-tab__muted">No conditions are attached to this application's decision.</p>
                    } @else {
                        <ul class="cred-tab__list">
                            @for (cond of staff.Conditions; track cond.ConditionID) {
                                <li class="cred-tab__row">
                                    <span>
                                        {{ cond.Body }}
                                        @if (cond.StandardCodes.length > 0) { <span class="cred-tab__muted"> · {{ cond.StandardCodes.join(', ') }}</span> }
                                        @if (cond.ResolutionNote) { <span class="cred-tab__muted"> · {{ cond.ResolutionNote }}</span> }
                                    </span>
                                    <span>
                                        <span class="cred-tab__badge" [class.cred-tab__badge--danger]="cond.IsOverdue">{{ cond.IsOverdue ? 'Overdue' : cond.Status }}</span>
                                        <span class="cred-tab__muted"> Due {{ Date(cond.DueOn) }}</span>
                                    </span>
                                </li>
                            }
                        </ul>
                    }
                </section>
            } @else {
                <mj-empty-state Icon="fa-solid fa-clipboard-list" Message="The conditions of this application could not be loaded." Role="status"></mj-empty-state>
            }
        </div>
    `,
    styles: [CREDENTIALING_TAB_STYLES],
})
export class ConditionsSpaceTabComponent extends CredentialingSpaceTabBase {
    public readonly TeamOnly = TEAM_ONLY_MESSAGE;

    public Date(iso: string | null): string {
        return FormatShortDate(iso) ?? '';
    }

    public OpenDecision(): void {
        void this.data.OpenSpaceTab(this.SpaceId, CredentialingTabKey.Decision);
    }
}

/** `History`: stage changes, clock pauses, and the application's record change history. */
@RegisterClass(BaseSpaceTab, 'credentialing:history')
@Component({
    standalone: true,
    selector: 'bizapps-cred-history-space-tab',
    imports: [SharedGenericModule, MJEmptyStateComponent, RecordHistoryComponent],
    template: `
        <div class="cred-tab">
            @if (Loading) {
                <mj-loading Text="Loading history..."></mj-loading>
            } @else if (!CanSeeTeamSide) {
                <mj-empty-state Icon="fa-solid fa-lock" [Message]="TeamOnly" Role="status"></mj-empty-state>
            } @else if (Bundle?.Staff; as staff) {
                <section class="cred-tab__section" aria-label="Stage history">
                    <h3 class="cred-tab__title">Stage changes</h3>
                    @if (staff.Detail.StageHistory.length === 0) {
                        <p class="cred-tab__muted">No stage transitions recorded yet.</p>
                    } @else {
                        <ul class="cred-tab__list">
                            @for (item of staff.Detail.StageHistory; track item.StageChangeID) {
                                <li class="cred-tab__row">
                                    <span><strong>{{ item.FromStatus }} → {{ item.ToStatus }}</strong>@if (item.Note) { <span class="cred-tab__muted"> · {{ item.Note }}</span> }</span>
                                    <span class="cred-tab__muted">{{ item.ChangedByName }} · {{ Date(item.ChangedAt) }}</span>
                                </li>
                            }
                        </ul>
                    }
                </section>
                <section class="cred-tab__section" aria-label="Clock pauses">
                    <h3 class="cred-tab__title">Information requests &amp; clock pauses</h3>
                    @if (staff.Detail.Pauses.length === 0) {
                        <p class="cred-tab__muted">No clock pauses recorded.</p>
                    } @else {
                        <ul class="cred-tab__list">
                            @for (pause of staff.Detail.Pauses; track pause.ClockPauseID) {
                                <li class="cred-tab__row">
                                    <span>{{ pause.Reason }} @if (!pause.ResumedAt) { <span class="cred-tab__badge cred-tab__badge--warn">Open</span> }</span>
                                    <span class="cred-tab__muted">{{ pause.PausedDays }}d · paused {{ Date(pause.PausedAt) }}@if (pause.ResumedAt) { · resumed {{ Date(pause.ResumedAt) }} }</span>
                                </li>
                            }
                        </ul>
                    }
                </section>
                <bizapps-cred-record-history
                    [Provider]="ProviderToUse"
                    Entity="Application"
                    [RecordID]="staff.Detail.Application.ApplicationID"
                    Title="Application change history">
                </bizapps-cred-record-history>
            } @else {
                <mj-empty-state Icon="fa-solid fa-clock-rotate-left" Message="The history of this application could not be loaded." Role="status"></mj-empty-state>
            }
        </div>
    `,
    styles: [CREDENTIALING_TAB_STYLES],
})
export class HistorySpaceTabComponent extends CredentialingSpaceTabBase {
    public readonly TeamOnly = TEAM_ONLY_MESSAGE;

    public Date(iso: string | null): string {
        return FormatShortDate(iso) ?? '';
    }
}

/** `Review workspace` of a sealed review space: the reviewer workspace on the space's application. */
@RegisterClass(BaseSpaceTab, 'credentialing:review-workspace')
@Component({
    standalone: true,
    selector: 'bizapps-cred-review-workspace-space-tab',
    imports: [SharedGenericModule, MJEmptyStateComponent, ReviewWorkspacePage],
    template: `
        <div class="cred-tab">
            @if (Loading) {
                <mj-loading Text="Loading the review workspace..."></mj-loading>
            } @else if (Bundle?.ApplicationID && CanSeeTeamSide) {
                <bizapps-cred-review-workspace [Provider]="ProviderToUse" [ApplicationID]="Bundle!.ApplicationID" [RefreshKey]="RefreshKey"></bizapps-cred-review-workspace>
            } @else {
                <mj-empty-state Icon="fa-solid fa-lock" Message="The review workspace is for the review team and staff." Role="status"></mj-empty-state>
            }
        </div>
    `,
    styles: [CREDENTIALING_TAB_STYLES],
})
export class ReviewWorkspaceSpaceTabComponent extends CredentialingSpaceTabBase {}
