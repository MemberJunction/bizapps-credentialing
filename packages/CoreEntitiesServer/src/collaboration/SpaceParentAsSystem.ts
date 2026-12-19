import type { BaseEntity } from '@memberjunction/core';
import { SystemUser } from '../guards/SystemUser.js';

/**
 * Runs the Space leg of an Application or Review Team write as the system user.
 *
 * Both are IS-A subtypes of `MJ_BizApps_Collaboration: Spaces`, and Collaboration treats every save of a subtype as a
 * space write: it asks the saving user for an owner seat and 'Configure Spaces' even when only subtype columns change,
 * which no applicant or staff member holds on these spaces. Credentialing admits these writes only inside its own
 * operations (`OperationWrite`), which authorize the caller, so the Space row is written by the system user, the owner
 * of every Credentialing space (spec, "Write boundary").
 *
 * Only the IS-A parent's user changes: MJ's `ContextCurrentUser` setter passes a user upward to the parent and never
 * downward (`baseEntity.ts`, `set ContextCurrentUser`), so the subtype's own validation, permissions and row filters
 * still run as the caller, and its record changes keep the caller's own actor columns.
 */
export class SpaceParentAsSystem {
    /**
     * Sets the Space parent of `entity` to the system user for the length of `work` (the subtype's platform save or
     * delete), and puts the caller's user back afterwards, whether `work` returns or throws. `why` names the step for
     * the error raised when the server holds no system user.
     */
    public static async Run<T>(entity: BaseEntity, why: string, work: () => Promise<T>): Promise<T> {
        const parent = entity.ISAParent;
        if (parent == null) {
            throw new Error(`${entity.EntityInfo?.Name ?? 'This record'} has no Space parent to save as the system user.`);
        }
        const system = SystemUser.Get(why);
        const caller = parent.ContextCurrentUser;
        parent.ContextCurrentUser = system;
        try {
            return await work();
        } finally {
            parent.ContextCurrentUser = caller;
        }
    }
}
