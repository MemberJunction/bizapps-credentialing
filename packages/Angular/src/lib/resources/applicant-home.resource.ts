/**
 * Applicant home — the Applicant area's My Applications tab, rendered in MJ Explorer.
 *
 * Guarded by {@link CredentialingAreaResource}: only a holder of Credentialing Applicant opens it.
 * Carries `subjectId` on the URL via `UpdateQueryParams`. `Open application` opens the application's Collaboration
 * space (space ID = application ID); `Continue` / `View` still route to the `Standards` nav item with `subjectId` and
 * `applicationId`.
 */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, ViewChild, inject } from '@angular/core';
import { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import { ApplicationManager } from '@memberjunction/ng-base-application';
import { BaseResourceComponent } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJEmptyStateComponent,
    MJPageBodyComponent,
    MJPageHeaderComponent,
    MJPageLayoutComponent,
} from '@memberjunction/ng-ui-components';
import {
    MJBadgeComponent,
    MJCardBodyDirective,
    MJCardComponent,
    MJCardHeaderDirective,
    MJIconComponent,
    MJRowComponent,
    MJRowContentDirective,
    MJRowLeadingDirective,
    MJRowTrailingDirective,
    MJStatTileComponent,
    MJSurfaceBodyDirective,
    MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import type { MyApplication, MySubject } from '@mj-biz-apps/credentialing-core';
import { CredentialingResource, type Standing } from '../application/area-nav';
import { MyApplicationsPage, type OpenApplicationIntent } from '../applicant/my-applications/my-applications.page';
import { NavigateToTeamSpace } from '../collaboration/team-space-navigation';
import { StandingService } from '../shared/standing.service';
import { SUBJECT_ID_PARAM } from '../shared/subject-context.service';
import { AREA_NOT_AVAILABLE_MESSAGE, AreaResourceGuard, type AreaResourceState } from './credentialing-area-resource';

/** Summary metrics derived from the applicant's standing and loaded subjects/applications. */
export interface ApplicantHomeSummary {
    SubjectCount: number;
    ApplicationCount: number;
    DraftCount: number;
    ActiveCount: number;
}

@RegisterClass(BaseResourceComponent, 'CredentialingApplicantHomeResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-applicant-home-resource',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        SharedGenericModule,
        MJAlertComponent,
        MJEmptyStateComponent,
        MJPageLayoutComponent,
        MJPageHeaderComponent,
        MJPageBodyComponent,
        MJSurfaceComponent,
        MJSurfaceBodyDirective,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJStatTileComponent,
        MJBadgeComponent,
        MJRowComponent,
        MJRowLeadingDirective,
        MJRowContentDirective,
        MJRowTrailingDirective,
        MJIconComponent,
        MyApplicationsPage,
    ],
    template: `
        <mj-page-layout>
            <mj-page-header
                Title="My Applications"
                Icon="fa-solid fa-file-signature"
                Subtitle="Track active applications, review progress, and continue submissions.">
                @if (State === 'Open') {
                    <div meta class="cred-resource-meta">
                        <mj-badge Tone="info" Variant="subtle" Size="sm" [Pill]="true">
                            {{ ActiveSubjectLabel }}
                        </mj-badge>
                        <mj-badge Tone="neutral" Variant="outline" Size="sm" [Pill]="true">
                            {{ Summary.ApplicationCount }} {{ Summary.ApplicationCount === 1 ? 'application' : 'applications' }}
                        </mj-badge>
                    </div>
                }
            </mj-page-header>
            <mj-page-body>
                <mj-surface class="cred-resource-hero" Level="bare" Frameless Padding="none">
                    <div mjSurfaceBody class="cred-resource-stack">
                        @switch (State) {
                            @case ('Loading') {
                                <mj-loading Text="Loading..."></mj-loading>
                            }
                            @case ('NotAvailable') {
                                <mj-card Level="base" Padding="md" Gap="sm">
                                    <div mjCardBody>
                                        <mj-empty-state Icon="fa-solid fa-lock" [Message]="NotAvailableMessage" Role="status"></mj-empty-state>
                                    </div>
                                </mj-card>
                            }
                            @case ('Error') {
                                <mj-card Level="base" Tone="danger" Padding="md" Gap="sm">
                                    <div mjCardBody>
                                        <mj-alert Variant="error" Title="My Applications could not load" [Message]="ErrorMessage"></mj-alert>
                                    </div>
                                </mj-card>
                            }
                            @case ('Open') {
                                <mj-card class="cred-resource-kpi-card" Level="bare" Frameless Padding="none" Gap="sm">
                                    <div mjCardBody class="cred-kpi-grid">
                                        <mj-stat-tile
                                            Label="Applicant records"
                                            [Value]="Summary.SubjectCount"
                                            IconName="user"
                                            IconTone="info"
                                            BadgeText="Portal"
                                            BadgeTone="info"
                                            Size="sm">
                                        </mj-stat-tile>
                                        <mj-stat-tile
                                            Label="Applications"
                                            [Value]="Summary.ApplicationCount"
                                            IconName="activity"
                                            IconTone="neutral"
                                            BadgeText="Total"
                                            BadgeTone="neutral"
                                            Size="sm">
                                        </mj-stat-tile>
                                        <mj-stat-tile
                                            Label="In progress"
                                            [Value]="Summary.DraftCount"
                                            IconName="info"
                                            IconTone="warning"
                                            BadgeText="Draft"
                                            BadgeTone="warning"
                                            Size="sm">
                                        </mj-stat-tile>
                                        <mj-stat-tile
                                            Label="Submitted & decided"
                                            [Value]="Summary.ActiveCount"
                                            IconName="check"
                                            IconTone="success"
                                            BadgeText="Active"
                                            BadgeTone="success"
                                            Size="sm">
                                        </mj-stat-tile>
                                    </div>
                                </mj-card>

                                <mj-card class="cred-resource-status-card" Level="base" Padding="sm" Gap="xs">
                                    <div mjCardHeader class="cred-resource-section-head">
                                        <mj-icon Name="info" Size="sm" Tone="info" [Decorative]="true"></mj-icon>
                                        <span class="cred-resource-section-title">Applicant workspace</span>
                                    </div>
                                    <div mjCardBody class="cred-resource-rows">
                                        <mj-row Density="sm" [Interactive]="true" (AfterSelect)="OpenStandardsNav()">
                                            <span mjRowLeading>
                                                <i class="fa-solid fa-list-check" aria-hidden="true"></i>
                                            </span>
                                            <span mjRowContent>Standards &amp; self-assessment responses</span>
                                            <span mjRowTrailing>
                                                <mj-badge Tone="info" Variant="subtle" Size="xs" [Pill]="true">
                                                    {{ Summary.DraftCount > 0 ? Summary.DraftCount + ' draft' : 'Standards' }}
                                                </mj-badge>
                                            </span>
                                        </mj-row>
                                        <mj-row Density="sm" [Interactive]="true" (AfterSelect)="OpenDocumentsNav()">
                                            <span mjRowLeading>
                                                <i class="fa-solid fa-folder-open" aria-hidden="true"></i>
                                            </span>
                                            <span mjRowContent>Evidence documents &amp; attestations</span>
                                            <span mjRowTrailing>
                                                <mj-badge Tone="neutral" Variant="outline" Size="xs" [Pill]="true">Documents</mj-badge>
                                            </span>
                                        </mj-row>
                                    </div>
                                </mj-card>

                                <mj-surface class="cred-resource-content" Level="bare" Frameless Padding="none">
                                    <div mjSurfaceBody>
                                        <bizapps-cred-my-applications
                                            [Provider]="Provider"
                                            [QueryParams]="QueryParams"
                                            [RefreshKey]="RefreshKey"
                                            (SubjectSelected)="OnSubjectSelected($event)"
                                            (OpenApplication)="OnOpenApplication($event)"
                                            (OpenSpace)="OnOpenSpace($event)"
                                            (OpenTeamReport)="OnOpenTeamReport($event)">
                                        </bizapps-cred-my-applications>
                                    </div>
                                </mj-surface>
                            }
                        }
                    </div>
                </mj-surface>
            </mj-page-body>
        </mj-page-layout>
    `,
    styles: [`
        :host { display: block; width: 100%; height: 100%; }
        .cred-resource-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--mj-space-2); }
        .cred-resource-stack { display: flex; flex-direction: column; gap: var(--mj-space-4); }
        .cred-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: var(--mj-space-3); }
        .cred-resource-section-head { display: flex; align-items: center; gap: var(--mj-space-2); }
        .cred-resource-section-title { font-size: var(--mj-text-sm); font-weight: var(--mj-font-semibold); color: var(--mj-text-primary); }
        .cred-resource-rows { display: flex; flex-direction: column; gap: var(--mj-space-1); }
    `],
})
export class CredentialingApplicantHomeResource extends BaseResourceComponent implements OnInit {
    private readonly cdr = inject(ChangeDetectorRef, { optional: true });
    private readonly appManager = inject(ApplicationManager, { optional: true });
    private readonly areaGuard = new AreaResourceGuard();
    public QueryParams: Record<string, string> = {};
    public StandingSnapshot: Standing | null = null;
    public SubjectsOverride: readonly MySubject[] | null = null;

    @ViewChild(MyApplicationsPage) public MyApplicationsRef?: MyApplicationsPage;

    public get State(): AreaResourceState {
        return this.areaGuard.State;
    }

    public get ErrorMessage(): string {
        return this.areaGuard.ErrorMessage;
    }

    public readonly NotAvailableMessage = AREA_NOT_AVAILABLE_MESSAGE;

    public get RefreshKey(): number {
        return this.areaGuard.RefreshKey;
    }

    override ngOnInit(): void {
        super.ngOnInit();
        this.areaGuard.BindReattach(this.navigationService, this, this.destroy$, () =>
            this.areaGuard.OnReattached(() => this.cdr?.markForCheck()),
        );
        void this.areaGuard.GuardAndOpen({
            driverClass: CredentialingResource.ApplicantHome,
            standingLoader: () => StandingService.ForProvider(this.ProviderToUse),
            onOpen: async (standing: Standing) => {
                this.StandingSnapshot = standing;
                this.QueryParams = this.GetQueryParams();
            },
            onFinally: () => {
                this.cdr?.markForCheck();
                this.NotifyLoadComplete();
            },
        });
    }

    public get SubjectsList(): readonly MySubject[] {
        if (this.SubjectsOverride !== null) {
            return this.SubjectsOverride;
        }
        return this.MyApplicationsRef?.Subjects ?? [];
    }

    public get ActiveSubject(): MySubject | null {
        const view = this.MyApplicationsRef?.View;
        if (view?.Kind === 'Applications') {
            return view.Subject;
        }
        const subjects = this.SubjectsList;
        return subjects.length === 1 ? subjects[0] : null;
    }

    public get ActiveSubjectLabel(): string {
        if (this.ActiveSubject) {
            return this.ActiveSubject.DisplayName;
        }
        return this.Summary.SubjectCount > 1 ? 'Multiple applicant records' : 'Applicant portal';
    }

    public get Summary(): ApplicantHomeSummary {
        const subjects = this.SubjectsList;
        const subjectCount = subjects.length > 0 ? subjects.length : (this.StandingSnapshot?.SubjectCount ?? 0);
        const applications: readonly MyApplication[] = this.ActiveSubject
            ? this.ActiveSubject.Applications
            : subjects.flatMap((subject) => subject.Applications);
        let draftCount = 0;
        let activeCount = 0;
        for (const app of applications) {
            if (app.Status === 'Draft') {
                draftCount++;
            } else if (app.Status !== 'Withdrawn') {
                activeCount++;
            }
        }
        return {
            SubjectCount: subjectCount,
            ApplicationCount: applications.length,
            DraftCount: draftCount,
            ActiveCount: activeCount,
        };
    }

    public OnSubjectSelected(subjectId: string | null): void {
        const next = { ...this.QueryParams };
        if (subjectId) {
            next[SUBJECT_ID_PARAM] = subjectId;
        } else {
            delete next[SUBJECT_ID_PARAM];
        }
        this.QueryParams = next;
        this.UpdateQueryParams({ [SUBJECT_ID_PARAM]: subjectId });
    }

    public OnOpenApplication(intent: OpenApplicationIntent): void {
        void this.navigationService?.OpenNavItemByName('Standards', undefined, undefined, {
            queryParams: {
                [SUBJECT_ID_PARAM]: intent.SubjectID,
                applicationId: intent.ApplicationID,
            },
        });
    }

    /** Opens the application's space (its ID is the application's); falls back to the Standards page when it cannot. */
    public async OnOpenSpace(intent: OpenApplicationIntent): Promise<void> {
        const opened = await NavigateToTeamSpace(this.appManager, this.navigationService, intent.ApplicationID);
        if (!opened) {
            this.OnOpenApplication(intent);
        }
    }

    public OnOpenTeamReport(intent: OpenApplicationIntent): void {
        void this.navigationService?.OpenNavItemByName('Standards', undefined, undefined, {
            queryParams: {
                [SUBJECT_ID_PARAM]: intent.SubjectID,
                applicationId: intent.ApplicationID,
                view: 'report',
            },
        });
    }

    public OpenStandardsNav(): void {
        const subject = this.ActiveSubject;
        void this.navigationService?.OpenNavItemByName(
            'Standards',
            undefined,
            undefined,
            subject ? { queryParams: { [SUBJECT_ID_PARAM]: subject.SubjectID } } : undefined,
        );
    }

    public OpenDocumentsNav(): void {
        const subject = this.ActiveSubject;
        void this.navigationService?.OpenNavItemByName(
            'Documents',
            undefined,
            undefined,
            subject ? { queryParams: { [SUBJECT_ID_PARAM]: subject.SubjectID } } : undefined,
        );
    }

    protected override OnQueryParamsChanged(params: Record<string, string>, _source: 'popstate' | 'deeplink'): void {
        this.QueryParams = params;
        this.cdr?.markForCheck();
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'My Applications';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-file-signature';
    }
}

/** Tree-shaking anchor, called by the client bootstrap. */
export function LoadCredentialingApplicantHomeResource(): void {
    void CredentialingApplicantHomeResource;
}
