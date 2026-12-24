import { LogError, RunView, type BaseEntity } from '@memberjunction/core';
import { IsValidUUID } from '@memberjunction/global';
import { CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { AppendOnly, IMPORTED_RECORD_REASON } from './AppendOnly.js';
import { ApplicantRow } from './ApplicantRow.js';
import { LockedWrite } from './LockedWrite.js';
import { SystemUser } from './SystemUser.js';

/** Why the system user reads the parent application (see `IsHistoricalApplication`). */
const HISTORICAL_CHECK = 'Checking whether the application is historical';

/** The parent a new row takes its `SubjectID` from. */
export interface SubjectParent {
    EntityName: string;
    /** Read after the immutable columns are restored. */
    ID: () => string | null;
    Assign: (subjectID: string) => void;
}

/** What one review-data entity subclass enforces on an admitted write. */
export interface ReviewRowRules {
    /** Puts the immutable columns back to their loaded values (see {@link ReviewRow.KeepText}). */
    Restore?: () => void;
    /** The state columns of an append-only table; absent for a table whose rows may be updated. */
    AppendOnlyMutable?: readonly string[];
    /** The application whose `IsHistorical` freezes this row (BR-16), read after the immutable columns are restored; absent for a row of none. */
    ApplicationID?: () => string | null;
    /** Whether the row carries an `IsImported` column, whose loaded value freezes it (BR-16). */
    HasImportedFlag?: boolean;
    /** The parent a new row's `SubjectID` comes from; absent for a row with no subject. */
    Parent?: SubjectParent;
    /** A table's own rule, run after the shared ones; returns its refusal or null. */
    Check?: () => Promise<string | null>;
}

/** A row's `IsHistorical` flag. */
interface HistoricalRow {
    IsHistorical: boolean;
}

/**
 * The steps every entity subclass of the review, decision, credential, trust and import tables shares
 * (plan Task 3). Built on B2's {@link ApplicantRow}:
 *
 * 1. a save or delete that no operation's `OperationWrite` scope admitted is refused with
 *    `OPERATION_ONLY_REASON`, for every caller — staff and the system user included — so no generated
 *    mutation is a write path for any table this plan adds, applicant data or not;
 * 2. an admitted save restores the immutable columns, then refuses an append-only row's content
 *    change ({@link AppendOnly.Guard}), then an update of an imported row or of a row of an imported
 *    historical application (BR-16), then runs the table's own rule, and on a new row copies
 *    `SubjectID` from the parent; the application and the parent are read as the system user, because
 *    the operation that admitted the write has already decided the caller's standing (`ReviewAccess`)
 *    and Collaboration's row filter must not refuse a staff member whose seat a reconcile has not
 *    written yet;
 * 3. an admitted delete is refused for an append-only row, an imported row and a row of a historical
 *    application, then the table's own rule runs;
 * 4. only then does the platform write run — validation, permissions and the row filters of the
 *    saving user.
 */
export class ReviewRow {
    /** Saves `entity` through `save` when an operation admitted it and `rules` refuse nothing. */
    public static async Save(entity: BaseEntity, rules: ReviewRowRules, save: () => Promise<boolean>): Promise<boolean> {
        return ApplicantRow.Save(entity, () => ReviewRow.prepareSave(entity, rules), save);
    }

    /** Deletes `entity` through `remove` when an operation admitted it and `rules` refuse nothing. */
    public static async Delete(entity: BaseEntity, rules: ReviewRowRules, remove: () => Promise<boolean>): Promise<boolean> {
        return ApplicantRow.Delete(entity, async () => {
            let refusal: string | null;
            try {
                refusal = await ReviewRow.prepareDelete(entity, rules);
            } catch (err: unknown) {
                const message = err instanceof Error ? err.message : String(err);
                LogError(`${entity.EntityInfo?.Name ?? 'entity'} delete: checking its rules failed: ${message}`);
                refusal = NOT_FOUND_REASON;
            }
            if (refusal != null) {
                LockedWrite.Refuse(entity, 'delete', refusal);
                return false;
            }
            return remove();
        });
    }

    /** Restores an immutable ID or text column of a saved row to its loaded value. */
    public static KeepText(entity: BaseEntity, fieldName: string, current: string | null, assign: (value: string) => void): void {
        const kept = ApplicantRow.Kept(entity, fieldName, current);
        if (kept != null && kept !== current) {
            assign(kept);
        }
    }

    /** Restores an immutable column of a fixed set of values (`allowed`) of a saved row to its loaded value. */
    public static KeepChoice<T extends string>(entity: BaseEntity, fieldName: string, current: T, allowed: readonly T[], assign: (value: T) => void): void {
        const kept = ApplicantRow.Kept(entity, fieldName, current);
        const choice = allowed.find((value) => value === kept);
        if (choice != null && choice !== current) {
            assign(choice);
        }
    }

    /** Restores an immutable number column of a saved row to its loaded value. */
    public static KeepNumber(entity: BaseEntity, fieldName: string, current: number, assign: (value: number) => void): void {
        if (!entity.IsSaved) {
            return;
        }
        const field = entity.GetFieldByName(fieldName);
        const old: unknown = field?.OldValue;
        if (field?.Dirty === true && typeof old === 'number' && old !== current) {
            assign(old);
        }
    }

    /** The value a bit column was loaded with; false for a new row. */
    public static LoadedBoolean(entity: BaseEntity, fieldName: string): boolean {
        if (!entity.IsSaved) {
            return false;
        }
        const old: unknown = entity.GetFieldByName(fieldName)?.OldValue;
        return old === true || old === 1;
    }

    /**
     * Whether the application `applicationID` is an imported historical one; null when it does not exist.
     * Read as the system user on the entity's provider (so inside the operation's transaction): every row
     * guarded here is written only by an operation that has already authorized the caller, so the
     * caller's row filter (Collaboration's Visible Spaces, which hides an application from staff without
     * a seat yet) must not decide whether BR-16 applies.
     */
    public static async IsHistoricalApplication(entity: BaseEntity, applicationID: string | null): Promise<boolean | null> {
        if (applicationID == null || !IsValidUUID(applicationID)) {
            return null;
        }
        const res = await RunView.FromMetadataProvider(LockedWrite.ProviderOf(entity)).RunView<HistoricalRow>(
            {
                EntityName: CredentialingEntity.Application,
                ExtraFilter: `ID = '${applicationID}'`,
                Fields: ['IsHistorical'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            SystemUser.Get(HISTORICAL_CHECK),
        );
        if (!res.Success) {
            LogError(`Reading whether application ${applicationID} is historical failed: ${res.ErrorMessage}`);
            return null;
        }
        const row = res.Results[0];
        return row == null ? null : row.IsHistorical === true;
    }

    private static async prepareSave(entity: BaseEntity, rules: ReviewRowRules): Promise<string | null> {
        rules.Restore?.();
        if (rules.AppendOnlyMutable != null) {
            const refusal = AppendOnly.Guard(entity, rules.AppendOnlyMutable);
            if (refusal != null) {
                return refusal;
            }
        }
        if (entity.IsSaved) {
            const frozen = await ReviewRow.importedRefusal(entity, rules);
            if (frozen != null) {
                return frozen;
            }
        }
        const own = (await rules.Check?.()) ?? null;
        if (own != null) {
            return own;
        }
        if (rules.Parent != null) {
            return ApplicantRow.SubjectFromParent(entity, rules.Parent.EntityName, rules.Parent.ID(), rules.Parent.Assign);
        }
        return null;
    }

    private static async prepareDelete(entity: BaseEntity, rules: ReviewRowRules): Promise<string | null> {
        if (rules.AppendOnlyMutable != null) {
            return AppendOnly.GuardDelete();
        }
        const frozen = await ReviewRow.importedRefusal(entity, rules);
        if (frozen != null) {
            return frozen;
        }
        return (await rules.Check?.()) ?? null;
    }

    /** BR-16: an imported row, or a row of an imported historical application, is never changed. */
    private static async importedRefusal(entity: BaseEntity, rules: ReviewRowRules): Promise<string | null> {
        if (rules.HasImportedFlag === true && ReviewRow.LoadedBoolean(entity, 'IsImported')) {
            return IMPORTED_RECORD_REASON;
        }
        if (rules.ApplicationID != null) {
            const historical = await ReviewRow.IsHistoricalApplication(entity, rules.ApplicationID());
            if (historical == null) {
                return NOT_FOUND_REASON;
            }
            if (historical) {
                return IMPORTED_RECORD_REASON;
            }
        }
        return null;
    }
}
