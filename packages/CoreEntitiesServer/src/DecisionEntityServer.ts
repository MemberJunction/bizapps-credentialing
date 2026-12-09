/**
 * Server-side subclass of Decision — the outcome, conditions and letter of one application (BR-9).
 * Its application and subject never change; the subject is always the application's. A `Signed`
 * decision is immutable except that its stored letter (`LetterFileID`, `LetterHash`) is set once while
 * both are empty; the content of a decision `With Executive` (outcome, conditions, effective date,
 * letter text) does not change until it is returned to Draft. Neither is ever deleted.
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 */
import { BaseEntity, LogError, RunView, type EntityDeleteOptions, type EntitySaveOptions, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity, DecisionRules, NOT_FOUND_REASON, ProgramRules, type DecisionOutcome, type DecisionStatus, type ProgramType } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingDecisionEntity } from '@mj-biz-apps/credentialing-entities';
import { LockedWrite } from './guards/LockedWrite.js';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';
import { SystemUser } from './guards/SystemUser.js';

/** The columns a signed decision's stored letter is recorded in, each set once while empty. */
const LETTER_FIELDS: readonly string[] = ['LetterFileID', 'LetterHash'];

/** The content of a decision: fixed while it is with the executive and once it is signed. */
const CONTENT_FIELDS: readonly string[] = ['Outcome', 'ProgramOutcomeID', 'Conditions', 'EffectiveDate', 'LetterText', 'IsImported', 'SupersedesDecisionID'];

interface ProgramOutcomeLookupRow {
    ID: string;
    Code: string;
    Disposition: DecisionOutcome;
    IsActive: boolean | number;
}

interface ApplicationProgramRow {
    ProgramVersionID: string;
}

interface VersionProgramRow {
    ProgramID: string;
}

interface ProgramTypeRow {
    ProgramType: ProgramType;
}

/** A decision's status. */
interface StatusRow {
    Status: DecisionStatus;
}

@RegisterClass(BaseEntity, CredentialingEntity.Decision)
export class DecisionEntityServer extends mjBizAppsCredentialingDecisionEntity {
    /**
     * The stored status of the decision `decisionID`, read as `user` (the saving entity's own) on `entity`'s provider (so
     * inside the operation's transaction); null when that user cannot read it or it does not exist.
     */
    public static async StatusOf(entity: BaseEntity, user: UserInfo, decisionID: string | null): Promise<DecisionStatus | null> {
        if (decisionID == null || !IsValidUUID(decisionID)) {
            return null;
        }
        const res = await RunView.FromMetadataProvider(LockedWrite.ProviderOf(entity)).RunView<StatusRow>(
            { EntityName: CredentialingEntity.Decision, ExtraFilter: `ID = '${decisionID}'`, Fields: ['Status'], ResultType: 'simple', MaxRows: 1, SkipTotalRowCount: true },
            user,
        );
        if (!res.Success) {
            LogError(`Reading the status of decision ${decisionID} failed: ${res.ErrorMessage}`);
            return null;
        }
        return res.Results[0]?.Status ?? null;
    }

    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.rules(), () => super.Save(options));
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, { ...this.rules(), Check: async () => this.deleteRefusal() }, () => super.Delete(options));
    }

    private isOnlyFillingNullOutcome(): boolean {
        if (!this.IsSaved || this.Outcome == null || this.ProgramOutcomeID == null) {
            return false;
        }
        if (LockedWrite.LoadedString(this, 'ProgramOutcomeID') != null) {
            return false;
        }
        const changed = LockedWrite.ChangedFields(this).filter((name) => !name.startsWith('__mj_'));
        return changed.length === 1 && changed[0] === 'ProgramOutcomeID';
    }

    private rules(): ReviewRowRules {
        const fillingNullOutcome = this.isOnlyFillingNullOutcome();
        return {
            Restore: () => this.restoreImmutables(),
            ApplicationID: fillingNullOutcome ? undefined : () => this.ApplicationID,
            HasImportedFlag: !fillingNullOutcome,
            Parent: { EntityName: CredentialingEntity.Application, ID: () => this.ApplicationID, Assign: (subjectID) => (this.SubjectID = subjectID) },
            Check: async () => this.saveRefusal(),
        };
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'ApplicationID', this.ApplicationID, (v) => (this.ApplicationID = v));
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
    }

    /** The status the decision was loaded with; null for a new decision. */
    private loadedStatus(): DecisionStatus | null {
        if (!this.IsSaved) {
            return null;
        }
        const old = LockedWrite.LoadedString(this, 'Status');
        return old === 'Draft' || old === 'With Executive' || old === 'Signed' ? old : null;
    }

    /**
     * Resolves the program's plain default `ProgramOutcome` ID for `(applicationID, outcome)`,
     * falling back to the first matching disposition row if the default code was renamed/removed.
     */
    public static async ResolveDefaultOutcomeID(
        applicationID: string | null,
        outcome: DecisionOutcome,
        provider: IMetadataProvider,
    ): Promise<string | null> {
        if (applicationID == null || !IsValidUUID(applicationID)) {
            return null;
        }
        const system = SystemUser.Get('Resolving default program outcome for decision');
        const rv = RunView.FromMetadataProvider(provider);
        const appRes = await rv.RunView<ApplicationProgramRow>(
            {
                EntityName: CredentialingEntity.Application,
                ExtraFilter: `ID = '${EscapeSQLString(applicationID)}'`,
                Fields: ['ProgramVersionID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        const versionID = appRes.Success ? appRes.Results?.[0]?.ProgramVersionID : undefined;
        if (versionID == null || !IsValidUUID(versionID)) {
            return null;
        }
        const verRes = await rv.RunView<VersionProgramRow>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ID = '${EscapeSQLString(versionID)}'`,
                Fields: ['ProgramID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        const programID = verRes.Success ? verRes.Results?.[0]?.ProgramID : undefined;
        if (programID == null || !IsValidUUID(programID)) {
            return null;
        }
        const [progRes, outRes] = await rv.RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.Program,
                    ExtraFilter: `ID = '${EscapeSQLString(programID)}'`,
                    Fields: ['ProgramType'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ProgramOutcome,
                    ExtraFilter: `ProgramID = '${EscapeSQLString(programID)}'`,
                    Fields: ['ID', 'Code', 'Disposition', 'IsActive'],
                    OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        const programType = progRes?.Success ? (progRes.Results as ProgramTypeRow[])[0]?.ProgramType : undefined;
        const outcomes = outRes?.Success ? (outRes.Results as ProgramOutcomeLookupRow[]) : [];
        if (programType == null || outcomes.length === 0) {
            return null;
        }
        const expectedCode = ProgramRules.DefaultOutcomeCode(outcome, programType).toLowerCase();
        const exact = outcomes.find((o) => o.Code.trim().toLowerCase() === expectedCode);
        if (exact != null) {
            return exact.ID;
        }
        const activeDisposition = outcomes.find((o) => o.Disposition === outcome && (o.IsActive === true || o.IsActive === 1));
        if (activeDisposition != null) {
            return activeDisposition.ID;
        }
        return outcomes.find((o) => o.Disposition === outcome)?.ID ?? null;
    }

    /** BR-9: a signed decision admits only its letter, once (plus one-time backfill of null ProgramOutcomeID); a decision with the executive admits no content change (except one-time backfill of null ProgramOutcomeID). */
    private async saveRefusal(): Promise<string | null> {
        const loaded = this.loadedStatus();
        if (this.isOnlyFillingNullOutcome()) {
            const historical = await ReviewRow.IsHistoricalApplication(this, this.ApplicationID);
            if (historical == null) {
                return NOT_FOUND_REASON;
            }
            const expectedDefault = await DecisionEntityServer.ResolveDefaultOutcomeID(
                this.ApplicationID,
                this.Outcome!,
                LockedWrite.ProviderOf(this),
            );
            if (expectedDefault != null && UUIDsEqual(this.ProgramOutcomeID, expectedDefault)) {
                return null;
            }
        }
        if (loaded === 'Signed' || loaded === 'With Executive') {
            const changed = LockedWrite.ChangedFields(this).filter((name) => !name.startsWith('__mj_'));
            const canFillNullOutcome =
                changed.includes('ProgramOutcomeID') &&
                this.Outcome != null &&
                LockedWrite.LoadedString(this, 'ProgramOutcomeID') == null;
            if (canFillNullOutcome) {
                const expectedDefault = await DecisionEntityServer.ResolveDefaultOutcomeID(
                    this.ApplicationID,
                    this.Outcome!,
                    LockedWrite.ProviderOf(this),
                );
                if (expectedDefault != null && UUIDsEqual(this.ProgramOutcomeID, expectedDefault)) {
                    const remaining = changed.filter((name) => name !== 'ProgramOutcomeID');
                    if (loaded === 'With Executive' && remaining.length === 0) {
                        return null;
                    }
                    if (
                        loaded === 'Signed' &&
                        remaining.every((name) => LETTER_FIELDS.includes(name)) &&
                        LETTER_FIELDS.every((name) => !remaining.includes(name) || LockedWrite.LoadedString(this, name) == null)
                    ) {
                        return null;
                    }
                }
            }
            if (loaded === 'Signed') {
                const onlyLetter = changed.every((name) => LETTER_FIELDS.includes(name));
                const letterUnset = LETTER_FIELDS.every((name) => !changed.includes(name) || LockedWrite.LoadedString(this, name) == null);
                return onlyLetter && letterUnset ? null : LockedWrite.ReasonOf(DecisionRules.CanEdit({ Status: 'Signed' }));
            }
            if (LockedWrite.AnyChanged(this, CONTENT_FIELDS)) {
                return LockedWrite.ReasonOf(DecisionRules.CanEdit({ Status: 'With Executive' }));
            }
        }
        const outcomeChangedWithoutProgramOutcome =
            this.IsSaved && LockedWrite.AnyChanged(this, ['Outcome']) && !LockedWrite.AnyChanged(this, ['ProgramOutcomeID']);
        if (this.Outcome != null && (this.ProgramOutcomeID == null || this.ProgramOutcomeID.trim().length === 0 || outcomeChangedWithoutProgramOutcome)) {
            const resolvedID = await DecisionEntityServer.ResolveDefaultOutcomeID(
                this.ApplicationID,
                this.Outcome,
                LockedWrite.ProviderOf(this),
            );
            if (resolvedID != null) {
                this.ProgramOutcomeID = resolvedID;
            }
        }
        if (this.Outcome == null && this.ProgramOutcomeID != null) {
            this.ProgramOutcomeID = null;
        }
        return null;
    }

    /** A decision that has left Draft is never deleted. */
    private deleteRefusal(): string | null {
        const loaded = this.loadedStatus();
        return loaded === 'Signed' || loaded === 'With Executive' ? LockedWrite.ReasonOf(DecisionRules.CanEdit({ Status: loaded })) : null;
    }
}
