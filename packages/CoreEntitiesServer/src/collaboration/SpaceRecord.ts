import { LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingReviewTeamEntity,
} from '@mj-biz-apps/credentialing-entities';
import { APPLICANT_ROW_NOT_SAVED_REASON } from '../guards/ApplicantRow.js';
import { LockedWrite } from '../guards/LockedWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { InitialReaderSeats } from './InitialReaderSeats.js';
import { SpaceOwnerSeat } from './SpaceOwnerSeat.js';
import { SpaceParentAsSystem } from './SpaceParentAsSystem.js';
import { SpaceRecordDelete } from './SpaceRecordDelete.js';
import { SpaceSeatRemoval } from './SpaceSeatRemoval.js';

/** An Application or a Review Team: an IS-A subtype of `MJ_BizApps_Collaboration: Spaces`. */
export type CredentialingSpaceRecord = mjBizAppsCredentialingApplicationEntity | mjBizAppsCredentialingReviewTeamEntity;

/** Fills the Space columns of a record about to be saved; `system` and `provider` are the save's. */
export type SpaceColumnFill = (system: UserInfo, provider: IMetadataProvider) => Promise<void>;

/** What a new application's space is made of, read as the system user. */
export interface ApplicationSpaceFacts {
    SubjectDisplayName: string;
    ProgramName: string;
    AccreditingOrganizationID: string;
    /** The accrediting organization's Common organization: Collaboration's organization boundary of the space. */
    CommonOrganizationID: string | null;
}

interface SubjectRow {
    DisplayName: string;
    AccreditingOrganizationID: string;
}

interface VersionRow {
    ProgramID: string;
}

interface ProgramRow {
    Name: string;
}

interface AccreditingOrganizationRow {
    OrganizationID: string | null;
}

/**
 * The Space side of an Application or Review Team save, shared by `ApplicationEntityServer` and
 * `ReviewTeamEntityServer` (spec, "Write boundary"):
 *
 * - the Space columns are filled after the row guards admitted the write and before the platform save;
 * - the platform save runs with its Space leg as the system user ({@link SpaceParentAsSystem});
 * - a new record's space then gets the system user's owner seat and its first reader seats, in the same transaction.
 */
export class SpaceRecord {
    /**
     * Fills the Space columns (`fill`), saves (`save`, the generated class's `Save`) with the Space leg as the system
     * user, and on a create seats the space. A fill or seating failure is recorded on `record` as its refusal and
     * returns false, so the operation that made the write rolls it back. `why` names the step for the system user.
     */
    public static async Save(record: CredentialingSpaceRecord, why: string, fill: SpaceColumnFill, save: () => Promise<boolean>): Promise<boolean> {
        const creating = !record.IsSaved;
        const kind = creating ? 'create' : 'update';
        let system: UserInfo;
        let provider: IMetadataProvider;
        try {
            system = SystemUser.Get(why);
            provider = LockedWrite.ProviderOf(record);
            await fill(system, provider);
        } catch (err: unknown) {
            LogError(`${record.EntityInfo?.Name ?? 'record'} ${kind}: setting its space columns failed: ${SpaceRecord.messageOf(err)}`);
            LockedWrite.Refuse(record, kind, APPLICANT_ROW_NOT_SAVED_REASON);
            return false;
        }
        if (!(await SpaceParentAsSystem.Run(record, why, save))) {
            return false;
        }
        if (!creating) {
            return true;
        }
        try {
            await SpaceOwnerSeat.Ensure(record.ID, system, provider);
            await InitialReaderSeats.Write(record, system, provider);
        } catch (err: unknown) {
            const message = SpaceRecord.messageOf(err);
            LogError(`${record.EntityInfo?.Name ?? 'record'} create: seating its space failed: ${message}`);
            LockedWrite.Refuse(record, 'create', `The record could not be saved: seating its space failed (${message}).`);
            return false;
        }
        return true;
    }

    /**
     * Deletes (`remove`, the generated class's `Delete`) with the Space leg as the system user, inside
     * {@link SpaceRecordDelete}'s mark for the record's space: the only delete of that space the driver admits.
     */
    public static async Delete(record: CredentialingSpaceRecord, why: string, remove: () => Promise<boolean>): Promise<boolean> {
        return SpaceRecordDelete.Run(record.ID, async () => {
            try {
                await SpaceSeatRemoval.RemoveAll(record.ID, SystemUser.Get(why), LockedWrite.ProviderOf(record));
            } catch (err: unknown) {
                const message = SpaceRecord.messageOf(err);
                LogError(`${record.EntityInfo?.Name ?? 'record'} delete: removing its space's seats failed: ${message}`);
                LockedWrite.Refuse(record, 'delete', `The record could not be deleted: removing its space's seats failed (${message}).`);
                return false;
            }
            return SpaceParentAsSystem.Run(record, why, remove);
        });
    }

    /**
     * Puts the Space columns set only at create (`SpaceTypeID`, `OwnerID`, `ParentID`, `OrganizationID`,
     * `InheritsMembership`) back to their loaded values on a saved record: they never change after create.
     */
    public static KeepCreateOnlyColumns(record: CredentialingSpaceRecord): void {
        if (!record.IsSaved) {
            return;
        }
        const typeID = SpaceRecord.loadedText(record, 'SpaceTypeID');
        if (typeof typeID === 'string') {
            record.SpaceTypeID = typeID;
        }
        const ownerID = SpaceRecord.loadedText(record, 'OwnerID');
        if (typeof ownerID === 'string') {
            record.OwnerID = ownerID;
        }
        const parentID = SpaceRecord.loadedText(record, 'ParentID');
        if (parentID !== undefined) {
            record.ParentID = parentID;
        }
        const organizationID = SpaceRecord.loadedText(record, 'OrganizationID');
        if (organizationID !== undefined) {
            record.OrganizationID = organizationID;
        }
        const inherits = record.GetFieldByName('InheritsMembership');
        if (inherits?.Dirty === true) {
            const old: unknown = inherits.OldValue;
            record.InheritsMembership = old === true || old === 1;
        }
    }

    /**
     * `values` (the platform's `GetAll` result) with the record's own `Status`. A space has a read-only `Status` too, the
     * name of its `StatusID`, and the platform lets the parent's value win for current values, so without this the
     * record's change history loses every status change. The flags are `GetAll`'s.
     */
    public static WithOwnStatus(record: CredentialingSpaceRecord, values: Record<string, unknown>, oldValues: boolean, onlyDirtyFields: boolean): Record<string, unknown> {
        const { Status: _spaceStatus, ...others } = values;
        const own = record.GetFieldByName('Status');
        if (own == null || own.NotLoaded || (onlyDirtyFields && !own.Dirty)) {
            return others;
        }
        return { ...others, Status: oldValues ? own.OldValue : own.Value };
    }

    /**
     * Whether a saved record's empty `Name` may be filled on this save: not when the save changes `ClosedAt`, because
     * Collaboration refuses a status change mixed with any other change to the space.
     */
    public static NeedsName(record: CredentialingSpaceRecord): boolean {
        const empty = record.Name == null || record.Name.trim() === '';
        if (!empty) {
            return false;
        }
        return !record.IsSaved || !LockedWrite.AnyChanged(record, ['ClosedAt']);
    }

    /** Reads, as the system user, what a new application's space is made of. Throws when the subject, version or program is missing. */
    public static async ReadApplicationFacts(subjectID: string, programVersionID: string, system: UserInfo, provider: IMetadataProvider): Promise<ApplicationSpaceFacts> {
        const [subject, version] = await Promise.all([
            SpaceRecord.readOne<SubjectRow>(provider, system, CredentialingEntity.Subject, subjectID, ['ID', 'DisplayName', 'AccreditingOrganizationID']),
            SpaceRecord.readOne<VersionRow>(provider, system, CredentialingEntity.ProgramVersion, programVersionID, ['ID', 'ProgramID']),
        ]);
        if (subject == null) {
            throw new Error(`Subject ${subjectID} was not found.`);
        }
        if (version == null) {
            throw new Error(`Program version ${programVersionID} was not found.`);
        }
        const [program, organization] = await Promise.all([
            SpaceRecord.readOne<ProgramRow>(provider, system, CredentialingEntity.Program, version.ProgramID, ['ID', 'Name']),
            SpaceRecord.readOne<AccreditingOrganizationRow>(provider, system, CredentialingEntity.AccreditingOrganization, subject.AccreditingOrganizationID, ['ID', 'OrganizationID']),
        ]);
        if (program == null) {
            throw new Error(`Program ${version.ProgramID} was not found.`);
        }
        return {
            SubjectDisplayName: subject.DisplayName,
            ProgramName: program.Name,
            AccreditingOrganizationID: subject.AccreditingOrganizationID,
            CommonOrganizationID: organization?.OrganizationID ?? null,
        };
    }

    /** The loaded value of a changed ID column of a saved record; undefined when it is unchanged. */
    private static loadedText(record: CredentialingSpaceRecord, fieldName: string): string | null | undefined {
        const field = record.GetFieldByName(fieldName);
        if (field?.Dirty !== true) {
            return undefined;
        }
        const old: unknown = field.OldValue;
        return typeof old === 'string' ? old : null;
    }

    /** One row of `entityName` by ID, as the system user; null when there is none. */
    private static async readOne<T>(provider: IMetadataProvider, system: UserInfo, entityName: string, id: string, fields: string[]): Promise<T | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<T>(
            { EntityName: entityName, ExtraFilter: `ID = '${EscapeSQLString(id)}'`, Fields: fields, MaxRows: 1, ResultType: 'simple' },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading ${entityName} ${id} for its space failed: ${res.ErrorMessage}`);
        }
        return res.Results[0] ?? null;
    }

    private static messageOf(err: unknown): string {
        return err instanceof Error ? err.message : String(err);
    }
}
