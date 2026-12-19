import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass, UUIDMap, UUIDSet, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingOperation,
    type GetTeamSpacesInput,
    GetTeamSpacesOperation,
    type GetTeamSpacesOutput,
    SpaceRules,
    type TeamSpaceKind,
    type TeamSpaceSummary,
} from '@mj-biz-apps/credentialing-core';
import { CollaborationCodes } from '../collaboration/CollaborationCodes.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';

const SPACES_ENTITY = 'MJ_BizApps_Collaboration: Spaces';
const SPACE_MEMBERS_ENTITY = 'MJ_BizApps_Collaboration: Space Members';

interface RawSpaceRow {
    ID: string;
    Name: string;
    SpaceTypeID: string;
    ParentID: string | null;
}

interface RawMemberSpaceRow {
    SpaceID: string;
}

/** A SQL list of quoted, escaped IDs. */
function sqlIDList(ids: readonly string[]): string {
    return ids.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
}

/**
 * Lists the Collaboration team spaces for one application where the signed-in caller holds an
 * Active seat. Applicants always receive an empty list, and callers without standing are refused
 * with `Record not found.`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetTeamSpaces)
export class GetTeamSpacesServerOperation extends GetTeamSpacesOperation {
    protected override async Authorize(_input: GetTeamSpacesInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: GetTeamSpacesInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetTeamSpacesOutput> {
        const access = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(access, 'Staff', 'Reviewer', 'Applicant');

        if (access.Standings.some((s) => s.Audience === 'Applicant')) {
            return { Spaces: [] };
        }

        const system = SystemUser.Get('Listing team spaces for an application');
        const spaces = await GetTeamSpacesServerOperation.ListSeatedSpaces(access.Application.ID, user.ID, provider, system);
        return { Spaces: spaces };
    }

    /**
     * The Credentialing spaces of application `applicationID` where `userID` holds an Active seat, read by ID as
     * `system`: the application space (its ID is the application's, IS-A), the review panel (its child of type
     * `review-panel`) and each team space (the panel's children). Ordered by kind, then name.
     */
    public static async ListSeatedSpaces(applicationID: string, userID: string, provider: IMetadataProvider, system: UserInfo): Promise<TeamSpaceSummary[]> {
        const rv = RunView.FromMetadataProvider(provider);
        const kindByTypeID = await GetTeamSpacesServerOperation.kindsByTypeID(provider, system);
        if (kindByTypeID.Size === 0) {
            return [];
        }
        const candidates = (await GetTeamSpacesServerOperation.applicationTree(applicationID, rv, system, kindByTypeID)).filter((s) =>
            kindByTypeID.Has(s.SpaceTypeID),
        );
        if (candidates.length === 0) {
            return [];
        }
        const seated = await GetTeamSpacesServerOperation.seatedSpaceIDs(candidates, userID, rv, system);
        const spaces: TeamSpaceSummary[] = [];
        for (const space of candidates) {
            const kind = kindByTypeID.Get(space.SpaceTypeID);
            if (kind != null && seated.Has(space.ID)) {
                spaces.push({ SpaceID: space.ID, Kind: kind, Name: space.Name });
            }
        }
        spaces.sort(
            (a, b) =>
                SpaceRules.TeamSpaceKindOrder(a.Kind) - SpaceRules.TeamSpaceKindOrder(b.Kind) ||
                a.Name.localeCompare(b.Name),
        );

        return spaces;
    }

    /** The Credentialing space types by ID, as their kinds. */
    private static async kindsByTypeID(provider: IMetadataProvider, system: UserInfo): Promise<UUIDMap<TeamSpaceKind>> {
        const types = await CollaborationCodes.SpaceTypes(provider, system);
        const kinds = new UUIDMap<TeamSpaceKind>();
        for (const [code, id] of types.IDByCode) {
            const kind = SpaceRules.TeamSpaceKindForCode(code);
            if (kind != null) {
                kinds.Set(id, kind);
            }
        }
        return kinds;
    }

    /** The application space, its children (the panel) and the panel's children (the team spaces). */
    private static async applicationTree(
        applicationID: string,
        rv: RunView,
        system: UserInfo,
        kindByTypeID: UUIDMap<TeamSpaceKind>,
    ): Promise<RawSpaceRow[]> {
        const appID = EscapeSQLString(applicationID);
        const top = await GetTeamSpacesServerOperation.readSpaces(rv, system, `ID = '${appID}' OR ParentID = '${appID}'`);
        const panelIDs = top
            .filter((s) => s.ParentID != null && UUIDsEqual(s.ParentID, applicationID) && kindByTypeID.Get(s.SpaceTypeID) === 'Review panel')
            .map((s) => s.ID);
        if (panelIDs.length === 0) {
            return top;
        }
        const teams = await GetTeamSpacesServerOperation.readSpaces(rv, system, `ParentID IN (${sqlIDList(panelIDs)})`);
        return [...top, ...teams];
    }

    private static async readSpaces(rv: RunView, system: UserInfo, filter: string): Promise<RawSpaceRow[]> {
        const res = await rv.RunView<RawSpaceRow>(
            {
                EntityName: SPACES_ENTITY,
                ExtraFilter: filter,
                Fields: ['ID', 'Name', 'SpaceTypeID', 'ParentID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(res.ErrorMessage || 'Failed to load Collaboration spaces.');
        }
        return res.Results ?? [];
    }

    /** The IDs of the spaces among `spaces` where `userID` holds an Active seat. */
    private static async seatedSpaceIDs(spaces: readonly RawSpaceRow[], userID: string, rv: RunView, system: UserInfo): Promise<UUIDSet> {
        const res = await rv.RunView<RawMemberSpaceRow>(
            {
                EntityName: SPACE_MEMBERS_ENTITY,
                ExtraFilter:
                    `SpaceID IN (${sqlIDList(spaces.map((s) => s.ID))}) ` +
                    `AND UserID = '${EscapeSQLString(userID)}' ` +
                    `AND Status = 'Active'`,
                Fields: ['SpaceID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(res.ErrorMessage || 'Failed to load Collaboration space memberships.');
        }
        return new UUIDSet((res.Results ?? []).map((m) => m.SpaceID));
    }
}
