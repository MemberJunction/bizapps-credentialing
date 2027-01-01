/**
 * Staff Data Bindings page — configures, ranks, status-transitions, and dry-runs
 * host-query and prior-answer sources per standard on Draft and Active versions (FR-7.5).
 */
import { ChangeDetectorRef, Component, Input, OnChanges, OnInit, SimpleChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RunView } from '@memberjunction/core';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJButtonDirective,
    MJEmptyStateComponent,
    MjSlidePanelComponent,
} from '@memberjunction/ng-ui-components';
import {
    CredentialingEntity,
    DryRunBindingOperation,
    GetBindingsOperation,
    ListBindableQueriesOperation,
    ReorderBindingsOperation,
    SaveBindingOperation,
    SetBindingStatusOperation,
    type BindableQueryView,
    type BindableSourceType,
    type BindingSourceMode,
    type BindingStandardView,
    type BindingView,
    type DryRunBindingOutput,
    type VersionStatus,
} from '@mj-biz-apps/credentialing-core';
import type { StaffOrganization } from '../../application/area-nav';
import {
    AvailableStatusTransitions,
    BuildEditorSentencePreview,
    CanMoveBinding,
    FieldOptionsForQuery,
    FormatDryRunTimestamp,
    OutcomeBadgeTone,
    PRIOR_RESPONSE_MODE_NOTE,
    ParameterOptionsForQuery,
    RETIRED_VERSION_BINDINGS_NOTE,
    StatusBadgeTone,
    SwapBindingOrder,
    type BindingSelectOption,
    type StatusActionSpec,
} from './bindings-model';
import { FocusPanelDirective } from '../../shared/focus-panel.directive';
import { UUIDsEqual } from '@memberjunction/global';

export interface BindingProgramOption {
    ID: string;
    Name: string;
}

export interface BindingVersionOption {
    ID: string;
    Label: string;
    Status: VersionStatus;
}

export interface DryRunSubjectOption {
    SubjectID: string;
    DisplayName: string;
    ApplicationStatus: string;
}

interface EditorState {
    StandardID: string;
    StandardCode: string;
    StandardStatement: string;
    ResponseSourceID: string | null;
    SourceType: BindableSourceType;
    QueryID: string;
    ResultField: string;
    PartyParameter: string;
    Mode: BindingSourceMode;
    Rank: number;
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-bindings',
    imports: [
        FocusPanelDirective,
        SharedGenericModule,
        FormsModule,
        MJAlertComponent,
        MJButtonDirective,
        MJEmptyStateComponent,
        MjSlidePanelComponent,
    ],
    templateUrl: './bindings.page.html',
    styleUrls: ['./bindings.page.scss'],
})
export class BindingsPage extends BaseAngularComponent implements OnInit, OnChanges {
    @Input() public Organizations: StaffOrganization[] = [];
    @Input() public SelectedProgramID: string | null = null;
    @Input() public SelectedVersionID: string | null = null;
    @Input() public RefreshKey = 0;

    private readonly cdr = inject(ChangeDetectorRef);

    public Loading = true;
    public BindingsLoading = false;
    public Saving = false;
    public BusyBindingID: string | null = null;
    public ErrorMessage: string | null = null;
    public NoticeMessage: string | null = null;

    public SelectedOrgID = '';
    public Programs: BindingProgramOption[] = [];
    public CurrentProgramID = '';
    public Versions: BindingVersionOption[] = [];
    public CurrentVersionID = '';
    public BindableQueries: BindableQueryView[] = [];
    public Standards: BindingStandardView[] = [];
    public DryRunSubjects: DryRunSubjectOption[] = [];
    public SelectedSubjectID = '';
    public LatestDryRunResult: (DryRunBindingOutput & { BindingSentence: string; SubjectName: string }) | null = null;

    public Editor: EditorState | null = null;
    public EditorError: string | null = null;

    public readonly RetiredVersionNote = RETIRED_VERSION_BINDINGS_NOTE;
    public readonly PriorResponseNote = PRIOR_RESPONSE_MODE_NOTE;
    public readonly Modes: readonly BindingSourceMode[] = ['Prefill Only', 'Verify Only', 'Both'];

    public ngOnInit(): void {
        void this.initializeOrganization();
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (changes['Organizations'] || changes['RefreshKey']) {
            void this.initializeOrganization();
        }
    }

    public get CurrentVersion(): BindingVersionOption | null {
        return this.Versions.find((v) => UUIDsEqual(v.ID, this.CurrentVersionID)) ?? null;
    }

    public get IsVersionRetired(): boolean {
        return this.CurrentVersion?.Status === 'Retired';
    }

    public get SelectedQuery(): BindableQueryView | null {
        if (this.Editor == null || !this.Editor.QueryID) {
            return null;
        }
        return this.BindableQueries.find((q) => q.QueryID.toLowerCase() === this.Editor!.QueryID.toLowerCase()) ?? null;
    }

    public get EditorFieldOptions(): BindingSelectOption[] {
        return FieldOptionsForQuery(this.SelectedQuery, this.Editor?.ResultField ?? null);
    }

    public get EditorParameterOptions(): BindingSelectOption[] {
        return ParameterOptionsForQuery(this.SelectedQuery, this.Editor?.PartyParameter ?? null);
    }

    public get EditorPreviewSentence(): string {
        if (this.Editor == null) {
            return '';
        }
        return BuildEditorSentencePreview({
            Rank: this.Editor.Rank,
            SourceType: this.Editor.SourceType,
            Mode: this.Editor.Mode,
            ResultField: this.Editor.ResultField || null,
            QueryName: this.SelectedQuery?.Name ?? null,
        });
    }

    public async SelectOrg(orgID: string): Promise<void> {
        this.SelectedOrgID = orgID;
        await this.loadProgramsForOrg();
    }

    public async SelectProgram(programID: string): Promise<void> {
        this.CurrentProgramID = programID;
        this.Versions = [];
        this.CurrentVersionID = '';
        this.Standards = [];
        await Promise.all([this.loadBindableQueries(), this.loadVersionsForProgram()]);
    }

    public async SelectVersion(versionID: string): Promise<void> {
        this.CurrentVersionID = versionID;
        this.LatestDryRunResult = null;
        await this.loadVersionBindingsAndSubjects();
    }

    public StatusToneOf(binding: BindingView): string {
        return StatusBadgeTone(binding.Status);
    }

    public OutcomeToneOf(outcome: DryRunBindingOutput['Outcome']): string {
        return OutcomeBadgeTone(outcome);
    }

    public FormatTimestamp(iso: string): string {
        return FormatDryRunTimestamp(iso);
    }

    public CanMove(standard: BindingStandardView, index: number, direction: 'up' | 'down'): boolean {
        return !this.IsVersionRetired && this.BusyBindingID == null && CanMoveBinding(standard.Bindings, index, direction);
    }

    public ActionsFor(binding: BindingView): StatusActionSpec[] {
        return AvailableStatusTransitions(binding, this.CurrentVersion?.Status ?? null);
    }

    public async MoveBinding(standard: BindingStandardView, index: number, direction: 'up' | 'down'): Promise<void> {
        if (!this.CanMove(standard, index, direction)) {
            return;
        }
        const binding = standard.Bindings[index];
        const nextIDs = SwapBindingOrder(standard.Bindings, index, direction);
        this.BusyBindingID = binding.ResponseSourceID;
        this.ErrorMessage = null;
        this.NoticeMessage = null;
        this.cdr.markForCheck();
        try {
            const res = await new ReorderBindingsOperation().Execute(
                { StandardID: standard.StandardID, ResponseSourceIDs: nextIDs },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = res.ErrorMessage ?? 'Reordering failed.';
                return;
            }
            standard.Bindings = res.Output.Bindings;
        } finally {
            this.BusyBindingID = null;
            this.cdr.markForCheck();
        }
    }

    public async SetStatus(standard: BindingStandardView, binding: BindingView, action: StatusActionSpec): Promise<void> {
        if (action.Disabled || this.BusyBindingID != null) {
            return;
        }
        this.BusyBindingID = binding.ResponseSourceID;
        this.ErrorMessage = null;
        this.NoticeMessage = null;
        this.cdr.markForCheck();
        try {
            const res = await new SetBindingStatusOperation().Execute(
                { ResponseSourceID: binding.ResponseSourceID, To: action.To },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = res.ErrorMessage ?? 'Changing binding status failed.';
                return;
            }
            this.replaceBinding(standard, res.Output);
            this.NoticeMessage =
                action.To === 'Active'
                    ? `Binding activated. Existing Draft applications are being updated in the background.`
                    : `Binding marked ${action.To}.`;
        } finally {
            this.BusyBindingID = null;
            this.cdr.markForCheck();
        }
    }

    public async RunDryRun(standard: BindingStandardView, binding: BindingView): Promise<void> {
        if (!this.SelectedSubjectID || this.BusyBindingID != null) {
            return;
        }
        const subjectName =
            this.DryRunSubjects.find((s) => UUIDsEqual(s.SubjectID, this.SelectedSubjectID))?.DisplayName ?? 'Subject';
        this.BusyBindingID = binding.ResponseSourceID;
        this.ErrorMessage = null;
        this.NoticeMessage = null;
        this.cdr.markForCheck();
        try {
            const res = await new DryRunBindingOperation().Execute(
                { ResponseSourceID: binding.ResponseSourceID, SubjectID: this.SelectedSubjectID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = res.ErrorMessage ?? 'Dry run failed.';
                return;
            }
            this.LatestDryRunResult = {
                ...res.Output,
                BindingSentence: binding.Sentence,
                SubjectName: subjectName,
            };
            await this.reloadStandardBindingsOnly(standard);
        } finally {
            this.BusyBindingID = null;
            this.cdr.markForCheck();
        }
    }

    public OpenAddEditor(standard: BindingStandardView): void {
        const defaultQuery = this.BindableQueries[0] ?? null;
        this.EditorError = null;
        this.Editor = {
            StandardID: standard.StandardID,
            StandardCode: standard.Code,
            StandardStatement: standard.Statement,
            ResponseSourceID: null,
            SourceType: 'Host Query',
            QueryID: defaultQuery?.QueryID ?? '',
            ResultField: defaultQuery?.Fields[0] ?? '',
            PartyParameter: defaultQuery?.Parameters[0] ?? '',
            Mode: 'Prefill Only',
            Rank: standard.Bindings.length + 1,
        };
        this.cdr.markForCheck();
    }

    public OpenEditEditor(standard: BindingStandardView, binding: BindingView): void {
        if (binding.SourceType === 'Document Extraction') {
            return;
        }
        this.EditorError = null;
        this.Editor = {
            StandardID: standard.StandardID,
            StandardCode: standard.Code,
            StandardStatement: standard.Statement,
            ResponseSourceID: binding.ResponseSourceID,
            SourceType: binding.SourceType,
            QueryID: binding.QueryID ?? '',
            ResultField: binding.ResultField ?? '',
            PartyParameter: binding.PartyParameter ?? '',
            Mode: binding.Mode,
            Rank: binding.Rank,
        };
        this.cdr.markForCheck();
    }

    public CloseEditor(): void {
        this.Editor = null;
        this.EditorError = null;
        this.cdr.markForCheck();
    }

    public OnEditorSourceTypeChange(sourceType: BindableSourceType): void {
        if (this.Editor == null || this.Editor.ResponseSourceID != null) {
            return;
        }
        this.Editor.SourceType = sourceType;
        if (sourceType === 'Prior Response') {
            this.Editor.Mode = 'Prefill Only';
        } else if (!this.Editor.QueryID && this.BindableQueries.length > 0) {
            this.OnEditorQueryChange(this.BindableQueries[0].QueryID);
        }
        this.cdr.markForCheck();
    }

    public OnEditorQueryChange(queryID: string): void {
        if (this.Editor == null) {
            return;
        }
        this.Editor.QueryID = queryID;
        const query = this.BindableQueries.find((q) => UUIDsEqual(q.QueryID, queryID)) ?? null;
        this.Editor.ResultField = query?.Fields[0] ?? '';
        this.Editor.PartyParameter = query?.Parameters[0] ?? '';
        this.cdr.markForCheck();
    }

    public async SaveEditor(): Promise<void> {
        if (this.Editor == null || this.Saving) {
            return;
        }
        this.Saving = true;
        this.EditorError = null;
        this.ErrorMessage = null;
        this.NoticeMessage = null;
        this.cdr.markForCheck();
        try {
            const editor = this.Editor;
            const res = await new SaveBindingOperation().Execute(
                {
                    ResponseSourceID: editor.ResponseSourceID,
                    StandardID: editor.StandardID,
                    SourceType: editor.SourceType,
                    QueryID: editor.SourceType === 'Host Query' ? editor.QueryID : null,
                    ResultField: editor.SourceType === 'Host Query' ? editor.ResultField : null,
                    PartyParameter: editor.SourceType === 'Host Query' ? editor.PartyParameter : null,
                    Mode: editor.SourceType === 'Prior Response' ? 'Prefill Only' : editor.Mode,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.EditorError = res.ErrorMessage ?? 'Saving the binding failed.';
                return;
            }
            const targetStandard = this.Standards.find((s) => UUIDsEqual(s.StandardID, editor.StandardID));
            if (targetStandard != null) {
                if (editor.ResponseSourceID == null) {
                    targetStandard.Bindings = [...targetStandard.Bindings, res.Output];
                } else {
                    this.replaceBinding(targetStandard, res.Output);
                }
            }
            this.NoticeMessage = 'Binding saved as Proposed. Activate it when ready.';
            this.Editor = null;
        } finally {
            this.Saving = false;
            this.cdr.markForCheck();
        }
    }

    private replaceBinding(standard: BindingStandardView, updated: BindingView): void {
        const idx = standard.Bindings.findIndex((b) => UUIDsEqual(b.ResponseSourceID, updated.ResponseSourceID));
        if (idx >= 0) {
            standard.Bindings = [
                ...standard.Bindings.slice(0, idx),
                updated,
                ...standard.Bindings.slice(idx + 1),
            ];
        } else {
            standard.Bindings = [...standard.Bindings, updated];
        }
    }

    private async initializeOrganization(): Promise<void> {
        this.Loading = true;
        this.ErrorMessage = null;
        this.NoticeMessage = null;
        this.cdr.markForCheck();
        if (this.Organizations.length === 0) {
            this.SelectedOrgID = '';
            this.Programs = [];
            this.Versions = [];
            this.Standards = [];
            this.Loading = false;
            this.cdr.markForCheck();
            return;
        }
        if (!this.SelectedOrgID || !this.Organizations.some((o) => UUIDsEqual(o.ID, this.SelectedOrgID))) {
            this.SelectedOrgID = this.Organizations[0].ID;
        }
        await this.loadProgramsForOrg();
    }

    private async loadProgramsForOrg(): Promise<void> {
        this.Loading = true;
        this.ErrorMessage = null;
        this.cdr.markForCheck();
        try {
            const res = await RunView.FromMetadataProvider(this.ProviderToUse).RunView<BindingProgramOption>(
                {
                    EntityName: CredentialingEntity.Program,
                    ExtraFilter: `AccreditingOrganizationID = '${this.SelectedOrgID}'`,
                    Fields: ['ID', 'Name'],
                    OrderBy: 'Name ASC',
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
            );
            if (!res.Success) {
                this.ErrorMessage = res.ErrorMessage ?? 'Loading programs failed.';
                return;
            }
            this.Programs = res.Results ?? [];
            const requested = this.SelectedProgramID
                ? this.Programs.find((p) => UUIDsEqual(p.ID, this.SelectedProgramID))
                : undefined;
            const chosen = requested ?? this.Programs[0] ?? null;
            this.CurrentProgramID = chosen?.ID ?? '';
            if (this.CurrentProgramID) {
                await Promise.all([this.loadBindableQueries(), this.loadVersionsForProgram()]);
            } else {
                this.Versions = [];
                this.CurrentVersionID = '';
                this.Standards = [];
            }
        } finally {
            this.Loading = false;
            this.cdr.markForCheck();
        }
    }

    private async loadBindableQueries(): Promise<void> {
        if (!this.CurrentProgramID) {
            this.BindableQueries = [];
            return;
        }
        const res = await new ListBindableQueriesOperation().Execute(
            { ProgramID: this.CurrentProgramID },
            { provider: this.ProviderToUse },
        );
        if (res.Success && res.Output != null) {
            this.BindableQueries = res.Output.Queries;
        } else {
            this.BindableQueries = [];
        }
    }

    private async loadVersionsForProgram(): Promise<void> {
        if (!this.CurrentProgramID) {
            return;
        }
        const res = await RunView.FromMetadataProvider(this.ProviderToUse).RunView<BindingVersionOption>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ProgramID = '${this.CurrentProgramID}'`,
                Fields: ['ID', 'Label', 'Status'],
                OrderBy: '__mj_CreatedAt DESC',
                ResultType: 'simple',
                SkipTotalRowCount: true,
            },
        );
        if (!res.Success) {
            this.ErrorMessage = res.ErrorMessage ?? 'Loading versions failed.';
            return;
        }
        this.Versions = res.Results ?? [];
        const requested = this.SelectedVersionID
            ? this.Versions.find((v) => UUIDsEqual(v.ID, this.SelectedVersionID))
            : undefined;
        const preferred = requested ??
            this.Versions.find((v) => v.Status === 'Active') ??
            this.Versions.find((v) => v.Status === 'Draft') ??
            this.Versions[0] ??
            null;
        this.CurrentVersionID = preferred?.ID ?? '';
        await this.loadVersionBindingsAndSubjects();
    }

    private async loadVersionBindingsAndSubjects(): Promise<void> {
        if (!this.CurrentVersionID) {
            this.Standards = [];
            this.DryRunSubjects = [];
            this.SelectedSubjectID = '';
            return;
        }
        this.BindingsLoading = true;
        this.cdr.markForCheck();
        try {
            const [bindingsRes, appAndSubjects] = await Promise.all([
                new GetBindingsOperation().Execute(
                    { ProgramVersionID: this.CurrentVersionID },
                    { provider: this.ProviderToUse },
                ),
                RunView.FromMetadataProvider(this.ProviderToUse).RunViews<{
                    ID?: string;
                    SubjectID?: string;
                    Status?: string;
                    DisplayName?: string;
                }>(
                    [
                        {
                            EntityName: CredentialingEntity.Application,
                            ExtraFilter: `ProgramVersionID = '${this.CurrentVersionID}'`,
                            Fields: ['SubjectID', 'Status'],
                            ResultType: 'simple',
                            SkipTotalRowCount: true,
                        },
                        {
                            EntityName: CredentialingEntity.Subject,
                            ExtraFilter: `AccreditingOrganizationID = '${this.SelectedOrgID}'`,
                            Fields: ['ID', 'DisplayName'],
                            OrderBy: 'DisplayName ASC',
                            ResultType: 'simple',
                            SkipTotalRowCount: true,
                        },
                    ],
                ),
            ]);

            if (!bindingsRes.Success || bindingsRes.Output == null) {
                this.ErrorMessage = bindingsRes.ErrorMessage ?? 'Loading data bindings failed.';
                this.Standards = [];
            } else {
                this.Standards = bindingsRes.Output.Standards;
            }

            const appRows = appAndSubjects[0]?.Success ? (appAndSubjects[0].Results ?? []) : [];
            const subjectRows = appAndSubjects[1]?.Success ? (appAndSubjects[1].Results ?? []) : [];
            const nameBySubjectID = new Map(
                subjectRows.map((s) => [(s.ID ?? '').toLowerCase(), s.DisplayName ?? 'Subject']),
            );
            const seenSubjects = new Set<string>();
            const options: DryRunSubjectOption[] = [];
            for (const app of appRows) {
                if (!app.SubjectID) continue;
                const key = app.SubjectID.toLowerCase();
                if (seenSubjects.has(key)) continue;
                seenSubjects.add(key);
                options.push({
                    SubjectID: app.SubjectID,
                    DisplayName: nameBySubjectID.get(key) ?? app.SubjectID,
                    ApplicationStatus: app.Status ?? 'Draft',
                });
            }
            options.sort((a, b) => a.DisplayName.localeCompare(b.DisplayName));
            this.DryRunSubjects = options;
            if (!this.DryRunSubjects.some((s) => UUIDsEqual(s.SubjectID, this.SelectedSubjectID))) {
                this.SelectedSubjectID = this.DryRunSubjects[0]?.SubjectID ?? '';
            }
        } finally {
            this.BindingsLoading = false;
            this.cdr.markForCheck();
        }
    }

    private async reloadStandardBindingsOnly(standard: BindingStandardView): Promise<void> {
        if (!this.CurrentVersionID) {
            return;
        }
        const res = await new GetBindingsOperation().Execute(
            { ProgramVersionID: this.CurrentVersionID },
            { provider: this.ProviderToUse },
        );
        if (res.Success && res.Output != null) {
            const refreshed = res.Output.Standards.find(
                (s) => UUIDsEqual(s.StandardID, standard.StandardID),
            );
            if (refreshed != null) {
                standard.Bindings = refreshed.Bindings;
            }
        }
    }
}
