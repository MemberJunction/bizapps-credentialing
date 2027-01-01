/**
 * Applicant My Credentials resource (FR-12.4) — guarded by {@link CredentialingAreaResource} and
 * {@link ApplicantSubjectResource}. Hosts My Credentials for the active subject and keeps `subjectId`
 * synchronized with the URL.
 */
import { Component } from '@angular/core';
import { ResourceData } from '@memberjunction/core-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseResourceComponent } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import type { MySubject } from '@mj-biz-apps/credentialing-core';
import { MyCredentialsPage } from '../applicant/credentials/my-credentials.page';
import { CredentialingResource } from '../application/area-nav';
import { ApplicantSubjectResource } from './applicant-subject-resource';

@RegisterClass(BaseResourceComponent, 'CredentialingApplicantCredentialsResource')
@Component({
    standalone: true,
    selector: 'bizapps-cred-applicant-credentials-resource',
    imports: [SharedGenericModule, MJAlertComponent, MJEmptyStateComponent, MyCredentialsPage],
    template: `
        <div class="cred-resource">
            @switch (State) {
                @case ('Loading') {
                    <mj-loading Text="Loading My Credentials..."></mj-loading>
                }
                @case ('NotAvailable') {
                    <mj-empty-state Icon="fa-solid fa-lock" [Message]="NotAvailableMessage" Role="status"></mj-empty-state>
                }
                @case ('Error') {
                    <mj-alert Variant="error" Title="My Credentials could not load" [Message]="ErrorMessage"></mj-alert>
                }
                @case ('Open') {
                    @if (Resolution.Kind === 'PickSubject') {
                        <section class="cred-picker" aria-labelledby="cred-credentials-picker-heading">
                            <h1 id="cred-credentials-picker-heading" class="cred-picker__title">{{ PickerHeading }}</h1>
                            <ul class="cred-picker__list">
                                @for (subject of Resolution.Subjects; track subject.SubjectID) {
                                    <li>
                                        <button type="button" class="cred-picker__btn" (click)="SelectSubject(subject)">
                                            {{ subject.DisplayName }}
                                        </button>
                                    </li>
                                }
                            </ul>
                        </section>
                    } @else if (ActiveSubject) {
                        <bizapps-cred-my-credentials [Provider]="Provider" [Subject]="ActiveSubject"></bizapps-cred-my-credentials>
                    }
                }
            }
        </div>
    `,
    styles: [`
        :host { display: block; width: 100%; height: 100%; }
        .cred-resource { height: 100%; padding: var(--mj-space-6); box-sizing: border-box; color: var(--mj-text-primary); overflow: auto; }
        .cred-picker__title { margin: 0 0 var(--mj-space-3); font-size: var(--mj-text-xl, 1.25rem); }
        .cred-picker__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--mj-space-2); max-width: 36rem; }
        .cred-picker__btn { width: 100%; min-height: 44px; padding: var(--mj-space-3); text-align: left; border: 1px solid var(--mj-border-default); border-radius: var(--mj-radius-md, 6px); background: var(--mj-bg-surface); color: var(--mj-text-primary); cursor: pointer; }
    `],
})
export class CredentialingApplicantCredentialsResource extends ApplicantSubjectResource {
    public ActiveSubject: MySubject | null = null;

    protected get DriverClass(): string {
        return CredentialingResource.ApplicantCredentials;
    }

    protected override async OnSubjectResolved(subject: MySubject, _params: Record<string, string>): Promise<void> {
        this.ActiveSubject = subject;
    }

    async GetResourceDisplayName(_data: ResourceData): Promise<string> {
        return 'My Credentials';
    }

    async GetResourceIconClass(_data: ResourceData): Promise<string> {
        return 'fa-solid fa-award';
    }
}

/** Tree-shaking anchor, called by the client bootstrap. */
export function LoadCredentialingApplicantCredentialsResource(): void {
    void CredentialingApplicantCredentialsResource;
}
