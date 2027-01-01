import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, UUIDsEqual } from '@memberjunction/global';
import type { mjBizAppsCollaborationSpaceMemberEntity } from '@mj-biz-apps/collaboration-entities';
import { CollaborationCodes } from './CollaborationCodes.js';

/** Collaboration's seats. */
export const SPACE_MEMBERS_ENTITY = 'MJ_BizApps_Collaboration: Space Members';

/**
 * The system user's owner seat on a Credentialing space.
 *
 * An Application or Review Team space is created by its record's save, through Collaboration's `SpaceEntityServer`,
 * which writes the Space row only; `OwnerID` alone lets nobody act as owner. The system user needs an Active `owner`
 * seat to write anything below it (a child space, seats), as `EnsureSpaceForRecord` seats the creator of an anchored
 * space (`bizapps-collaboration/packages/CoreEntitiesServer/src/ensure-space-for-record.ts`, step 5).
 */
export class SpaceOwnerSeat {
    /**
     * Writes the system user's Active `owner` seat on `spaceID` when it is missing, or puts a removed or changed one
     * back to Active `owner`. Written as the system user on `provider`, so in the caller's transaction.
     */
    public static async Ensure(spaceID: string, system: UserInfo, provider: IMetadataProvider): Promise<void> {
        const ownerRoleID = await CollaborationCodes.RoleTypeID('owner', provider, system);
        const res = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCollaborationSpaceMemberEntity>(
            {
                EntityName: SPACE_MEMBERS_ENTITY,
                ExtraFilter: `SpaceID = '${EscapeSQLString(spaceID)}' AND UserID = '${EscapeSQLString(system.ID)}'`,
                MaxRows: 1,
                BypassCache: true,
                ResultType: 'entity_object',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading the system user's seat on space ${spaceID} failed: ${res.ErrorMessage}`);
        }
        const existing = res.Results[0] ?? null;
        if (existing != null && existing.Status === 'Active' && UUIDsEqual(existing.SpaceRoleTypeID, ownerRoleID)) {
            return;
        }
        const seat = existing ?? (await provider.GetEntityObject<mjBizAppsCollaborationSpaceMemberEntity>(SPACE_MEMBERS_ENTITY, system));
        if (existing == null) {
            seat.NewRecord();
            seat.SpaceID = spaceID;
            seat.UserID = system.ID;
            seat.Band = 'Team';
        }
        seat.SpaceRoleTypeID = ownerRoleID;
        seat.Status = 'Active';
        if (!(await seat.Save())) {
            throw new Error(seat.LatestResult?.CompleteMessage || `The system user could not be seated as owner of space ${spaceID}.`);
        }
    }
}
