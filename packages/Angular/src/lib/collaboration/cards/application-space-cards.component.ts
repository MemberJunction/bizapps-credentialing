/**
 * Overview cards of an application space: the Shared hero (status, program, version and the applicant's "needs you"
 * list) and the Team rail card (risk signals: clock pauses, open checks, overdue tasks, open conditions, reviewer
 * coverage). The Team card renders nothing for a viewer who cannot see the Team band.
 */
import { ChangeDetectorRef, Component, Directive, type OnChanges, type OnDestroy, type OnInit, type SimpleChanges, inject } from '@angular/core';
import { RegisterClassEx } from '@memberjunction/global';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { BaseSpaceOverviewCard } from '@mj-biz-apps/collaboration-ng-widgets';
import { CREDENTIALING_SPACE_TYPES } from '@mj-biz-apps/credentialing-core';
import type { CredentialingSpaceBundle } from '../credentialing-space-bundle';
import { CredentialingSpaceDataService } from '../credentialing-space-data.service';
import type { NeedsYouItem } from '../credentialing-space.model';

@Directive()
abstract class CredentialingSpaceCardBase extends BaseSpaceOverviewCard implements OnInit, OnChanges, OnDestroy {
    protected readonly cdr = inject(ChangeDetectorRef);
    protected readonly data = inject(CredentialingSpaceDataService);
    private unsubscribe: (() => void) | null = null;
    public Bundle: CredentialingSpaceBundle | null = null;

    public ngOnInit(): void {
        this.unsubscribe = this.data.OnBundleChanged((key) => {
            if (key === (this.SpaceId ?? '').trim().toLowerCase()) {
                this.Bundle = this.data.PeekBundleSync(this.SpaceId) ?? this.Bundle;
                this.cdr.markForCheck();
            }
        });
        void this.load();
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if ('SpaceId' in changes && !changes['SpaceId'].firstChange) {
            void this.load();
        }
    }

    public ngOnDestroy(): void {
        this.unsubscribe?.();
    }

    private async load(): Promise<void> {
        if (!this.SpaceId) {
            return;
        }
        this.Bundle = await this.data.LoadBundle(this.SpaceId, CREDENTIALING_SPACE_TYPES.Application, this.ProviderToUse);
        this.cdr.markForCheck();
    }
}

const CARD_STYLES = `
    :host { display: block; }
    .cred-card { border: 1px solid var(--mj-border-default); border-radius: var(--mj-radius-lg, 12px); background: var(--mj-bg-surface-card); padding: var(--mj-space-4, 16px); display: flex; flex-direction: column; gap: var(--mj-space-3, 12px); color: var(--mj-text-primary); }
    .cred-card--team { border-style: dashed; border-color: color-mix(in srgb, var(--mj-status-warning) 55%, var(--mj-border-default)); }
    .cred-card__head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--mj-space-2, 8px); }
    .cred-card__title { margin: 0; font-size: var(--mj-text-lg, 1.125rem); font-weight: 650; }
    .cred-card__muted { margin: 0; color: var(--mj-text-secondary); font-size: var(--mj-text-sm, 0.875rem); }
    .cred-card__pill { padding: 2px 10px; border-radius: 999px; font-size: var(--mj-text-xs, 0.75rem); font-weight: 700; background: var(--mj-bg-surface-sunken); color: var(--mj-text-secondary); }
    .cred-card__pill[data-level='Low'] { background: var(--mj-status-success-bg); color: var(--mj-status-success-text); }
    .cred-card__pill[data-level='Medium'], .cred-card__pill[data-tone='warn'] { background: var(--mj-status-warning-bg); color: var(--mj-status-warning-text); }
    .cred-card__pill[data-level='High'], .cred-card__pill[data-tone='danger'] { background: var(--mj-status-error-bg); color: var(--mj-status-error-text); }
    .cred-card__lock { font-size: var(--mj-text-xs, 0.75rem); font-weight: 750; letter-spacing: 0.05em; color: var(--mj-status-warning-text); }
    .cred-card__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--mj-space-2, 8px); }
    .cred-card__item { display: flex; justify-content: space-between; gap: var(--mj-space-2, 8px); padding: var(--mj-space-2, 8px) var(--mj-space-3, 12px); border-radius: var(--mj-radius-md, 8px); background: var(--mj-bg-surface-sunken); }
    .cred-card__item-btn { all: unset; cursor: pointer; display: flex; flex-direction: column; gap: 2px; }
    .cred-card__item-btn:focus-visible { outline: 2px solid var(--mj-border-focus); outline-offset: 2px; }
    .cred-card__metrics { display: grid; grid-template-columns: 1fr auto; gap: var(--mj-space-2, 8px) var(--mj-space-4, 16px); margin: 0; }
    .cred-card__metrics dt { color: var(--mj-text-secondary); font-size: var(--mj-text-sm, 0.875rem); }
    .cred-card__metrics dd { margin: 0; font-weight: 650; text-align: right; }
`;

/** Shared hero card: status, program, version, and what the applicant owes. */
@RegisterClassEx(BaseSpaceOverviewCard, {
    key: 'credentialing:application-hero',
    metadata: {
        spaceTypes: [CREDENTIALING_SPACE_TYPES.Application],
        side: 'Shared',
        placement: 'hero',
        sortKey: 5,
        contributionKey: 'credentialing-application-hero',
        title: 'Application',
    },
})
@Component({
    standalone: true,
    selector: 'bizapps-cred-application-hero-card',
    imports: [SharedGenericModule],
    template: `
        <section class="cred-card" aria-label="Application summary">
            @if (Bundle; as b) {
                <header class="cred-card__head">
                    <div>
                        <h2 class="cred-card__title">{{ b.ProgramName ?? 'Application' }}</h2>
                        <p class="cred-card__muted">
                            @if (b.SubjectName) { {{ b.SubjectName }} · }
                            {{ b.KindLabel ?? '' }}@if (b.VersionLabel) { · {{ b.VersionLabel }} }
                        </p>
                    </div>
                    @if (b.Status) {
                        <span class="cred-card__pill">{{ b.Status }}</span>
                    }
                </header>
                @if (b.IsApplicantContact) {
                    <h3 class="cred-card__muted">Needs you</h3>
                    @if (b.NeedsYou.length === 0) {
                        <p class="cred-card__muted">Nothing is waiting on you right now.</p>
                    } @else {
                        <ul class="cred-card__list">
                            @for (item of b.NeedsYou; track item.Key) {
                                <li class="cred-card__item">
                                    <button type="button" class="cred-card__item-btn" (click)="Open(item)">
                                        <strong>{{ item.Label }}</strong>
                                        @if (item.Detail) { <span class="cred-card__muted">{{ item.Detail }}</span> }
                                    </button>
                                    <span class="cred-card__pill" [attr.data-tone]="item.Tone">{{ item.Tone === 'danger' ? 'Overdue' : 'To do' }}</span>
                                </li>
                            }
                        </ul>
                    }
                }
                @if (b.LoadError) {
                    <p class="cred-card__muted">Some details could not load: {{ b.LoadError }}</p>
                }
            } @else {
                <p class="cred-card__muted">Loading the application...</p>
            }
        </section>
    `,
    styles: [CARD_STYLES],
})
export class ApplicationHeroCardComponent extends CredentialingSpaceCardBase {
    public Open(item: NeedsYouItem): void {
        if (item.Key === 'submit') {
            this.data.RequestApplicantView(this.SpaceId, 'submit');
        }
        void this.data.OpenSpaceTab(this.SpaceId, item.Tab);
    }
}

/** Team rail card: the staff risk radar. Strictly hidden from a Shared viewer. */
@RegisterClassEx(BaseSpaceOverviewCard, {
    key: 'credentialing:application-risk',
    metadata: {
        spaceTypes: [CREDENTIALING_SPACE_TYPES.Application],
        side: 'Team',
        placement: 'rail',
        sortKey: 10,
        contributionKey: 'credentialing-application-risk',
        title: 'Risk signals (Team only)',
    },
})
@Component({
    standalone: true,
    selector: 'bizapps-cred-application-risk-card',
    imports: [SharedGenericModule],
    template: `
        @if (Bundle?.CanSeeTeamSide && Bundle?.Risk; as risk) {
            <section class="cred-card cred-card--team" aria-label="Risk signals">
                <header class="cred-card__head">
                    <span class="cred-card__lock"><i class="fa-solid fa-shield-halved" aria-hidden="true"></i> TEAM BAND · STAFF ONLY</span>
                    <span class="cred-card__pill" [attr.data-level]="risk.Level">Risk: {{ risk.Level }}</span>
                </header>
                <dl class="cred-card__metrics">
                    <dt>Clock</dt>
                    <dd>{{ risk.ClockPaused ? 'Paused' : 'Running' }} · {{ risk.PausedDays }} paused day{{ risk.PausedDays === 1 ? '' : 's' }}</dd>
                    <dt>Open checks</dt>
                    <dd>{{ risk.OpenChecks }}</dd>
                    <dt>Overdue staff tasks</dt>
                    <dd>{{ risk.OverdueTasks }}</dd>
                    <dt>Open conditions</dt>
                    <dd>{{ risk.OpenConditions }} ({{ risk.OverdueConditions }} overdue)</dd>
                    <dt>Reviewer coverage</dt>
                    <dd>{{ risk.CoverageLabel }}@if (risk.ReviewersOverdue > 0) { · {{ risk.ReviewersOverdue }} overdue }</dd>
                </dl>
            </section>
        }
    `,
    styles: [CARD_STYLES],
})
export class ApplicationRiskCardComponent extends CredentialingSpaceCardBase {}
