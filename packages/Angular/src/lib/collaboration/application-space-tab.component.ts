import { ChangeDetectorRef, Component, type OnChanges, type OnInit, type SimpleChanges, inject } from '@angular/core';
import { RunView } from '@memberjunction/core';
import { EscapeSQLString, UUIDsEqual } from '@memberjunction/global';
import { ApplicationManager } from '@memberjunction/ng-base-application';
import { NavigationService } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { BaseSpaceTab } from '@mj-biz-apps/collaboration-ng-widgets';
import {
    GetApplicationDetailOperation,
    GetMyAssignmentsOperation,
    GetReviewWorkspaceOperation,
    NOT_FOUND_REASON,
} from '@mj-biz-apps/credentialing-core';
import { CredentialingRole } from '../application/area-nav';
import { StandingService } from '../shared/standing.service';
import {
    ApplicationIDForSpace,
    type ApplicationSpaceTabView,
    BuildReviewerSpaceTabView,
    BuildStaffSpaceTabView,
    type SpaceRootRow,
} from './application-space-tab.model';
import { NavigateBackToCredentialing } from './team-space-navigation';

const SPACES_ENTITY = 'MJ_BizApps_Collaboration: Spaces';

/**
 * Contributed `Application` tab rendered inside BizApps Collaboration for Credentialing spaces.
 * Resolves the space to its Credentialing application (the application space is the application, IS-A; the panel
 * and team spaces sit under it), loads either
 * `GetApplicationDetail` (staff) or `GetReviewWorkspace` (reviewer) by the viewer's standing,
 * and shows status, stage, due dates, and a link back to Credentialing.
 */
@Component({
    standalone: true,
    selector: 'bizapps-cred-application-space-tab',
    imports: [SharedGenericModule, MJAlertComponent, MJButtonDirective, MJEmptyStateComponent],
    templateUrl: './application-space-tab.component.html',
    styleUrls: ['./application-space-tab.component.scss'],
})
export class ApplicationSpaceTabComponent extends BaseSpaceTab implements OnInit, OnChanges {
    private readonly cdr = inject(ChangeDetectorRef);
    private readonly appManager = inject(ApplicationManager, { optional: true });
    private readonly navigation = inject(NavigationService, { optional: true });
    private loadEpoch = 0;

    public IsLoading = false;
    public ErrorMessage = '';
    public EmptyTitle = '';
    public EmptyMessage = '';
    public NavigationError = '';
    public View: ApplicationSpaceTabView | null = null;

    public ngOnInit(): void {
        void this.load();
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (changes['SpaceId'] && !changes['SpaceId'].firstChange) {
            void this.load();
        }
    }

    public async OpenInCredentialing(): Promise<void> {
        if (!this.View) {
            return;
        }
        this.NavigationError = '';
        const opened = await NavigateBackToCredentialing(
            this.appManager,
            this.navigation,
            this.View.Audience,
            this.View.ApplicationID,
        );
        if (!opened) {
            this.NavigationError = 'Credentialing could not be opened from this workspace.';
            this.cdr.markForCheck();
        }
    }

    private async load(): Promise<void> {
        const epoch = ++this.loadEpoch;
        const spaceID = (this.SpaceId ?? '').trim();
        this.View = null;
        this.ErrorMessage = '';
        this.EmptyTitle = '';
        this.EmptyMessage = '';
        this.NavigationError = '';

        if (!spaceID) {
            this.IsLoading = false;
            this.EmptyTitle = 'No application selected';
            this.EmptyMessage = 'Open a team space to view its application summary.';
            this.cdr.markForCheck();
            return;
        }

        this.IsLoading = true;
        this.cdr.markForCheck();

        try {
            const rv = RunView.FromMetadataProvider(this.ProviderToUse);
            const spaceRes = await rv.RunView<SpaceRootRow>({
                EntityName: SPACES_ENTITY,
                ExtraFilter: `ID = '${EscapeSQLString(spaceID)}'`,
                Fields: ['ID', 'RootParentID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            });
            if (epoch !== this.loadEpoch) {
                return;
            }
            if (!spaceRes.Success) {
                this.ErrorMessage = spaceRes.ErrorMessage || 'Could not resolve the application of this space.';
                return;
            }

            const space = spaceRes.Results?.[0];
            const applicationID = space != null ? ApplicationIDForSpace(space) : null;
            if (!applicationID) {
                this.EmptyTitle = 'Application unavailable';
                this.EmptyMessage = 'This space belongs to no application you can open.';
                return;
            }

            const standing = await StandingService.ForProvider(this.ProviderToUse).Load();
            if (epoch !== this.loadEpoch) {
                return;
            }

            const isStaff =
                standing.StaffOrganizations.length > 0 &&
                standing.RoleNames.some((r) => r.trim().toLowerCase() === CredentialingRole.Staff.toLowerCase());
            const isReviewer = standing.RoleNames.some(
                (r) => r.trim().toLowerCase() === CredentialingRole.Reviewer.toLowerCase(),
            );

            if (isStaff) {
                const detailRes = await new GetApplicationDetailOperation().Execute(
                    { ApplicationID: applicationID },
                    { provider: this.ProviderToUse },
                );
                if (epoch !== this.loadEpoch) {
                    return;
                }
                if (detailRes.Success && detailRes.Output) {
                    this.View = BuildStaffSpaceTabView(detailRes.Output);
                    return;
                }
                if (detailRes.ErrorMessage !== NOT_FOUND_REASON) {
                    this.ErrorMessage = detailRes.ErrorMessage || 'Could not load application details.';
                    return;
                }
            }

            if (isReviewer) {
                const [wsRes, assignmentsRes] = await Promise.all([
                    new GetReviewWorkspaceOperation().Execute(
                        { ApplicationID: applicationID, SectionID: null },
                        { provider: this.ProviderToUse },
                    ),
                    new GetMyAssignmentsOperation()
                        .Execute({}, { provider: this.ProviderToUse })
                        .catch(() => null),
                ]);
                if (epoch !== this.loadEpoch) {
                    return;
                }
                if (wsRes.Success && wsRes.Output) {
                    const assignment =
                        assignmentsRes?.Success && assignmentsRes.Output
                            ? (assignmentsRes.Output.Assignments.find((a) =>
                                  UUIDsEqual(a.ApplicationID, applicationID),
                              ) ?? null)
                            : null;
                    this.View = BuildReviewerSpaceTabView(applicationID, wsRes.Output, assignment);
                    return;
                }
                if (wsRes.ErrorMessage !== NOT_FOUND_REASON) {
                    this.ErrorMessage = wsRes.ErrorMessage || 'Could not load review workspace summary.';
                    return;
                }
            }

            this.EmptyTitle = 'Application not available';
            this.EmptyMessage = 'You do not have Credentialing standing on this application.';
        } catch (err: unknown) {
            if (epoch !== this.loadEpoch) {
                return;
            }
            this.ErrorMessage = err instanceof Error ? err.message : String(err);
        } finally {
            if (epoch === this.loadEpoch) {
                this.IsLoading = false;
                this.cdr.markForCheck();
            }
        }
    }
}
