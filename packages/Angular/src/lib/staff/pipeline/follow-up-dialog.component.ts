/**
 * Staff Follow-Up Dialog (T25) — starts a scoped follow-up application (`Monitoring Report`,
 * `Interim Report`, or `Substantive Change`) from an Active credential, or directly resolves an
 * `In Review` follow-up application when `FollowUpRequiresCommittee = false`.
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RunView, type IMetadataProvider } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJButtonDirective,
    MJDialogActionsComponent,
    MJDialogComponent,
} from '@memberjunction/ng-ui-components';
import {
    CredentialingEntity,
    FollowUpRules,
    GetConditionsOperation,
    ResolveFollowUpOperation,
    StartFollowUpApplicationOperation,
    type ConditionResolutionInput,
    type DecisionConditionView,
    type FollowUpKind,
    type StaffCredentialView,
} from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../studio-messages';

export interface ResolveFollowUpTarget {
    ApplicationID: string;
    SubjectName: string;
    ProgramName: string;
    VersionLabel: string;
}

export interface FollowUpSectionOption {
    ID: string;
    Number: string;
    Name: string;
}

export interface FollowUpResolutionDraft {
    ConditionID: string;
    Body: string;
    DueOn: string;
    StandardCodes: string[];
    Outcome: 'Met' | 'Not Met';
    Note: string;
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-follow-up-dialog',
    imports: [
        FormsModule,
        SharedGenericModule,
        MJAlertComponent,
        MJButtonDirective,
        MJDialogComponent,
        MJDialogActionsComponent,
    ],
    templateUrl: './follow-up-dialog.component.html',
    styleUrls: ['./follow-up-dialog.component.scss'],
})
export class FollowUpDialogComponent extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _visible = false;
    private _mode: 'start' | 'resolve' = 'start';
    private _credential: StaffCredentialView | null = null;
    private _resolveTarget: ResolveFollowUpTarget | null = null;

    @Input() public AccreditingOrganizationID: string | null = null;

    @Input()
    public get Visible(): boolean {
        return this._visible;
    }
    public set Visible(value: boolean) {
        const opening = value && !this._visible;
        this._visible = value;
        if (opening) {
            void this.initialize();
        }
    }

    @Input()
    public get Mode(): 'start' | 'resolve' {
        return this._mode;
    }
    public set Mode(value: 'start' | 'resolve') {
        this._mode = value;
    }

    @Input()
    public get Credential(): StaffCredentialView | null {
        return this._credential;
    }
    public set Credential(value: StaffCredentialView | null) {
        this._credential = value;
        if (this._visible && this._mode === 'start' && value != null) {
            void this.initialize();
        }
    }

    @Input()
    public get ResolveTarget(): ResolveFollowUpTarget | null {
        return this._resolveTarget;
    }
    public set ResolveTarget(value: ResolveFollowUpTarget | null) {
        this._resolveTarget = value;
        if (this._visible && this._mode === 'resolve' && value != null) {
            void this.initialize();
        }
    }

    @Output() public readonly Closed = new EventEmitter<void>();
    @Output() public readonly Saved = new EventEmitter<string>();

    public readonly FollowUpKinds: readonly FollowUpKind[] = [
        'Monitoring Report',
        'Interim Report',
        'Substantive Change',
    ];

    public IsLoading = false;
    public IsSubmitting = false;
    public ErrorMessage = '';

    // Start mode state
    public SelectedKind: FollowUpKind = 'Monitoring Report';
    public OpenConditions: DecisionConditionView[] = [];
    public ActiveSections: FollowUpSectionOption[] = [];
    public SelectedConditionIDs = new Set<string>();
    public SelectedSectionIDs = new Set<string>();

    // Resolve mode state
    public ResolutionDrafts: FollowUpResolutionDraft[] = [];

    public get DialogTitle(): string {
        if (this._mode === 'resolve') {
            return 'Resolve follow-up';
        }
        const num = this._credential?.CredentialNumber;
        return num ? `Request follow-up — ${num}` : 'Request follow-up';
    }

    public Close(): void {
        if (this.IsSubmitting) {
            return;
        }
        this.ErrorMessage = '';
        this.Closed.emit();
    }

    public SelectKind(kind: FollowUpKind): void {
        this.SelectedKind = kind;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public IsConditionSelected(conditionID: string): boolean {
        return this.SelectedConditionIDs.has(conditionID.toLowerCase());
    }

    public ToggleCondition(conditionID: string): void {
        const key = conditionID.toLowerCase();
        if (this.SelectedConditionIDs.has(key)) {
            this.SelectedConditionIDs.delete(key);
        } else {
            this.SelectedConditionIDs.add(key);
        }
        this.ErrorMessage = '';
    }

    public IsSectionSelected(sectionID: string): boolean {
        return this.SelectedSectionIDs.has(sectionID.toLowerCase());
    }

    public ToggleSection(sectionID: string): void {
        const key = sectionID.toLowerCase();
        if (this.SelectedSectionIDs.has(key)) {
            this.SelectedSectionIDs.delete(key);
        } else {
            this.SelectedSectionIDs.add(key);
        }
        this.ErrorMessage = '';
    }

    public async Submit(): Promise<void> {
        if (this.IsSubmitting || this.IsLoading) {
            return;
        }
        this.ErrorMessage = '';
        if (this._mode === 'start') {
            await this.submitStart();
        } else {
            await this.submitResolve();
        }
    }

    private async initialize(): Promise<void> {
        this.ErrorMessage = '';
        this.SelectedKind = 'Monitoring Report';
        this.OpenConditions = [];
        this.ActiveSections = [];
        this.SelectedConditionIDs.clear();
        this.SelectedSectionIDs.clear();
        this.ResolutionDrafts = [];

        if (this._mode === 'start') {
            await this.loadStartOptions();
        } else {
            await this.loadResolveOptions();
        }
    }

    private async loadStartOptions(): Promise<void> {
        const cred = this._credential;
        if (cred == null) {
            return;
        }
        this.IsLoading = true;
        this.cdr.markForCheck();
        try {
            const rv = RunView.FromMetadataProvider(this.ProviderToUse);
            const [credRes, condRes] = await Promise.all([
                rv.RunView<{ ID: string; ProgramID: string }>({
                    EntityName: CredentialingEntity.Credential,
                    ExtraFilter: `ID = '${cred.CredentialID}'`,
                    Fields: ['ID', 'ProgramID'],
                    MaxRows: 1,
                    ResultType: 'simple',
                }),
                this.AccreditingOrganizationID
                    ? new GetConditionsOperation().Execute(
                          { AccreditingOrganizationID: this.AccreditingOrganizationID, Filter: 'Open' },
                          { provider: this.ProviderToUse },
                      )
                    : Promise.resolve(null),
            ]);

            if (!credRes.Success || !credRes.Results?.[0]) {
                this.ErrorMessage = credRes.ErrorMessage || 'Could not load credential details.';
                return;
            }
            const programID = credRes.Results[0].ProgramID;
            const verRes = await rv.RunView<{ ID: string }>({
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ProgramID = '${programID}' AND Status = 'Active'`,
                Fields: ['ID'],
                MaxRows: 1,
                ResultType: 'simple',
            });
            if (verRes.Success && verRes.Results?.[0]) {
                const secRes = await rv.RunView<FollowUpSectionOption>({
                    EntityName: CredentialingEntity.Section,
                    ExtraFilter: `ProgramVersionID = '${verRes.Results[0].ID}'`,
                    Fields: ['ID', 'Number', 'Name'],
                    OrderBy: 'Sequence ASC, Number ASC',
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                });
                if (secRes.Success) {
                    this.ActiveSections = secRes.Results ?? [];
                }
            }

            if (condRes?.Success && condRes.Output != null) {
                this.OpenConditions = condRes.Output.Conditions.filter(
                    (c) =>
                        UUIDsEqual(c.SubjectID, cred.SubjectID) &&
                        (c.CredentialID == null || UUIDsEqual(c.CredentialID, cred.CredentialID)),
                );
            }
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'load');
        } finally {
            this.IsLoading = false;
            this.cdr.markForCheck();
        }
    }

    private async loadResolveOptions(): Promise<void> {
        const target = this._resolveTarget;
        if (target == null || this.AccreditingOrganizationID == null) {
            return;
        }
        this.IsLoading = true;
        this.cdr.markForCheck();
        try {
            const res = await new GetConditionsOperation().Execute(
                { AccreditingOrganizationID: this.AccreditingOrganizationID, Filter: 'Due' },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(res.ErrorMessage || 'Could not load linked conditions.', 'load');
                return;
            }
            const linked = res.Output.Conditions.filter((c) =>
                UUIDsEqual(c.MonitoringApplicationID, target.ApplicationID),
            );
            this.ResolutionDrafts = linked.map((c) => ({
                ConditionID: c.ConditionID,
                Body: c.Body,
                DueOn: c.DueOn,
                StandardCodes: c.StandardCodes,
                Outcome: 'Met',
                Note: '',
            }));
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'load');
        } finally {
            this.IsLoading = false;
            this.cdr.markForCheck();
        }
    }

    private async submitStart(): Promise<void> {
        const cred = this._credential;
        if (cred == null) {
            return;
        }
        const selectedConditionIDs = this.OpenConditions
            .filter((c) => this.SelectedConditionIDs.has(c.ConditionID.toLowerCase()))
            .map((c) => c.ConditionID);
        const selectedSectionIDs = this.ActiveSections
            .filter((s) => this.SelectedSectionIDs.has(s.ID.toLowerCase()))
            .map((s) => s.ID);

        const refusal = FollowUpRules.ValidateStart({
            CredentialStatus: cred.Status,
            Kind: this.SelectedKind,
            ConditionIDs: selectedConditionIDs,
            SectionIDs: selectedSectionIDs,
            Conditions: this.OpenConditions.map((c) => ({
                ID: c.ConditionID,
                MonitoringApplicationID: c.MonitoringApplicationID,
                Status: c.Status,
            })),
        });
        if (refusal != null) {
            this.ErrorMessage = refusal;
            this.cdr.markForCheck();
            return;
        }

        this.IsSubmitting = true;
        this.cdr.markForCheck();
        try {
            const res = await new StartFollowUpApplicationOperation().Execute(
                {
                    CredentialID: cred.CredentialID,
                    Kind: this.SelectedKind,
                    ConditionIDs: selectedConditionIDs,
                    SectionIDs: selectedSectionIDs,
                },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(res.ErrorMessage || 'Could not start follow-up application.', 'save');
                return;
            }
            this.Saved.emit(res.Output.ApplicationID);
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.IsSubmitting = false;
            this.cdr.markForCheck();
        }
    }

    private async submitResolve(): Promise<void> {
        const target = this._resolveTarget;
        if (target == null) {
            return;
        }
        const resolutions: ConditionResolutionInput[] = this.ResolutionDrafts.map((d) => ({
            ConditionID: d.ConditionID,
            Outcome: d.Outcome,
            Note: d.Note.trim().length > 0 ? d.Note.trim() : null,
        }));

        this.IsSubmitting = true;
        this.cdr.markForCheck();
        try {
            const res = await new ResolveFollowUpOperation().Execute(
                { ApplicationID: target.ApplicationID, Resolutions: resolutions },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(res.ErrorMessage || 'Could not resolve follow-up application.', 'save');
                return;
            }
            this.Saved.emit(res.Output.ApplicationID);
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.IsSubmitting = false;
            this.cdr.markForCheck();
        }
    }
}
