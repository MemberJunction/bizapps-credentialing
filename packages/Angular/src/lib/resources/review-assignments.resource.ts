/**
 * Review Assignments resource — the Review area's Assignments screen, rendered in MJ Explorer.
 *
 * Guarded by {@link AreaResourceGuard}: only a holder of Credentialing Reviewer or
 * Credentialing Committee opens it.
 */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseResourceComponent } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJEmptyStateComponent,
    MJPageBodyComponent,
    MJPageLayoutComponent,
} from '@memberjunction/ng-ui-components';
import type { MyAssignment } from '@mj-biz-apps/credentialing-core';
import { CredentialingResource, CredentialingRole, type Standing } from '../application/area-nav';
import { AssignmentsPage } from '../review/assignments/assignments.page';
import { StandingService } from '../shared/standing.service';
import { AREA_NOT_AVAILABLE_MESSAGE, AreaResourceGuard, type AreaResourceState } from './credentialing-area-resource';

@RegisterClass(BaseResourceComponent, 'CredentialingReviewHomeResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-review-assignments-resource',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, MJPageLayoutComponent, MJPageBodyComponent, AssignmentsPage],
    template: `
        <mj-page-layout>
            <mj-page-body [Padding]="false">
                <div class="cred-resource">
                    @switch (State) {
                        @case ('Loading') {
                            <mj-loading Text="Loading..."></mj-loading>
                        }
                        @case ('NotAvailable') {
                            <mj-empty-state Icon="fa-solid fa-lock" [Message]="NotAvailableMessage" Role="status"></mj-empty-state>
                        }
                        @case ('Error') {
                            <mj-alert Variant="error" Title="Assignments could not load" [Message]="ErrorMessage"></mj-alert>
                        }
                        @case ('Open') {
                            <bizapps-cred-assignments
                                [Provider]="Provider"
                                [IsReviewer]="HasReviewerRole"
                                [RefreshKey]="RefreshKey"
                                (OpenWorkspace)="OnOpenWorkspace($event)">
                            </bizapps-cred-assignments>
                        }
                    }
                </div>
            </mj-page-body>
        </mj-page-layout>
    `,
    styles: [
        `:host { display: block; width: 100%; height: 100%; } .cred-resource { height: 100%; padding: var(--mj-space-6); box-sizing: border-box; overflow: auto; }`,
    ],
})
export class CredentialingReviewAssignmentsResource extends BaseResourceComponent implements OnInit {
    private readonly cdr = inject(ChangeDetectorRef, { optional: true });
    private readonly areaGuard = new AreaResourceGuard();
    public HasReviewerRole = false;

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
            driverClass: CredentialingResource.ReviewHome,
            standingLoader: () => StandingService.ForProvider(this.ProviderToUse),
            onOpen: async (standing: Standing) => {
                const wanted = CredentialingRole.Reviewer.toLowerCase();
                this.HasReviewerRole = standing.RoleNames.some((r) => r.trim().toLowerCase() === wanted);
            },
            onFinally: () => {
                this.cdr?.markForCheck();
                this.NotifyLoadComplete();
            },
        });
    }

    public OnOpenWorkspace(assignment: MyAssignment): void {
        const firstSectionID = assignment.Sections[0]?.SectionID ?? null;
        void this.navigationService?.OpenNavItemByName('Workspace', undefined, undefined, {
            // Every parameter is stated: the shell merges these into the Workspace tab's saved ones and
            // removes only a key given as null, so another application's section or standard would remain.
            queryParams: {
                applicationId: assignment.ApplicationID,
                sectionId: firstSectionID,
                standardId: null,
            },
        });
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'Assignments';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-clipboard-check';
    }
}

/** Tree-shaking anchor, called by the client bootstrap. */
export function LoadCredentialingReviewAssignmentsResource(): void {
    void CredentialingReviewAssignmentsResource;
}
