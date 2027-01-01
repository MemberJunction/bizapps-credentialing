/**
 * Staff Trust screen (FR-15.2–FR-15.5): per-version agreement statistics, monthly and
 * by-section trends with accessible table alternatives, promotion threshold display, one-click
 * demotion, and gated promotion to AI Assisted / AI Automated.
 */
import { ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, OnInit, SimpleChanges, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RunView, type IMetadataProvider } from '@memberjunction/core';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { MJAreaChartComponent, MJBarChartComponent } from '@memberjunction/ng-charts';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import {
    ChangeEvaluationModeOperation,
    CredentialingEntity,
    GetEvaluationOperation,
    GetTrustOperation,
    REPLAY_AGREEMENT_SENTENCE,
    StartEvaluationOperation,
    type EvaluationMode,
    type GetTrustOutput,
    type TrustRow,
    type VersionStatus,
} from '@mj-biz-apps/credentialing-core';
import type { StaffOrganization } from '../../application/area-nav';
import {
    ApplyUpdatedRowToTrust,
    BuildMonthlyChartData,
    BuildSectionChartData,
    EVALUATION_POLL_MS,
    EvaluationProgressText,
    FormatAgreeRate,
    FormatChartPercent,
    INTERPRETIVE_ROW_NOTE,
    IsEvaluationActive,
    LowerTargetsFor,
    NOT_MEASURED_LABEL,
    NO_EVALUATION_MESSAGE,
    TRUST_DECISION_SENTENCE,
    type TrustMonthlyChartData,
    type TrustSectionChartData,
} from './trust-model';
import { UUIDsEqual } from '@memberjunction/global';

interface ProgramSummaryRow {
    ID: string;
    Name: string;
    AccreditingOrganizationID: string;
}

interface VersionSummaryRow {
    ID: string;
    ProgramID: string;
    Label: string;
    Status: VersionStatus;
}

function quoteSql(value: string): string {
    return value.replaceAll("'", "''");
}

function sortVersionsForSelection(versions: readonly VersionSummaryRow[]): VersionSummaryRow[] {
    const rank: Record<VersionStatus, number> = { Active: 0, Draft: 1, Retired: 2 };
    return [...versions].sort((a, b) => rank[a.Status] - rank[b.Status] || a.Label.localeCompare(b.Label));
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-trust',
    imports: [
        DatePipe,
        FormsModule,
        SharedGenericModule,
        MJAlertComponent,
        MJButtonDirective,
        MJEmptyStateComponent,
        MJAreaChartComponent,
        MJBarChartComponent,
    ],
    templateUrl: './trust.page.html',
    styleUrls: ['./trust.page.scss'],
})
export class TrustPage extends BaseAngularComponent implements OnInit, OnChanges, OnDestroy {
    private readonly cdr = inject(ChangeDetectorRef);
    private evaluationTimer: ReturnType<typeof setTimeout> | null = null;
    private catalogSequence = 0;
    private trustSequence = 0;
    private initialized = false;
    private allVersions: VersionSummaryRow[] = [];

    @Input({ required: true }) public Provider: IMetadataProvider | null = null;
    @Input({ required: true }) public Organizations: StaffOrganization[] = [];
    @Input() public SelectedProgramID: string | null = null;
    @Input() public SelectedVersionID: string | null = null;
    @Input() public RefreshKey = 0;

    public SelectedOrgID: string | null = null;
    public Programs: ProgramSummaryRow[] = [];
    public Versions: VersionSummaryRow[] = [];
    public CurrentProgramID: string | null = null;
    public CurrentVersionID: string | null = null;

    public IsCatalogLoading = false;
    public IsTrustLoading = false;
    public ErrorMessage = '';
    public ActionError = '';
    public ActionNotice = '';
    public BusyStandardID: string | null = null;

    public Trust: GetTrustOutput | null = null;
    public MonthlyChart: TrustMonthlyChartData = BuildMonthlyChartData([]);
    public SectionChart: TrustSectionChartData = BuildSectionChartData([]);
    public ShowMonthlyTable = false;
    public ShowSectionTable = false;

    public readonly NotMeasuredLabel = NOT_MEASURED_LABEL;
    public readonly TrustDecisionSentence = TRUST_DECISION_SENTENCE;
    public readonly InterpretiveRowNote = INTERPRETIVE_ROW_NOTE;
    public readonly NoEvaluationMessage = NO_EVALUATION_MESSAGE;
    public readonly ReplayAgreementSentence = REPLAY_AGREEMENT_SENTENCE;
    public IsStartingEvaluation = false;
    public EvaluationError = '';
    public readonly FormatPercentValue = FormatChartPercent;

    public get CurrentVersion(): VersionSummaryRow | null {
        if (this.CurrentVersionID == null) return null;
        return this.Versions.find((v) => UUIDsEqual(v.ID, this.CurrentVersionID)) ?? null;
    }

    public ngOnInit(): void {
        this.initialized = true;
        setTimeout(() => {
            void this.Initialize();
        }, 0);
    }

    public ngOnDestroy(): void {
        this.stopEvaluationPolling();
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (!this.initialized) return;
        if (changes['Provider'] || changes['Organizations'] || changes['RefreshKey']) {
            queueMicrotask(() => {
                void this.Initialize();
            });
            return;
        }
        if (changes['SelectedProgramID'] || changes['SelectedVersionID']) {
            this.applyInitialSelection();
            queueMicrotask(() => {
                void this.LoadTrust();
            });
        }
    }

    public async Initialize(): Promise<void> {
        if (this.ProviderToUse == null || this.Organizations.length === 0) {
            this.Programs = [];
            this.Versions = [];
            this.Trust = null;
            return;
        }
        if (this.SelectedOrgID == null || !this.Organizations.some((o) => o.ID === this.SelectedOrgID)) {
            this.SelectedOrgID = this.Organizations[0].ID;
        }
        await this.LoadCatalog();
    }

    public async SelectOrg(orgID: string): Promise<void> {
        if (!orgID || UUIDsEqual(orgID, this.SelectedOrgID)) return;
        this.SelectedOrgID = orgID;
        this.ActionError = '';
        this.ActionNotice = '';
        await this.LoadCatalog();
    }

    public async SelectProgram(programID: string): Promise<void> {
        if (!programID || UUIDsEqual(programID, this.CurrentProgramID)) return;
        this.CurrentProgramID = programID;
        this.ActionError = '';
        this.ActionNotice = '';
        this.Versions = sortVersionsForSelection(
            this.allVersions.filter((v) => UUIDsEqual(v.ProgramID, programID)),
        );
        this.CurrentVersionID = this.Versions[0]?.ID ?? null;
        await this.LoadTrust();
    }

    public async SelectVersion(versionID: string): Promise<void> {
        if (!versionID || UUIDsEqual(versionID, this.CurrentVersionID)) return;
        this.CurrentVersionID = versionID;
        this.ActionError = '';
        this.ActionNotice = '';
        await this.LoadTrust();
    }

    public async LoadCatalog(): Promise<void> {
        if (this.ProviderToUse == null || this.SelectedOrgID == null) return;
        const seq = ++this.catalogSequence;
        this.IsCatalogLoading = true;
        this.ErrorMessage = '';
        this.cdr.markForCheck();

        let loadedVersionID: string | null = null;
        try {
            const rv = RunView.FromMetadataProvider(this.ProviderToUse);
            const progRes = await rv.RunView<ProgramSummaryRow>({
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `AccreditingOrganizationID = '${quoteSql(this.SelectedOrgID)}'`,
                Fields: ['ID', 'Name', 'AccreditingOrganizationID'],
                OrderBy: 'Name ASC',
                ResultType: 'simple',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
            });
            if (seq !== this.catalogSequence) return;
            if (!progRes.Success) {
                throw new Error(progRes.ErrorMessage ?? 'Could not load programs.');
            }
            const programs = progRes.Results ?? [];
            if (programs.length === 0) {
                this.Programs = [];
                this.allVersions = [];
                this.Versions = [];
                this.CurrentProgramID = null;
                this.CurrentVersionID = null;
                this.Trust = null;
                return;
            }

            const programFilter = programs.map((p) => `'${quoteSql(p.ID)}'`).join(', ');
            const verRes = await rv.RunView<VersionSummaryRow>({
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ProgramID IN (${programFilter})`,
                Fields: ['ID', 'ProgramID', 'Label', 'Status'],
                OrderBy: 'Label ASC',
                ResultType: 'simple',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
            });
            if (seq !== this.catalogSequence) return;
            if (!verRes.Success) {
                throw new Error(verRes.ErrorMessage ?? 'Could not load program versions.');
            }
            this.Programs = programs;
            this.allVersions = verRes.Results ?? [];
            this.applyInitialSelection();
            loadedVersionID = this.CurrentVersionID;
        } catch (err) {
            if (seq === this.catalogSequence) {
                this.ErrorMessage = err instanceof Error ? err.message : 'Trust could not load.';
                this.Trust = null;
            }
        } finally {
            if (seq === this.catalogSequence) {
                this.IsCatalogLoading = false;
                this.cdr.markForCheck();
            }
        }
        if (seq === this.catalogSequence && loadedVersionID != null) {
            await this.LoadTrust();
        }
    }

    public async LoadTrust(): Promise<void> {
        if (this.ProviderToUse == null || this.CurrentVersionID == null) {
            this.Trust = null;
            this.MonthlyChart = BuildMonthlyChartData([]);
            this.SectionChart = BuildSectionChartData([]);
            this.cdr.markForCheck();
            return;
        }
        const seq = ++this.trustSequence;
        this.IsTrustLoading = true;
        this.ErrorMessage = '';
        this.cdr.markForCheck();

        try {
            const res = await new GetTrustOperation().Execute(
                { ProgramVersionID: this.CurrentVersionID },
                { provider: this.ProviderToUse },
            );
            if (seq !== this.trustSequence) return;
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = res.ErrorMessage ?? 'Trust could not load.';
                this.Trust = null;
                this.MonthlyChart = BuildMonthlyChartData([]);
                this.SectionChart = BuildSectionChartData([]);
            } else {
                this.Trust = res.Output;
                this.MonthlyChart = BuildMonthlyChartData(res.Output.MonthlyTrend);
                this.SectionChart = BuildSectionChartData(res.Output.BySection);
                this.scheduleEvaluationPoll();
            }
        } catch (err) {
            if (seq === this.trustSequence) {
                this.ErrorMessage = err instanceof Error ? err.message : 'Trust could not load.';
                this.Trust = null;
            }
        } finally {
            if (seq === this.trustSequence) {
                this.IsTrustLoading = false;
                this.cdr.markForCheck();
            }
        }
    }

    public async Raise(row: TrustRow): Promise<void> {
        if (row.CanRaiseTo == null || this.ProviderToUse == null || this.BusyStandardID != null) return;
        await this.changeMode(row.StandardID, row.CanRaiseTo);
    }

    public async Lower(row: TrustRow, to: EvaluationMode): Promise<void> {
        if (!row.CanLower || this.ProviderToUse == null || this.BusyStandardID != null) return;
        await this.changeMode(row.StandardID, to);
    }

    /** Starts a replay evaluation of the current version; the panel then follows it until it ends. */
    public async StartEvaluation(): Promise<void> {
        if (this.ProviderToUse == null || this.CurrentVersionID == null || this.IsStartingEvaluation) return;
        if (this.Trust != null && !this.Trust.EvaluationStart.CanStart) return;
        this.IsStartingEvaluation = true;
        this.EvaluationError = '';
        this.cdr.markForCheck();
        try {
            const res = await new StartEvaluationOperation().Execute({ ProgramVersionID: this.CurrentVersionID }, { provider: this.ProviderToUse });
            if (!res.Success || res.Output == null) {
                this.EvaluationError = res.ErrorMessage ?? 'The evaluation could not start.';
                return;
            }
            await this.LoadTrust();
        } catch (err) {
            this.EvaluationError = err instanceof Error ? err.message : 'The evaluation could not start.';
        } finally {
            this.IsStartingEvaluation = false;
            this.cdr.markForCheck();
        }
    }

    /** Re-reads the evaluation shown; when it has ended, reloads the screen so floors and the start button are current. */
    public async RefreshEvaluation(): Promise<void> {
        const current = this.Trust?.Evaluation ?? null;
        if (current == null || this.ProviderToUse == null || this.Trust == null) return;
        const res = await new GetEvaluationOperation().Execute({ EvaluationRunID: current.EvaluationRunID }, { provider: this.ProviderToUse });
        if (!res.Success || res.Output == null || this.Trust == null || this.Trust.Evaluation?.EvaluationRunID !== current.EvaluationRunID) {
            return;
        }
        if (IsEvaluationActive(res.Output)) {
            this.Trust = { ...this.Trust, Evaluation: res.Output };
            this.cdr.markForCheck();
            this.scheduleEvaluationPoll();
            return;
        }
        await this.LoadTrust();
    }

    public EvaluationProgress(): string {
        const panel = this.Trust?.Evaluation ?? null;
        return panel == null ? '' : EvaluationProgressText(panel);
    }

    public ToggleMonthlyTable(): void {
        this.ShowMonthlyTable = !this.ShowMonthlyTable;
        this.cdr.markForCheck();
    }

    public ToggleSectionTable(): void {
        this.ShowSectionTable = !this.ShowSectionTable;
        this.cdr.markForCheck();
    }

    public FormatRate(rate: number | null | undefined): string {
        return FormatAgreeRate(rate);
    }

    public LowerTargets(mode: EvaluationMode): EvaluationMode[] {
        return LowerTargetsFor(mode);
    }

    public ModeIcon(mode: EvaluationMode): string {
        if (mode === 'AI Automated') return 'fa-solid fa-robot';
        if (mode === 'AI Assisted') return 'fa-solid fa-wand-magic-sparkles';
        return 'fa-solid fa-user';
    }

    public ModeBadgeClass(mode: EvaluationMode): string {
        if (mode === 'AI Automated') return 'cred-trust__mode-badge--automated';
        if (mode === 'AI Assisted') return 'cred-trust__mode-badge--assisted';
        return 'cred-trust__mode-badge--human';
    }

    private scheduleEvaluationPoll(): void {
        this.stopEvaluationPolling();
        if (!IsEvaluationActive(this.Trust?.Evaluation ?? null)) return;
        this.evaluationTimer = setTimeout(() => {
            this.evaluationTimer = null;
            void this.RefreshEvaluation();
        }, EVALUATION_POLL_MS);
    }

    private stopEvaluationPolling(): void {
        if (this.evaluationTimer != null) {
            clearTimeout(this.evaluationTimer);
            this.evaluationTimer = null;
        }
    }

    private applyInitialSelection(): void {
        if (this.SelectedVersionID != null) {
            const match = this.allVersions.find((v) => UUIDsEqual(v.ID, this.SelectedVersionID));
            if (match != null) {
                this.CurrentProgramID = match.ProgramID;
                this.Versions = sortVersionsForSelection(
                    this.allVersions.filter((v) => UUIDsEqual(v.ProgramID, match.ProgramID)),
                );
                this.CurrentVersionID = match.ID;
                return;
            }
        }
        if (this.SelectedProgramID != null) {
            const prog = this.Programs.find((p) => UUIDsEqual(p.ID, this.SelectedProgramID));
            if (prog != null) {
                this.CurrentProgramID = prog.ID;
                this.Versions = sortVersionsForSelection(
                    this.allVersions.filter((v) => UUIDsEqual(v.ProgramID, prog.ID)),
                );
                this.CurrentVersionID = this.Versions[0]?.ID ?? null;
                return;
            }
        }
        const preferred =
            this.Programs.find((p) =>
                this.allVersions.some((v) => UUIDsEqual(v.ProgramID, p.ID) && v.Status === 'Active'),
            ) ?? this.Programs[0];
        this.CurrentProgramID = preferred?.ID ?? null;
        this.Versions =
            this.CurrentProgramID == null
                ? []
                : sortVersionsForSelection(
                      this.allVersions.filter(
                          (v) => UUIDsEqual(v.ProgramID, this.CurrentProgramID),
                      ),
                  );
        this.CurrentVersionID = this.Versions[0]?.ID ?? null;
    }

    private async changeMode(standardID: string, to: EvaluationMode): Promise<void> {
        if (this.ProviderToUse == null) return;
        this.BusyStandardID = standardID;
        this.ActionError = '';
        this.ActionNotice = '';
        this.cdr.markForCheck();

        try {
            const res = await new ChangeEvaluationModeOperation().Execute(
                { StandardID: standardID, To: to },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ActionError = res.ErrorMessage ?? 'Evaluation mode could not be changed.';
                return;
            }
            if (this.Trust != null) {
                this.Trust = ApplyUpdatedRowToTrust(this.Trust, res.Output);
            }
            this.ActionNotice = `${res.Output.Code} evaluation mode set to ${res.Output.Mode}.`;
        } catch (err) {
            this.ActionError = err instanceof Error ? err.message : 'Evaluation mode could not be changed.';
        } finally {
            this.BusyStandardID = null;
            this.cdr.markForCheck();
        }
    }
}
