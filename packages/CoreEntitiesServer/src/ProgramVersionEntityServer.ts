/**
 * Server-side subclass of ProgramVersion — enforces the version lifecycle, activation, one-draft,
 * label, settings and settings-range rules (FRD BR-2, BR-3, BR-10) and makes a Draft delete one atomic cascade.
 *
 * Every write runs under the program's authoring lock and, for a saved version, the version's
 * (see guards/AuthoringLock.ts), so the rows the rules read cannot change before the write lands.
 */
import {
    BaseEntity,
    LogError,
    RunView,
    ValidationErrorType,
    ValidationResult,
    type EntityDeleteOptions,
    type EntitySaveOptions,
    type IMetadataProvider,
    type UserInfo,
} from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    NOT_FOUND_REASON,
    StagePlanRules,
    VersionLifecycleRules,
    VersionSettingsRules,
    type OptionalStage,
    type VersionStatus,
} from '@mj-biz-apps/credentialing-core';
import {
    mjBizAppsCredentialingProgramVersionEntity,
    type mjBizAppsCredentialingProgramVersionStageEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from './guards/AuthoringLock.js';
import { LockedWrite } from './guards/LockedWrite.js';
import { OperationWrite } from './guards/OperationWrite.js';
import { ParentVersionLoader } from './guards/ParentVersionLoader.js';
import { SystemUser } from './guards/SystemUser.js';
import { PanelVotes } from './panel/PanelVotes.js';

const SOURCE = 'ProgramVersionEntityServer';

/** The refusal given for a version label that is empty once trimmed. */
export const BLANK_LABEL_REASON = 'Enter a label for this version.';

/** Another version of the same program, as the label and one-draft rules read it. */
interface SiblingVersion {
    ID: string;
    Label: string;
    Status: VersionStatus;
}

/** A row of the version's tree, as the activation rule reads it. */
interface TreeSection {
    ID: string;
    Number: string;
    Sequence: number;
}
interface TreeStandard {
    ID: string;
    SectionID: string;
}
interface StagePlanRow {
    StageCode: OptionalStage;
    WindowDays: number | null;
}

@RegisterClass(BaseEntity, CredentialingEntity.ProgramVersion)
export class ProgramVersionEntityServer extends mjBizAppsCredentialingProgramVersionEntity {
    /**
     * Test seam: when set, a Draft delete's cascade throws after deleting this many child rows, so a
     * check can prove the cascade rolls back as a whole. Server-only: no client input reaches it.
     */
    public FailCascadeAfter: number | null = null;

    /** Async validation carries the rules, so it must run on every save. */
    public override get DefaultSkipAsyncValidation(): boolean {
        return false;
    }

    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        if ((!this.IsSaved || LockedWrite.AnyChanged(this, ['Label'])) && this.Label != null && this.Label !== this.Label.trim()) {
            this.Label = this.Label.trim();
        }
        return LockedWrite.Run(this, this.IsSaved ? 'update' : 'create', async () => {
            await this.AcquireAuthoringLocks();
            const isUpdate = this.IsSaved;
            const screeningChanged = !isUpdate
                ? Boolean(this.RequiresScreening) && this.ClonedFromVersionID == null
                : LockedWrite.AnyChanged(this, ['RequiresScreening']);
            const execChanged = !isUpdate
                ? Boolean(this.RequiresExecutiveApproval) && this.ClonedFromVersionID == null
                : LockedWrite.AnyChanged(this, ['RequiresExecutiveApproval']);

            if (isUpdate && (screeningChanged || execChanged) && this.storedStatus() === 'Draft') {
                const stale = await LockedWrite.StaleReason(
                    CredentialingEntity.ProgramVersion,
                    this.ID,
                    this.__mj_UpdatedAt,
                    this.ActiveUser,
                    this.provider,
                );
                if (stale == null) {
                    await this.syncLegacyStageRows(
                        screeningChanged ? Boolean(this.RequiresScreening) : null,
                        execChanged ? Boolean(this.RequiresExecutiveApproval) : null,
                    );
                }
            }

            if (!(await super.Save(options))) {
                return false;
            }

            if (!isUpdate && (screeningChanged || execChanged)) {
                await this.syncLegacyStageRows(
                    screeningChanged ? Boolean(this.RequiresScreening) : null,
                    execChanged ? Boolean(this.RequiresExecutiveApproval) : null,
                );
            }
            return true;
        });
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return LockedWrite.Run(this, 'delete', async () => {
            await this.AcquireAuthoringLocks();
            const refusal = await this.deleteRefusal();
            if (refusal != null) {
                LockedWrite.Refuse(this, 'delete', refusal);
                return false;
            }
            await this.deleteTree();
            return super.Delete(options);
        });
    }

    public override Validate(): ValidationResult {
        return ProgramVersionEntityServer.WithoutGeneratedRangeErrors(super.Validate());
    }

    public override async ValidateAsync(): Promise<ValidationResult> {
        const result = ProgramVersionEntityServer.WithoutGeneratedRangeErrors(await super.ValidateAsync());
        try {
            const refusal = await this.saveRefusal();
            if (refusal != null) {
                return LockedWrite.Fail(result, SOURCE, refusal);
            }
            this.stampTransition();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            LogError(`${SOURCE}: checking version ${this.ID ?? '(new)'} failed: ${msg}`);
            LockedWrite.Fail(result, SOURCE, `The version was not saved: its rules could not be checked (${msg}).`);
        }
        return result;
    }

    /**
     * Drops the CodeGen validators' errors on the number settings. Each setting's CHECK constraint generates a validator
     * with its own sentence, and VersionSettingsRules refuses the same ranges with the sentence that names the setting
     * by its label; keeping both reports one problem twice, in two wordings.
     */
    public static WithoutGeneratedRangeErrors(result: ValidationResult): ValidationResult {
        const numberSettings: readonly string[] = VersionSettingsRules.NumberSettingFields;
        result.Errors = result.Errors.filter((e) => !numberSettings.includes(e.Source));
        result.Success = result.Errors.every((e) => e.Type !== ValidationErrorType.Failure);
        return result;
    }

    /**
     * Takes the program lock and, for a saved version, the version lock — in that order, which every
     * writer follows. The program is resolved as the caller; an unreadable program takes no lock, and
     * the write is then refused as not found.
     */
    protected async AcquireAuthoringLocks(): Promise<void> {  // case-violation-ok-legacy-back-compat: Legacy protected member (>14d) — renaming breaks existing subclasses
        const programID = this.IsSaved ? LockedWrite.LoadedString(this, 'ProgramID') : this.ProgramID;
        if (programID == null) {
            return;
        }
        const program = await ParentVersionLoader.LoadProgram(programID, this.ActiveUser, this.provider);
        if (program == null) {
            return;
        }
        await AuthoringLock.ForProgram(program.ID, this.provider, this.ActiveUser);
        if (this.IsSaved) {
            await AuthoringLock.ForVersion(this.ID, this.provider, this.ActiveUser);
        }
    }

    private get provider(): IMetadataProvider {
        return LockedWrite.ProviderOf(this);
    }

    /** The status stored for this version — the loaded value, which the stale check has confirmed. */
    private storedStatus(): VersionStatus {
        const stored = LockedWrite.LoadedString(this, 'Status');
        if (stored === 'Draft' || stored === 'Active' || stored === 'Retired') {
            return stored;
        }
        throw new Error(`version ${this.ID} has no stored status`);
    }

    private async saveRefusal(): Promise<string | null> {
        const user = this.ActiveUser;
        if (this.IsSaved) {
            const stale = await LockedWrite.StaleReason(CredentialingEntity.ProgramVersion, this.ID, this.__mj_UpdatedAt, user, this.provider);
            if (stale != null) return stale;
            if (LockedWrite.AnyChanged(this, ['ProgramID'])) return 'A version cannot be moved to another program.';
        }
        const program = await ParentVersionLoader.LoadProgram(this.ProgramID, user, this.provider);
        if (program == null) {
            return NOT_FOUND_REASON;
        }
        return this.IsSaved ? this.updateRefusal(program.ID, user) : this.createRefusal(program.ID, user);
    }

    private async createRefusal(programID: string, user: UserInfo): Promise<string | null> {
        if (this.Status !== 'Draft') {
            return 'A new version starts as a Draft.';
        }
        const ranges = this.rangeRefusal() ?? LockedWrite.ReasonOf(VersionSettingsRules.CheckReminderLeadDays(this.ExpiryReminderLeadDays));
        if (ranges != null) {
            return ranges;
        }
        const siblings = await this.loadSiblings(programID, user);
        const draft = siblings.find((s) => s.Status === 'Draft');
        const startDraft = VersionLifecycleRules.CanStartDraft({ ExistingDraftLabel: draft?.Label ?? null });
        const startDraftReason = LockedWrite.ReasonOf(startDraft);
        if (startDraftReason != null) {
            return startDraftReason;
        }
        const label = this.labelRefusal(siblings);
        if (label != null) {
            return label;
        }
        return this.IntakeFormID != null ? this.intakeFormRefusal(this.IntakeFormID, user) : null;
    }

    private async updateRefusal(programID: string, user: UserInfo): Promise<string | null> {
        const stored = this.storedStatus();
        const changed = LockedWrite.ChangedFields(this);
        const settings = VersionSettingsRules.CanChangeFields(stored, changed);
        const settingsReason = LockedWrite.ReasonOf(settings) ?? this.changedRangeRefusal();
        if (settingsReason != null) {
            return settingsReason;
        }
        if (changed.includes('IntakeFormID') && this.IntakeFormID != null) {
            const formReason = await this.intakeFormRefusal(this.IntakeFormID, user);
            if (formReason != null) {
                return formReason;
            }
        }
        if (changed.includes('Status')) {
            const transition = VersionLifecycleRules.CanTransition(stored, this.Status);
            const transitionReason = LockedWrite.ReasonOf(transition);
            if (transitionReason != null) {
                return transitionReason;
            }
            if (this.Status === 'Active') {
                const activation = await this.activationRefusal(stored, user);
                if (activation != null) return activation;
            }
        }
        if (changed.includes('Label')) {
            return this.labelRefusal(await this.loadSiblings(programID, user));
        }
        return null;
    }

    /** {@link rangeRefusal} for an update, which is checked only when it changes a number or lead-days setting. */
    private changedRangeRefusal(): string | null {
        const numberRefusal = LockedWrite.AnyChanged(this, VersionSettingsRules.NumberSettingFields) ? this.rangeRefusal() : null;
        if (numberRefusal != null) {
            return numberRefusal;
        }
        if (LockedWrite.AnyChanged(this, ['ExpiryReminderLeadDays'])) {
            return LockedWrite.ReasonOf(VersionSettingsRules.CheckReminderLeadDays(this.ExpiryReminderLeadDays));
        }
        return null;
    }

    /** A number setting that is missing or outside its range, as a sentence that names it by its label. */
    private rangeRefusal(): string | null {
        return LockedWrite.ReasonOf(
            VersionSettingsRules.CheckRanges({
                PeerReviewerCount: this.PeerReviewerCount,
                PassiveApprovalWindowDays: this.PassiveApprovalWindowDays,
                CredentialTermMonths: this.CredentialTermMonths,
                RenewalLeadDays: this.RenewalLeadDays,
                MinimumAgreeRate: this.MinimumAgreeRate,
                MinimumObservations: this.MinimumObservations,
                MinimumReviewers: this.MinimumReviewers,
                MinimumReplayFloor: this.MinimumReplayFloor,
            }),
        );
    }

    /** Keeps `ProgramVersionStage` rows for `Screening` and `Executive Sign-Off` aligned with legacy booleans. */
    private async syncLegacyStageRows(screening: boolean | null, exec: boolean | null): Promise<void> {
        const res = await RunView.FromMetadataProvider(this.provider).RunView<mjBizAppsCredentialingProgramVersionStageEntity>(
            {
                EntityName: CredentialingEntity.ProgramVersionStage,
                ExtraFilter: `ProgramVersionID = '${EscapeSQLString(this.ID)}' AND StageCode IN ('Screening', 'Executive Sign-Off')`,
                ResultType: 'entity_object',
            },
            this.ActiveUser,
        );
        if (!res.Success) {
            throw new Error(`Reading stage rows failed: ${res.ErrorMessage ?? 'unknown'}`);
        }
        const existing = res.Results ?? [];
        const targets: Array<[OptionalStage, boolean | null]> = [
            ['Screening', screening],
            ['Executive Sign-Off', exec],
        ];
        for (const [stageCode, desired] of targets) {
            if (desired == null) {
                continue;
            }
            const row = existing.find((r) => r.StageCode === stageCode);
            if (desired && row == null) {
                const created = await this.provider.GetEntityObject<mjBizAppsCredentialingProgramVersionStageEntity>(
                    CredentialingEntity.ProgramVersionStage,
                    this.ActiveUser,
                );
                created.NewRecord();
                created.ProgramVersionID = this.ID;
                created.StageCode = stageCode;
                created.WindowDays = null;
                if (!(await created.Save())) {
                    throw new Error(created.LatestResult?.CompleteMessage ?? `Failed to save ${stageCode} stage row.`);
                }
            } else if (!desired && row != null) {
                if (!(await row.Delete())) {
                    throw new Error(row.LatestResult?.CompleteMessage ?? `Failed to delete ${stageCode} stage row.`);
                }
            }
        }
    }

    /** The activation rule, read from the tree and stage plan in one RunViews call under the version lock. */
    private async activationRefusal(stored: VersionStatus, user: UserInfo): Promise<string | null> {
        const filter = `ProgramVersionID = '${this.ID}'`;
        const [sectionsRes, standardsRes, stagesRes] = await RunView.FromMetadataProvider(this.provider).RunViews<TreeSection | TreeStandard | StagePlanRow>(
            [
                { EntityName: CredentialingEntity.Section, ExtraFilter: filter, Fields: ['ID', 'Number', 'Sequence'], OrderBy: 'Sequence, Number', ResultType: 'simple' },
                { EntityName: CredentialingEntity.Standard, ExtraFilter: filter, Fields: ['ID', 'SectionID'], ResultType: 'simple' },
                { EntityName: CredentialingEntity.ProgramVersionStage, ExtraFilter: filter, Fields: ['StageCode', 'WindowDays'], ResultType: 'simple' },
            ],
            user,
        );
        if (!sectionsRes?.Success || !standardsRes?.Success || !stagesRes?.Success) {
            throw new Error(`reading the tree failed: ${sectionsRes?.ErrorMessage ?? standardsRes?.ErrorMessage ?? stagesRes?.ErrorMessage ?? 'unknown'}`);
        }
        const sections = sectionsRes.Results as TreeSection[];
        const standards = standardsRes.Results as TreeStandard[];
        const stages = stagesRes.Results as StagePlanRow[];
        const empty = sections.filter((s) => !standards.some((st) => UUIDsEqual(st.SectionID, s.ID))).map((s) => s.Number);
        const stagePlan = StagePlanRules.FromRows(stages, {
            DecisionMode: this.DecisionMode ?? 'Passive Window',
            AIPreReviewOnSubmit: Boolean(this.AIPreReviewOnSubmit),
            FollowUpRequiresCommittee: Boolean(this.FollowUpRequiresCommittee),
        });
        const activation = VersionLifecycleRules.CanActivate({
            Status: stored,
            SectionCount: sections.length,
            StandardCount: standards.length,
            EmptySectionNumbers: empty,
            CommitteeID: this.CommitteeID,
            StagePlan: stagePlan,
            HasPanelVoteProvider: PanelVotes.IsProviderRegistered(),
        });
        return LockedWrite.ReasonOf(activation);
    }

    /** Every other version of this program, read as the caller under the program lock. */
    private async loadSiblings(programID: string, user: UserInfo): Promise<SiblingVersion[]> {
        const res = await RunView.FromMetadataProvider(this.provider).RunView<SiblingVersion>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ProgramID = '${programID}'`,
                Fields: ['ID', 'Label', 'Status'],
                ResultType: 'simple',
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`reading the program's versions failed: ${res.ErrorMessage}`);
        }
        return res.Results.filter((s) => !this.IsSaved || !UUIDsEqual(s.ID, this.ID));
    }

    private labelRefusal(siblings: SiblingVersion[]): string | null {
        const label = (this.Label ?? '').trim();
        // An empty string passes the entity's required-field check (it is not null), so it is refused here.
        if (label.length === 0) {
            return BLANK_LABEL_REASON;
        }
        const taken = siblings.some((s) => s.Label.trim().toLowerCase() === label.toLowerCase());
        return taken ? `A version labelled ${label} already exists for this program.` : null;
    }

    private async intakeFormRefusal(formID: string, user: UserInfo): Promise<string | null> {
        if (!IsValidUUID(formID)) {
            return NOT_FOUND_REASON;
        }
        const rv = RunView.FromMetadataProvider(this.provider);
        const res = await rv.RunView<{ ID: string; Status: string; IsTemplate: boolean }>(
            {
                EntityName: 'MJ_BizApps_Forms: Forms',
                ExtraFilter: `ID = '${EscapeSQLString(formID)}'`,
                Fields: ['ID', 'Status', 'IsTemplate'],
                ResultType: 'simple',
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`checking the intake form failed: ${res.ErrorMessage}`);
        }
        const form = res.Results[0];
        if (form == null) {
            return NOT_FOUND_REASON;
        }
        const system = SystemUser.Get('Checking the intake form');
        if (!UUIDsEqual(user.ID, system.ID) && (form.Status !== 'Published' || form.IsTemplate)) {
            return 'Choose a published form.';
        }
        return null;
    }

    /** Records when the version was activated or retired, on the write that makes the transition. */
    private stampTransition(): void {
        if (!this.IsSaved || !LockedWrite.AnyChanged(this, ['Status'])) {
            return;
        }
        if (this.Status === 'Active') {
            this.ActivatedAt = new Date();
        } else if (this.Status === 'Retired') {
            this.RetiredAt = new Date();
        }
    }

    private async deleteRefusal(): Promise<string | null> {
        const stale = await LockedWrite.StaleReason(CredentialingEntity.ProgramVersion, this.ID, this.__mj_UpdatedAt, this.ActiveUser, this.provider);
        if (stale != null) {
            return stale;
        }
        const rule = VersionLifecycleRules.CanDelete(this.storedStatus());
        return LockedWrite.ReasonOf(rule);
    }

    /**
     * Deletes the version's standards, then sections, then document requirements, one at a time, in
     * this transaction. The first child that is not deleted throws, which rolls back every row.
     */
    private async deleteTree(): Promise<void> {
        const filter = `ProgramVersionID = '${this.ID}'`;
        const results = await RunView.FromMetadataProvider(this.provider).RunViews<BaseEntity>(
            [
                { EntityName: CredentialingEntity.ProgramVersionHook, ExtraFilter: filter, ResultType: 'entity_object' },
                { EntityName: CredentialingEntity.ProgramVersionStage, ExtraFilter: filter, ResultType: 'entity_object' },
                { EntityName: CredentialingEntity.Standard, ExtraFilter: filter, ResultType: 'entity_object' },
                { EntityName: CredentialingEntity.Section, ExtraFilter: filter, ResultType: 'entity_object' },
                { EntityName: CredentialingEntity.DocumentRequirement, ExtraFilter: filter, ResultType: 'entity_object' },
            ],
            this.ActiveUser,
        );
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`reading the version's rows failed: ${failed.ErrorMessage}`);
        }
        const [hooks, ...others] = results.map((r) => r.Results);
        let deleted = 0;
        const step = (): void => {
            if (this.FailCascadeAfter != null && deleted >= this.FailCascadeAfter) {
                throw new Error(`The delete stopped after ${deleted} of this version's rows (FailCascadeAfter).`);
            }
        };
        // Hooks are written only inside an operation's write scope (ProgramVersionHookEntityServer); the
        // version's own delete, already checked and locked, is what removes them here.
        if (hooks.length > 0) {
            await OperationWrite.Run(this.provider, async (scope) => {
                for (const hook of hooks) {
                    step();
                    await scope.Delete(hook);
                    deleted++;
                }
            });
        }
        for (const child of others.flat()) {
            step();
            if (!(await child.Delete())) {
                throw new Error(child.LatestResult?.CompleteMessage ?? `${child.EntityInfo.Name} ${child.PrimaryKey.ToString()} was not deleted.`);
            }
            deleted++;
        }
    }
}
