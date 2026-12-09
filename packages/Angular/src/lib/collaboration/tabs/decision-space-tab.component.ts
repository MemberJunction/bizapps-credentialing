import { Component } from '@angular/core';
import { RegisterClass } from '@memberjunction/global';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { BaseSpaceTab } from '@mj-biz-apps/collaboration-ng-widgets';
import { DecisionPanelComponent } from '../../staff/pipeline/decision-panel.component';
import { EvidenceClient } from '../../shared/evidence-client';
import { FormatShortDate } from '../credentialing-space.model';
import { CREDENTIALING_TAB_STYLES, CredentialingSpaceTabBase } from './credentialing-space-tab-base';

/**
 * Shared-band `Decision` tab. The applicant sees the signed decision as it reaches them (outcome, effective date,
 * recommendations, the letter, and the conditions with their due dates); staff get the decision panel itself.
 */
@RegisterClass(BaseSpaceTab, 'credentialing:decision')
@Component({
    standalone: true,
    selector: 'bizapps-cred-decision-space-tab',
    imports: [SharedGenericModule, MJAlertComponent, MJButtonDirective, MJEmptyStateComponent, DecisionPanelComponent],
    template: `
        <div class="cred-tab">
            @if (Loading) {
                <mj-loading Text="Loading the decision..."></mj-loading>
            } @else if (Bundle?.Applicant; as applicant) {
                @if (applicant.Credential; as credential) {
                    <section class="cred-tab__section" aria-label="Decision">
                        <div class="cred-tab__row">
                            <h3 class="cred-tab__title">{{ credential.Decision?.Outcome }} — {{ credential.ProgramName }}</h3>
                            <span class="cred-tab__badge cred-tab__badge--ok">{{ credential.StandingLabel }}</span>
                        </div>
                        <p class="cred-tab__muted">
                            Credential {{ credential.CredentialNumber }}
                            @if (credential.Decision?.EffectiveDate) { · Effective {{ Date(credential.Decision?.EffectiveDate ?? null) }} }
                        </p>
                        @if ((credential.Decision?.Recommendations?.length ?? 0) > 0) {
                            <h4 class="cred-tab__title">Recommendations</h4>
                            <ul class="cred-tab__list">
                                @for (rec of credential.Decision?.Recommendations ?? []; track $index) {
                                    <li>{{ rec }}</li>
                                }
                            </ul>
                        }
                        @if (credential.Decision?.HasLetter && credential.DecisionID) {
                            <div class="cred-tab__actions">
                                <button mjButton Variant="outline" type="button" [disabled]="Downloading" (click)="DownloadLetter(credential.DecisionID!, credential.CredentialNumber)">
                                    {{ Downloading ? 'Downloading...' : 'Download decision letter' }}
                                </button>
                            </div>
                        }
                    </section>
                    <section class="cred-tab__section" aria-label="Conditions">
                        <h3 class="cred-tab__title">Conditions</h3>
                        @if (applicant.Conditions.length === 0) {
                            <p class="cred-tab__muted">This decision carries no conditions.</p>
                        } @else {
                            <ul class="cred-tab__list">
                                @for (cond of applicant.Conditions; track cond.ConditionID) {
                                    <li class="cred-tab__row">
                                        <span>{{ cond.Body }}</span>
                                        <span>
                                            <span class="cred-tab__badge" [class.cred-tab__badge--danger]="cond.IsOverdue">{{ cond.IsOverdue ? 'Overdue' : cond.Status }}</span>
                                            <span class="cred-tab__muted"> Due {{ Date(cond.DueOn) }}</span>
                                        </span>
                                    </li>
                                }
                            </ul>
                        }
                    </section>
                    @if (Error) {
                        <mj-alert Variant="error" [Message]="Error"></mj-alert>
                    }
                } @else {
                    <mj-empty-state Icon="fa-solid fa-stamp" Message="No decision has been issued on this application yet." Role="status"></mj-empty-state>
                }
            } @else if (Bundle?.Staff; as staff) {
                <bizapps-cred-decision-panel
                    [Provider]="ProviderToUse"
                    [ApplicationID]="staff.Detail.Application.ApplicationID"
                    [RefreshKey]="RefreshKey"
                    (DecisionChanged)="Reload()">
                </bizapps-cred-decision-panel>
            } @else {
                <mj-empty-state Icon="fa-solid fa-stamp" Message="The decision of this application is not available to you." Role="status"></mj-empty-state>
            }
        </div>
    `,
    styles: [CREDENTIALING_TAB_STYLES],
})
export class DecisionSpaceTabComponent extends CredentialingSpaceTabBase {
    public Downloading = false;
    public Error = '';

    public Date(iso: string | null): string {
        return FormatShortDate(iso) ?? '';
    }

    public async DownloadLetter(decisionID: string, credentialNumber: string): Promise<void> {
        this.Downloading = true;
        this.Error = '';
        this.cdr.markForCheck();
        try {
            await new EvidenceClient(this.ProviderToUse).DownloadLetter(decisionID, `Decision letter ${credentialNumber}.pdf`);
        } catch (e: unknown) {
            this.Error = e instanceof Error ? e.message : String(e);
        } finally {
            this.Downloading = false;
            this.cdr.markForCheck();
        }
    }
}
