/**
 * Automation checks, hook run status, and open staff tasks panel inside the Pipeline detail view (C1 Task 9).
 *
 * Shows current checks (`ApplicationCheck`) and hook runs (`HookRun`), lets staff:
 * - override non-passing checks (`Credentialing.OverrideCheck`),
 * - end a stuck `Running` run (`Credentialing.EndHookRun`),
 * - start missing stage hooks (`Credentialing.RunStageHooks`),
 * - complete or reject open staff tasks (`Credentialing.CompleteStaffTask`).
 *
 * While any run is `Running` in a browser context, emits `RefreshRequested` periodically so the panel
 * transitions live from `Running` to `Passed` / `Needs Review` / `Failed`.
 */
import {
    ChangeDetectorRef,
    Component,
    EventEmitter,
    Input,
    type OnDestroy,
    Output,
    inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import {
    CompleteStaffTaskOperation,
    EndHookRunOperation,
    OverrideCheckOperation,
    RunStageHooksOperation,
    type DetailCheckView,
    type DetailHookRunView,
    type DetailStaffTaskView,
} from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../studio-messages';
import { type ChecksPanelEntry, ChecksPanelModel } from './checks-panel.model';
import { UUIDsEqual } from '@memberjunction/global';

const LIVE_POLL_INTERVAL_MS = 1500;
const MAX_MISSING_GATE_POLLS = 8;

@Component({
    standalone: true,
    selector: 'bizapps-cred-checks-panel',
    imports: [FormsModule, MJAlertComponent, MJButtonDirective],
    templateUrl: './checks-panel.component.html',
    styleUrls: ['./checks-panel.component.scss'],
})
export class ChecksPanelComponent extends BaseAngularComponent implements OnDestroy {
    private readonly cdr = inject(ChangeDetectorRef);
    private _applicationID: string | null = null;
    private _checks: readonly DetailCheckView[] = [];
    private _hookRuns: readonly DetailHookRunView[] = [];
    private _staffTasks: readonly DetailStaffTaskView[] = [];
    private _hasMissingGateRun = false;
    private missingGatePolls = 0;
    private pollHandle: ReturnType<typeof setInterval> | null = null;
    private readonly taskNotes = new Map<string, string>();

    @Input()
    public set ApplicationID(value: string | null) {
        if (!UUIDsEqual(value, this._applicationID)) {
            this._applicationID = value;
            this.missingGatePolls = 0;
            this.syncPolling();
        }
    }
    public get ApplicationID(): string | null {
        return this._applicationID;
    }

    @Input()
    public set Checks(value: readonly DetailCheckView[]) {
        this._checks = value ?? [];
    }
    public get Checks(): readonly DetailCheckView[] {
        return this._checks;
    }

    @Input()
    public set HookRuns(value: readonly DetailHookRunView[]) {
        this._hookRuns = value ?? [];
        this.syncPolling();
    }
    public get HookRuns(): readonly DetailHookRunView[] {
        return this._hookRuns;
    }

    @Input()
    public set StaffTasks(value: readonly DetailStaffTaskView[]) {
        this._staffTasks = value ?? [];
    }
    public get StaffTasks(): readonly DetailStaffTaskView[] {
        return this._staffTasks;
    }

    @Input()
    public set HasMissingGateRun(value: boolean) {
        this._hasMissingGateRun = Boolean(value);
        this.syncPolling();
    }
    public get HasMissingGateRun(): boolean {
        return this._hasMissingGateRun;
    }

    /** Emits when a check, run, or task mutation occurred so the page refreshes both ledger and detail. */
    @Output() public readonly Changed = new EventEmitter<void>();
    /** Emits while a run is actively running so the page refreshes detail silently. */
    @Output() public readonly RefreshRequested = new EventEmitter<void>();

    public OverridingCheckID: string | null = null;
    public OverrideReason = '';
    public EndingRunID: string | null = null;
    public EndRunReason = '';
    public BusyKey: string | null = null;
    public ErrorMessage = '';

    public get Entries(): ChecksPanelEntry[] {
        return ChecksPanelModel.Entries(this._checks, this._hookRuns);
    }

    public get OpenStaffTasks(): DetailStaffTaskView[] {
        return this._staffTasks.filter((t) => t.Status === 'Open');
    }

    public get HasRunningHooks(): boolean {
        return this._hookRuns.some((r) => r.Status === 'Running');
    }

    public get ShouldShow(): boolean {
        return (
            this.Entries.length > 0 ||
            this.OpenStaffTasks.length > 0 ||
            this.HasMissingGateRun
        );
    }

    public StateLabel(state: ChecksPanelEntry['State']): string {
        switch (state) {
            case 'ok':
                return 'Passed';
            case 'warn':
                return 'Needs review';
            case 'bad':
                return 'Failed';
            case 'running':
                return 'Running';
        }
    }

    public TaskNote(taskID: string): string {
        return this.taskNotes.get(taskID) ?? '';
    }

    public SetTaskNote(taskID: string, note: string): void {
        this.taskNotes.set(taskID, note);
    }

    public OpenOverride(entry: ChecksPanelEntry): void {
        if (!entry.CanOverride || entry.CheckID == null || this.BusyKey != null) {
            return;
        }
        this.ErrorMessage = '';
        this.EndingRunID = null;
        this.EndRunReason = '';
        this.OverridingCheckID = entry.CheckID;
        this.OverrideReason = '';
        this.cdr.markForCheck();
    }

    public CancelOverride(): void {
        if (this.BusyKey != null) {
            return;
        }
        this.OverridingCheckID = null;
        this.OverrideReason = '';
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public async SubmitOverride(): Promise<void> {
        const checkID = this.OverridingCheckID;
        if (checkID == null || this.BusyKey != null) {
            return;
        }
        const reason = this.OverrideReason.trim();
        if (reason.length === 0) {
            this.ErrorMessage = 'Give the reason for overriding this check.';
            this.cdr.markForCheck();
            return;
        }
        this.BusyKey = `override:${checkID}`;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new OverrideCheckOperation().Execute(
                { ApplicationCheckID: checkID, Reason: reason },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not override this check.',
                    'save',
                );
                return;
            }
            this.OverridingCheckID = null;
            this.OverrideReason = '';
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public OpenEndRun(entry: ChecksPanelEntry): void {
        if (!entry.CanEndRun || entry.HookRunID == null || this.BusyKey != null) {
            return;
        }
        this.ErrorMessage = '';
        this.OverridingCheckID = null;
        this.OverrideReason = '';
        this.EndingRunID = entry.HookRunID;
        this.EndRunReason = '';
        this.cdr.markForCheck();
    }

    public CancelEndRun(): void {
        if (this.BusyKey != null) {
            return;
        }
        this.EndingRunID = null;
        this.EndRunReason = '';
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public async SubmitEndRun(): Promise<void> {
        const runID = this.EndingRunID;
        if (runID == null || this.BusyKey != null) {
            return;
        }
        const reason = this.EndRunReason.trim();
        if (reason.length === 0) {
            this.ErrorMessage = 'Provide a reason before ending the hook run.';
            this.cdr.markForCheck();
            return;
        }
        this.BusyKey = `end:${runID}`;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new EndHookRunOperation().Execute(
                { HookRunID: runID, Reason: reason },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not end this hook run.',
                    'save',
                );
                return;
            }
            this.EndingRunID = null;
            this.EndRunReason = '';
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async RunMissingStageHooks(): Promise<void> {
        const appID = this.ApplicationID;
        if (appID == null || this.BusyKey != null) {
            return;
        }
        this.BusyKey = 'run-stage-hooks';
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new RunStageHooksOperation().Execute(
                { ApplicationID: appID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not run stage hooks.',
                    'save',
                );
                return;
            }
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public async CompleteTask(task: DetailStaffTaskView, outcome: 'Done' | 'Rejected'): Promise<void> {
        if (task.Status !== 'Open' || this.BusyKey != null) {
            return;
        }
        this.BusyKey = `task:${task.ID}`;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const note = this.TaskNote(task.ID).trim();
            const res = await new CompleteStaffTaskOperation().Execute(
                {
                    StaffTaskID: task.ID,
                    Outcome: outcome,
                    Note: note.length > 0 ? note : null,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not update staff task.',
                    'save',
                );
                return;
            }
            this.taskNotes.delete(task.ID);
            this.Changed.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyKey = null;
            this.cdr.markForCheck();
        }
    }

    public ngOnDestroy(): void {
        this.stopPolling();
    }

    private syncPolling(): void {
        if (typeof window === 'undefined') {
            return;
        }
        const shouldPoll =
            this.HasRunningHooks ||
            (this._hasMissingGateRun && this.missingGatePolls < MAX_MISSING_GATE_POLLS);
        if (shouldPoll) {
            if (this.pollHandle == null) {
                this.pollHandle = setInterval(() => {
                    if (!this.HasRunningHooks && this._hasMissingGateRun) {
                        this.missingGatePolls += 1;
                        if (this.missingGatePolls >= MAX_MISSING_GATE_POLLS) {
                            this.stopPolling();
                        }
                    }
                    this.RefreshRequested.emit();
                }, LIVE_POLL_INTERVAL_MS);
            }
        } else {
            this.stopPolling();
        }
    }

    private stopPolling(): void {
        if (this.pollHandle != null) {
            clearInterval(this.pollHandle);
            this.pollHandle = null;
        }
    }
}
