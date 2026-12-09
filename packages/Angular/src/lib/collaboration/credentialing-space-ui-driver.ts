import type { Type } from '@angular/core';
import { MJGlobal, RegisterClass } from '@memberjunction/global';
import {
    BaseSpaceTab,
    BaseSpaceTypeUIDriver,
    overlayDescriptors,
    type AfterSpaceOpenedEvent,
    type SpaceDetailsFormDescriptor,
    type SpaceHeaderActionDescriptor,
    type SpaceHeaderChipDescriptor,
    type SpaceOverviewCardDescriptor,
    type SpaceTabDescriptor,
    type SpaceUIContext,
} from '@mj-biz-apps/collaboration-ng-widgets';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { ApplicationSpaceTabComponent } from './application-space-tab.component';
import { ApplicationHeroCardComponent, ApplicationRiskCardComponent } from './cards/application-space-cards.component';
import type { CredentialingSpaceBundle } from './credentialing-space-bundle';
import { GetActiveCredentialingSpaceDataService } from './credentialing-space-data.service';
import {
    BuildChipPlan,
    CREDENTIALING_MEETINGS_TAB_REGISTRATION,
    CredentialingTabKey,
    CredentialingTabPlan,
    DriverViewerBand,
    HeaderActionPlan,
    IsApplicationSpace,
    NextDue,
    SharedDueCandidates,
    TeamDueCandidates,
    type CredentialingTabKeyValue,
    type HeaderActionKey,
    type SpaceViewerBand,
} from './credentialing-space.model';
import { DecisionSpaceTabComponent } from './tabs/decision-space-tab.component';
import { DocumentsSpaceTabComponent } from './tabs/documents-space-tab.component';
import { ReportResponseSpaceTabComponent } from './tabs/report-response-space-tab.component';
import { StandardsSpaceTabComponent } from './tabs/standards-space-tab.component';
import {
    ChecksSpaceTabComponent,
    ConditionsSpaceTabComponent,
    HistorySpaceTabComponent,
    ReviewSpaceTabComponent,
    ReviewWorkspaceSpaceTabComponent,
} from './tabs/team-space-tabs.component';

/** The component of each Credentialing tab this package provides (Meetings comes from its own registration). */
const TAB_COMPONENTS: Readonly<Record<Exclude<CredentialingTabKeyValue, 'meetings'>, Type<BaseSpaceTab>>> = {
    [CredentialingTabKey.Standards]: StandardsSpaceTabComponent,
    [CredentialingTabKey.Documents]: DocumentsSpaceTabComponent,
    [CredentialingTabKey.ReportResponse]: ReportResponseSpaceTabComponent,
    [CredentialingTabKey.Decision]: DecisionSpaceTabComponent,
    [CredentialingTabKey.Review]: ReviewSpaceTabComponent,
    [CredentialingTabKey.Checks]: ChecksSpaceTabComponent,
    [CredentialingTabKey.Conditions]: ConditionsSpaceTabComponent,
    [CredentialingTabKey.History]: HistorySpaceTabComponent,
    [CredentialingTabKey.Application]: ApplicationSpaceTabComponent,
    [CredentialingTabKey.ReviewWorkspace]: ReviewWorkspaceSpaceTabComponent,
};

/** Application fields the space's details list leaves out: they change only through Credentialing's operations. */
const HIDDEN_APPLICATION_FIELDS: readonly string[] = [
    'SubjectID',
    'ProgramVersionID',
    'Status',
    'IsHistorical',
    'SubmittedAt',
    'SubmittedByUserID',
    'SubmissionDispatchedAt',
    'SubmissionDispatchClaimID',
    'SubmissionDispatchClaimedAt',
    'SubmissionDispatchAttempts',
    'SubmissionDispatchNote',
    'SubjectSnapshot',
    'AttestedByUserID',
    'AttestedAt',
    'WithdrawnAt',
    'WithdrawnByUserID',
    'CycleID',
    'IsRenewal',
    'StageEnteredAt',
    'CommitteeWindowClosesAt',
    'DecidedAt',
    'ClosedByUserID',
    'ImportBatchID',
    'ImportKey',
    'Kind',
    'IntakeFormResponseID',
    'ParentID',
    'ClosedAt',
];

/** The Meetings tab's component when its package has registered it; null keeps Collaboration's own Meetings tab. */
export function ResolveMeetingsTabComponent(): Type<BaseSpaceTab> | null {
    const reg = MJGlobal.Instance.ClassFactory.GetRegistration(BaseSpaceTab, CREDENTIALING_MEETINGS_TAB_REGISTRATION);
    const sub = reg?.SubClass;
    return typeof sub === 'function' && sub.prototype instanceof BaseSpaceTab ? (sub as Type<BaseSpaceTab>) : null;
}

function bundleOf(ctx: SpaceUIContext): CredentialingSpaceBundle | null {
    const spaceID = ctx.space?.ID;
    return spaceID ? (GetActiveCredentialingSpaceDataService()?.PeekBundleSync(spaceID) ?? null) : null;
}

function bandOf(ctx: SpaceUIContext, bundle: CredentialingSpaceBundle | null): SpaceViewerBand {
    const roles = (ctx.viewer?.UserRoles ?? []).map((r) => r.Role ?? '');
    return DriverViewerBand(ctx.spaceTypeCode, bundle?.ViewerBand ?? null, roles);
}

function badgeFor(key: CredentialingTabKeyValue, bundle: CredentialingSpaceBundle | null): number | undefined {
    let count = 0;
    if (key === CredentialingTabKey.Checks) {
        count = bundle?.Risk?.OpenChecks ?? 0;
    } else if (key === CredentialingTabKey.Conditions) {
        count = bundle?.Risk?.OpenConditions ?? 0;
    } else if (key === CredentialingTabKey.Documents && bundle?.IsApplicantContact) {
        count = bundle.NeedsYou.filter((i) => i.Tab === CredentialingTabKey.Documents).length;
    }
    return count > 0 ? count : undefined;
}

/**
 * UI driver for the five Credentialing space types. The application space (`credential-application`) gets the
 * applicant's Shared tabs (Standards, Documents, Report response, Decision) and staff's Team tabs (Review, Checks,
 * Conditions, History), the hero and risk cards, status/stage/due chips and band-aware header actions. The sealed
 * review spaces (`review-panel`, `desk-review-team`, `site-visit-team`, `oral-board`) get the application summary, the
 * review workspace and the Meetings tab. Team tabs reach only a Team-band viewer.
 */
@RegisterClass(BaseSpaceTypeUIDriver, 'CredentialingSpaceUIDriver')
export class CredentialingSpaceUIDriver extends BaseSpaceTypeUIDriver {
    public override GetTabs(ctx: SpaceUIContext, defaultTabs: SpaceTabDescriptor[]): SpaceTabDescriptor[] {
        const bundle = bundleOf(ctx);
        if (!bundle && ctx.space?.ID) {
            // Collaboration builds the parts synchronously and rebuilds them as the space settles: start the read now so
            // the chips and actions have it on the next build.
            void GetActiveCredentialingSpaceDataService()?.LoadBundle(ctx.space.ID, ctx.spaceTypeCode).catch(() => null);
        }
        const band = bandOf(ctx, bundle);
        const own: SpaceTabDescriptor[] = [];
        for (const item of CredentialingTabPlan(ctx.spaceTypeCode, band)) {
            const component = item.Key === CredentialingTabKey.Meetings ? ResolveMeetingsTabComponent() : TAB_COMPONENTS[item.Key];
            if (!component) {
                // No Credentialing Meetings tab registered: Collaboration's own (if any) stays.
                continue;
            }
            own.push({
                key: item.Key,
                label: this.GetTabLabel(ctx, item.Key, item.Label),
                icon: item.Icon,
                sortKey: item.SortKey,
                badgeCount: badgeFor(item.Key, bundle),
                component,
            });
        }
        return overlayDescriptors(defaultTabs, own);
    }

    public override GetOverviewCards(ctx: SpaceUIContext, defaultCards: SpaceOverviewCardDescriptor[]): SpaceOverviewCardDescriptor[] {
        if (!IsApplicationSpace(ctx.spaceTypeCode)) {
            return defaultCards;
        }
        const own: SpaceOverviewCardDescriptor[] = [
            {
                key: 'credentialing-application-hero',
                title: 'Application',
                subtitle: 'Status, program, and what needs you',
                side: 'Shared',
                sortKey: 5,
                component: ApplicationHeroCardComponent,
            },
        ];
        if (bandOf(ctx, bundleOf(ctx)) === 'Team') {
            own.push({
                key: 'credentialing-application-risk',
                title: 'Risk signals (Team only)',
                subtitle: 'Clock pauses, checks, conditions and reviewer coverage',
                side: 'Team',
                sortKey: 10,
                component: ApplicationRiskCardComponent,
            });
        }
        const cards = overlayDescriptors(defaultCards, own);
        // A Shared viewer never gets the risk card, even when another path contributed it
        return bandOf(ctx, bundleOf(ctx)) === 'Team' ? cards : cards.filter((c) => c.key !== 'credentialing-application-risk');
    }

    public override GetHeaderChips(ctx: SpaceUIContext, defaultChips: SpaceHeaderChipDescriptor[]): SpaceHeaderChipDescriptor[] {
        const bundle = bundleOf(ctx);
        if (!bundle || !IsApplicationSpace(ctx.spaceTypeCode)) {
            return defaultChips;
        }
        const band = bandOf(ctx, bundle);
        const due =
            band === 'Team' && bundle.Staff
                ? NextDue(TeamDueCandidates(bundle.Staff.Detail, bundle.Staff.Conditions))
                : bundle.Applicant
                  ? NextDue(SharedDueCandidates(bundle.Applicant.Conditions, bundle.Applicant.ReportResponseDueOn))
                  : null;
        const chips = BuildChipPlan({ Band: band, Status: bundle.Status, StageEnteredAt: bundle.StageEnteredAt, Due: due, Now: new Date() });
        return overlayDescriptors(
            defaultChips,
            chips.map((c, i) => ({ key: `credentialing-${c.Key}`, label: c.Label, icon: c.Icon, variant: c.Variant, sortKey: 10 + i * 5 })),
        );
    }

    public override GetHeaderActions(ctx: SpaceUIContext, defaultActions: SpaceHeaderActionDescriptor[]): SpaceHeaderActionDescriptor[] {
        const bundle = bundleOf(ctx);
        const spaceID = ctx.space?.ID;
        if (!bundle || !spaceID || !IsApplicationSpace(ctx.spaceTypeCode)) {
            return defaultActions;
        }
        const keys = HeaderActionPlan({
            Band: bandOf(ctx, bundle),
            Status: bundle.Status,
            IsApplicantContact: bundle.IsApplicantContact,
            CanAssign: bundle.CanAssign,
        });
        const actions = keys.map((key, i) => headerAction(key, spaceID, bundle.ApplicationID, 10 + i * 5));
        return overlayDescriptors(defaultActions, actions);
    }

    public override GetDetailsForm(ctx: SpaceUIContext, defaultForm?: SpaceDetailsFormDescriptor): SpaceDetailsFormDescriptor | undefined {
        if (!IsApplicationSpace(ctx.spaceTypeCode)) {
            return defaultForm;
        }
        return { entityName: CredentialingEntity.Application, hiddenFieldNames: [...HIDDEN_APPLICATION_FIELDS] };
    }

    public override GetVocabulary(ctx: SpaceUIContext, defaultVocabulary?: string): string {
        if (IsApplicationSpace(ctx.spaceTypeCode) || !ctx.type?.Vocabulary) {
            return IsApplicationSpace(ctx.spaceTypeCode) ? 'Application' : (defaultVocabulary ?? 'Application');
        }
        return ctx.type.Vocabulary;
    }

    /**
     * Loads the space's bundle as soon as it opens. Collaboration waits for the returned promise and then rebuilds the
     * header and tabs, so the chips and actions that read the bundle appear on the first open.
     */
    public override async AfterSpaceOpened(event: AfterSpaceOpenedEvent): Promise<void> {
        if (!event.spaceId) {
            return;
        }
        await GetActiveCredentialingSpaceDataService()?.LoadBundle(event.spaceId, event.spaceTypeCode);
    }
}

const ACTION_LABELS: Readonly<Record<HeaderActionKey, { Label: string; Icon: string; Primary: boolean }>> = {
    submit: { Label: 'Submit', Icon: 'fa-solid fa-paper-plane', Primary: true },
    'respond-report': { Label: 'Respond to report', Icon: 'fa-solid fa-reply', Primary: true },
    'assign-reviewer': { Label: 'Assign reviewer', Icon: 'fa-solid fa-user-plus', Primary: true },
    'create-team': { Label: 'Create team', Icon: 'fa-solid fa-people-group', Primary: false },
    'record-decision': { Label: 'Record decision', Icon: 'fa-solid fa-stamp', Primary: false },
};

function headerAction(key: HeaderActionKey, spaceID: string, applicationID: string | null, sortKey: number): SpaceHeaderActionDescriptor {
    const meta = ACTION_LABELS[key];
    return {
        key: `credentialing-${key}`,
        label: meta.Label,
        icon: meta.Icon,
        primary: meta.Primary,
        sortKey,
        action: async () => {
            const svc = GetActiveCredentialingSpaceDataService();
            if (!svc) {
                return;
            }
            switch (key) {
                case 'submit':
                    svc.RequestApplicantView(spaceID, 'submit');
                    await svc.OpenSpaceTab(spaceID, CredentialingTabKey.Standards);
                    return;
                case 'respond-report':
                    await svc.OpenSpaceTab(spaceID, CredentialingTabKey.ReportResponse);
                    return;
                case 'assign-reviewer':
                    if (applicationID) {
                        await svc.OpenPipelineSection(applicationID, 'assign');
                    }
                    return;
                case 'create-team':
                    await svc.OpenSpaceTab(spaceID, CredentialingTabKey.Review);
                    return;
                case 'record-decision':
                    await svc.OpenSpaceTab(spaceID, CredentialingTabKey.Decision);
                    return;
            }
        },
    };
}

/** Tree-shaking anchor, called by the client bootstrap. */
export function LoadCredentialingSpaceUIDriver(): void {
    void CredentialingSpaceUIDriver;
    void ApplicationSpaceTabComponent;
    void ApplicationHeroCardComponent;
    void ApplicationRiskCardComponent;
    for (const component of Object.values(TAB_COMPONENTS)) {
        void component;
    }
}
