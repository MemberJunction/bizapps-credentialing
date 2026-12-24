import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Metadata, type IMetadataProvider } from '@memberjunction/core';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import {
    ProgramRules,
    SaveProgramOutcomesOperation,
    type DecisionOutcome,
    type ProgramOutcomeItemInput,
    type Standing,
} from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../studio-messages';
import type { OutcomeRow } from './studio-data';

export interface OutcomeDraftRow {
    OutcomeID: string | null;
    Code: string;
    Label: string;
    Disposition: DecisionOutcome;
    Standing: Standing | null;
    RequiresConditions: boolean;
    IsActive: boolean;
}

const DISPOSITIONS: readonly DecisionOutcome[] = ['Approved', 'Deferred', 'Denied'];
const STANDINGS: readonly Standing[] = ['Full', 'Conditional', 'Probation'];

@Component({
    standalone: true,
    selector: 'bizapps-cred-program-outcomes',
    imports: [FormsModule, SharedGenericModule, MJAlertComponent, MJButtonDirective],
    templateUrl: './outcomes.component.html',
    styleUrls: ['./outcomes.component.scss'],
})
export class ProgramOutcomesComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _outcomes: readonly OutcomeRow[] = [];

    @Input() public Provider: IMetadataProvider | null = null;
    @Input() public ProgramID: string | null = null;

    @Input()
    public get Outcomes(): readonly OutcomeRow[] {
        return this._outcomes;
    }
    public set Outcomes(value: readonly OutcomeRow[]) {
        this._outcomes = value ?? [];
        this.Rows = [...this._outcomes]
            .sort((a, b) => a.Sequence - b.Sequence || a.Code.localeCompare(b.Code))
            .map((row) => ({
                OutcomeID: row.ID,
                Code: row.Code,
                Label: row.Label,
                Disposition: row.Disposition,
                Standing: row.Standing ?? null,
                RequiresConditions: Boolean(row.RequiresConditions),
                IsActive: Boolean(row.IsActive),
            }));
        this.ErrorMessage = '';
        this.Notice = '';
        this.cdr.markForCheck();
    }

    @Output() public readonly Saved = new EventEmitter<void>();

    public readonly Dispositions = DISPOSITIONS;
    public readonly Standings = STANDINGS;
    public Rows: OutcomeDraftRow[] = [];
    public Saving = false;
    public ErrorMessage = '';
    public Notice = '';

    public AddOutcome(): void {
        this.Rows = [
            ...this.Rows,
            {
                OutcomeID: null,
                Code: '',
                Label: '',
                Disposition: 'Approved',
                Standing: 'Full',
                RequiresConditions: false,
                IsActive: true,
            },
        ];
        this.Notice = '';
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public RemoveRow(index: number): void {
        if (index < 0 || index >= this.Rows.length) {
            return;
        }
        this.Rows = this.Rows.filter((_, i) => i !== index);
        this.Notice = '';
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public MoveRow(index: number, delta: -1 | 1): void {
        const target = index + delta;
        if (index < 0 || target < 0 || index >= this.Rows.length || target >= this.Rows.length) {
            return;
        }
        const next = [...this.Rows];
        const [moved] = next.splice(index, 1);
        next.splice(target, 0, moved);
        this.Rows = next;
        this.Notice = '';
        this.cdr.markForCheck();
    }

    public OnDispositionChanged(row: OutcomeDraftRow): void {
        if (row.Disposition !== 'Approved') {
            row.Standing = null;
        } else if (row.Standing == null) {
            row.Standing = 'Full';
        }
        this.cdr.markForCheck();
    }

    public async Save(): Promise<void> {
        if (this.Saving || this.ProgramID == null) {
            return;
        }
        const items: ProgramOutcomeItemInput[] = this.Rows.map((row) => ({
            OutcomeID: row.OutcomeID,
            Code: row.Code.trim(),
            Label: row.Label.trim(),
            Disposition: row.Disposition,
            Standing: row.Disposition === 'Approved' ? row.Standing : null,
            RequiresConditions: Boolean(row.RequiresConditions),
            IsActive: Boolean(row.IsActive),
        }));
        const validation = ProgramRules.ValidateOutcomes(items);
        if (!validation.Allowed) {
            this.ErrorMessage = validation.Reason ?? 'Outcome settings are not valid.';
            this.Notice = '';
            this.cdr.markForCheck();
            return;
        }

        this.Saving = true;
        this.ErrorMessage = '';
        this.Notice = '';
        this.cdr.markForCheck();
        try {
            const res = await new SaveProgramOutcomesOperation().Execute(
                { ProgramID: this.ProgramID, Outcomes: items },
                { provider: this.Provider ?? Metadata.Provider },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(res.ErrorMessage || 'Could not save program outcomes.', 'save');
                return;
            }
            this.Rows = res.Output.Outcomes.map((row) => ({
                OutcomeID: row.OutcomeID,
                Code: row.Code,
                Label: row.Label,
                Disposition: row.Disposition,
                Standing: row.Standing ?? null,
                RequiresConditions: row.RequiresConditions,
                IsActive: row.IsActive,
            }));
            this.Notice = 'Saved program outcomes.';
            this.Saved.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.Saving = false;
            this.cdr.markForCheck();
        }
    }
}
