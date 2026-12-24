/**
 * Custom form override for `MJ_BizApps_Credentialing: Applications` — where every credentialing
 * notification lands when clicked (review plan Task 11; `docs/dev-instance.md`, "Where a
 * notification lands").
 *
 * `UserNotificationsComponent` in MJ Explorer 6.2.2 opens a `Records` notification with
 * `OpenEntityRecord(<configuration.Entity>, key)`. Credentialing's notifications name this entity and
 * carry their target screen and records under `CredentialingTarget` in the same configuration. The
 * key reaches this form empty (`SimpleLoadFromURLSegment` drops a bare UUID and the `/new` route
 * opens), so the form finds the notification just clicked in `SharedService.UserNotifications`
 * (`PickClickedNotification`), opens its target screen in the Credentialing application for the
 * user's audience (`LandingFor` — staff, reviewer, committee or applicant alike; a screen the user
 * does not have opens their default screen), and closes the temporary record tab. A record opened by
 * ID (a saved application) opens Staff's Pipeline as before.
 */
import { Component, inject } from '@angular/core';
import { Metadata } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { ApplicationManager, WorkspaceStateManager } from '@memberjunction/ng-base-application';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import { NavigationService, SharedService } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingApplicationEntity } from '@mj-biz-apps/credentialing-entities';
import { CredentialingRole } from '../../application/area-nav';
import { LandingFor, PickClickedNotification, TargetOf } from '../../application/notification-landing';
import { StandingService } from '../../shared/standing.service';
import { PIPELINE_APPLICATION_CONFIG_KEY } from './pipeline-data';

@RegisterClass(BaseFormComponent, CredentialingEntity.Application, 100)
@Component({
    standalone: true,
    selector: 'bizapps-cred-application-record-redirect-form',
    imports: [SharedGenericModule, MJEmptyStateComponent],
    template: `
        <div class="cred-record-redirect">
            @if (Redirecting) {
                <mj-loading Text="Opening Credentialing..."></mj-loading>
            } @else {
                <mj-empty-state
                    Icon="fa-solid fa-inbox"
                    Title="Application record"
                    Message="Open Credentialing to see what this notification is about."
                    Role="status">
                </mj-empty-state>
            }
        </div>
    `,
    styles: [`:host { display: block; height: 100%; } .cred-record-redirect { padding: var(--mj-space-6, 1.5rem); }`],
})
export class ApplicationRecordRedirectFormComponent extends BaseFormComponent {
    private readonly appManager = inject(ApplicationManager, { optional: true });
    private readonly navigation = inject(NavigationService, { optional: true });
    private readonly workspace = inject(WorkspaceStateManager, { optional: true });

    public override record!: mjBizAppsCredentialingApplicationEntity;
    public Redirecting: boolean = false;

    public override async ngOnInit(): Promise<void> {
        await super.ngOnInit();
        if (!this.navigation) {
            return;
        }
        const standing = await StandingService.ForProvider(Metadata.Provider).Load();
        const credApp = this.appManager?.GetAppByName('Credentialing');
        const savedID = this.record?.IsSaved ? this.record.ID?.trim() || null : null;
        const clicked = savedID == null ? PickClickedNotification(this.notificationCandidates(), new Date()) : null;
        const target = clicked != null ? TargetOf(clicked.Configuration) : null;
        const landing =
            savedID != null && standing.RoleNames.includes(CredentialingRole.Staff) && standing.StaffOrganizations.length > 0
                ? { Label: 'Pipeline', QueryParams: { applicationId: savedID }, IsFallback: false }
                : LandingFor(target, standing);
        if (landing == null) {
            return;
        }
        this.Redirecting = true;
        try {
            const applicationID = landing.QueryParams['applicationId'];
            const configuration: Record<string, string> =
                landing.Label === 'Pipeline' && applicationID ? { ...landing.QueryParams, [PIPELINE_APPLICATION_CONFIG_KEY]: applicationID } : { ...landing.QueryParams };
            await this.navigation.OpenNavItemByName(landing.Label, configuration, credApp?.ID, { queryParams: landing.QueryParams });
            this.closeApplicationRecordTabs();
        } finally {
            this.Redirecting = false;
        }
    }

    /** The user's notifications, as the landing rules read them. */
    private notificationCandidates(): Array<{ Unread: boolean; Dirty: boolean; ReadAt: Date | null; UpdatedAt: Date | null; ResourceConfiguration: string | null; Configuration: string | null }> {
        return SharedService.UserNotifications.map((n) => ({
            Unread: Boolean(n.Unread),
            Dirty: n.Dirty,
            ReadAt: n.ReadAt ?? null,
            UpdatedAt: n.__mj_UpdatedAt ?? null,
            ResourceConfiguration: n.ResourceConfiguration ?? null,
            Configuration: n.ResourceConfiguration ?? null,
        }));
    }

    private closeApplicationRecordTabs(): void {
        const tabs = this.workspace?.GetConfiguration()?.tabs ?? [];
        for (const tab of tabs) {
            if (tab.configuration?.['Entity'] === CredentialingEntity.Application) {
                this.workspace?.CloseTab(tab.id);
            }
        }
    }
}

/** Tree-shaking anchor, called by the client bootstrap. */
export function LoadApplicationRecordRedirectForm(): void {
    void ApplicationRecordRedirectFormComponent;
}
