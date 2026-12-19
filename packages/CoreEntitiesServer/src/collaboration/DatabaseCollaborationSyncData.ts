import { CompositeKey, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import type {
    mjBizAppsCollaborationSpaceEntity,
    mjBizAppsCollaborationSpaceMemberEntity,
} from '@mj-biz-apps/collaboration-entities';
import {
    CREDENTIALING_SPACE_TYPES,
    CREDENTIALING_SYNC_SOURCE,
    CredentialingEntity,
    SpaceRules,
    type ApplicationSpaceKey,
    type ApplicationStatus,
    type CurrentSeat,
    type RosterReviewerStatus,
    type RosterSeatRole,
    type TeamKind,
    type TeamStatus,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingReviewTeamEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { ReviewPanelSpace } from './ReviewPanelSpace.js';
import { CollaborationCodes } from './CollaborationCodes.js';
import { SpaceOwnerSeat } from './SpaceOwnerSeat.js';
import type {
    CollaborationSeatStatus,
    CollaborationSpaceHandle,
    CollaborationSyncData,
    CollaborationSyncUnit,
    ReconcileApplicationState,
} from './CollaborationSyncData.js';

const SPACES_ENTITY = 'MJ_BizApps_Collaboration: Spaces';
const SPACE_ANCHORS_ENTITY = 'MJ_BizApps_Collaboration: Space Anchors';
const SPACE_MEMBERS_ENTITY = 'MJ_BizApps_Collaboration: Space Members';
const ENTITIES_ENTITY = 'MJ: Entities';

interface RawApplicationRow {
    ID: string;
    Status: ApplicationStatus;
    IsHistorical: boolean | number;
    SubmittedAt: Date | string | null;
    SubjectID: string;
    ProgramVersionID: string;
}

interface RawSubjectRow {
    ID: string;
    DisplayName: string;
    AccreditingOrganizationID: string;
}

interface RawVersionRow {
    ID: string;
    ProgramID: string;
}

interface RawProgramRow {
    ID: string;
    Name: string;
}

interface RawMembershipRow {
    UserID: string;
}

interface RawContactRow {
    UserID: string | null;
}

interface RawAssignmentRow {
    ReviewerUserID: string;
    Status: RosterReviewerStatus;
    ReviewTeamID: string | null;
}

interface RawReviewTeamRow {
    ID: string;
    Kind: TeamKind;
    Name: string;
    Status: TeamStatus;
}

interface RawAnchorRow {
    SpaceID: string;
    SpaceTypeID: string;
    EntityID: string;
    RecordID: string;
}

interface RawSpaceRow {
    ID: string;
    ClosedAt: Date | string | null;
    SpaceTypeID: string;
}

interface RawMemberRow {
    ID: string;
    SpaceID: string;
    UserID: string;
    SpaceRoleTypeID: string;
    Status: CollaborationSeatStatus;
    SyncSource: string | null;
}

/** The record whose own space an application or team space is. */
type SpaceOwningRecord = mjBizAppsCredentialingApplicationEntity | mjBizAppsCredentialingReviewTeamEntity;

/** The band a seat role sits in: Collaboration derives it the same way (a role that cannot see Team sits in Shared). */
function bandOf(roleCode: RosterSeatRole): 'Team' | 'Shared' {
    return roleCode === 'client-member' ? 'Shared' : 'Team';
}

interface RawIDRow {
    ID: string;
}

function memberKey(spaceID: string, userID: string): string {
    return `${spaceID.trim().toLowerCase()}::${userID.trim().toLowerCase()}`;
}

async function resolveEntityID(provider: IMetadataProvider, system: UserInfo, entityName: string): Promise<string> {
    if (typeof provider.EntityByName === 'function') {
        const info = provider.EntityByName(entityName);
        if (info?.ID) {
            return info.ID;
        }
    }
    const res = await RunView.FromMetadataProvider(provider).RunView<RawIDRow>(
        {
            EntityName: ENTITIES_ENTITY,
            ExtraFilter: `Name = '${EscapeSQLString(entityName)}'`,
            Fields: ['ID'],
            MaxRows: 1,
            ResultType: 'simple',
        },
        system,
    );
    if (!res.Success || !res.Results?.[0]?.ID) {
        throw new Error(`Could not resolve entity ID for "${entityName}".`);
    }
    return res.Results[0].ID;
}

async function runViewsOrThrow<T>(
    provider: IMetadataProvider,
    params: RunViewParams[],
    system: UserInfo,
    label: string,
): Promise<T[][]> {
    if (params.length === 0) {
        return [];
    }
    const results = await RunView.FromMetadataProvider(provider).RunViews<T>(params, system);
    const failed = results.find((r) => !r.Success);
    if (failed != null) {
        throw new Error(`${label} failed: ${failed.ErrorMessage ?? 'unknown error'}`);
    }
    return results.map((r) => (r.Results ?? []) as T[]);
}

class DatabaseCollaborationSyncUnit implements CollaborationSyncUnit {
    private readonly memberRowByKey = new Map<string, RawMemberRow>();
    /** The application's review teams by lower-cased ID: each one's space is its own row (ID = the team's). */
    private readonly teamIDs = new Set<string>();

    /**
     * `scope` is the operation write the unit runs in (`InApplicationUnit`); null for an unlocked read
     * (`ReadInitialState`), which writes nothing.
     */
    public constructor(
        private readonly applicationID: string,
        private readonly provider: IMetadataProvider,
        private readonly system: UserInfo,
        private readonly scope: OperationWriteScope | null,
    ) {}

    public async Read(): Promise<ReconcileApplicationState | null> {
        if (!IsValidUUID(this.applicationID)) {
            return null;
        }
        const appRows = await runViewsOrThrow<RawApplicationRow>(
            this.provider,
            [
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `ID = '${EscapeSQLString(this.applicationID)}'`,
                    Fields: ['ID', 'Status', 'IsHistorical', 'SubmittedAt', 'SubjectID', 'ProgramVersionID'],
                    MaxRows: 1,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            this.system,
            'Loading application for collaboration sync',
        );
        const app = appRows[0]?.[0];
        if (app == null) {
            return null;
        }

        const appEntityID = await resolveEntityID(this.provider, this.system, CredentialingEntity.Application);
        const canonical = `ID|${app.ID}`;

        const [conflictedUserIDs, spaceTypes, roleTypes, batch1] = await Promise.all([
            ReviewAccess.ConflictedUserIDs(app.SubjectID, this.provider),
            CollaborationCodes.SpaceTypes(this.provider, this.system),
            CollaborationCodes.RoleTypes(this.provider, this.system),
            runViewsOrThrow<unknown>(
                this.provider,
                [
                    {
                        EntityName: CredentialingEntity.Subject,
                        ExtraFilter: `ID = '${EscapeSQLString(app.SubjectID)}'`,
                        Fields: ['ID', 'DisplayName', 'AccreditingOrganizationID'],
                        MaxRows: 1,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ProgramVersion,
                        ExtraFilter: `ID = '${EscapeSQLString(app.ProgramVersionID)}'`,
                        Fields: ['ID', 'ProgramID'],
                        MaxRows: 1,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ReviewAssignment,
                        ExtraFilter: `ApplicationID = '${EscapeSQLString(app.ID)}'`,
                        Fields: ['ReviewerUserID', 'Status', 'ReviewTeamID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ReviewTeam,
                        ExtraFilter: `ApplicationID = '${EscapeSQLString(app.ID)}'`,
                        Fields: ['ID', 'Kind', 'Name', 'Status'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                ],
                this.system,
                'Loading application roster and collaboration metadata',
            ),
        ]);

        const subject = (batch1[0] as RawSubjectRow[])[0];
        const version = (batch1[1] as RawVersionRow[])[0];
        if (subject == null || version == null) {
            return null;
        }
        const assignments = batch1[2] as RawAssignmentRow[];
        const teams = batch1[3] as RawReviewTeamRow[];

        this.teamIDs.clear();
        for (const team of teams) {
            this.teamIDs.add(team.ID.toLowerCase());
        }
        const typeIDOf = (code: string): string | null => spaceTypes.IDByCode.get(code) ?? null;
        const panelTypeID = typeIDOf(CREDENTIALING_SPACE_TYPES.ReviewPanel);

        const batch2Params: RunViewParams[] = [
            {
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `ID = '${EscapeSQLString(version.ProgramID)}'`,
                Fields: ['ID', 'Name'],
                MaxRows: 1,
                BypassCache: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.OrganizationMembership,
                ExtraFilter: `AccreditingOrganizationID = '${EscapeSQLString(subject.AccreditingOrganizationID)}'`,
                Fields: ['UserID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.SubjectContact,
                ExtraFilter: `SubjectID = '${EscapeSQLString(subject.ID)}' AND UserID IS NOT NULL`,
                Fields: ['UserID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
        ];
        // The review panel is the one Credentialing space that is no record's own: it stays anchored to the application.
        let panelAnchorIdx = -1;
        if (panelTypeID != null) {
            panelAnchorIdx = batch2Params.length;
            batch2Params.push({
                EntityName: SPACE_ANCHORS_ENTITY,
                ExtraFilter:
                    `EntityID = '${EscapeSQLString(appEntityID)}' ` +
                    `AND RecordID IN ('${EscapeSQLString(canonical)}', '${EscapeSQLString(app.ID)}') ` +
                    `AND SpaceTypeID = '${EscapeSQLString(panelTypeID)}' ` +
                    `AND IsPrimary = 1`,
                Fields: ['SpaceID', 'SpaceTypeID', 'EntityID', 'RecordID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            });
        }

        const batch2 = await runViewsOrThrow<unknown>(
            this.provider,
            batch2Params,
            this.system,
            'Loading program, staff, contacts and the review panel anchor',
        );

        const program = (batch2[0] as RawProgramRow[])[0];
        const memberships = batch2[1] as RawMembershipRow[];
        const contacts = batch2[2] as RawContactRow[];
        const panelAnchors = panelAnchorIdx >= 0 ? ((batch2[panelAnchorIdx] as RawAnchorRow[] | undefined) ?? []) : [];

        // Every space of the application, by ID: its own, the panel's, and each team's own.
        const keyBySpaceID = new Map<string, ApplicationSpaceKey>();
        const expectedTypeBySpaceID = new Map<string, string>();
        keyBySpaceID.set(app.ID.toLowerCase(), 'application');
        expectedTypeBySpaceID.set(app.ID.toLowerCase(), CREDENTIALING_SPACE_TYPES.Application);
        for (const anchor of panelAnchors) {
            keyBySpaceID.set(anchor.SpaceID.toLowerCase(), 'review-panel');
        }
        for (const team of teams) {
            keyBySpaceID.set(team.ID.toLowerCase(), `team:${team.ID}`);
            expectedTypeBySpaceID.set(team.ID.toLowerCase(), SpaceRules.TypeCodeForTeamKind(team.Kind));
        }
        const spaceList = [...keyBySpaceID.keys()].map((id) => `'${EscapeSQLString(id)}'`).join(', ');
        const batch3 = await runViewsOrThrow<unknown>(
            this.provider,
            [
                {
                    EntityName: SPACES_ENTITY,
                    ExtraFilter: `ID IN (${spaceList})`,
                    Fields: ['ID', 'ClosedAt', 'SpaceTypeID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: SPACE_MEMBERS_ENTITY,
                    ExtraFilter: `SpaceID IN (${spaceList})`,
                    Fields: ['ID', 'SpaceID', 'UserID', 'SpaceRoleTypeID', 'Status', 'SyncSource'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            this.system,
            'Loading the application spaces and their members',
        );
        const spaceRows = batch3[0] as RawSpaceRow[];
        const memberRows = batch3[1] as RawMemberRow[];

        const spacesByKey: ReconcileApplicationState['Spaces'] = { application: null, 'review-panel': null };
        const teamSpaces: Record<string, CollaborationSpaceHandle | null> = {};
        const handleBySpaceID = new Map<string, CollaborationSpaceHandle>();
        for (const row of spaceRows) {
            const id = row.ID.toLowerCase();
            const spaceKey = keyBySpaceID.get(id);
            if (spaceKey == null) {
                continue;
            }
            const expectedCode = expectedTypeBySpaceID.get(id);
            if (expectedCode != null) {
                const expectedTypeID = typeIDOf(expectedCode);
                if (expectedTypeID == null || !UUIDsEqual(row.SpaceTypeID, expectedTypeID)) {
                    throw new Error(`The space ${row.ID} (${spaceKey}) is not of type ${expectedCode}, the type its record needs.`);
                }
            }
            const handle = this.handleOf(row, spaceKey);
            handleBySpaceID.set(id, handle);
            if (spaceKey === 'application') {
                spacesByKey.application = handle;
            } else if (spaceKey === 'review-panel') {
                spacesByKey['review-panel'] = handle;
            } else {
                teamSpaces[spaceKey] = handle;
            }
        }

        const currentSeats: CurrentSeat[] = [];
        this.memberRowByKey.clear();
        const ownerRoleID = roleTypes.IDByCode.get('owner') ?? null;
        for (const member of memberRows) {
            this.memberRowByKey.set(memberKey(member.SpaceID, member.UserID), member);
            const handle = handleBySpaceID.get(member.SpaceID.toLowerCase());
            if (handle == null) {
                continue;
            }
            if (UUIDsEqual(member.UserID, this.system.ID)) {
                if (ownerRoleID != null && UUIDsEqual(member.SpaceRoleTypeID, ownerRoleID)) {
                    handle.OwnerSeatStatus = member.Status;
                }
                continue;
            }
            currentSeats.push({
                SpaceKey: handle.SpaceKey,
                UserID: member.UserID,
                RoleCode: roleTypes.CodeByID.Get(member.SpaceRoleTypeID) ?? member.SpaceRoleTypeID,
                Status: member.Status,
                SyncSource: member.SyncSource ?? null,
            });
        }

        return {
            ApplicationID: app.ID,
            ApplicationStatus: app.Status,
            IsHistorical: Boolean(app.IsHistorical),
            SubmittedAt: ParseDateOrNull(app.SubmittedAt),
            SubjectID: subject.ID,
            SubjectDisplayName: subject.DisplayName,
            ProgramName: program?.Name ?? 'Application',
            AccreditingOrganizationID: subject.AccreditingOrganizationID,
            StaffUserIDs: memberships.map((m) => m.UserID),
            ContactUserIDs: contacts.map((c) => c.UserID).filter((id): id is string => id != null && id.trim().length > 0),
            Reviewers: assignments.map((a) => ({
                UserID: a.ReviewerUserID,
                Status: a.Status,
                ReviewTeamID: a.ReviewTeamID ?? null,
            })),
            Teams: teams.map((t) => ({
                ID: t.ID,
                Kind: t.Kind,
                Name: t.Name,
                Status: t.Status,
            })),
            ConflictedUserIDs: conflictedUserIDs,
            Spaces: spacesByKey,
            TeamSpaces: teamSpaces,
            CurrentSeats: currentSeats,
        };
    }

    private handleOf(row: RawSpaceRow, spaceKey: ApplicationSpaceKey): CollaborationSpaceHandle {
        return {
            SpaceID: row.ID,
            SpaceKey: spaceKey,
            ClosedAt: ParseDateOrNull(row.ClosedAt),
            // Filled from the system user's seat by Read; the reconciler's owner check writes it when missing.
            OwnerSeatStatus: null,
        };
    }

    /**
     * The application's review panel, through {@link ReviewPanelSpace.Ensure} — the path a review team's first save
     * also takes — so the two create one panel under the application lock this unit already holds.
     */
    public async EnsureReviewPanel(): Promise<CollaborationSpaceHandle> {
        const panelID = await ReviewPanelSpace.Ensure(this.applicationID, this.system, this.provider);
        const rows = await runViewsOrThrow<RawSpaceRow>(
            this.provider,
            [
                {
                    EntityName: SPACES_ENTITY,
                    ExtraFilter: `ID = '${EscapeSQLString(panelID)}'`,
                    Fields: ['ID', 'ClosedAt', 'SpaceTypeID'],
                    MaxRows: 1,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            this.system,
            'Loading the review panel space',
        );
        return {
            SpaceID: panelID,
            SpaceKey: 'review-panel',
            ClosedAt: ParseDateOrNull(rows[0]?.[0]?.ClosedAt ?? null),
            OwnerSeatStatus: null,
        };
    }

    public async EnsureSystemOwnerSeat(spaceID: string): Promise<void> {
        await SpaceOwnerSeat.Ensure(spaceID, this.system, this.provider);
    }

    public async AddSeat(spaceID: string, userID: string, roleCode: RosterSeatRole): Promise<void> {
        await this.upsertSeat(spaceID, userID, roleCode);
    }

    public async RemoveSeat(spaceID: string, userID: string): Promise<void> {
        const cached = this.memberRowByKey.get(memberKey(spaceID, userID));
        const member = await this.loadExistingMember(spaceID, userID, cached?.ID ?? null);
        if (member == null || member.Status === 'Removed') {
            return;
        }
        member.Status = 'Removed';
        if (!(await member.Save())) {
            throw new Error(member.LatestResult?.CompleteMessage || `Failed to remove seat for user ${userID} in space ${spaceID}.`);
        }
        this.remember(member);
    }

    /**
     * Closes a space. An application's or a team's space is closed through its record: MJ hands a Space save to its
     * subtype record, whose row guard admits only operation writes, so the record is loaded as the system user and
     * saved through this unit's operation write with `ClosedAt` alone set (its Space leg runs as the system user,
     * `SpaceParentAsSystem`). The review panel, no record's own, is closed by saving its Space row.
     */
    public async CloseSpace(spaceID: string, closedAt: Date): Promise<void> {
        if (UUIDsEqual(spaceID, this.applicationID)) {
            await this.closeThroughRecord(CredentialingEntity.Application, spaceID, closedAt);
            return;
        }
        if (this.teamIDs.has(spaceID.toLowerCase())) {
            await this.closeThroughRecord(CredentialingEntity.ReviewTeam, spaceID, closedAt);
            return;
        }
        const space = await this.provider.GetEntityObject<mjBizAppsCollaborationSpaceEntity>(SPACES_ENTITY, this.system);
        if (!(await space.InnerLoad(CompositeKey.FromID(spaceID)))) {
            return;
        }
        if (space.ClosedAt != null) {
            return;
        }
        space.ClosedAt = closedAt;
        if (!(await space.Save())) {
            throw new Error(space.LatestResult?.CompleteMessage || `Failed to close Collaboration space ${spaceID}.`);
        }
    }

    private async closeThroughRecord(entityName: string, recordID: string, closedAt: Date): Promise<void> {
        if (this.scope == null) {
            throw new Error(`Closing the space of ${recordID} needs the reconcile's operation write.`);
        }
        const record = await this.provider.GetEntityObject<SpaceOwningRecord>(entityName, this.system);
        if (!(await record.InnerLoad(CompositeKey.FromID(recordID)))) {
            return;
        }
        if (record.ClosedAt != null) {
            return;
        }
        record.ClosedAt = closedAt;
        await this.scope.Save(record);
    }

    private async upsertSeat(
        spaceID: string,
        userID: string,
        roleCode: RosterSeatRole,
    ): Promise<void> {
        const syncSource = CREDENTIALING_SYNC_SOURCE;
        const roleID = await CollaborationCodes.RoleTypeID(roleCode, this.provider, this.system);
        const band = bandOf(roleCode);
        const cached = this.memberRowByKey.get(memberKey(spaceID, userID));
        const existing = await this.loadExistingMember(spaceID, userID, cached?.ID ?? null);
        if (existing != null) {
            const unchanged =
                existing.Status === 'Active' &&
                UUIDsEqual(existing.SpaceRoleTypeID, roleID) &&
                (existing.SyncSource ?? null) === syncSource;
            if (unchanged) {
                return;
            }
            existing.SpaceRoleTypeID = roleID;
            existing.Band = band;
            existing.Status = 'Active';
            existing.SyncSource = syncSource;
            if (!(await existing.Save())) {
                throw new Error(existing.LatestResult?.CompleteMessage || `Failed to update seat for user ${userID} in space ${spaceID}.`);
            }
            this.remember(existing);
            return;
        }

        const member = await this.provider.GetEntityObject<mjBizAppsCollaborationSpaceMemberEntity>(
            SPACE_MEMBERS_ENTITY,
            this.system,
        );
        member.NewRecord();
        member.SpaceID = spaceID;
        member.UserID = userID;
        member.SpaceRoleTypeID = roleID;
        member.Band = band;
        member.Status = 'Active';
        member.SyncSource = syncSource;
        if (!(await member.Save())) {
            throw new Error(member.LatestResult?.CompleteMessage || `Failed to create seat for user ${userID} in space ${spaceID}.`);
        }
        this.remember(member);
    }

    private remember(member: mjBizAppsCollaborationSpaceMemberEntity): void {
        this.memberRowByKey.set(memberKey(member.SpaceID, member.UserID), {
            ID: member.ID,
            SpaceID: member.SpaceID,
            UserID: member.UserID,
            SpaceRoleTypeID: member.SpaceRoleTypeID,
            Status: member.Status,
            SyncSource: member.SyncSource ?? null,
        });
    }

    private async loadExistingMember(
        spaceID: string,
        userID: string,
        knownID: string | null,
    ): Promise<mjBizAppsCollaborationSpaceMemberEntity | null> {
        const entity = await this.provider.GetEntityObject<mjBizAppsCollaborationSpaceMemberEntity>(
            SPACE_MEMBERS_ENTITY,
            this.system,
        );
        if (knownID != null) {
            if (await entity.InnerLoad(CompositeKey.FromID(knownID))) {
                return entity;
            }
            return null;
        }
        const rows = await runViewsOrThrow<RawIDRow>(
            this.provider,
            [
                {
                    EntityName: SPACE_MEMBERS_ENTITY,
                    ExtraFilter: `SpaceID = '${EscapeSQLString(spaceID)}' AND UserID = '${EscapeSQLString(userID)}'`,
                    Fields: ['ID'],
                    MaxRows: 1,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            this.system,
            'Checking existing space member seat',
        );
        const foundID = rows[0]?.[0]?.ID;
        if (foundID == null) {
            return null;
        }
        return (await entity.InnerLoad(CompositeKey.FromID(foundID))) ? entity : null;
    }

}

/**
 * SQL Server implementation of {@link CollaborationSyncData}. Runs every application reconcile on an
 * isolated background provider inside one `OperationWrite.Run` holding `AuthoringLock.ForApplication`. An
 * application's and a team's space are their records' own rows (IS-A, shared ID), read by ID; only the review panel is
 * found through its anchor.
 */
export class DatabaseCollaborationSyncData implements CollaborationSyncData {
    public async ReadInitialState(applicationID: string): Promise<ReconcileApplicationState | null> {
        if (!IsValidUUID(applicationID)) {
            return null;
        }
        const system = SystemUser.Get('Pre-reading application roster for Collaboration sync');
        return CredentialingServices.InBackground((provider) =>
            new DatabaseCollaborationSyncUnit(applicationID, provider, system, null).Read(),
        );
    }

    public async InApplicationUnit<T>(
        applicationID: string,
        work: (unit: CollaborationSyncUnit) => Promise<T>,
    ): Promise<T> {
        if (!IsValidUUID(applicationID)) {
            throw new Error(`Invalid ApplicationID "${applicationID}" for Collaboration sync.`);
        }
        const system = SystemUser.Get('Reconciling application team spaces in Collaboration');
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                await AuthoringLock.ForApplication(applicationID, provider, system);
                return work(new DatabaseCollaborationSyncUnit(applicationID, provider, system, scope));
            }),
        );
    }

    public async ListOrganizationApplications(accreditingOrganizationID: string): Promise<string[]> {
        if (!IsValidUUID(accreditingOrganizationID)) {
            return [];
        }
        const system = SystemUser.Get('Listing organization applications for Collaboration sync');
        return CredentialingServices.InBackground(async (provider) => {
            const subjectsView = '[__mj_BizAppsCredentialing].[vwSubjects]';
            const rows = await runViewsOrThrow<RawIDRow>(
                provider,
                [
                    {
                        EntityName: CredentialingEntity.Application,
                        // Every application, whatever its status and history included: reads follow seats.
                        ExtraFilter: `SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${EscapeSQLString(accreditingOrganizationID)}')`,
                        Fields: ['ID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                ],
                system,
                'Listing organization applications',
            );
            return (rows[0] ?? []).map((r) => r.ID);
        });
    }
}
