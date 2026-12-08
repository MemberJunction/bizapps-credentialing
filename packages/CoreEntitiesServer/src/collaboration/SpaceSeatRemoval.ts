import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, UUIDsEqual } from '@memberjunction/global';
import type { mjBizAppsCollaborationSpaceMemberEntity } from '@mj-biz-apps/collaboration-entities';
import { SPACE_MEMBERS_ENTITY } from './SpaceOwnerSeat.js';

/**
 * Removes every seat of a Credentialing space, so the space can go with its record.
 *
 * An Application or Review Team space holds seats from its creating save on (the system user's owner seat and the
 * first reader seats), and Collaboration's `SpaceMember.SpaceID` foreign key keeps a seated space from being deleted.
 * The record's delete therefore removes the seats first, as the system user (the only user the driver lets change a
 * Credentialing seat) and on the record's provider, so in the operation's transaction: a refused delete leaves them.
 */
export class SpaceSeatRemoval {
    /**
     * Deletes every seat on `spaceID` as `system` on `provider`, the system user's own seat last (it is the seat that
     * lets the system user act on the space). Throws with the refusal when a seat cannot be read or deleted.
     */
    public static async RemoveAll(spaceID: string, system: UserInfo, provider: IMetadataProvider): Promise<void> {
        const res = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCollaborationSpaceMemberEntity>(
            {
                EntityName: SPACE_MEMBERS_ENTITY,
                ExtraFilter: `SpaceID = '${EscapeSQLString(spaceID)}'`,
                BypassCache: true,
                ResultType: 'entity_object',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading the seats of space ${spaceID} failed: ${res.ErrorMessage}`);
        }
        const ordered = [...res.Results.filter((s) => !UUIDsEqual(s.UserID, system.ID)), ...res.Results.filter((s) => UUIDsEqual(s.UserID, system.ID))];
        for (const seat of ordered) {
            if (!(await seat.Delete())) {
                throw new Error(seat.LatestResult?.CompleteMessage || `The seat ${seat.ID} on space ${spaceID} could not be removed.`);
            }
        }
    }
}
