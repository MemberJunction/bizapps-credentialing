/**
 * Read-model client and pure display/paging helpers for the Staff Pipeline screen.
 *
 * List, KPI, search, and filter reads go through `Credentialing.GetPipeline`; application detail
 * (stage history, clock pauses, reviewers, contacts, answers) goes through
 * `Credentialing.GetApplicationDetail`.
 */
import { RunView, type IMetadataProvider } from '@memberjunction/core';
import {
    ApplicationLifecycleRules,
    AssignmentRules,
    ClockRules,
    CredentialingEntity,
    GetApplicationDetailOperation,
    GetPipelineOperation,
    PipelineRules,
    type ApplicationClockPauseView,
    type ApplicationDetail,
    type ApplicationStatus,
    type GetPipelineInput,
    type GetPipelineOutput,
    type PipelineRenewalRow,
    type PipelineRow,
    type WorkspaceStandard,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingAccreditingOrganizationEntity,
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { UUIDsEqual } from '@memberjunction/global';

/** Default page size shared by the Pipeline ledger and server `GetPipeline`. */
export const PIPELINE_PAGE_SIZE = 50;

/** One Active program version available as an invitation target. */
export interface PipelineActiveTarget {
    VersionID: string;
    VersionLabel: string;
    ProgramID: string;
    ProgramName: string;
    ProgramType: string;
    SubjectType: string;
    AccreditingOrganizationID: string;
    AccreditingOrganizationName: string;
}

/** Existing subject option in the Invite Applicant wizard. */
export interface PipelineSubjectOption {
    ID: string;
    DisplayName: string;
    PrimaryEmail: string;
    SubjectType: string;
    AccreditingOrganizationID: string;
    Status: string;
}

/** Targets and subjects loaded on demand when opening the Invite Applicant wizard. */
export interface PipelineInviteOptions {
    ActiveTargets: PipelineActiveTarget[];
    Subjects: PipelineSubjectOption[];
}

/** Paging metadata computed from server `Total` and current 1-based `Page`. */
export interface PageBounds {
    Page: number;
    TotalPages: number;
    TotalCount: number;
    StartIndex: number;
    EndIndex: number;
}

/** Result of slicing an in-memory list to a single page (used by Program Studio and People). */
export interface PagedSlice<T> {
    Items: T[];
    PageIndex: number;
    TotalPages: number;
    TotalCount: number;
    StartIndex: number;
    EndIndex: number;
}

/** Slices `items` into a page of `pageSize` rows, clamping `pageIndex` to valid bounds. */
export function PageSlice<T>(
    items: readonly T[],
    pageIndex: number,
    pageSize: number = PIPELINE_PAGE_SIZE,
): PagedSlice<T> {
    const safeSize = Math.max(1, Math.floor(pageSize));
    const totalCount = items.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / safeSize));
    const safeIndex = Math.min(Math.max(0, Math.floor(pageIndex)), totalPages - 1);
    const offset = safeIndex * safeSize;
    const pageItems = items.slice(offset, offset + safeSize);
    return {
        Items: pageItems,
        PageIndex: safeIndex,
        TotalPages: totalPages,
        TotalCount: totalCount,
        StartIndex: totalCount === 0 ? 0 : offset + 1,
        EndIndex: totalCount === 0 ? 0 : offset + pageItems.length,
    };
}

type RawOrgRow = Pick<mjBizAppsCredentialingAccreditingOrganizationEntity, 'ID' | 'Name'>;
type RawProgramRow = Pick<
    mjBizAppsCredentialingProgramEntity,
    'ID' | 'Name' | 'ProgramType' | 'SubjectType' | 'AccreditingOrganizationID'
>;
type RawVersionRow = Pick<mjBizAppsCredentialingProgramVersionEntity, 'ID' | 'ProgramID' | 'Label' | 'Status'>;
type RawSubjectRow = Pick<
    mjBizAppsCredentialingSubjectEntity,
    'ID' | 'DisplayName' | 'PrimaryEmail' | 'SubjectType' | 'AccreditingOrganizationID' | 'Status'
>;

/** Computes 1-based display bounds from total row count and current 1-based page number. */
export function ComputePageBounds(
    totalCount: number,
    page: number,
    pageSize: number = PIPELINE_PAGE_SIZE,
): PageBounds {
    const safeSize = Math.max(1, Math.floor(pageSize));
    const safeTotal = Math.max(0, Math.floor(totalCount));
    const totalPages = Math.max(1, Math.ceil(safeTotal / safeSize));
    const safePage = Math.min(Math.max(1, Math.floor(page || 1)), totalPages);
    const offset = (safePage - 1) * safeSize;
    return {
        Page: safePage,
        TotalPages: totalPages,
        TotalCount: safeTotal,
        StartIndex: safeTotal === 0 ? 0 : offset + 1,
        EndIndex: safeTotal === 0 ? 0 : Math.min(safeTotal, offset + safeSize),
    };
}

/** Formats a day count cleanly as singular or plural (`1 day` / `6 days`). */
export function FormatDays(days: number): string {
    return days === 1 ? '1 day' : `${days} days`;
}

/** Formats the running/paused clock summary for a Pipeline row or detail header. */
export function FormatClockSummary(runningDays: number | null, pausedDays: number): string {
    if (runningDays == null) {
        return 'Not submitted';
    }
    if (pausedDays > 0) {
        return `${FormatDays(runningDays)} running · ${FormatDays(pausedDays)} paused`;
    }
    return `${FormatDays(runningDays)} running`;
}

/** Formats a single clock pause line (`Paused 6 days: {reason}`). */
export function FormatPauseEntry(pause: Pick<ApplicationClockPauseView, 'PausedDays' | 'Reason'>): string {
    return `Paused ${FormatDays(pause.PausedDays)}: ${pause.Reason}`;
}

/** True when `Request information` can pause the application at `status`. */
export function CanPauseRow(status: ApplicationStatus): boolean {
    return ClockRules.CanPause(status, false, 'reason').Allowed;
}

/** True when `Resume review` can resume the application at `status`. */
export function CanResumeRow(status: ApplicationStatus): boolean {
    return ClockRules.CanResume(status, true).Allowed;
}

/** True when staff can withdraw an application at `status`. */
export function CanWithdrawRow(status: ApplicationStatus): boolean {
    return ApplicationLifecycleRules.CanWithdraw(status, 'Staff', 'reason').Allowed;
}

/** True when staff can assign peer reviewers to an application at `status`. */
export function CanAssignRow(status: ApplicationStatus): boolean {
    return AssignmentRules.CanAssign({
        ApplicationStatus: status,
        ReviewerIsContactOfSubject: false,
        ReviewerHoldsReviewerRole: true,
        AlreadyAssigned: false,
        SectionIDs: ['00000000-0000-0000-0000-000000000001'],
        SectionIDsOfVersion: ['00000000-0000-0000-0000-000000000001'],
        ActiveAssignmentCount: 0,
        PeerReviewerCount: 1,
    }).Allowed;
}

const LIKELIHOOD_BADGE_CLASSES: ReadonlyMap<string, string> = new Map<string, string>([
    ['Likely', 'cred-pipeline__badge--success'],
    ['Uncertain', 'cred-pipeline__badge--warning'],
    ['Unlikely', 'cred-pipeline__badge--overdue'],
]);

/** Display text for the Renewals table's `Likely to renew` column. */
export function RenewalLikelihoodText(row: PipelineRenewalRow, unavailable: boolean): string {
    if (row.CycleStatus !== 'Open' || row.RenewalApplicationID == null) {
        return '—';
    }
    if (row.Likelihood != null) {
        return `${row.Likelihood.Score} · ${row.Likelihood.Label}`;
    }
    return unavailable ? 'Unavailable' : 'Not scored yet';
}

/** Modifier class for a renewal likelihood score badge, chosen by band label rather than score number. */
export function RenewalLikelihoodBadgeClass(label: string): string {
    return LIKELIHOOD_BADGE_CLASSES.get(label) ?? '';
}

/** Returns the target stage for an advance primary action, or `null` when handled by another operation. */
export function PrimaryActionTargetStatus(
    row: Pick<PipelineRow, 'Status' | 'RequiresScreening' | 'NextStage'>,
): ApplicationStatus | null {
    if (row.NextStage !== undefined) return row.NextStage;
    return PipelineRules.AdvanceTarget(row.Status, row.RequiresScreening);
}

/** Applies an updated standard response (e.g., after reopening) to an `ApplicationDetail` snapshot. */
export function ApplyDetailResponseUpdate(
    detail: ApplicationDetail,
    updated: WorkspaceStandard['Response'],
): ApplicationDetail {
    let confirmedCount = 0;
    const sections = detail.Sections.map((section) => ({
        ...section,
        Standards: section.Standards.map((std) => {
            const nextStd =
                UUIDsEqual(std.Response.ResponseID, updated.ResponseID) ? { ...std, Response: updated } : std;
            if (nextStd.Response.Status === 'Confirmed') {
                confirmedCount += 1;
            }
            return nextStd;
        }),
    }));
    return {
        ...detail,
        Application: {
            ...detail.Application,
            ConfirmedCount: confirmedCount,
        },
        Sections: sections,
    };
}

/** Client facade for the Staff Pipeline read models and invite-wizard options. */
export class PipelineData {
    constructor(private readonly provider: IMetadataProvider) {}

    public static FromProvider(provider: IMetadataProvider): PipelineData {
        return new PipelineData(provider);
    }

    /** Loads organization KPIs, paged Pipeline rows, and program filter choices via `GetPipeline`. */
    public async LoadPipeline(input: GetPipelineInput): Promise<GetPipelineOutput> {
        const res = await new GetPipelineOperation().Execute(input, { provider: this.provider });
        if (!res.Success || res.Output == null) {
            throw new Error(res.ErrorMessage || 'Could not load pipeline.');
        }
        return res.Output;
    }

    /** Loads full application detail (history, pauses, reviewers, contacts, answers) via `GetApplicationDetail`. */
    public async LoadDetail(applicationID: string): Promise<ApplicationDetail> {
        const res = await new GetApplicationDetailOperation().Execute(
            { ApplicationID: applicationID },
            { provider: this.provider },
        );
        if (!res.Success || res.Output == null) {
            throw new Error(res.ErrorMessage || 'Could not load application details.');
        }
        return res.Output;
    }

    /** Loads Active program versions and existing subjects of `organizationID` for the Invite Applicant wizard. */
    public async LoadInviteOptions(organizationID: string): Promise<PipelineInviteOptions> {
        const escapedOrgID = organizationID.replace(/'/g, "''");
        const results = await RunView.FromMetadataProvider(this.provider).RunViews<
            RawOrgRow | RawProgramRow | RawVersionRow | RawSubjectRow
        >([
            {
                EntityName: CredentialingEntity.AccreditingOrganization,
                ExtraFilter: `ID = '${escapedOrgID}'`,
                Fields: ['ID', 'Name'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `AccreditingOrganizationID = '${escapedOrgID}'`,
                Fields: ['ID', 'Name', 'ProgramType', 'SubjectType', 'AccreditingOrganizationID'],
                OrderBy: 'Name ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `Status = 'Active'`,
                Fields: ['ID', 'ProgramID', 'Label', 'Status'],
                OrderBy: 'Label ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Subject,
                ExtraFilter: `AccreditingOrganizationID = '${escapedOrgID}'`,
                Fields: ['ID', 'DisplayName', 'PrimaryEmail', 'SubjectType', 'AccreditingOrganizationID', 'Status'],
                OrderBy: 'DisplayName ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ]);

        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(failed.ErrorMessage || 'Could not load invitation targets.');
        }

        const [org] = (results[0].Results ?? []) as RawOrgRow[];
        const rawPrograms = (results[1].Results ?? []) as RawProgramRow[];
        const rawVersions = (results[2].Results ?? []) as RawVersionRow[];
        const rawSubjects = (results[3].Results ?? []) as RawSubjectRow[];

        const programsByID = new Map(rawPrograms.map((p) => [p.ID.toLowerCase(), p]));
        const activeTargets: PipelineActiveTarget[] = [];
        for (const v of rawVersions) {
            const prog = programsByID.get(v.ProgramID.toLowerCase());
            if (prog == null) continue;
            activeTargets.push({
                VersionID: v.ID,
                VersionLabel: v.Label,
                ProgramID: prog.ID,
                ProgramName: prog.Name,
                ProgramType: prog.ProgramType,
                SubjectType: prog.SubjectType,
                AccreditingOrganizationID: prog.AccreditingOrganizationID,
                AccreditingOrganizationName: org?.Name ?? '',
            });
        }
        activeTargets.sort(
            (a, b) => a.ProgramName.localeCompare(b.ProgramName) || a.VersionLabel.localeCompare(b.VersionLabel),
        );

        const subjects: PipelineSubjectOption[] = rawSubjects.map((s) => ({
            ID: s.ID,
            DisplayName: s.DisplayName,
            PrimaryEmail: s.PrimaryEmail,
            SubjectType: s.SubjectType,
            AccreditingOrganizationID: s.AccreditingOrganizationID,
            Status: s.Status,
        }));

        return { ActiveTargets: activeTargets, Subjects: subjects };
    }
}

/**
 * The tab-configuration key that carries the credentialing application the Pipeline opens. Explorer
 * itself writes `applicationId` into every tab's configuration — the MJ application (Credentialing)
 * the tab belongs to — so that key never names a credentialing application.
 */
export const PIPELINE_APPLICATION_CONFIG_KEY = 'credentialingApplicationId';

/** The application the Pipeline should open: the URL's `applicationId`, else {@link PIPELINE_APPLICATION_CONFIG_KEY}. */
export function RequestedPipelineApplicationID(
    params: Record<string, string>,
    configuration: Record<string, unknown> | null | undefined,
): string | null {
    const fromParams = params['applicationId']?.trim();
    if (fromParams) {
        return fromParams;
    }
    const fromConfig = configuration?.[PIPELINE_APPLICATION_CONFIG_KEY];
    return typeof fromConfig === 'string' && fromConfig.trim().length > 0 ? fromConfig.trim() : null;
}

/** Whether deep-link params or tab configuration requested focusing the decision section. */
export function RequestedPipelineFocusDecision(
    params: Record<string, string>,
    configuration: Record<string, unknown> | null | undefined,
): boolean {
    if (params['section']?.trim().toLowerCase() === 'decision') {
        return true;
    }
    return configuration?.['credentialingDecisionFocus'] === true;
}

/** Whether deep-link params asked to open the assign-reviewer panel on the requested application. */
export function RequestedPipelineFocusAssign(params: Record<string, string>): boolean {
    return params['section']?.trim().toLowerCase() === 'assign';
}
