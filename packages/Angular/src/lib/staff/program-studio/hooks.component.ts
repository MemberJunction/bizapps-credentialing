/**
 * Stage automation & lifecycle hook bindings editor for Program Studio (C1 Task 9).
 *
 * Lists hooks configured on the selected program version. On a Draft version, staff can add,
 * edit, or delete hooks, choosing targets from `Credentialing.ListHookTargets` (active Actions
 * excluding Credentialing's own hook Actions, and active AI Agents with `IsFlow` shown).
 * Gate hooks enforce stage selection and a positive timeout via `HookRules.ValidateBinding`.
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import {
    MJAlertComponent,
    MJButtonDirective,
    MJDropdownComponent,
    MJNumericInputComponent,
    MJSwitchComponent,
} from '@memberjunction/ng-ui-components';
import {
    DeleteHookOperation,
    HOOKABLE_STAGES,
    HookRules,
    ListHookTargetsOperation,
    SaveHookOperation,
    type ApplicationStatus,
    type HookOnFailure,
    type HookPoint,
    type HookTargetActionView,
    type HookTargetAgentView,
    type HookTargetKind,
    type SaveHookInput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingProgramVersionEntity } from '@mj-biz-apps/credentialing-entities';
import { StudioMessages } from '../studio-messages';
import type { HookRow } from './studio-data';
import { StudioViewModel } from './studio-view-model';
import { UUIDsEqual } from '@memberjunction/global';

const HOOKS_FIXED_NOTE = 'Automation hooks run when applications reach a stage gate or lifecycle boundary.';
const HOOKS_FROZEN_NOTE = 'Hooks define how applications are checked and gated, so they can only be changed on a Draft version.';

/** Mutable form state for creating or editing a hook binding. */
export interface HookEditorFormState {
    HookID: string | null;
    Name: string;
    StageCode: ApplicationStatus | null;
    HookPoint: HookPoint;
    TargetKind: HookTargetKind;
    TargetID: string;
    IsBlocking: boolean;
    TimeoutHours: number | null;
    OnFailure: HookOnFailure;
    Sequence: number;
}

/** Dropdown option for hook target selection. */
export interface HookTargetChoice {
    ID: string;
    Label: string;
    Description: string;
}

/** Dropdown option for stage selection. */
export interface HookStageChoice {
    Code: ApplicationStatus;
    Label: string;
}

const HOOK_POINT_OPTIONS: readonly HookPoint[] = [
    'Gate',
    'On Enter',
    'On Signed',
    'On Issued',
    'On Cycle Opened',
];

const ON_FAILURE_OPTIONS: readonly HookOnFailure[] = [
    'Hold',
    'Pass With Flag',
    'Fail',
];

@Component({
    standalone: true,
    selector: 'bizapps-cred-hooks',
    imports: [
        FormsModule,
        MJAlertComponent,
        MJButtonDirective,
        MJDropdownComponent,
        MJNumericInputComponent,
        MJSwitchComponent,
    ],
    templateUrl: './hooks.component.html',
    styleUrls: ['./hooks.component.scss'],
})
export class HooksComponent extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _version: mjBizAppsCredentialingProgramVersionEntity | null = null;
    private _hooks: readonly HookRow[] = [];
    private targetsLoaded = false;
    private targetsLoading = false;

    public readonly StageOptions: readonly ApplicationStatus[] = HOOKABLE_STAGES;
    public readonly StageChoices: readonly HookStageChoice[] = HOOKABLE_STAGES.map((s) => ({ Code: s, Label: s }));
    public readonly HookPointOptions: readonly HookPoint[] = HOOK_POINT_OPTIONS;
    public readonly OnFailureOptions: readonly HookOnFailure[] = ON_FAILURE_OPTIONS;

    public Actions: HookTargetActionView[] = [];
    public Agents: HookTargetAgentView[] = [];
    public IsFormOpen = false;
    public IsSaving = false;
    public DeletingHookID: string | null = null;
    public ErrorMessage = '';
    public TargetLoadError = '';
    public SavedMessage = '';

    public Form: HookEditorFormState = this.emptyForm();

    @Input()
    public set Version(value: mjBizAppsCredentialingProgramVersionEntity | null) {
        const previousID = this._version?.ID ?? null;
        const previousStatus = this._version?.Status ?? null;
        this._version = value;
        if (value == null || value.ID !== previousID || value.Status !== previousStatus) {
            this.IsFormOpen = false;
            this.ErrorMessage = '';
            this.SavedMessage = '';
        }
        if (this.CanEdit) {
            void this.loadTargetsIfNeeded();
        }
    }
    public get Version(): mjBizAppsCredentialingProgramVersionEntity | null {
        return this._version;
    }

    @Input()
    public set Hooks(value: readonly HookRow[]) {
        this._hooks = value ?? [];
    }
    public get Hooks(): readonly HookRow[] {
        return this._hooks;
    }

    /** Emits the version ID when a hook is saved or deleted. */
    @Output() public readonly Changed = new EventEmitter<string>();
    /** Emits when a server conflict indicates the studio bundle should reload. */
    @Output() public readonly ReloadRequested = new EventEmitter<void>();

    public get CanEdit(): boolean {
        return (
            this._version != null &&
            StudioViewModel.For({ Status: this._version.Status }).SettingsTierEditable.WorkflowToggles
        );
    }

    public get Note(): string {
        return this.CanEdit ? HOOKS_FIXED_NOTE : HOOKS_FROZEN_NOTE;
    }

    public get VersionHooks(): HookRow[] {
        if (!this._version) {
            return [];
        }
        const versionID = this._version.ID.toLowerCase();
        return this._hooks
            .filter((h) => UUIDsEqual(h.ProgramVersionID, versionID))
            .sort((a, b) => a.Sequence - b.Sequence || a.Name.localeCompare(b.Name));
    }

    public get NeedsStage(): boolean {
        return this.Form.HookPoint === 'Gate' || this.Form.HookPoint === 'On Enter';
    }

    public get TargetChoices(): HookTargetChoice[] {
        if (this.Form.TargetKind === 'Agent') {
            return this.Agents.map((a) => ({
                ID: a.ID,
                Label: a.IsFlow ? `${a.Name} (Flow)` : a.Name,
                Description: a.Description,
            }));
        }
        return this.Actions.map((a) => ({
            ID: a.ID,
            Label: a.Name,
            Description: a.Description,
        }));
    }

    public TargetLabel(hook: HookRow): string {
        if (hook.TargetKind === 'Agent') {
            return (hook.Agent ?? '').trim() || 'AI Agent';
        }
        return (hook.Action ?? '').trim() || 'Action';
    }

    public OpenNewHook(): void {
        if (!this.CanEdit || this.IsSaving) {
            return;
        }
        this.ErrorMessage = '';
        this.SavedMessage = '';
        const maxSequence = this.VersionHooks.reduce((max, h) => Math.max(max, h.Sequence), 0);
        this.Form = this.emptyForm(maxSequence + 1);
        this.IsFormOpen = true;
        void this.loadTargetsIfNeeded();
        this.cdr.markForCheck();
    }

    public OpenEditHook(hook: HookRow): void {
        if (!this.CanEdit || this.IsSaving) {
            return;
        }
        this.ErrorMessage = '';
        this.SavedMessage = '';
        this.Form = {
            HookID: hook.ID,
            Name: hook.Name,
            StageCode: hook.StageCode ?? null,
            HookPoint: hook.HookPoint,
            TargetKind: hook.TargetKind,
            TargetID: (hook.TargetKind === 'Agent' ? hook.AgentID : hook.ActionID) ?? '',
            IsBlocking: Boolean(hook.IsBlocking),
            TimeoutHours: hook.TimeoutHours ?? null,
            OnFailure: hook.OnFailure,
            Sequence: hook.Sequence,
        };
        this.IsFormOpen = true;
        void this.loadTargetsIfNeeded();
        this.cdr.markForCheck();
    }

    public CancelEdit(): void {
        if (this.IsSaving) {
            return;
        }
        this.IsFormOpen = false;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public OnHookPointChange(point: HookPoint): void {
        this.Form.HookPoint = point;
        if (point !== 'Gate' && point !== 'On Enter') {
            this.Form.StageCode = null;
            this.Form.IsBlocking = false;
            this.Form.TimeoutHours = null;
        } else if (point === 'Gate') {
            this.Form.IsBlocking = true;
        }
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public OnTargetKindChange(kind: HookTargetKind): void {
        this.Form.TargetKind = kind;
        const firstChoice = this.TargetChoices[0]?.ID ?? '';
        this.Form.TargetID = firstChoice;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public async SaveHook(): Promise<void> {
        if (!this.CanEdit || this.IsSaving || this._version == null) {
            return;
        }

        this.ErrorMessage = '';
        this.SavedMessage = '';

        const stageCode = this.NeedsStage ? this.Form.StageCode : null;
        const isBlocking = this.Form.HookPoint === 'Gate' ? Boolean(this.Form.IsBlocking) : false;
        const payload: SaveHookInput = {
            ProgramVersionID: this._version.ID,
            HookID: this.Form.HookID,
            Name: this.Form.Name.trim(),
            StageCode: stageCode,
            HookPoint: this.Form.HookPoint,
            TargetKind: this.Form.TargetKind,
            TargetID: this.Form.TargetID,
            IsBlocking: isBlocking,
            TimeoutHours: this.Form.TimeoutHours,
            OnFailure: this.Form.OnFailure,
            Sequence: this.Form.Sequence,
        };

        const validation = HookRules.ValidateBinding(payload);
        if (!validation.Allowed && 'Reason' in validation) {
            this.ErrorMessage = validation.Reason;
            this.cdr.markForCheck();
            return;
        }

        this.IsSaving = true;
        this.cdr.markForCheck();
        try {
            const res = await new SaveHookOperation().Execute(payload, { provider: this.ProviderToUse });
            if (!res.Success || !res.Output) {
                const msg = StudioMessages.ForUser(
                    res.ErrorMessage ?? 'The hook could not be saved.',
                );
                this.ErrorMessage = msg;
                if (StudioMessages.MeansStaleView(msg)) {
                    this.ReloadRequested.emit();
                }
                return;
            }

            this.IsFormOpen = false;
            this.SavedMessage = this.Form.HookID ? 'Hook updated.' : 'Hook added.';
            this.Changed.emit(this._version.ID);
        } catch (err: unknown) {
            const msg = StudioMessages.FromError(err);
            this.ErrorMessage = msg;
            if (StudioMessages.MeansStaleView(msg)) {
                this.ReloadRequested.emit();
            }
        } finally {
            this.IsSaving = false;
            this.cdr.markForCheck();
        }
    }

    public async DeleteHook(hook: HookRow): Promise<void> {
        if (!this.CanEdit || this.IsSaving || this.DeletingHookID != null) {
            return;
        }
        this.ErrorMessage = '';
        this.SavedMessage = '';
        this.DeletingHookID = hook.ID;
        this.cdr.markForCheck();

        try {
            const res = await new DeleteHookOperation().Execute(
                { HookID: hook.ID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                const msg = StudioMessages.ForUser(
                    res.ErrorMessage ?? 'The hook could not be deleted.',
                );
                this.ErrorMessage = msg;
                if (StudioMessages.MeansStaleView(msg)) {
                    this.ReloadRequested.emit();
                }
                return;
            }
            this.SavedMessage = 'Hook removed.';
            this.Changed.emit(this._version?.ID ?? hook.ProgramVersionID);
        } catch (err: unknown) {
            const msg = StudioMessages.FromError(err);
            this.ErrorMessage = msg;
            if (StudioMessages.MeansStaleView(msg)) {
                this.ReloadRequested.emit();
            }
        } finally {
            this.DeletingHookID = null;
            this.cdr.markForCheck();
        }
    }

    private emptyForm(sequence = 1): HookEditorFormState {
        const defaultAgent = this.Agents[0]?.ID ?? '';
        const defaultAction = this.Actions[0]?.ID ?? '';
        const useAgent = defaultAgent.length > 0 || defaultAction.length === 0;
        return {
            HookID: null,
            Name: '',
            StageCode: 'In Review',
            HookPoint: 'Gate',
            TargetKind: useAgent ? 'Agent' : 'Action',
            TargetID: useAgent ? defaultAgent : defaultAction,
            IsBlocking: true,
            TimeoutHours: 24,
            OnFailure: 'Hold',
            Sequence: sequence,
        };
    }

    private async loadTargetsIfNeeded(): Promise<void> {
        if (this.targetsLoaded || this.targetsLoading) {
            return;
        }
        this.targetsLoading = true;
        this.TargetLoadError = '';
        try {
            const res = await new ListHookTargetsOperation().Execute({}, { provider: this.ProviderToUse });
            if (res.Success && res.Output) {
                this.Actions = res.Output.Actions;
                this.Agents = res.Output.Agents;
                this.targetsLoaded = true;
                if (this.IsFormOpen && !this.Form.TargetID) {
                    this.Form.TargetID = this.TargetChoices[0]?.ID ?? '';
                }
            } else {
                this.TargetLoadError = res.ErrorMessage || 'Could not load available actions and agents.';
            }
        } catch (err: unknown) {
            this.TargetLoadError = err instanceof Error ? err.message : String(err);
        } finally {
            this.targetsLoading = false;
            this.cdr.markForCheck();
        }
    }
}
