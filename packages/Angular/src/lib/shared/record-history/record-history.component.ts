/**
 * Change history panel for any record on the frozen four-entity allowlist (`Application`,
 * `Decision`, `Standard`, `Credential`, FRD FR-2.10, NFR-2.2). Loads on expand through
 * `Credentialing.GetRecordHistory`, which enforces standing and returns field diffs (and role
 * labels instead of names for non-staff viewers).
 */
import { ChangeDetectorRef, Component, Input, inject } from '@angular/core';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import {
    GetRecordHistoryOperation,
    type RecordHistoryEntity,
    type RecordHistoryEntry,
    type RecordHistoryFieldChange,
} from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../../staff/studio-messages';
import { UUIDsEqual } from '@memberjunction/global';

const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
});

@Component({
    standalone: true,
    selector: 'bizapps-cred-record-history',
    imports: [SharedGenericModule, MJAlertComponent, MJButtonDirective],
    templateUrl: './record-history.component.html',
    styleUrls: ['./record-history.component.scss'],
})
export class RecordHistoryComponent extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _entity: RecordHistoryEntity | null = null;
    private _recordID: string | null = null;
    private _defaultExpanded = false;
    private loadToken = 0;

    @Input() public Title = 'Change history';

    @Input()
    public get Entity(): RecordHistoryEntity | null {
        return this._entity;
    }
    public set Entity(value: RecordHistoryEntity | null) {
        if (value !== this._entity) {
            this._entity = value;
            this.reset();
        }
    }

    @Input()
    public get RecordID(): string | null {
        return this._recordID;
    }
    public set RecordID(value: string | null) {
        if (!UUIDsEqual(value, this._recordID)) {
            this._recordID = value;
            this.reset();
        }
    }

    @Input()
    public get DefaultExpanded(): boolean {
        return this._defaultExpanded;
    }
    public set DefaultExpanded(value: boolean) {
        this._defaultExpanded = value;
        if (value && !this.IsOpen) {
            this.IsOpen = true;
            if (this._entity != null && this._recordID != null) {
                void this.Load();
            }
        }
    }

    public IsOpen = false;
    public IsLoading = false;
    public HasLoaded = false;
    public ErrorMessage = '';
    public Changes: RecordHistoryEntry[] = [];

    public get RegionID(): string {
        return `cred-hist-${(this._entity ?? 'rec').toLowerCase()}-${(this._recordID ?? 'none').toLowerCase()}`;
    }

    public async Toggle(): Promise<void> {
        this.IsOpen = !this.IsOpen;
        if (this.IsOpen && !this.HasLoaded && !this.IsLoading) {
            await this.Load();
        }
        this.cdr.markForCheck();
    }

    public async Load(): Promise<void> {
        if (this._entity == null || this._recordID == null) {
            return;
        }
        const token = ++this.loadToken;
        this.IsLoading = true;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new GetRecordHistoryOperation().Execute(
                { Entity: this._entity, RecordID: this._recordID },
                { provider: this.ProviderToUse },
            );
            if (token !== this.loadToken) return;
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(res.ErrorMessage || 'Change history could not be loaded.', 'load');
                return;
            }
            this.Changes = res.Output.Changes;
            this.HasLoaded = true;
        } catch (err: unknown) {
            if (token === this.loadToken) {
                this.ErrorMessage = StudioMessages.FromError(err, 'load');
            }
        } finally {
            if (token === this.loadToken) {
                this.IsLoading = false;
                this.cdr.markForCheck();
            }
        }
    }

    public FormatTimestamp(iso: string): string {
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? iso : `${DATE_TIME_FORMAT.format(d)} UTC`;
    }

    public DescribeChange(field: RecordHistoryFieldChange): string {
        const to = field.To != null && field.To.length > 0 ? field.To : 'cleared';
        if (field.From == null || field.From.length === 0) {
            return `Set to ${to}`;
        }
        return `${field.From} → ${to}`;
    }

    private reset(): void {
        this.loadToken++;
        this.Changes = [];
        this.HasLoaded = false;
        this.IsLoading = false;
        this.ErrorMessage = '';
        this.IsOpen = this._defaultExpanded;
        if (this.IsOpen && this._entity != null && this._recordID != null) {
            void this.Load();
        }
    }
}
