import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { ResolvePersonIDsForUsers, ResolveUserIDsForPeople } from '@mj-biz-apps/common-entities';

/**
 * Resolves between `MJ: Users` and `MJ_BizApps_Common: People` using BizApps Common's shared link
 * helper: `User.LinkedEntityID` / `LinkedEntityRecordID` (pointing to `People` or a subtype) first,
 * then `People.LinkedUserID` as the older fallback.
 *
 * Used by {@link ReviewAccess.IsCommitteeMember}, `SetCommitteeMember`, and `GetPeople` so every
 * committee-standing check and people operation resolves users and people identically.
 */
export class PersonUserLink {
    /** The Common `Person.ID` bound to `userID`, or null when the user has none. */
    public static async PersonIDForUser(userID: string, provider: IMetadataProvider, system: UserInfo): Promise<string | null> {
        const map = await ResolvePersonIDsForUsers([userID], provider, system);
        return map.get(userID.toLowerCase()) ?? null;
    }

    /** Maps lower-cased `Person.ID` to its bound `MJ: Users` ID, checking user links first and `LinkedUserID` second. */
    public static async UserIDsForPeople(personIDs: readonly string[], provider: IMetadataProvider, system: UserInfo): Promise<Map<string, string>> {
        return ResolveUserIDsForPeople(personIDs, provider, system);
    }
}
