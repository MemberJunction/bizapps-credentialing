import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Metadata, type IMetadataProvider } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import {
    ComposeLetterOperation,
    ConditionRules,
    GetDecisionOperation,
    GetScopeCandidatesOperation,
    RecordDecisionOperation,
    ReturnDecisionOperation,
    SaveConditionsOperation,
    SaveDecisionOperation,
    SaveDecisionScopeOperation,
    SaveRecommendationsOperation,
    SendToExecutiveOperation,
    WaiveConditionOperation,
    type DecisionCandidateView,
    type DecisionOutcome,
    type DecisionProgramOutcomeOption,
    type DecisionScopeSiteView,
    type DecisionStandardOption,
    type GetDecisionOutput,
    type ScopeCandidateSite,
} from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../studio-messages';
import { RecordHistoryComponent } from '../../shared/record-history/record-history.component';
import {
    AreConditionsDirty,
    AreRecommendationsDirty,
    AreScopeSitesDirty,
    AvailableCandidates,
    CreateDecisionFormState,
    CreateDraftConditions,
    CreateDraftRecommendations,
    IsDecisionFormDirty,
    MoveRecommendationRow,
    ToRecommendationItemsInput,
    ToSaveConditionItems,
    TrimmedTextOrNull,
    type DecisionFormState,
    type DraftConditionRow,
    type DraftRecommendationRow,
} from './decision-panel.model';

const OUTCOMES: readonly DecisionOutcome[] = ['Approved', 'Deferred', 'Denied'];
const LETTER_DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
});

@Component({
    standalone: true,
    selector: 'bizapps-cred-decision-panel',
    imports: [FormsModule, SharedGenericModule, MJAlertComponent, MJButtonDirective, RecordHistoryComponent],
    templateUrl: './decision-panel.component.html',
    styleUrls: ['./decision-panel.component.scss'],
})
export class DecisionPanelComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _applicationID: string | null = null;
    private _refreshKey: number | null = null;

    @Input() public Provider: IMetadataProvider | null = null;

    @Input()
    public get ApplicationID(): string | null {
        return this._applicationID;
    }
    public set ApplicationID(value: string | null) {
        if (!UUIDsEqual(value, this._applicationID)) {
            this._applicationID = value;
            if (value != null) {
                void this.Load();
            } else {
                this.reset();
            }
        }
    }

    @Input()
    public get RefreshKey(): number | null {
        return this._refreshKey;
    }
    public set RefreshKey(value: number | null) {
        if (value !== this._refreshKey && this._refreshKey !== null && this._applicationID != null) {
            this._refreshKey = value;
            void this.Load(true);
            return;
        }
        this._refreshKey = value;
    }

    @Output() public readonly DecisionChanged = new EventEmitter<void>();

    public readonly Outcomes = OUTCOMES;
    public Loading = false;
    public BusyAction: 'save' | 'recs' | 'conds' | 'scope' | 'waive' | 'compose' | 'send' | 'record' | 'return' | null = null;
    public ErrorMessage = '';
    public NoticeMessage = '';
    public Data: GetDecisionOutput | null = null;
    public Form: DecisionFormState = CreateDecisionFormState(null);
    public Recommendations: DraftRecommendationRow[] = [];
    public Conditions: DraftConditionRow[] = [];
    public ScopeCandidates: ScopeCandidateSite[] = [];
    public SelectedSiteIDs: string[] = [];
    public NewNoteBody = '';
    public ReturnOpen = false;
    public ReturnNote = '';
    public WaivingConditionID: string | null = null;
    public WaiveReason = '';
    public LetterPreviewPendingSave = false;

    private get providerToUse(): IMetadataProvider {
        return this.Provider ?? Metadata.Provider;
    }

    public get CanEdit(): boolean {
        return this.Data?.Decision == null || this.Data.Decision.CanEdit;
    }

    public get AvailableCandidateList(): DecisionCandidateView[] {
        return AvailableCandidates(this.Data?.Candidates ?? [], this.Recommendations);
    }

    public get IsFormDirty(): boolean {
        return IsDecisionFormDirty(this.Form, this.Data?.Decision ?? null);
    }

    public get IsRecommendationsDirty(): boolean {
        return AreRecommendationsDirty(this.Recommendations, this.Data?.Decision?.Recommendations ?? []);
    }

    public get IsConditionsDirty(): boolean {
        return AreConditionsDirty(this.Conditions, this.Data?.Decision?.DecisionConditions);
    }

    public get IsScopeDirty(): boolean {
        return AreScopeSitesDirty(this.SelectedSiteIDs, this.Data?.Decision?.ScopeSites);
    }

    public get SavedScopeSites(): DecisionScopeSiteView[] {
        return this.Data?.Decision?.ScopeSites ?? [];
    }

    public get SelectedOutcomeRequiresConditions(): boolean {
        const selectedId = this.Form.ProgramOutcomeID?.toLowerCase() ?? null;
        if (selectedId == null) return false;
        return Boolean(
            (this.Data?.ProgramOutcomes ?? []).find((o) => UUIDsEqual(o.OutcomeID, selectedId))?.RequiresConditions,
        );
    }

    public get VersionStandards(): DecisionStandardOption[] {
        return this.Data?.VersionStandards ?? [];
    }

    public get ShowDecisionEditor(): boolean {
        return this.Data != null;
    }

    public get ProgramOutcomeOptions(): DecisionProgramOutcomeOption[] {
        const selectedId = this.Form.ProgramOutcomeID?.toLowerCase() ?? this.Data?.Decision?.ProgramOutcomeID?.toLowerCase() ?? null;
        return (this.Data?.ProgramOutcomes ?? []).filter(
            (outcome) => outcome.IsActive || (selectedId != null && UUIDsEqual(outcome.OutcomeID, selectedId)),
        );
    }

    public OnProgramOutcomeSelected(outcomeID: string | null): void {
        const match = (this.Data?.ProgramOutcomes ?? []).find(
            (o) => outcomeID != null && UUIDsEqual(o.OutcomeID, outcomeID),
        );
        this.Form.ProgramOutcomeID = match?.OutcomeID ?? outcomeID;
        this.Form.Outcome = match?.Disposition ?? null;
        this.NoticeMessage = '';
        this.cdr.markForCheck();
    }

    public OutcomeLabel(outcome: DecisionOutcome): string {
        return this.Data?.OutcomeWords[outcome] ?? outcome;
    }

    public FormatTimestamp(iso: string | null | undefined): string {
        if (!iso) return '—';
        const parsed = new Date(iso);
        return Number.isNaN(parsed.getTime()) ? iso : LETTER_DATE_FORMAT.format(parsed);
    }

    public async Load(silent = false): Promise<void> {
        if (this._applicationID == null) {
            return;
        }
        if (!silent) {
            this.Loading = true;
            this.ErrorMessage = '';
        }
        this.cdr.markForCheck();
        try {
            const [res, scopeRes] = await Promise.all([
                new GetDecisionOperation().Execute(
                    { ApplicationID: this._applicationID },
                    { provider: this.providerToUse },
                ),
                new GetScopeCandidatesOperation().Execute(
                    { ApplicationID: this._applicationID },
                    { provider: this.providerToUse },
                ),
            ]);
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not load the decision.',
                    'load',
                );
                return;
            }
            this.ScopeCandidates = scopeRes.Success && scopeRes.Output != null ? scopeRes.Output.Sites : [];
            this.applyLoaded(res.Output);
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'load');
        } finally {
            this.Loading = false;
            this.cdr.markForCheck();
        }
    }

    public AddCandidate(candidate: DecisionCandidateView): void {
        if (!this.CanEdit) return;
        this.Recommendations = [
            ...this.Recommendations,
            {
                RecommendationID: null,
                Body: candidate.Body,
                SourceObservationID: candidate.ObservationID,
                SourceStandardCode: candidate.StandardCode,
                SourceRunID: candidate.RunID,
                IsIncluded: true,
            },
        ];
        this.NoticeMessage = '';
        this.cdr.markForCheck();
    }

    public AddStaffNote(): void {
        if (!this.CanEdit) return;
        const body = this.NewNoteBody.trim();
        if (!body) {
            this.ErrorMessage = 'Enter the recommendation text before adding it.';
            return;
        }
        this.ErrorMessage = '';
        this.Recommendations = [
            ...this.Recommendations,
            {
                RecommendationID: null,
                Body: body,
                SourceObservationID: null,
                SourceStandardCode: null,
                SourceRunID: null,
                IsIncluded: true,
            },
        ];
        this.NewNoteBody = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
    }

    public MoveRecommendation(index: number, delta: -1 | 1): void {
        if (!this.CanEdit) return;
        this.Recommendations = MoveRecommendationRow(this.Recommendations, index, delta);
        this.NoticeMessage = '';
        this.cdr.markForCheck();
    }

    public RemoveRecommendation(index: number): void {
        if (!this.CanEdit) return;
        this.Recommendations = this.Recommendations.filter((_, i) => i !== index);
        this.NoticeMessage = '';
        this.cdr.markForCheck();
    }

    public AddCondition(): void {
        if (!this.CanEdit) return;
        this.Conditions = [
            ...this.Conditions,
            {
                ConditionID: null,
                Body: '',
                DueOn: '',
                Status: 'Open',
                IsOverdue: false,
                StandardLineageKeys: [],
                StandardCodes: [],
                ResolutionNote: null,
            },
        ];
        this.NoticeMessage = '';
        this.cdr.markForCheck();
    }

    public RemoveCondition(index: number): void {
        if (!this.CanEdit) return;
        this.Conditions = this.Conditions.filter((_, i) => i !== index);
        this.NoticeMessage = '';
        this.cdr.markForCheck();
    }

    public IsConditionStandardSelected(row: DraftConditionRow, lineageKey: string): boolean {
        return row.StandardLineageKeys.some((k) => k.toLowerCase() === lineageKey.toLowerCase());
    }

    public ToggleConditionStandard(index: number, lineageKey: string): void {
        if (!this.CanEdit) return;
        const target = this.Conditions[index];
        if (target == null) return;
        const exists = this.IsConditionStandardSelected(target, lineageKey);
        const nextKeys = exists
            ? target.StandardLineageKeys.filter((k) => k.toLowerCase() !== lineageKey.toLowerCase())
            : [...target.StandardLineageKeys, lineageKey];
        this.Conditions = this.Conditions.map((row, idx) =>
            idx === index ? { ...row, StandardLineageKeys: nextKeys } : row,
        );
        this.NoticeMessage = '';
        this.cdr.markForCheck();
    }

    public IsSiteSelected(organizationID: string): boolean {
        return this.SelectedSiteIDs.some((id) => UUIDsEqual(id, organizationID));
    }

    public ToggleSite(organizationID: string): void {
        if (!this.CanEdit) return;
        const selected = this.IsSiteSelected(organizationID);
        this.SelectedSiteIDs = selected
            ? this.SelectedSiteIDs.filter((id) => !UUIDsEqual(id, organizationID))
            : [...this.SelectedSiteIDs, organizationID];
        this.NoticeMessage = '';
        this.cdr.markForCheck();
    }

    public async SaveScope(): Promise<boolean> {
        if (this._applicationID == null || !this.CanEdit || this.BusyAction != null) {
            return false;
        }
        this.BusyAction = 'scope';
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            if (this.Data?.Decision == null) {
                const saved = await this.persistDraftOnly();
                if (!saved || this.Data?.Decision == null) {
                    return false;
                }
            }
            const ok = await this.persistScopeOnly(this.Data.Decision.DecisionID);
            if (ok) {
                await this.Load(true);
                this.NoticeMessage = 'Covered sites saved.';
                this.DecisionChanged.emit();
            }
            return ok;
        } finally {
            this.BusyAction = null;
            this.cdr.markForCheck();
        }
    }

    public async SaveConditions(): Promise<boolean> {
        if (this._applicationID == null || !this.CanEdit || this.BusyAction != null) {
            return false;
        }
        this.BusyAction = 'conds';
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            if (this.Data?.Decision == null) {
                const saved = await this.persistDraftOnly();
                if (!saved || this.Data?.Decision == null) {
                    return false;
                }
            }
            const ok = await this.persistConditionsOnly(this.Data.Decision.DecisionID);
            if (ok) {
                await this.Load(true);
                this.NoticeMessage = 'Conditions saved.';
                this.DecisionChanged.emit();
            }
            return ok;
        } finally {
            this.BusyAction = null;
            this.cdr.markForCheck();
        }
    }

    public StartWaiveCondition(conditionID: string): void {
        this.WaivingConditionID = conditionID;
        this.WaiveReason = '';
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public CancelWaiveCondition(): void {
        this.WaivingConditionID = null;
        this.WaiveReason = '';
        this.cdr.markForCheck();
    }

    public async SubmitWaiveCondition(): Promise<void> {
        const conditionID = this.WaivingConditionID;
        if (conditionID == null || this.BusyAction != null) {
            return;
        }
        const cond = this.Conditions.find((c) => UUIDsEqual(c.ConditionID, conditionID));
        const rule = ConditionRules.CanWaive(cond?.Status ?? 'Open', this.WaiveReason);
        if (!rule.Allowed) {
            this.ErrorMessage = rule.Reason;
            this.cdr.markForCheck();
            return;
        }
        this.BusyAction = 'waive';
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new WaiveConditionOperation().Execute(
                { ConditionID: conditionID, Reason: this.WaiveReason.trim() },
                { provider: this.providerToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not waive this condition.',
                    'save',
                );
                return;
            }
            this.WaivingConditionID = null;
            this.WaiveReason = '';
            await this.Load(true);
            this.NoticeMessage = 'Condition waived.';
            this.DecisionChanged.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyAction = null;
            this.cdr.markForCheck();
        }
    }

    public async SaveDraft(): Promise<boolean> {
        if (this._applicationID == null || !this.CanEdit || this.BusyAction != null) {
            return false;
        }
        this.BusyAction = 'save';
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            const ok = await this.persistDraftOnly();
            if (ok && this.IsRecommendationsDirty && this.Data?.Decision != null) {
                await this.persistRecommendationsOnly(this.Data.Decision.DecisionID);
            }
            if (ok && this.IsConditionsDirty && this.Data?.Decision != null) {
                await this.persistConditionsOnly(this.Data.Decision.DecisionID);
            }
            if (ok && this.IsScopeDirty && this.Data?.Decision != null) {
                await this.persistScopeOnly(this.Data.Decision.DecisionID);
            }
            if (ok) {
                this.LetterPreviewPendingSave = false;
                await this.Load(true);
                this.NoticeMessage = 'Decision draft saved.';
                this.DecisionChanged.emit();
            }
            return ok;
        } finally {
            this.BusyAction = null;
            this.cdr.markForCheck();
        }
    }

    public async SaveRecommendations(): Promise<boolean> {
        if (this._applicationID == null || !this.CanEdit || this.BusyAction != null) {
            return false;
        }
        this.BusyAction = 'recs';
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            if (this.Data?.Decision == null) {
                const saved = await this.persistDraftOnly();
                if (!saved || this.Data?.Decision == null) {
                    return false;
                }
            }
            const ok = await this.persistRecommendationsOnly(this.Data.Decision.DecisionID);
            if (ok) {
                await this.Load(true);
                this.NoticeMessage = 'Recommendations saved.';
                this.DecisionChanged.emit();
            }
            return ok;
        } finally {
            this.BusyAction = null;
            this.cdr.markForCheck();
        }
    }

    public async ComposeLetter(): Promise<void> {
        if (this._applicationID == null || !this.CanEdit || this.BusyAction != null) {
            return;
        }
        this.BusyAction = 'compose';
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            if (this.Data?.Decision == null || this.IsFormDirtyWithoutLetter()) {
                const saved = await this.persistDraftOnly();
                if (!saved || this.Data?.Decision == null) {
                    return;
                }
            }
            if (this.IsRecommendationsDirty && this.Data.Decision != null) {
                const recOk = await this.persistRecommendationsOnly(this.Data.Decision.DecisionID);
                if (!recOk) return;
            }
            if (this.IsConditionsDirty && this.Data.Decision != null) {
                const condOk = await this.persistConditionsOnly(this.Data.Decision.DecisionID);
                if (!condOk) return;
            }
            if (this.IsScopeDirty && this.Data.Decision != null) {
                const scopeOk = await this.persistScopeOnly(this.Data.Decision.DecisionID);
                if (!scopeOk) return;
            }
            const decisionID = this.Data.Decision.DecisionID;
            const res = await new ComposeLetterOperation().Execute(
                { DecisionID: decisionID },
                { provider: this.providerToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not compose the letter.',
                    'load',
                );
                return;
            }
            this.Form = { ...this.Form, LetterText: res.Output.LetterText };
            this.LetterPreviewPendingSave = true;
            this.NoticeMessage = 'Composed letter inserted into the editor. Review and save draft to keep it.';
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'load');
        } finally {
            this.BusyAction = null;
            this.cdr.markForCheck();
        }
    }

    public async SendToExecutive(): Promise<void> {
        if (this._applicationID == null || !this.CanEdit || this.BusyAction != null) {
            return;
        }
        this.BusyAction = 'send';
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            if (this.Data?.Decision == null || this.IsFormDirty) {
                const saved = await this.persistDraftOnly();
                if (!saved || this.Data?.Decision == null) {
                    return;
                }
            }
            if (this.IsRecommendationsDirty && this.Data.Decision != null) {
                const recOk = await this.persistRecommendationsOnly(this.Data.Decision.DecisionID);
                if (!recOk) return;
            }
            if (this.IsConditionsDirty && this.Data.Decision != null) {
                const condOk = await this.persistConditionsOnly(this.Data.Decision.DecisionID);
                if (!condOk) return;
            }
            if (this.IsScopeDirty && this.Data.Decision != null) {
                const scopeOk = await this.persistScopeOnly(this.Data.Decision.DecisionID);
                if (!scopeOk) return;
            }
            const res = await new SendToExecutiveOperation().Execute(
                { DecisionID: this.Data.Decision.DecisionID },
                { provider: this.providerToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not send this decision to executive sign-off.',
                    'save',
                );
                await this.Load(true);
                return;
            }
            this.LetterPreviewPendingSave = false;
            await this.Load(true);
            this.NoticeMessage = 'Decision sent to executive sign-off.';
            this.DecisionChanged.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyAction = null;
            this.cdr.markForCheck();
        }
    }

    /**
     * `Record decision` on a version without executive approval (review plan Task 14): saves pending
     * edits, then records the decision in the signing transaction with this staff member as signer.
     */
    public async RecordDecision(): Promise<void> {
        if (this._applicationID == null || !this.CanEdit || this.BusyAction != null) {
            return;
        }
        this.BusyAction = 'record';
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            if (this.Data?.Decision == null || this.IsFormDirty) {
                const saved = await this.persistDraftOnly();
                if (!saved || this.Data?.Decision == null) {
                    return;
                }
            }
            if (this.IsRecommendationsDirty && this.Data.Decision != null) {
                const recOk = await this.persistRecommendationsOnly(this.Data.Decision.DecisionID);
                if (!recOk) return;
            }
            if (this.IsConditionsDirty && this.Data.Decision != null) {
                const condOk = await this.persistConditionsOnly(this.Data.Decision.DecisionID);
                if (!condOk) return;
            }
            if (this.IsScopeDirty && this.Data.Decision != null) {
                const scopeOk = await this.persistScopeOnly(this.Data.Decision.DecisionID);
                if (!scopeOk) return;
            }
            const res = await new RecordDecisionOperation().Execute({ DecisionID: this.Data.Decision.DecisionID }, { provider: this.providerToUse });
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(res.ErrorMessage || 'Could not record this decision.', 'save');
                await this.Load(true);
                return;
            }
            this.LetterPreviewPendingSave = false;
            await this.Load(true);
            this.NoticeMessage = res.Output.CredentialNumber != null ? `Decision recorded. Credential ${res.Output.CredentialNumber} issued.` : 'Decision recorded.';
            this.DecisionChanged.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyAction = null;
            this.cdr.markForCheck();
        }
    }

    public ToggleReturnForm(open: boolean): void {
        this.ReturnOpen = open;
        this.ReturnNote = '';
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public async SubmitReturnToDraft(): Promise<void> {
        if (this.Data?.Decision == null || this.BusyAction != null) {
            return;
        }
        const note = this.ReturnNote.trim();
        if (!note) {
            this.ErrorMessage = 'Enter a note explaining why this decision is returning to draft.';
            return;
        }
        this.BusyAction = 'return';
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new ReturnDecisionOperation().Execute(
                { DecisionID: this.Data.Decision.DecisionID, Note: note },
                { provider: this.providerToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not return this decision to draft.',
                    'save',
                );
                return;
            }
            this.ReturnOpen = false;
            this.ReturnNote = '';
            await this.Load(true);
            this.NoticeMessage = 'Decision returned to draft.';
            this.DecisionChanged.emit();
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.BusyAction = null;
            this.cdr.markForCheck();
        }
    }

    private IsFormDirtyWithoutLetter(): boolean {
        const decision = this.Data?.Decision ?? null;
        if (decision == null) {
            return true;
        }
        return (
            (this.Form.ProgramOutcomeID ?? null) !== (decision.ProgramOutcomeID ?? null) ||
            this.Form.Outcome !== decision.Outcome ||
            (TrimmedTextOrNull(this.Form.Conditions) ?? '') !== (decision.Conditions?.trim() ?? '') ||
            (TrimmedTextOrNull(this.Form.EffectiveDate) ?? '') !== (decision.EffectiveDate ?? '')
        );
    }

    private async persistDraftOnly(): Promise<boolean> {
        if (this._applicationID == null) return false;
        try {
            const existing = this.Data?.Decision ?? null;
            const res = await new SaveDecisionOperation().Execute(
                {
                    ApplicationID: this._applicationID,
                    ProgramOutcomeID: this.Form.ProgramOutcomeID,
                    Outcome: this.Form.Outcome,
                    Conditions: TrimmedTextOrNull(this.Form.Conditions),
                    EffectiveDate: TrimmedTextOrNull(this.Form.EffectiveDate),
                    LetterText: TrimmedTextOrNull(this.Form.LetterText),
                    ...(existing != null ? { ExpectedUpdatedAt: existing.UpdatedAt } : {}),
                },
                { provider: this.providerToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not save this decision.',
                    'save',
                );
                return false;
            }
            if (this.Data != null) {
                this.Data = { ...this.Data, Decision: res.Output };
            }
            return true;
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
            return false;
        }
    }

    private async persistRecommendationsOnly(decisionID: string): Promise<boolean> {
        try {
            const res = await new SaveRecommendationsOperation().Execute(
                {
                    DecisionID: decisionID,
                    Items: ToRecommendationItemsInput(this.Recommendations),
                },
                { provider: this.providerToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not save recommendations.',
                    'save',
                );
                return false;
            }
            if (this.Data != null && this.Data.Decision != null) {
                this.Data = {
                    ...this.Data,
                    Decision: {
                        ...this.Data.Decision,
                        Recommendations: res.Output.Recommendations,
                    },
                };
                this.Recommendations = CreateDraftRecommendations(res.Output.Recommendations);
            }
            return true;
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
            return false;
        }
    }

    private async persistConditionsOnly(decisionID: string): Promise<boolean> {
        try {
            const res = await new SaveConditionsOperation().Execute(
                {
                    DecisionID: decisionID,
                    Conditions: ToSaveConditionItems(this.Conditions),
                },
                { provider: this.providerToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not save conditions.',
                    'save',
                );
                return false;
            }
            if (this.Data != null && this.Data.Decision != null) {
                this.Data = {
                    ...this.Data,
                    Decision: {
                        ...this.Data.Decision,
                        DecisionConditions: res.Output.Conditions,
                    },
                };
                this.Conditions = CreateDraftConditions(res.Output.Conditions);
            }
            return true;
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
            return false;
        }
    }

    private async persistScopeOnly(decisionID: string): Promise<boolean> {
        try {
            const res = await new SaveDecisionScopeOperation().Execute(
                {
                    DecisionID: decisionID,
                    OrganizationIDs: [...this.SelectedSiteIDs],
                },
                { provider: this.providerToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not save covered sites.',
                    'save',
                );
                return false;
            }
            if (this.Data != null && this.Data.Decision != null) {
                this.Data = {
                    ...this.Data,
                    Decision: {
                        ...this.Data.Decision,
                        ScopeSites: res.Output.Sites,
                    },
                };
                this.SelectedSiteIDs = res.Output.Sites.map((s) => s.OrganizationID);
            }
            return true;
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
            return false;
        }
    }

    private applyLoaded(output: GetDecisionOutput): void {
        this.Data = output;
        this.Form = CreateDecisionFormState(output.Decision);
        this.Recommendations = CreateDraftRecommendations(output.Decision?.Recommendations ?? []);
        this.Conditions = CreateDraftConditions(output.Decision?.DecisionConditions);
        this.SelectedSiteIDs = (output.Decision?.ScopeSites ?? []).map((s) => s.OrganizationID);
        this.LetterPreviewPendingSave = false;
        this.ReturnOpen = false;
        this.ReturnNote = '';
        this.WaivingConditionID = null;
        this.WaiveReason = '';
    }

    private reset(): void {
        this.Data = null;
        this.Form = CreateDecisionFormState(null);
        this.Recommendations = [];
        this.Conditions = [];
        this.ScopeCandidates = [];
        this.SelectedSiteIDs = [];
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.NewNoteBody = '';
        this.ReturnOpen = false;
        this.ReturnNote = '';
        this.WaivingConditionID = null;
        this.WaiveReason = '';
        this.LetterPreviewPendingSave = false;
    }
}
