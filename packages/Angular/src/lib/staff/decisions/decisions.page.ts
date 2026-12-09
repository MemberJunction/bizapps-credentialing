import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UUIDsEqual } from '@memberjunction/global';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJButtonDirective,
    MJDropdownComponent,
    MJEmptyStateComponent,
} from '@memberjunction/ng-ui-components';
import {
    GetDecisionsOperation,
    type DecisionListRow,
    type DecisionStatus,
    type GetDecisionsOutput,
} from '@mj-biz-apps/credentialing-core';
import type { StaffOrganization } from '../../application/area-nav';
import { ComputePageBounds, type PageBounds } from '../pipeline/pipeline-data';
import { StudioMessages } from '../studio-messages';

/** Default page size shared by the Decisions table and `GetDecisions`. */
export const DECISIONS_PAGE_SIZE = 50;

export type DecisionStatusFilter = DecisionStatus | 'All';

const EMPTY_COUNTS: GetDecisionsOutput['Counts'] = {
    Draft: 0,
    WithExecutive: 0,
    Signed: 0,
};

const SHORT_DATE_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

@Component({
    standalone: true,
    selector: 'bizapps-cred-decisions',
    imports: [
        FormsModule,
        SharedGenericModule,
        MJAlertComponent,
        MJButtonDirective,
        MJDropdownComponent,
        MJEmptyStateComponent,
    ],
    templateUrl: './decisions.page.html',
    styleUrls: ['./decisions.page.scss'],
})
export class DecisionsPage extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _organizations: readonly StaffOrganization[] = [];
    private _refreshKey: number | null = null;

    @Input()
    public get Organizations(): readonly StaffOrganization[] {
        return this._organizations;
    }
    public set Organizations(value: readonly StaffOrganization[]) {
        this._organizations = value ?? [];
        const stillValid =
            this.SelectedOrganizationID != null &&
            this._organizations.some((o) => UUIDsEqual(o.ID, this.SelectedOrganizationID!));
        if (!stillValid) {
            this.SelectedOrganizationID = this._organizations[0]?.ID ?? null;
            this.PageNumber = 1;
            if (this.SelectedOrganizationID != null) {
                void this.Load();
            }
        }
    }

    @Input()
    public get RefreshKey(): number | null {
        return this._refreshKey;
    }
    public set RefreshKey(value: number | null) {
        const previous = this._refreshKey;
        this._refreshKey = value;
        if (previous != null && value !== previous && this.SelectedOrganizationID != null) {
            void this.Load(true);
        }
    }

    @Output() public readonly OpenDecision = new EventEmitter<DecisionListRow>();

    public readonly PageSize = DECISIONS_PAGE_SIZE;
    public SelectedOrganizationID: string | null = null;
    public StatusFilter: DecisionStatusFilter = 'All';
    public PageNumber = 1;
    public IsLoading = false;
    public ErrorMessage = '';
    public Decisions: GetDecisionsOutput = { Rows: [], Total: 0, Counts: EMPTY_COUNTS };

    public get SelectedOrganizationName(): string {
        if (this.SelectedOrganizationID == null) return '';
        return this._organizations.find((o) => UUIDsEqual(o.ID, this.SelectedOrganizationID!))?.Name ?? '';
    }

    public get Page(): PageBounds {
        return ComputePageBounds(this.Decisions.Total, this.PageNumber, this.PageSize);
    }

    public get TotalCountAll(): number {
        return (
            this.Decisions.Counts.Draft +
            this.Decisions.Counts.WithExecutive +
            this.Decisions.Counts.Signed
        );
    }

    public OnOrganizationChange(organizationID: string): void {
        if (!organizationID || UUIDsEqual(organizationID, this.SelectedOrganizationID ?? '')) {
            return;
        }
        this.SelectedOrganizationID = organizationID;
        this.PageNumber = 1;
        void this.Load();
    }

    public SetStatusFilter(status: DecisionStatusFilter): void {
        if (this.StatusFilter === status) return;
        this.StatusFilter = status;
        this.PageNumber = 1;
        void this.Load();
    }

    public PreviousPage(): void {
        if (this.Page.Page > 1) {
            this.PageNumber = this.Page.Page - 1;
            void this.Load();
        }
    }

    public NextPage(): void {
        if (this.Page.Page < this.Page.TotalPages) {
            this.PageNumber = this.Page.Page + 1;
            void this.Load();
        }
    }

    public OpenRowDecision(row: DecisionListRow): void {
        this.OpenDecision.emit(row);
    }

    public FormatDate(iso: string | null | undefined): string {
        if (!iso) return '—';
        const parsed = new Date(iso);
        return Number.isNaN(parsed.getTime()) ? iso : SHORT_DATE_FORMAT.format(parsed);
    }

    public async Load(silent = false): Promise<void> {
        if (this.SelectedOrganizationID == null) {
            return;
        }
        if (!silent) {
            this.IsLoading = true;
            this.ErrorMessage = '';
        }
        this.cdr.markForCheck();
        try {
            const res = await new GetDecisionsOperation().Execute(
                {
                    AccreditingOrganizationID: this.SelectedOrganizationID,
                    Status: this.StatusFilter === 'All' ? null : this.StatusFilter,
                    Page: this.PageNumber,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                if (!silent) {
                    this.ErrorMessage = StudioMessages.ForUser(
                        res.ErrorMessage || 'Could not load decisions.',
                        'load',
                    );
                }
                return;
            }
            this.Decisions = res.Output;
        } catch (err: unknown) {
            if (!silent) {
                this.ErrorMessage = StudioMessages.FromError(err, 'load');
            }
        } finally {
            this.IsLoading = false;
            this.cdr.markForCheck();
        }
    }
}
