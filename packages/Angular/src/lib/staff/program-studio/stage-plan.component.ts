/**
 * Stage plan editor for Program Studio (C1 Task 5): replaces the legacy Screening and Executive
 * Sign-Off switches with the full stage catalogue, optional stage toggles, the applicant response
 * window, decision mode, and the AI pre-review on submit switch.
 *
 * Pure state transitions and validation live in {@link StagePlanModel} beside the component.
 * Saving calls `Credentialing.SaveStagePlan`, which writes `ProgramVersionStage` rows,
 * `DecisionMode`, `AIPreReviewOnSubmit`, and the legacy booleans in one transaction.
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import {
    MJButtonDirective,
    MJNumericInputComponent,
    MJSwitchComponent,
} from '@memberjunction/ng-ui-components';
import {
    GetDecisionModesOperation,
    PanelVoteRules,
    SaveStagePlanOperation,
    StagePlanRules,
    type ApplicationStatus,
    type DecisionMode,
    type DecisionModeOption,
    type OptionalStage,
    type SaveStagePlanInput,
    type StagePlan,
    type StagePlanDto,
    type StagePlanStageDto,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingProgramVersionEntity } from '@mj-biz-apps/credentialing-entities';
import { StudioMessages } from '../studio-messages';
import type { HookRow, StageRow } from './studio-data';
import { StudioViewModel } from './studio-view-model';
import { UUIDsEqual } from '@memberjunction/global';

const STAGE_PLAN_FIXED_NOTE = 'Fixed once the version is activated.';
const STAGE_PLAN_FROZEN_NOTE = 'These settings define what a review means for applications already in progress, so they can only be changed on a Draft version.';

/** Explanation shown beside Panel Vote while the server reports no voting provider or has not answered. */
export const PANEL_VOTE_DISABLED_REASON = PanelVoteRules.NoProviderActivationReason;

const OPTIONAL_STAGE_ORDER: readonly OptionalStage[] = [
    'Screening',
    'Site Visit',
    'Team Report',
    'Response to Report',
    'Executive Sign-Off',
];

/** One stage row in the vertical catalogue list. */
export type StageCatalogueItem =
    | { Code: ApplicationStatus; Label: string; Description: string; Optional: false }
    | { Code: OptionalStage; Label: string; Description: string; Optional: true };

/** Full forward stage catalogue in the order applications walk it. */
export const STAGE_CATALOGUE_ITEMS: readonly StageCatalogueItem[] = [
    { Code: 'Draft', Label: 'Draft', Description: 'Applicant prepares answers and uploads documents.', Optional: false },
    { Code: 'Submitted', Label: 'Submitted', Description: 'Application is locked and queued for staff.', Optional: false },
    { Code: 'Screening', Label: 'Screening', Description: 'Staff check completeness before review starts.', Optional: true },
    { Code: 'In Review', Label: 'In Review', Description: 'Reviewers examine answers and raise findings.', Optional: false },
    { Code: 'Site Visit', Label: 'Site Visit', Description: 'A visit team schedules and conducts a site visit.', Optional: true },
    { Code: 'Team Report', Label: 'Team Report', Description: 'Review team compiles and releases its report.', Optional: true },
    { Code: 'Response to Report', Label: 'Response to Report', Description: 'Applicant responds to the released report before committee.', Optional: true },
    { Code: 'Committee', Label: 'Committee', Description: 'Committee reviews the record and reaches a decision.', Optional: false },
    { Code: 'Executive Sign-Off', Label: 'Executive Sign-Off', Description: 'Signatory reviews and signs the decision.', Optional: true },
    { Code: 'Decided', Label: 'Decided', Description: 'Outcome is recorded and credential is issued if approved.', Optional: false },
    { Code: 'Closed', Label: 'Closed', Description: 'Application record is closed.', Optional: false },
];

/** Pure immutable view model for editing a version's stage plan. */
export class StagePlanModel {
    public readonly Enabled: ReadonlySet<OptionalStage>;
    public readonly ResponseWindowDays: number | null;
    public readonly DecisionMode: DecisionMode;
    public readonly AIPreReviewOnSubmit: boolean;

    private constructor(state: {
        Enabled: ReadonlySet<OptionalStage>;
        ResponseWindowDays: number | null;
        DecisionMode: DecisionMode;
        AIPreReviewOnSubmit: boolean;
    }) {
        this.Enabled = state.Enabled;
        this.ResponseWindowDays = state.ResponseWindowDays;
        this.DecisionMode = state.DecisionMode;
        this.AIPreReviewOnSubmit = state.AIPreReviewOnSubmit;
    }

    /** Builds a model from stored stage rows and version settings. */
    public static From(
        rows: readonly { StageCode: OptionalStage; WindowDays: number | null }[],
        version: { DecisionMode: DecisionMode; AIPreReviewOnSubmit: boolean },
    ): StagePlanModel {
        const plan = StagePlanRules.FromRows(rows, version);
        return new StagePlanModel({
            Enabled: new Set(plan.Enabled),
            ResponseWindowDays: plan.ResponseWindowDays,
            DecisionMode: plan.DecisionMode,
            AIPreReviewOnSubmit: plan.AIPreReviewOnSubmit,
        });
    }

    /** Builds a model from a saved {@link StagePlanDto}. */
    public static FromDto(dto: StagePlanDto): StagePlanModel {
        return StagePlanModel.From(dto.Stages, {
            DecisionMode: dto.DecisionMode,
            AIPreReviewOnSubmit: dto.AIPreReviewOnSubmit,
        });
    }

    public IsEnabled(stage: OptionalStage): boolean {
        return this.Enabled.has(stage);
    }

    /**
     * Toggles an optional stage. Turning `Response to Report` on also turns `Team Report` on;
     * turning `Team Report` off also turns `Response to Report` off and clears its window.
     */
    public Toggle(stage: OptionalStage): StagePlanModel {
        const next = new Set(this.Enabled);
        let nextWindow = this.ResponseWindowDays;
        const turningOn = !next.has(stage);

        if (turningOn) {
            next.add(stage);
            if (stage === 'Response to Report') {
                next.add('Team Report');
            }
        } else {
            next.delete(stage);
            if (stage === 'Team Report') {
                next.delete('Response to Report');
                nextWindow = null;
            } else if (stage === 'Response to Report') {
                nextWindow = null;
            }
        }

        return new StagePlanModel({
            Enabled: next,
            ResponseWindowDays: nextWindow,
            DecisionMode: this.DecisionMode,
            AIPreReviewOnSubmit: this.AIPreReviewOnSubmit,
        });
    }

    public WithResponseWindow(days: number | null): StagePlanModel {
        return new StagePlanModel({
            Enabled: this.Enabled,
            ResponseWindowDays: days,
            DecisionMode: this.DecisionMode,
            AIPreReviewOnSubmit: this.AIPreReviewOnSubmit,
        });
    }

    public WithDecisionMode(mode: DecisionMode): StagePlanModel {
        return new StagePlanModel({
            Enabled: this.Enabled,
            ResponseWindowDays: this.ResponseWindowDays,
            DecisionMode: mode,
            AIPreReviewOnSubmit: this.AIPreReviewOnSubmit,
        });
    }

    public WithAIPreReviewOnSubmit(enabled: boolean): StagePlanModel {
        return new StagePlanModel({
            Enabled: this.Enabled,
            ResponseWindowDays: this.ResponseWindowDays,
            DecisionMode: this.DecisionMode,
            AIPreReviewOnSubmit: enabled,
        });
    }

    /** Validation sentences from {@link StagePlanRules.Validate}; empty when valid. */
    public Errors(): string[] {
        const result = StagePlanRules.Validate(this.ToPlan());
        return !result.Allowed && 'Reason' in result ? [result.Reason] : [];
    }

    public ToPlan(): StagePlan {
        return {
            Enabled: this.Enabled,
            ResponseWindowDays: this.Enabled.has('Response to Report') ? this.ResponseWindowDays : null,
            DecisionMode: this.DecisionMode,
            AIPreReviewOnSubmit: this.AIPreReviewOnSubmit,
        };
    }

    public ToDto(): StagePlanDto {
        const stages: StagePlanStageDto[] = [];
        for (const code of OPTIONAL_STAGE_ORDER) {
            if (this.Enabled.has(code)) {
                stages.push({
                    StageCode: code,
                    WindowDays: code === 'Response to Report' ? this.ResponseWindowDays : null,
                });
            }
        }
        return {
            Stages: stages,
            DecisionMode: this.DecisionMode,
            AIPreReviewOnSubmit: this.AIPreReviewOnSubmit,
        };
    }

    public ToInput(programVersionID: string): SaveStagePlanInput {
        return {
            ProgramVersionID: programVersionID,
            ...this.ToDto(),
        };
    }

    public Equals(other: StagePlanModel): boolean {
        if (
            this.DecisionMode !== other.DecisionMode ||
            this.AIPreReviewOnSubmit !== other.AIPreReviewOnSubmit ||
            this.ResponseWindowDays !== other.ResponseWindowDays ||
            this.Enabled.size !== other.Enabled.size
        ) {
            return false;
        }
        for (const stage of this.Enabled) {
            if (!other.Enabled.has(stage)) {
                return false;
            }
        }
        return true;
    }
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-stage-plan',
    imports: [FormsModule, MJButtonDirective, MJNumericInputComponent, MJSwitchComponent],
    templateUrl: './stage-plan.component.html',
    styleUrls: ['./stage-plan.component.scss'],
})
export class StagePlanComponent extends BaseAngularComponent implements OnInit {
    private readonly cdr = inject(ChangeDetectorRef);
    private _version: mjBizAppsCredentialingProgramVersionEntity | null = null;
    private _stages: readonly StageRow[] = [];
    private loadedVersionID: string | null = null;
    private savedModel: StagePlanModel = StagePlanModel.From([], {
        DecisionMode: 'Passive Window',
        AIPreReviewOnSubmit: true,
    });

    public readonly Catalogue = STAGE_CATALOGUE_ITEMS;
    public PanelVoteEnabled = false;
    public PanelVoteDisabledReason = PANEL_VOTE_DISABLED_REASON;
    public Model: StagePlanModel = this.savedModel;
    public IsSaving = false;
    public ErrorMessage = '';
    public SavedMessage = '';

    public ngOnInit(): void {
        void this.loadDecisionModes();
    }

    /** Applies decision mode availability returned by `Credentialing.GetDecisionModes`. */
    public ApplyDecisionModes(modes: readonly DecisionModeOption[]): void {
        const panelOption = modes.find((m) => m.Mode === 'Panel Vote');
        if (panelOption == null) {
            return;
        }
        this.PanelVoteEnabled = panelOption.Enabled;
        this.PanelVoteDisabledReason = panelOption.Enabled
            ? ''
            : (panelOption.DisabledReason ?? PANEL_VOTE_DISABLED_REASON);
        this.cdr.markForCheck();
    }

    @Input()
    public set Version(value: mjBizAppsCredentialingProgramVersionEntity | null) {
        this._version = value;
        this.resetFromInputs();
    }
    public get Version(): mjBizAppsCredentialingProgramVersionEntity | null {
        return this._version;
    }

    @Input()
    public set Stages(value: readonly StageRow[]) {
        this._stages = value ?? [];
        this.resetFromInputs();
    }
    public get Stages(): readonly StageRow[] {
        return this._stages;
    }

    @Input()
    public Hooks: readonly HookRow[] = [];

    @Output() public readonly Saved = new EventEmitter<string>();
    @Output() public readonly ReloadRequested = new EventEmitter<void>();

    public get CanEdit(): boolean {
        return this._version != null && StudioViewModel.For({ Status: this._version.Status }).SettingsTierEditable.WorkflowToggles;
    }

    public get Note(): string {
        return this.CanEdit ? STAGE_PLAN_FIXED_NOTE : STAGE_PLAN_FROZEN_NOTE;
    }

    public get Dirty(): boolean {
        return !this.Model.Equals(this.savedModel);
    }

    public get CanSave(): boolean {
        return this.CanEdit && !this.IsSaving && this.Dirty && this._version != null;
    }

    public StageInputID(code: string): string {
        return `cred-stage-plan-${code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    }

    public DecisionModeLabel(mode: DecisionMode): string {
        return mode === 'Panel Vote' ? 'Panel vote' : 'Passive window';
    }

    public HooksForStage(stageCode: ApplicationStatus): HookRow[] {
        if (!this._version) {
            return [];
        }
        const versionID = this._version.ID.toLowerCase();
        return this.Hooks.filter(
            (h) => UUIDsEqual(h.ProgramVersionID, versionID) && h.StageCode === stageCode,
        ).sort((a, b) => a.Sequence - b.Sequence || a.Name.localeCompare(b.Name));
    }

    public OnToggleStage(stage: OptionalStage): void {
        if (!this.CanEdit || this.IsSaving) {
            return;
        }
        this.clearMessages();
        this.Model = this.Model.Toggle(stage);
        this.cdr.markForCheck();
    }

    public OnResponseWindowChange(value: number | null): void {
        if (!this.CanEdit || this.IsSaving) {
            return;
        }
        this.clearMessages();
        this.Model = this.Model.WithResponseWindow(value);
        this.cdr.markForCheck();
    }

    public OnDecisionModeChange(mode: DecisionMode): void {
        if (!this.CanEdit || this.IsSaving || (mode === 'Panel Vote' && !this.PanelVoteEnabled)) {
            return;
        }
        this.clearMessages();
        this.Model = this.Model.WithDecisionMode(mode);
        this.cdr.markForCheck();
    }

    private async loadDecisionModes(): Promise<void> {
        if (!this.ProviderToUse) {
            return;
        }
        try {
            const res = await new GetDecisionModesOperation().Execute({}, { provider: this.ProviderToUse });
            if (res.Success && res.Output?.Modes != null) {
                this.ApplyDecisionModes(res.Output.Modes);
            }
        } catch {
            // Keep Panel Vote disabled with the default explanation if availability cannot be queried.
        }
    }

    public OnAIPreReviewChange(enabled: boolean): void {
        if (!this.CanEdit || this.IsSaving) {
            return;
        }
        this.clearMessages();
        this.Model = this.Model.WithAIPreReviewOnSubmit(Boolean(enabled));
        this.cdr.markForCheck();
    }

    public async Save(): Promise<void> {
        const version = this._version;
        if (!this.CanSave || version == null) {
            return;
        }
        this.clearMessages();
        const errors = this.Model.Errors();
        if (errors.length > 0) {
            this.ErrorMessage = errors[0];
            this.cdr.markForCheck();
            return;
        }

        this.IsSaving = true;
        this.cdr.markForCheck();
        try {
            const result = await new SaveStagePlanOperation().Execute(this.Model.ToInput(version.ID), {
                provider: this.ProviderToUse,
            });
            if (result.Success && result.Output != null) {
                const updated = StagePlanModel.FromDto(result.Output.Plan);
                this.savedModel = updated;
                this.Model = updated;
                this.SavedMessage = 'Stage plan saved.';
                this.Saved.emit(version.ID);
            } else {
                this.showError(StudioMessages.ForUser(result.ErrorMessage || 'The stage plan was not saved.'));
            }
        } catch (e) {
            this.showError(StudioMessages.FromError(e));
        } finally {
            this.IsSaving = false;
            this.cdr.markForCheck();
        }
    }

    public Discard(): void {
        this.Model = this.savedModel;
        this.clearMessages();
        this.cdr.markForCheck();
    }

    private resetFromInputs(): void {
        const version = this._version;
        const versionID = version?.ID?.toLowerCase() ?? null;
        const switchedVersion = !UUIDsEqual(versionID, this.loadedVersionID);
        this.loadedVersionID = versionID;
        const matchingRows = versionID
            ? this._stages.filter((row) => UUIDsEqual(row.ProgramVersionID, versionID))
            : [];
        const model = StagePlanModel.From(matchingRows, {
            DecisionMode: version?.DecisionMode ?? 'Passive Window',
            AIPreReviewOnSubmit: version?.AIPreReviewOnSubmit ?? true,
        });
        this.savedModel = model;
        this.Model = model;
        if (switchedVersion) {
            this.clearMessages();
        }
        this.cdr.markForCheck();
    }

    private clearMessages(): void {
        this.ErrorMessage = '';
        this.SavedMessage = '';
    }

    private showError(message: string): void {
        this.ErrorMessage = message;
        if (StudioMessages.MeansStaleView(message)) {
            this.ReloadRequested.emit();
        }
    }
}
