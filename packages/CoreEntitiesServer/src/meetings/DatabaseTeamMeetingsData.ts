import { CompositeKey, LogError, RemoteOperationError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import { NOT_FOUND_REASON, OPERATION_REFUSED } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsTasksMeetingAttendeeEntity,
    mjBizAppsTasksMeetingEntity,
    mjBizAppsTasksMeetingLinkEntity,
} from '@mj-biz-apps/tasks-entities';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { PersonUserLink } from '../guards/PersonUserLink.js';
import { asSQLServerLockProvider, type SQLServerLockCapableProvider } from '../guards/SQLServerLockProvider.js';
import { InvitationSupport } from '../operations/InvitationSupport.js';
import {
    COLLABORATION_SPACES_ENTITY,
    FINISHED_MEETING_STATUSES,
    REVIEW_TEAMS_ENTITY,
    TASKS_MEETING_ATTENDEES_ENTITY,
    TASKS_MEETING_LINKS_ENTITY,
    TASKS_MEETINGS_ENTITY,
    TeamMeetings,
    type ExistingTeamMeeting,
    type TeamMeetingAttendee,
    type TeamMeetingFields,
    type TeamMeetingLinkTarget,
    type TeamMeetingSchedule,
    type TeamMeetingSource,
    type TeamMeetingStatus,
    type TeamMeetingVisibility,
    type TeamMeetingsData,
} from './TeamMeetings.js';

const RECORD_CHANGES_ENTITY = 'MJ: Record Changes';

/** Stable caller-facing refusal returned when privileged Tasks meeting reads, locks, or writes fail internally. */
export const MEETING_DATA_UNAVAILABLE_REASON = 'The scheduled meeting could not be accessed right now. Please try again.';

interface LinkRow {
    ID: string;
    MeetingID: string | null;
    EntityID: string;
    RecordID: string;
    RecordUUID?: string | null;
}

interface RecordChangeProvenanceRow {
    RecordID: string;
    Type: string;
    UserID: string;
    FullRecordJSON?: string | null;
}

interface MeetingStatusRow {
    ID: string;
    Status: TeamMeetingStatus;
    Visibility: TeamMeetingVisibility;
    SeriesID?: string | null;
    OccurrenceStartsAt?: Date | string | null;
}

interface AttendeeRow {
    ID: string;
    UserID: string | null;
    Role: TeamMeetingAttendee['Role'];
}

/**
 * {@link TeamMeetingsData} over BizApps Tasks, inside the calling operation's `OperationWrite` transaction. Every read
 * and write runs as the system user (`guards/SystemUser.ts`): Credentialing roles (`Credentialing Staff`,
 * `Credentialing Reviewer`, and `Credentialing Applicant`) hold filtered read-only permissions on Tasks' meeting
 * entities (`Tasks: Visible Meetings`, `Tasks: Visible Meeting Links`, `Tasks: Rows Of Visible Meetings`, plus
 * Collaboration's `Meetings In Reach`), while no Credentialing role holds write permissions on Tasks meetings or read
 * permissions on `MJ: Record Changes`. Tasks admits the system user as a meetings administrator (it holds a non-`UI`
 * role with Update on Meetings), so it may write a meeting organized by the staff member who scheduled it after the
 * calling operation has already authorized that staff member on the application.
 */
export class DatabaseTeamMeetingsData implements TeamMeetingsData {
    public constructor(
        private readonly scope: OperationWriteScope,
        private readonly system: UserInfo,
        private readonly organizer: UserInfo,
    ) {}

    private get provider(): IMetadataProvider {
        return this.scope.Provider;
    }

    public async FindMeeting(source: TeamMeetingSource): Promise<ExistingTeamMeeting | null> {
        TeamMeetings.ValidateSource(source);
        const directMeetingID = source.MeetingID ?? null;
        if (directMeetingID != null) {
            const direct = await this.loadExistingMeeting(directMeetingID);
            if (direct != null) {
                return direct.Meeting;
            }
        }
        const sourceEntityID = this.entityID(source.EntityName);
        const escapedEntityID = EscapeSQLString(sourceEntityID);
        const rawRecordID = source.RecordID;
        const escapedRecordID = EscapeSQLString(rawRecordID);
        await this.lockSourceLinksForUpdate(sourceEntityID, rawRecordID);
        const sourceLinks = await this.read<LinkRow>(
            TASKS_MEETING_LINKS_ENTITY,
            `EntityID = '${escapedEntityID}' AND (RecordUUID = '${escapedRecordID}' OR RecordID = '${escapedRecordID}' OR RecordID = 'ID|${escapedRecordID}') AND MeetingID IS NOT NULL`,
            ['ID', 'MeetingID', 'EntityID', 'RecordID', 'RecordUUID'],
            undefined,
            'ID ASC',
        );
        const candidateLinks: Array<{ LinkID: string; MeetingID: string }> = [];
        for (const row of sourceLinks) {
            const canonicalLinkUUID = DatabaseTeamMeetingsData.strictCanonicalRecordUUID(row.RecordID);
            if (canonicalLinkUUID == null || !UUIDsEqual(canonicalLinkUUID, rawRecordID)) {
                continue;
            }
            if (
                row.ID != null &&
                TeamMeetings.IsStrictUUID(row.ID) &&
                row.MeetingID != null &&
                TeamMeetings.IsStrictUUID(row.MeetingID)
            ) {
                candidateLinks.push({ LinkID: row.ID, MeetingID: row.MeetingID });
            }
        }
        if (candidateLinks.length === 0) {
            return null;
        }
        const distinctMeetingIDs = await this.filterTrustedLegacyCandidates(source, candidateLinks);
        if (distinctMeetingIDs.length === 0) {
            return null;
        }
        if (distinctMeetingIDs.length > 1) {
            LogError(
                `[TeamMeetings] Multiple Credentialing-provenanced Tasks meetings (${distinctMeetingIDs.join(', ')}) are linked to ${source.EntityName} ${source.RecordID}; refusing ambiguous mutation.`,
            );
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        const resolvedMeetingID = distinctMeetingIDs[0];
        if (directMeetingID != null && UUIDsEqual(resolvedMeetingID, directMeetingID)) {
            LogError(
                `[TeamMeetings] Refused legacy fallback: trusted candidate ${resolvedMeetingID} matched previously missed direct MeetingID for ${source.EntityName} ${source.RecordID}.`,
            );
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        const loaded = await this.loadExistingMeeting(resolvedMeetingID);
        if (loaded == null) {
            LogError(
                `[TeamMeetings] Refused legacy fallback: trusted candidate ${resolvedMeetingID} disappeared before locked load for ${source.EntityName} ${source.RecordID}.`,
            );
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        // Under the acquired Meeting/MeetingLink/MeetingAttendee transaction locks, verify that the
        // selected legacy meeting is still standalone and that EVERY locked source and ReviewTeam/Space
        // MeetingLink carries system-authored Create provenance with zero non-system Updates.
        // Refuse with NOT_FOUND_REASON (never return null) so reschedule cannot create a duplicate
        // meeting and cancel cannot silently leave the existing meeting active.
        if (loaded.Meeting.SeriesID != null || loaded.Meeting.OccurrenceStartsAt != null) {
            LogError(
                `[TeamMeetings] Refused legacy fallback: meeting ${resolvedMeetingID} became series-owned under lock for ${source.EntityName} ${source.RecordID}.`,
            );
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        const lockedProvenanceOk = await this.verifyLockedLegacyLinkProvenance(source, loaded.LockedLinks);
        if (!lockedProvenanceOk) {
            LogError(
                `[TeamMeetings] Refused legacy fallback: meeting ${resolvedMeetingID} failed locked link provenance verification for ${source.EntityName} ${source.RecordID}.`,
            );
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        return loaded.Meeting;
    }

    /**
     * Pre-ambiguity legacy candidate filter (mirrors SQL migration `AllSourceLinks` -> `UnambiguousSourceLinks`
     * ordering exactly):
     * - the live `Meeting` row must be standalone (`SeriesID == null` and `OccurrenceStartsAt == null`),
     * - the `Meeting` must have a `Create` record change authored by `this.system.ID` whose immutable
     *   `FullRecordJSON` snapshot has explicitly present JSON-`null` `SeriesID` and `OccurrenceStartsAt`,
     *   `Visibility === 'Private'`, and Credentialing's creation title prefix for `source.EntityName`, and
     * - the source `MeetingLink` must have a `Create` record change authored by `this.system.ID` and NO
     *   non-system `Update` record change.
     * Team/Space link provenance is verified AFTER locking the single unambiguous meeting (`verifyLockedLegacyLinkProvenance`).
     */
    private async filterTrustedLegacyCandidates(
        source: TeamMeetingSource,
        candidates: readonly { LinkID: string; MeetingID: string }[],
    ): Promise<string[]> {
        const meetingEntityID = this.entityID(TASKS_MEETINGS_ENTITY);
        const meetingLinkEntityID = this.entityID(TASKS_MEETING_LINKS_ENTITY);
        const escapedSystemID = EscapeSQLString(this.system.ID);

        const formatInList = (ids: readonly string[]): string => {
            const values: string[] = [];
            for (const id of ids) {
                const escaped = EscapeSQLString(id);
                values.push(`'${escaped}'`, `'ID|${escaped}'`);
            }
            return values.join(', ');
        };
        const formatRawInList = (ids: readonly string[]): string =>
            ids.map((id) => `'${EscapeSQLString(id)}'`).join(', ');

        const uniqueMeetingIDs: string[] = [];
        for (const c of candidates) {
            if (!uniqueMeetingIDs.some((id) => UUIDsEqual(id, c.MeetingID))) {
                uniqueMeetingIDs.push(c.MeetingID);
            }
        }
        const uniqueLinkIDs: string[] = [];
        for (const c of candidates) {
            if (!uniqueLinkIDs.some((id) => UUIDsEqual(id, c.LinkID))) {
                uniqueLinkIDs.push(c.LinkID);
            }
        }

        let liveMeetingsRes: Awaited<ReturnType<RunView['RunViews']>>[number];
        let meetingChangesRes: Awaited<ReturnType<RunView['RunViews']>>[number];
        let linkChangesRes: Awaited<ReturnType<RunView['RunViews']>>[number];
        try {
            [liveMeetingsRes, meetingChangesRes, linkChangesRes] = await RunView.FromMetadataProvider(this.provider).RunViews(
                [
                    {
                        EntityName: TASKS_MEETINGS_ENTITY,
                        ExtraFilter: `ID IN (${formatRawInList(uniqueMeetingIDs)})`,
                        Fields: ['ID', 'SeriesID', 'OccurrenceStartsAt'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: RECORD_CHANGES_ENTITY,
                        ExtraFilter:
                            `EntityID = '${EscapeSQLString(meetingEntityID)}' ` +
                            `AND Type = 'Create' ` +
                            `AND UserID = '${escapedSystemID}' ` +
                            `AND RecordID IN (${formatInList(uniqueMeetingIDs)})`,
                        Fields: ['RecordID', 'Type', 'UserID', 'FullRecordJSON'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: RECORD_CHANGES_ENTITY,
                        ExtraFilter:
                            `EntityID = '${EscapeSQLString(meetingLinkEntityID)}' ` +
                            `AND Type IN ('Create', 'Update') ` +
                            `AND RecordID IN (${formatInList(uniqueLinkIDs)})`,
                        Fields: ['RecordID', 'Type', 'UserID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                ],
                this.system,
            );
        } catch (err) {
            this.failSanitized(`Reading ${RECORD_CHANGES_ENTITY} provenance threw unexpectedly`, err);
        }
        if (!liveMeetingsRes.Success) {
            this.failSanitized(
                `Reading ${TASKS_MEETINGS_ENTITY} standalone status failed: ${liveMeetingsRes.ErrorMessage ?? 'unknown error'}`,
            );
        }
        if (!meetingChangesRes.Success) {
            this.failSanitized(
                `Reading ${RECORD_CHANGES_ENTITY} for ${TASKS_MEETINGS_ENTITY} failed: ${meetingChangesRes.ErrorMessage ?? 'unknown error'}`,
            );
        }
        if (!linkChangesRes.Success) {
            this.failSanitized(
                `Reading ${RECORD_CHANGES_ENTITY} for ${TASKS_MEETING_LINKS_ENTITY} failed: ${linkChangesRes.ErrorMessage ?? 'unknown error'}`,
            );
        }

        const standaloneLiveMeetings = new Set<string>();
        for (const row of (liveMeetingsRes.Results ?? []) as Array<{
            ID: string;
            SeriesID?: string | null;
            OccurrenceStartsAt?: Date | string | null;
        }>) {
            if (row.ID != null && TeamMeetings.IsStrictUUID(row.ID) && row.SeriesID == null && row.OccurrenceStartsAt == null) {
                standaloneLiveMeetings.add(row.ID.toLowerCase());
            }
        }

        const credentialingCreatedMeetings = new Set<string>();
        for (const row of (meetingChangesRes.Results ?? []) as RecordChangeProvenanceRow[]) {
            const canonical = DatabaseTeamMeetingsData.strictCanonicalRecordUUID(row.RecordID);
            if (
                canonical != null &&
                row.Type === 'Create' &&
                row.UserID != null &&
                UUIDsEqual(row.UserID, this.system.ID) &&
                DatabaseTeamMeetingsData.isCredentialingMeetingCreateSnapshot(source.EntityName, row.FullRecordJSON)
            ) {
                credentialingCreatedMeetings.add(canonical.toLowerCase());
            }
        }

        const trustedSourceLinks = this.extractUntamperedSystemCreatedLinkIDs(
            (linkChangesRes.Results ?? []) as RecordChangeProvenanceRow[],
        );

        const trustedMeetingIDs: string[] = [];
        for (const c of candidates) {
            const linkKey = c.LinkID.toLowerCase();
            const meetingKey = c.MeetingID.toLowerCase();
            if (
                standaloneLiveMeetings.has(meetingKey) &&
                credentialingCreatedMeetings.has(meetingKey) &&
                trustedSourceLinks.has(linkKey) &&
                !trustedMeetingIDs.some((id) => UUIDsEqual(id, c.MeetingID))
            ) {
                trustedMeetingIDs.push(c.MeetingID);
            }
        }
        return trustedMeetingIDs;
    }

    /**
     * Verifies under the already-acquired `MeetingLink` transaction lock that BOTH a locked source link
     * (matching `source.EntityName` & `source.RecordID`) AND a locked ReviewTeam/Space link (matching
     * `source.ReviewTeamID`) retain system-authored `Create` provenance and zero non-system `Update` changes.
     */
    private async verifyLockedLegacyLinkProvenance(
        source: TeamMeetingSource,
        lockedLinks: readonly LinkRow[],
    ): Promise<boolean> {
        const sourceEntityID = this.entityID(source.EntityName);
        const reviewTeamEntity = this.provider.EntityByName(REVIEW_TEAMS_ENTITY);
        const spaceEntity = this.provider.EntityByName(COLLABORATION_SPACES_ENTITY);
        if (reviewTeamEntity == null && spaceEntity == null) {
            return false;
        }
        const meetingLinkEntityID = this.entityID(TASKS_MEETING_LINKS_ENTITY);

        const lockedSourceLinkIDs: string[] = [];
        const lockedTeamLinkIDs: string[] = [];
        for (const row of lockedLinks) {
            if (row.ID == null || !TeamMeetings.IsStrictUUID(row.ID)) {
                continue;
            }
            const canonicalRecord = DatabaseTeamMeetingsData.strictCanonicalRecordUUID(row.RecordID);
            if (canonicalRecord == null) {
                continue;
            }
            if (UUIDsEqual(row.EntityID, sourceEntityID) && UUIDsEqual(canonicalRecord, source.RecordID)) {
                lockedSourceLinkIDs.push(row.ID);
            }
            const isTeamOrSpace =
                (reviewTeamEntity != null && UUIDsEqual(row.EntityID, reviewTeamEntity.ID)) ||
                (spaceEntity != null && UUIDsEqual(row.EntityID, spaceEntity.ID));
            if (isTeamOrSpace && UUIDsEqual(canonicalRecord, source.ReviewTeamID)) {
                lockedTeamLinkIDs.push(row.ID);
            }
        }
        if (lockedSourceLinkIDs.length === 0 || lockedTeamLinkIDs.length === 0) {
            return false;
        }

        const allLockedIDs: string[] = [];
        for (const id of [...lockedSourceLinkIDs, ...lockedTeamLinkIDs]) {
            if (!allLockedIDs.some((existing) => UUIDsEqual(existing, id))) {
                allLockedIDs.push(id);
            }
        }
        const inValues = allLockedIDs
            .flatMap((id) => {
                const escaped = EscapeSQLString(id);
                return [`'${escaped}'`, `'ID|${escaped}'`];
            })
            .join(', ');

        const changes = await this.read<RecordChangeProvenanceRow>(
            RECORD_CHANGES_ENTITY,
            `EntityID = '${EscapeSQLString(meetingLinkEntityID)}' ` +
                `AND Type IN ('Create', 'Update') ` +
                `AND RecordID IN (${inValues})`,
            ['RecordID', 'Type', 'UserID'],
        );
        const trustedLinkIDs = this.extractUntamperedSystemCreatedLinkIDs(changes);
        const allSourcesTrusted = lockedSourceLinkIDs.every((id) => trustedLinkIDs.has(id.toLowerCase()));
        const allTeamsTrusted = lockedTeamLinkIDs.every((id) => trustedLinkIDs.has(id.toLowerCase()));
        return allSourcesTrusted && allTeamsTrusted;
    }

    private extractUntamperedSystemCreatedLinkIDs(rows: readonly RecordChangeProvenanceRow[]): Set<string> {
        const createdBySystem = new Set<string>();
        const updatedByNonSystem = new Set<string>();
        for (const row of rows) {
            const canonical = DatabaseTeamMeetingsData.strictCanonicalRecordUUID(row.RecordID);
            if (canonical == null || row.UserID == null) {
                continue;
            }
            const key = canonical.toLowerCase();
            if (row.Type === 'Create' && UUIDsEqual(row.UserID, this.system.ID)) {
                createdBySystem.add(key);
            } else if (row.Type === 'Update' && !UUIDsEqual(row.UserID, this.system.ID)) {
                updatedByNonSystem.add(key);
            }
        }
        const trusted = new Set<string>();
        for (const key of createdBySystem) {
            if (!updatedByNonSystem.has(key)) {
                trusted.add(key);
            }
        }
        return trusted;
    }

    private static isCredentialingMeetingCreateSnapshot(
        sourceEntityName: string,
        fullRecordJSON: string | null | undefined,
    ): boolean {
        if (typeof fullRecordJSON !== 'string' || fullRecordJSON.trim().length === 0) {
            return false;
        }
        const topLevelKeyCounts = DatabaseTeamMeetingsData.countTopLevelJsonKeys(fullRecordJSON);
        if (topLevelKeyCounts == null) {
            return false;
        }
        for (const requiredKey of ['SeriesID', 'OccurrenceStartsAt', 'Visibility', 'Name']) {
            if (topLevelKeyCounts.get(requiredKey) !== 1) {
                return false;
            }
        }
        let parsed: unknown;
        try {
            parsed = JSON.parse(fullRecordJSON);
        } catch {
            return false;
        }
        if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return false;
        }
        const record = parsed as Record<string, unknown>;
        // Require explicitly present JSON-null SeriesID and OccurrenceStartsAt (never accept omitted fields)
        if (
            !Object.prototype.hasOwnProperty.call(record, 'SeriesID') ||
            record.SeriesID !== null ||
            !Object.prototype.hasOwnProperty.call(record, 'OccurrenceStartsAt') ||
            record.OccurrenceStartsAt !== null
        ) {
            return false;
        }
        if (record.Visibility !== 'Private') {
            return false;
        }
        return typeof record.Name === 'string' && TeamMeetings.IsCredentialingCreationTitle(sourceEntityName, record.Name);
    }

    /**
     * Counts top-level property occurrences in a JSON object string (mirroring SQL Server `OPENJSON` key counts)
     * so duplicate JSON keys cannot silently override earlier values during `JSON.parse`.
     */
    private static countTopLevelJsonKeys(json: string): Map<string, number> | null {
        const len = json.length;
        const skipWs = (pos: number): number => {
            while (pos < len && (json[pos] === ' ' || json[pos] === '\t' || json[pos] === '\n' || json[pos] === '\r')) {
                pos++;
            }
            return pos;
        };
        const readStringEnd = (start: number): number => {
            let pos = start + 1;
            while (pos < len) {
                const ch = json[pos];
                if (ch === '\\') {
                    pos += 2;
                    continue;
                }
                if (ch === '"') {
                    return pos + 1;
                }
                pos++;
            }
            return -1;
        };

        let i = skipWs(0);
        if (i >= len || json[i] !== '{') {
            return null;
        }
        i = skipWs(i + 1);
        const counts = new Map<string, number>();
        if (i < len && json[i] === '}') {
            return counts;
        }

        while (i < len) {
            if (json[i] !== '"') {
                return null;
            }
            const keyEnd = readStringEnd(i);
            if (keyEnd < 0) {
                return null;
            }
            let decodedKey: unknown;
            try {
                decodedKey = JSON.parse(json.slice(i, keyEnd));
            } catch {
                return null;
            }
            if (typeof decodedKey !== 'string') {
                return null;
            }
            counts.set(decodedKey, (counts.get(decodedKey) ?? 0) + 1);

            i = skipWs(keyEnd);
            if (i >= len || json[i] !== ':') {
                return null;
            }
            i = skipWs(i + 1);

            // Advance across the property's value until ',' or '}' at top level (depth 0)
            let depth = 0;
            while (i < len) {
                const ch = json[i];
                if (ch === '"') {
                    const strEnd = readStringEnd(i);
                    if (strEnd < 0) {
                        return null;
                    }
                    i = strEnd;
                    continue;
                }
                if (ch === '{' || ch === '[') {
                    depth++;
                    i++;
                    continue;
                }
                if (ch === '}' || ch === ']') {
                    if (depth === 0) {
                        break;
                    }
                    depth--;
                    i++;
                    continue;
                }
                if (ch === ',' && depth === 0) {
                    break;
                }
                i++;
            }

            if (i >= len) {
                return null;
            }
            if (json[i] === '}') {
                return counts;
            }
            if (json[i] !== ',') {
                return null;
            }
            i = skipWs(i + 1);
        }
        return null;
    }

    /**
     * Acquires transaction-scoped UPDLOCK/HOLDLOCK locks covering the source-record MeetingLink range on SQL Server
     * so concurrent transactions cannot attach a second meeting link to the same source record during fallback resolution.
     * Fails closed if transaction-scoped SQL Server locking is unavailable.
     */
    private async lockSourceLinksForUpdate(sourceEntityID: string, rawRecordID: string): Promise<void> {
        await this.executeLockSQL(
            `SELECT [ID], [MeetingID], [EntityID], [RecordID]
             FROM [__mj_BizAppsTasks].[MeetingLink] WITH (UPDLOCK, HOLDLOCK)
             WHERE [EntityID] = @EntityID
               AND ([RecordUUID] = @RecordUUID OR [RecordID] = @RecordID OR [RecordID] = @CompositeRecordID);`,
            {
                EntityID: sourceEntityID,
                RecordUUID: rawRecordID,
                RecordID: rawRecordID,
                CompositeRecordID: `ID|${rawRecordID}`,
            },
            'Locking Tasks source MeetingLink range for atomic fallback resolution',
        );
    }

    /**
     * Acquires transaction-scoped UPDLOCK/HOLDLOCK locks on SQL Server covering:
     * - the `Meeting` row (`[ID], [Visibility], [Status], [SeriesID], [OccurrenceStartsAt]`),
     * - the `MeetingLink` range for `@MeetingID` (`[ID], [EntityID], [RecordID], [MeetingID]`), and
     * - the `MeetingAttendee` range for `@MeetingID` (`[ID], [MeetingID], [UserID], [Role]`).
     * This prevents concurrent transactions from mutating visibility/status/series membership, ownership links, or
     * attendee membership of `@MeetingID` between ownership verification and privileged writes.
     * Fails closed if transaction-scoped SQL Server locking is unavailable.
     */
    private async lockMeetingRowsForUpdate(meetingID: string): Promise<void> {
        await this.executeLockSQL(
            `SELECT [ID], [Visibility], [Status], [SeriesID], [OccurrenceStartsAt] FROM [__mj_BizAppsTasks].[Meeting] WITH (UPDLOCK, HOLDLOCK) WHERE [ID] = @MeetingID;
             SELECT [ID], [EntityID], [RecordID], [MeetingID] FROM [__mj_BizAppsTasks].[MeetingLink] WITH (UPDLOCK, HOLDLOCK) WHERE [MeetingID] = @MeetingID;
             SELECT [ID], [MeetingID], [UserID], [Role] FROM [__mj_BizAppsTasks].[MeetingAttendee] WITH (UPDLOCK, HOLDLOCK) WHERE [MeetingID] = @MeetingID;`,
            { MeetingID: meetingID },
            'Locking Tasks meeting, ownership links, and attendee roster for atomic verification and mutation',
        );
    }

    private requireSQLServerLockProvider(): SQLServerLockCapableProvider {
        const sqlProvider = asSQLServerLockProvider(this.provider);
        if (sqlProvider == null) {
            this.failSanitized(
                `Transaction-scoped SQL Server locking is unavailable on provider '${this.provider.constructor?.name ?? 'unknown'}'.`,
            );
        }
        return sqlProvider;
    }

    private async executeLockSQL(
        sql: string,
        params: Record<string, unknown>,
        description: string,
    ): Promise<void> {
        const sqlProvider = this.requireSQLServerLockProvider();
        try {
            await sqlProvider.ExecuteSQL(sql, params, { description }, this.system);
        } catch (err) {
            this.failSanitized(`SQL Server lock statement failed (${description})`, err);
        }
    }

    private failSanitized(diagnostic: string, err?: unknown): never {
        const detail = err instanceof Error ? `: ${err.message}` : err != null ? `: ${String(err)}` : '';
        LogError(`[TeamMeetings] ${diagnostic}${detail}`);
        throw new RemoteOperationError(OPERATION_REFUSED, MEETING_DATA_UNAVAILABLE_REASON);
    }

    private async loadExistingMeeting(
        meetingID: string,
    ): Promise<{ Meeting: ExistingTeamMeeting; LockedLinks: LinkRow[] } | null> {
        await this.lockMeetingRowsForUpdate(meetingID);
        const id = EscapeSQLString(meetingID);
        let meetingsRes: Awaited<ReturnType<RunView['RunViews']>>[number];
        let attendeesRes: Awaited<ReturnType<RunView['RunViews']>>[number];
        let linksRes: Awaited<ReturnType<RunView['RunViews']>>[number];
        try {
            [meetingsRes, attendeesRes, linksRes] = await RunView.FromMetadataProvider(this.provider).RunViews(
                [
                    {
                        EntityName: TASKS_MEETINGS_ENTITY,
                        ExtraFilter: `ID = '${id}'`,
                        Fields: ['ID', 'Status', 'Visibility', 'SeriesID', 'OccurrenceStartsAt'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: TASKS_MEETING_ATTENDEES_ENTITY,
                        ExtraFilter: `MeetingID = '${id}'`,
                        Fields: ['ID', 'UserID', 'Role'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: TASKS_MEETING_LINKS_ENTITY,
                        ExtraFilter: `MeetingID = '${id}'`,
                        Fields: ['ID', 'MeetingID', 'EntityID', 'RecordID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                ],
                this.system,
            );
        } catch (err) {
            this.failSanitized(`Loading ${TASKS_MEETINGS_ENTITY} ${meetingID} threw unexpectedly`, err);
        }
        if (!meetingsRes.Success) {
            this.failSanitized(`Reading ${TASKS_MEETINGS_ENTITY} failed: ${meetingsRes.ErrorMessage ?? 'unknown error'}`);
        }
        if (!attendeesRes.Success) {
            this.failSanitized(`Reading ${TASKS_MEETING_ATTENDEES_ENTITY} failed: ${attendeesRes.ErrorMessage ?? 'unknown error'}`);
        }
        if (!linksRes.Success) {
            this.failSanitized(`Reading ${TASKS_MEETING_LINKS_ENTITY} failed: ${linksRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [meeting] = (meetingsRes.Results ?? []) as MeetingStatusRow[];
        if (meeting == null) {
            return null;
        }
        const attendees = (attendeesRes.Results ?? []) as AttendeeRow[];
        const links = (linksRes.Results ?? []) as LinkRow[];
        return {
            Meeting: {
                MeetingID: meeting.ID,
                Status: meeting.Status,
                Visibility: meeting.Visibility,
                SeriesID: meeting.SeriesID ?? null,
                OccurrenceStartsAt: meeting.OccurrenceStartsAt ?? null,
                Attendees: attendees.map((a) => ({ ID: a.ID, UserID: a.UserID, Role: a.Role })),
                Links: links.map((l) => ({
                    EntityName: this.entityName(l.EntityID),
                    RecordID: DatabaseTeamMeetingsData.strictCanonicalRecordUUID(l.RecordID) ?? l.RecordID,
                })),
            },
            LockedLinks: links,
        };
    }

    /**
     * Parses strictly canonical UUID keys without tolerating leading/trailing whitespace or trailing suffixes:
     * accepts ONLY an exact 36-char UUID or an exact 39-char `ID|<36-char-uuid>`.
     */
    public static strictCanonicalRecordUUID(recordID: string): string | null {
        if (recordID.length === 36 && IsValidUUID(recordID)) {
            return recordID;
        }
        if (recordID.length === 39 && recordID.slice(0, 3) === 'ID|') {
            const inner = recordID.slice(3);
            if (IsValidUUID(inner)) {
                return inner;
            }
        }
        return null;
    }

    /**
     * The organizer's Common person: the one linked to their user, else found by email or made and linked to the user,
     * as `SetCommitteeMember` does for a committee member (`InvitationSupport.EnsureUserAndPerson`). Tasks requires a
     * person as a meeting's organizer.
     */
    public async OrganizerPersonID(organizerUserID: string): Promise<string> {
        let linked: string | null;
        try {
            linked = await PersonUserLink.PersonIDForUser(organizerUserID, this.provider, this.system);
        } catch (err) {
            this.failSanitized(`Resolving organizer person for user ${organizerUserID} failed`, err);
        }
        if (linked != null) {
            return linked;
        }
        if (!UUIDsEqual(organizerUserID, this.organizer.ID)) {
            this.failSanitized(`The meeting organizer ${organizerUserID} is not the scheduling staff member.`);
        }
        const email = (this.organizer.Email ?? '').trim();
        if (email.length === 0) {
            this.failSanitized('The scheduling staff member has no email address, so no person can organize the meeting.');
        }
        const localPart = email.split('@')[0] ?? email;
        try {
            const ensured = await InvitationSupport.EnsureUserAndPerson(
                {
                    Email: email,
                    FirstName: (this.organizer.FirstName ?? '').trim() || localPart,
                    LastName: (this.organizer.LastName ?? '').trim() || localPart,
                },
                this.provider,
                this.system,
            );
            return ensured.PersonID;
        } catch (err) {
            this.failSanitized(`Ensuring organizer person for user ${organizerUserID} failed`, err);
        }
    }

    public async CreateMeeting(fields: TeamMeetingFields): Promise<string> {
        let meeting: mjBizAppsTasksMeetingEntity;
        try {
            meeting = await this.provider.GetEntityObject<mjBizAppsTasksMeetingEntity>(TASKS_MEETINGS_ENTITY, this.system);
            meeting.NewRecord();
            meeting.Status = 'Scheduled';
            meeting.Visibility = 'Private';
            meeting.CreatedByPersonID = fields.OrganizerPersonID;
            meeting.OrganizerPersonID = fields.OrganizerPersonID;
            DatabaseTeamMeetingsData.apply(meeting, fields);
            await this.scope.Save(meeting);
        } catch (err) {
            this.failSanitized(`Creating ${TASKS_MEETINGS_ENTITY} failed`, err);
        }
        return meeting.ID;
    }

    public async UpdateMeeting(meetingID: string, schedule: TeamMeetingSchedule): Promise<void> {
        const meeting = await this.loadMeeting(meetingID);
        if (meeting.Visibility !== 'Private') {
            LogError(`[TeamMeetings] Refused UpdateMeeting: meeting ${meetingID} Visibility changed to '${meeting.Visibility}'.`);
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        if (meeting.SeriesID != null || meeting.OccurrenceStartsAt != null) {
            LogError(`[TeamMeetings] Refused UpdateMeeting: meeting ${meetingID} belongs to a recurring series.`);
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        if (FINISHED_MEETING_STATUSES.has(meeting.Status)) {
            LogError(`[TeamMeetings] Refused UpdateMeeting: meeting ${meetingID} Status changed to terminal '${meeting.Status}'.`);
            throw new RemoteOperationError(OPERATION_REFUSED, 'This scheduled meeting is already completed or cancelled and cannot be rescheduled.');
        }
        DatabaseTeamMeetingsData.apply(meeting, schedule);
        if (meeting.Dirty) {
            try {
                await this.scope.Save(meeting);
            } catch (err) {
                this.failSanitized(`Updating ${TASKS_MEETINGS_ENTITY} ${meetingID} failed`, err);
            }
        }
    }

    public async CancelMeeting(meetingID: string, reason: string): Promise<void> {
        const meeting = await this.loadMeeting(meetingID);
        if (meeting.Visibility !== 'Private') {
            LogError(`[TeamMeetings] Refused CancelMeeting: meeting ${meetingID} Visibility changed to '${meeting.Visibility}'.`);
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        if (meeting.SeriesID != null || meeting.OccurrenceStartsAt != null) {
            LogError(`[TeamMeetings] Refused CancelMeeting: meeting ${meetingID} belongs to a recurring series.`);
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        if (FINISHED_MEETING_STATUSES.has(meeting.Status)) {
            return;
        }
        meeting.Status = 'Cancelled';
        meeting.CancellationReason = reason;
        try {
            await this.scope.Save(meeting);
        } catch (err) {
            this.failSanitized(`Cancelling ${TASKS_MEETINGS_ENTITY} ${meetingID} failed`, err);
        }
    }

    public async AddAttendee(meetingID: string, userID: string): Promise<void> {
        let personID: string | null;
        let email = '';
        try {
            personID = await PersonUserLink.PersonIDForUser(userID, this.provider, this.system);
            if (personID == null) {
                const user = await InvitationSupport.LoadUserByID(userID, this.provider, this.system);
                email = (user?.Email ?? '').trim();
            }
        } catch (err) {
            this.failSanitized(`Resolving attendee ${userID} for meeting ${meetingID} failed`, err);
        }
        if (personID == null && email.length === 0) {
            this.failSanitized(`User ${userID} has neither a person nor an email address to attend meeting ${meetingID}.`);
        }
        try {
            const row = await this.provider.GetEntityObject<mjBizAppsTasksMeetingAttendeeEntity>(TASKS_MEETING_ATTENDEES_ENTITY, this.system);
            row.NewRecord();
            row.MeetingID = meetingID;
            row.UserID = userID;
            row.PersonID = personID;
            row.Email = personID == null ? email : null;
            row.Role = 'Required';
            await this.scope.Save(row);
        } catch (err) {
            this.failSanitized(`Adding attendee ${userID} to meeting ${meetingID} failed`, err);
        }
    }

    public async RemoveAttendee(meetingID: string, attendeeID: string): Promise<void> {
        if (!TeamMeetings.IsStrictUUID(meetingID) || !TeamMeetings.IsStrictUUID(attendeeID)) {
            LogError(
                `[TeamMeetings] Refused RemoveAttendee with invalid meetingID '${meetingID}' or attendeeID '${attendeeID}'.`,
            );
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        await this.executeLockSQL(
            `SELECT [ID], [MeetingID], [Role] FROM [__mj_BizAppsTasks].[MeetingAttendee] WITH (UPDLOCK, HOLDLOCK) WHERE [ID] = @AttendeeID;`,
            { AttendeeID: attendeeID },
            'Locking Tasks meeting attendee row before ownership check and deletion',
        );
        let row: mjBizAppsTasksMeetingAttendeeEntity;
        let loaded: boolean;
        try {
            row = await this.provider.GetEntityObject<mjBizAppsTasksMeetingAttendeeEntity>(TASKS_MEETING_ATTENDEES_ENTITY, this.system);
            loaded = await row.InnerLoad(CompositeKey.FromID(attendeeID));
        } catch (err) {
            this.failSanitized(`Loading attendee ${attendeeID} for meeting ${meetingID} failed`, err);
        }
        if (!loaded) {
            return;
        }
        if (row.MeetingID == null || !TeamMeetings.IsStrictUUID(row.MeetingID) || !UUIDsEqual(row.MeetingID, meetingID)) {
            LogError(
                `[TeamMeetings] Refused RemoveAttendee: attendee ${attendeeID} belongs to meeting '${row.MeetingID ?? 'null'}' instead of expected meeting ${meetingID}.`,
            );
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        if (row.Role === 'Organizer') {
            LogError(
                `[TeamMeetings] Refused RemoveAttendee: attendee ${attendeeID} is the Organizer of meeting ${meetingID}.`,
            );
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        try {
            await this.scope.Delete(row);
        } catch (err) {
            this.failSanitized(`Removing attendee ${attendeeID} from meeting ${meetingID} failed`, err);
        }
    }

    public async AddLink(meetingID: string, target: TeamMeetingLinkTarget): Promise<void> {
        const targetEntityID = this.entityID(target.EntityName);
        try {
            const link = await this.provider.GetEntityObject<mjBizAppsTasksMeetingLinkEntity>(TASKS_MEETING_LINKS_ENTITY, this.system);
            link.NewRecord();
            link.MeetingID = meetingID;
            link.EntityID = targetEntityID;
            link.RecordID = target.RecordID;
            await this.scope.Save(link);
        } catch (err) {
            this.failSanitized(`Linking meeting ${meetingID} to ${target.EntityName} ${target.RecordID} failed`, err);
        }
    }

    private static apply(meeting: mjBizAppsTasksMeetingEntity, fields: TeamMeetingSchedule): void {
        meeting.Name = fields.Name;
        meeting.Description = fields.Description;
        meeting.StartsAt = fields.StartsAt;
        meeting.EndsAt = fields.EndsAt;
        meeting.LocationType = fields.LocationType;
        meeting.Location = fields.Location;
    }

    private async loadMeeting(meetingID: string): Promise<mjBizAppsTasksMeetingEntity> {
        let meeting: mjBizAppsTasksMeetingEntity;
        let loaded: boolean;
        try {
            meeting = await this.provider.GetEntityObject<mjBizAppsTasksMeetingEntity>(TASKS_MEETINGS_ENTITY, this.system);
            loaded = await meeting.InnerLoad(CompositeKey.FromID(meetingID));
        } catch (err) {
            this.failSanitized(`Loading ${TASKS_MEETINGS_ENTITY} ${meetingID} failed`, err);
        }
        if (!loaded) {
            LogError(`[TeamMeetings] Meeting ${meetingID} was not found during privileged mutation.`);
            throw new RemoteOperationError(OPERATION_REFUSED, NOT_FOUND_REASON);
        }
        return meeting;
    }

    private entityID(entityName: string): string {
        const entity = this.provider.EntityByName(entityName);
        if (entity == null) {
            this.failSanitized(`Entity '${entityName}' is not registered.`);
        }
        return entity.ID;
    }

    private entityName(entityID: string): string {
        const entity = this.provider.Entities.find((e) => UUIDsEqual(e.ID, entityID));
        return entity?.Name ?? entityID;
    }

    private async read<T>(
        entityName: string,
        filter: string,
        fields: string[],
        maxRows?: number,
        orderBy?: string,
    ): Promise<T[]> {
        let res: Awaited<ReturnType<RunView['RunView']>>;
        try {
            res = await RunView.FromMetadataProvider(this.provider).RunView<T>(
                {
                    EntityName: entityName,
                    ExtraFilter: filter,
                    Fields: fields,
                    ...(orderBy != null ? { OrderBy: orderBy } : {}),
                    ...(maxRows != null ? { MaxRows: maxRows } : { IgnoreMaxRows: true }),
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                this.system,
            );
        } catch (err) {
            this.failSanitized(`Reading ${entityName} threw unexpectedly`, err);
        }
        if (!res.Success) {
            this.failSanitized(`Reading ${entityName} failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? []) as T[];
    }
}
