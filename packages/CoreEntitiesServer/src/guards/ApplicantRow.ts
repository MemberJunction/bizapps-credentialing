import { LogError, RunView, type BaseEntity } from '@memberjunction/core';
import { IsValidUUID } from '@memberjunction/global';
import { NOT_FOUND_REASON, OPERATION_ONLY_REASON } from '@mj-biz-apps/credentialing-core';
import { LockedWrite } from './LockedWrite.js';
import { OperationWrite } from './OperationWrite.js';
import { SystemUser } from './SystemUser.js';

/** Why the system user reads a new row's parent (see `SubjectOfParent`). */
const PARENT_SUBJECT_READ = 'Reading the subject of a new row\'s parent';

/** What a caller is told when the server could not finish preparing an applicant-data write. */
export const APPLICANT_ROW_NOT_SAVED_REASON = 'The record could not be saved. Try again in a moment.';

/** A row whose `SubjectID` is the only column read from it. */
interface SubjectRow {
    SubjectID: string;
}

/**
 * The steps the nine applicant-data entity subclasses share:
 *
 * 1. a save or delete that no operation's {@link OperationWrite} scope admitted is refused with
 *    {@link OPERATION_ONLY_REASON}, for every caller — staff and the system user included;
 * 2. an admitted save first sets the server-owned columns (`prepare`): the immutable columns are put
 *    back to the values the row was loaded with, and on a new row `SubjectID` is copied from its
 *    parent, read as the system user (a parent that does not exist refuses the save as not found);
 * 3. only then does the platform save run — validation, permissions and the row filters of the
 *    saving user, on the values that are actually written.
 *
 * Immutable columns are restored from the loaded snapshot. An immutable column can never change in
 * the database, so the value it was loaded with is its stored value; and because these rows are
 * saved only by server code inside an operation, the snapshot always comes from a server-side load,
 * never from a client.
 */
export class ApplicantRow {
    /**
     * Saves `entity` through `save` (the generated class's `Save`) when an operation admitted it and
     * `prepare` returned no refusal. Returns false with the refusal as the entity's latest result otherwise.
     */
    public static async Save(entity: BaseEntity, prepare: () => Promise<string | null>, save: () => Promise<boolean>): Promise<boolean> {
        const kind = entity.IsSaved ? 'update' : 'create';
        if (!OperationWrite.IsAllowed(entity)) {
            LockedWrite.Refuse(entity, kind, OPERATION_ONLY_REASON);
            return false;
        }
        let refusal: string | null;
        try {
            refusal = await prepare();
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : String(err);
            LogError(`${entity.EntityInfo?.Name ?? 'entity'} ${kind}: setting its server-owned columns failed: ${message}`);
            refusal = APPLICANT_ROW_NOT_SAVED_REASON;
        }
        if (refusal != null) {
            LockedWrite.Refuse(entity, kind, refusal);
            return false;
        }
        return save();
    }

    /** Deletes `entity` through `remove` (the generated class's `Delete`) when an operation admitted it. */
    public static async Delete(entity: BaseEntity, remove: () => Promise<boolean>): Promise<boolean> {
        if (!OperationWrite.IsAllowed(entity)) {
            LockedWrite.Refuse(entity, 'delete', OPERATION_ONLY_REASON);
            return false;
        }
        return remove();
    }

    /**
     * The value `fieldName` was loaded with, for an immutable ID or text column of a saved row that has
     * been changed since; `current` for a new row (nothing is stored yet) and for an unchanged one.
     */
    public static Kept(entity: BaseEntity, fieldName: string, current: string | null): string | null {
        if (!entity.IsSaved || entity.GetFieldByName(fieldName)?.Dirty !== true) {
            return current;
        }
        return LockedWrite.LoadedString(entity, fieldName);
    }

    /**
     * The `SubjectID` of the parent row `parentID` of `parentEntityName`, read on the entity's provider
     * (so inside the operation's transaction); null when it does not exist.
     *
     * Read as the system user: these rows are written only inside an operation (step 1), and the
     * operation has already authorized the caller on the application or subject the parent belongs to
     * (`SubjectAccess` / `ReviewAccess`). The caller's own row filter must not refuse the write a second
     * time — under Collaboration's Visible Spaces filter a staff member added to the organization reads
     * no application until a reconcile seats them, though the operation admitted them. The value read
     * is only the parent's subject, which the new row must carry anyway; nothing is returned to the caller.
     */
    public static async SubjectOfParent(entity: BaseEntity, parentEntityName: string, parentID: string | null): Promise<string | null> {
        if (parentID == null || !IsValidUUID(parentID)) {
            return null;
        }
        const res = await RunView.FromMetadataProvider(LockedWrite.ProviderOf(entity)).RunView<SubjectRow>(
            { EntityName: parentEntityName, ExtraFilter: `ID = '${parentID}'`, Fields: ['SubjectID'], ResultType: 'simple', MaxRows: 1 },
            SystemUser.Get(PARENT_SUBJECT_READ),
        );
        if (!res.Success) {
            LogError(`Reading the subject of ${parentEntityName} ${parentID} failed: ${res.ErrorMessage}`);
            return null;
        }
        return res.Results[0]?.SubjectID ?? null;
    }

    /**
     * Sets a new row's `SubjectID` from its parent through `assign`, or returns the not-found sentence
     * when the parent does not exist ({@link SubjectOfParent}). A saved row keeps
     * its subject (`SubjectID` is immutable, restored by the caller).
     */
    public static async SubjectFromParent(
        entity: BaseEntity,
        parentEntityName: string,
        parentID: string | null,
        assign: (subjectID: string) => void,
    ): Promise<string | null> {
        if (entity.IsSaved) {
            return null;
        }
        const known = OperationWrite.KnownParentSubject(entity, parentEntityName, parentID);
        if (known != null) {
            assign(known);
            return null;
        }
        const subjectID = await ApplicantRow.SubjectOfParent(entity, parentEntityName, parentID);
        if (subjectID == null) {
            return NOT_FOUND_REASON;
        }
        assign(subjectID);
        return null;
    }
}
