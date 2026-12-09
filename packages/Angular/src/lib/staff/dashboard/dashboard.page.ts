/**
 * Staff Executive Dashboard screen (FR-16.2): organization-scoped live-application metrics
 * across pipeline stages, monthly finalized decisions, reviewer agreement trend, AI cost per
 * application (surfacing unpriced runs honestly, never as zero), credentials by program & status,
 * and renewals. Every chart uses `@memberjunction/ng-charts` with an accessible table alternative.
 */
import { ChangeDetectorRef, Component, Input, OnChanges, OnInit, SimpleChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RunView, type IMetadataProvider } from '@memberjunction/core';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { MJAreaChartComponent, MJBarChartComponent } from '@memberjunction/ng-charts';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import {
    CredentialingEntity,
    GetDashboardOperation,
    type GetDashboardOutput,
} from '@mj-biz-apps/credentialing-core';
import type { StaffOrganization } from '../../application/area-nav';
import {
    BuildAgreementChartData,
    BuildAiCostChartData,
    BuildCredentialsChartData,
    BuildDecisionsChartData,
    BuildPipelineChartData,
    ComputeDashboardSummary,
    FormatChartCurrency,
    FormatChartPercent,
    FormatCount,
    LIVE_APPLICATIONS_NOTICE,
    type DashboardAgreementChartData,
    type DashboardAiCostChartData,
    type DashboardCredentialsChartData,
    type DashboardDecisionsChartData,
    type DashboardPipelineChartData,
    type DashboardSummaryKpis,
} from './dashboard-model';
import { UUIDsEqual } from '@memberjunction/global';

interface ProgramOption {
    ID: string;
    Name: string;
}

export type DashboardChartKey = 'pipeline' | 'decisions' | 'agreement' | 'aicost' | 'credentials';

function quoteSql(value: string): string {
    return value.replaceAll("'", "''");
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-dashboard',
    imports: [
        FormsModule,
        SharedGenericModule,
        MJAlertComponent,
        MJButtonDirective,
        MJAreaChartComponent,
        MJBarChartComponent,
    ],
    templateUrl: './dashboard.page.html',
    styleUrls: ['./dashboard.page.scss'],
})
export class DashboardPage extends BaseAngularComponent implements OnInit, OnChanges {
    private readonly cdr = inject(ChangeDetectorRef);
    private catalogSequence = 0;
    private dashboardSequence = 0;
    private initialized = false;

    @Input({ required: true }) public Provider: IMetadataProvider | null = null;
    @Input({ required: true }) public Organizations: StaffOrganization[] = [];
    @Input() public SelectedProgramID: string | null = null;
    @Input() public RefreshKey = 0;

    public SelectedOrgID: string | null = null;
    public Programs: ProgramOption[] = [];
    public CurrentProgramID: string = '';

    public IsCatalogLoading = false;
    public IsDashboardLoading = false;
    public ErrorMessage = '';

    public Dashboard: GetDashboardOutput | null = null;
    public Summary: DashboardSummaryKpis = {
        LiveApplications: 0,
        SignedDecisions: 0,
        LatestAgreementText: 'Not measured',
        ActiveCredentials: 0,
    };

    public PipelineChart: DashboardPipelineChartData = BuildPipelineChartData([]);
    public DecisionsChart: DashboardDecisionsChartData = BuildDecisionsChartData([]);
    public AgreementChart: DashboardAgreementChartData = BuildAgreementChartData([]);
    public AiCostChart: DashboardAiCostChartData = BuildAiCostChartData([]);
    public CredentialsChart: DashboardCredentialsChartData = BuildCredentialsChartData([]);

    public ShowPipelineTable = false;
    public ShowDecisionsTable = false;
    public ShowAgreementTable = false;
    public ShowAiCostTable = false;
    public ShowCredentialsTable = false;

    public readonly LiveApplicationsNotice = LIVE_APPLICATIONS_NOTICE;
    public readonly FormatPercentValue = FormatChartPercent;
    public readonly FormatCurrencyValue = FormatChartCurrency;
    public readonly FormatCountValue = FormatCount;

    public ngOnInit(): void {
        this.initialized = true;
        setTimeout(() => {
            void this.Initialize();
        }, 0);
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (!this.initialized) return;
        if (changes['Provider'] || changes['Organizations'] || changes['RefreshKey']) {
            queueMicrotask(() => {
                void this.Initialize();
            });
            return;
        }
        if (changes['SelectedProgramID']) {
            this.CurrentProgramID = this.SelectedProgramID?.trim() ?? '';
            queueMicrotask(() => {
                void this.LoadDashboard();
            });
        }
    }

    public async Initialize(): Promise<void> {
        if (this.ProviderToUse == null || this.Organizations.length === 0) {
            this.Programs = [];
            this.Dashboard = null;
            return;
        }
        if (this.SelectedOrgID == null || !this.Organizations.some((o) => o.ID === this.SelectedOrgID)) {
            this.SelectedOrgID = this.Organizations[0].ID;
        }
        await this.LoadPrograms();
    }

    public async SelectOrg(orgID: string): Promise<void> {
        if (!orgID || UUIDsEqual(orgID, this.SelectedOrgID)) return;
        this.SelectedOrgID = orgID;
        this.CurrentProgramID = '';
        await this.LoadPrograms();
    }

    public async SelectProgram(programID: string): Promise<void> {
        const next = programID ?? '';
        if (UUIDsEqual(next, this.CurrentProgramID)) return;
        this.CurrentProgramID = next;
        await this.LoadDashboard();
    }

    public async LoadPrograms(): Promise<void> {
        if (this.ProviderToUse == null || this.SelectedOrgID == null) return;
        const seq = ++this.catalogSequence;
        this.IsCatalogLoading = true;
        this.ErrorMessage = '';
        this.cdr.markForCheck();

        let ready = false;
        try {
            const res = await RunView.FromMetadataProvider(this.ProviderToUse).RunView<ProgramOption>({
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `AccreditingOrganizationID = '${quoteSql(this.SelectedOrgID)}'`,
                Fields: ['ID', 'Name'],
                OrderBy: 'Name ASC',
                ResultType: 'simple',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
            });
            if (seq !== this.catalogSequence) return;
            if (!res.Success) {
                throw new Error(res.ErrorMessage ?? 'Could not load programs.');
            }
            this.Programs = res.Results ?? [];
            const requested = this.SelectedProgramID?.trim() ?? '';
            if (requested && this.Programs.some((p) => p.ID.toLowerCase() === requested.toLowerCase())) {
                this.CurrentProgramID = requested;
            } else if (!this.Programs.some((p) => UUIDsEqual(p.ID, this.CurrentProgramID))) {
                this.CurrentProgramID = '';
            }
            ready = true;
        } catch (err) {
            if (seq === this.catalogSequence) {
                this.ErrorMessage = err instanceof Error ? err.message : 'Dashboard could not load.';
                this.Dashboard = null;
            }
        } finally {
            if (seq === this.catalogSequence) {
                this.IsCatalogLoading = false;
                this.cdr.markForCheck();
            }
        }
        if (ready && seq === this.catalogSequence) {
            await this.LoadDashboard();
        }
    }

    public async LoadDashboard(): Promise<void> {
        if (this.ProviderToUse == null || this.SelectedOrgID == null) {
            this.Dashboard = null;
            this.resetCharts();
            this.cdr.markForCheck();
            return;
        }
        const seq = ++this.dashboardSequence;
        this.IsDashboardLoading = true;
        this.ErrorMessage = '';
        this.cdr.markForCheck();

        try {
            const programID = this.CurrentProgramID.trim() || null;
            const res = await new GetDashboardOperation().Execute(
                { AccreditingOrganizationID: this.SelectedOrgID, ProgramID: programID },
                { provider: this.ProviderToUse },
            );
            if (seq !== this.dashboardSequence) return;
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = res.ErrorMessage ?? 'Dashboard could not load.';
                this.Dashboard = null;
                this.resetCharts();
            } else {
                this.applyDashboard(res.Output);
            }
        } catch (err) {
            if (seq === this.dashboardSequence) {
                this.ErrorMessage = err instanceof Error ? err.message : 'Dashboard could not load.';
                this.Dashboard = null;
                this.resetCharts();
            }
        } finally {
            if (seq === this.dashboardSequence) {
                this.IsDashboardLoading = false;
                this.cdr.markForCheck();
            }
        }
    }

    public ToggleTable(key: DashboardChartKey): void {
        switch (key) {
            case 'pipeline':
                this.ShowPipelineTable = !this.ShowPipelineTable;
                break;
            case 'decisions':
                this.ShowDecisionsTable = !this.ShowDecisionsTable;
                break;
            case 'agreement':
                this.ShowAgreementTable = !this.ShowAgreementTable;
                break;
            case 'aicost':
                this.ShowAiCostTable = !this.ShowAiCostTable;
                break;
            case 'credentials':
                this.ShowCredentialsTable = !this.ShowCredentialsTable;
                break;
        }
        this.cdr.markForCheck();
    }

    public get SelectedOrganizationName(): string {
        if (this.SelectedOrgID == null) return '';
        return this.Organizations.find((o) => UUIDsEqual(o.ID, this.SelectedOrgID))?.Name ?? '';
    }

    public get UnpricedCostCallouts(): Array<{ Month: string; CostText: string }> {
        return this.AiCostChart.TableRows.filter((r) => r.HasUnpriced).map((r) => ({
            Month: r.Month,
            CostText: r.CostText,
        }));
    }

    private applyDashboard(output: GetDashboardOutput): void {
        this.Dashboard = output;
        this.Summary = ComputeDashboardSummary(output);
        this.PipelineChart = BuildPipelineChartData(output.PipelineByStage);
        this.DecisionsChart = BuildDecisionsChartData(output.DecisionsPerMonth);
        this.AgreementChart = BuildAgreementChartData(output.AgreementTrend);
        this.AiCostChart = BuildAiCostChartData(output.AiCostPerApplication);
        this.CredentialsChart = BuildCredentialsChartData(output.CredentialsByStatus);
    }

    private resetCharts(): void {
        this.PipelineChart = BuildPipelineChartData([]);
        this.DecisionsChart = BuildDecisionsChartData([]);
        this.AgreementChart = BuildAgreementChartData([]);
        this.AiCostChart = BuildAiCostChartData([]);
        this.CredentialsChart = BuildCredentialsChartData([]);
    }
}
