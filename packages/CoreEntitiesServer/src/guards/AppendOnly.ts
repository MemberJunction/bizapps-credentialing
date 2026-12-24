import type { BaseEntity } from '@memberjunction/core';

/** What a writer is told when an update would change an append-only row's content. */
export const APPEND_ONLY_UPDATE_REASON = 'This record is kept as it was written and cannot be changed.';

/** What a writer is told when it deletes an append-only row. */
export const APPEND_ONLY_DELETE_REASON = 'This record is kept as it was written and cannot be deleted.';

/** What a writer is told when it changes an imported row, or a row of an imported historical application (BR-16). */
export const IMPORTED_RECORD_REASON = 'Imported history cannot be changed.';

/**
 * The append-only rule of the review record (FRD BR-7, plan Global Constraints "Append-only"):
 * observations, messages, reactions' history, release decisions, clock pauses, stage and status
 * changes, mode changes, evaluation matches and objections' notes are never deleted and never updated
 * in their content. The only update a row admits is a change to the state columns its table names
 * (`mutableFields`); a new row is never refused here.
 *
 * Each append-only entity subclass calls {@link Guard} before an admitted save and
 * {@link GuardDelete} before an admitted delete, inside `OperationWrite` — so the rule holds for
 * every operation, the system user included. Columns the subclass restores from the loaded row
 * (`ApplicantRow.Kept`) are restored first and so are no longer dirty when the guard looks.
 */
export class AppendOnly {
    /**
     * Why `entity` may not be saved, or null when it may: a saved row whose changed fields include
     * any field outside `mutableFields` is refused with {@link APPEND_ONLY_UPDATE_REASON}.
     */
    public static Guard(entity: BaseEntity, mutableFields: readonly string[]): string | null {
        if (!entity.IsSaved) {
            return null;
        }
        const allowed = new Set(mutableFields);
        const changed = entity.Fields.filter((f) => f.Dirty && !f.Name.startsWith('__mj_')).map((f) => f.Name);
        return changed.some((name) => !allowed.has(name)) ? APPEND_ONLY_UPDATE_REASON : null;
    }

    /** Why an append-only row may not be deleted: always {@link APPEND_ONLY_DELETE_REASON}. */
    public static GuardDelete(): string {
        return APPEND_ONLY_DELETE_REASON;
    }
}
