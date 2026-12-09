import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, UUIDMap } from '@memberjunction/global';
import { CREDENTIALING_SPACE_TYPES } from '@mj-biz-apps/credentialing-core';

const SPACE_TYPES_ENTITY = 'MJ_BizApps_Collaboration: Space Types';
const SPACE_ROLE_TYPES_ENTITY = 'MJ_BizApps_Collaboration: Space Role Types';

/**
 * The MJ role a subject contact's user holds for Collaboration's own entities (the other half of reading an
 * application through its space's seats). Granted by `SubjectContactEntityServer` when a contact is linked.
 */
export const SPACE_PARTICIPANT_ROLE = 'Space Participant';

/** The seat roles Credentialing writes. */
export type CredentialingSeatRole = 'owner' | 'member' | 'client-member';

/** One Collaboration lookup table, both ways. */
export interface CollaborationCodeTable {
    /** IDs by code. */
    readonly IDByCode: ReadonlyMap<string, string>;
    /** Codes by ID (UUID-safe). */
    readonly CodeByID: UUIDMap<string>;
}

interface IDCodeRow {
    ID: string;
    Code: string;
}

/** Tables kept per provider (MJAPI gives each request its own), so a request reads each table once. */
const spaceTypeTables = new WeakMap<IMetadataProvider, CollaborationCodeTable>();
const roleTypeTables = new WeakMap<IMetadataProvider, CollaborationCodeTable>();

/**
 * Collaboration's space types and seat roles, read as the system user. The one place Credentialing resolves a space
 * type or seat role between its code and its ID.
 */
export class CollaborationCodes {
    /** The Credentialing space types (`CREDENTIALING_SPACE_TYPES`), both ways. */
    public static async SpaceTypes(provider: IMetadataProvider, system: UserInfo): Promise<CollaborationCodeTable> {
        const filter = `Code IN (${Object.values(CREDENTIALING_SPACE_TYPES)
            .map((code) => `'${EscapeSQLString(code)}'`)
            .join(', ')})`;
        return CollaborationCodes.table(spaceTypeTables, SPACE_TYPES_ENTITY, 'space types', filter, provider, system);
    }

    /** Every seat role (Credentialing's and any other a seat may hold), both ways. */
    public static async RoleTypes(provider: IMetadataProvider, system: UserInfo): Promise<CollaborationCodeTable> {
        return CollaborationCodes.table(roleTypeTables, SPACE_ROLE_TYPES_ENTITY, 'seat roles', null, provider, system);
    }

    /** The ID of the Credentialing space type `code`; throws when Collaboration holds no such type. */
    public static async SpaceTypeID(code: string, provider: IMetadataProvider, system: UserInfo): Promise<string> {
        const id = (await CollaborationCodes.SpaceTypes(provider, system)).IDByCode.get(code);
        if (id == null) {
            throw new Error(`The Collaboration space type "${code}" is not set up.`);
        }
        return id;
    }

    /** The ID of the seat role `code`; throws when Collaboration holds no such role. */
    public static async RoleTypeID(code: CredentialingSeatRole, provider: IMetadataProvider, system: UserInfo): Promise<string> {
        const id = (await CollaborationCodes.RoleTypes(provider, system)).IDByCode.get(code);
        if (id == null) {
            throw new Error(`The Collaboration seat role "${code}" is not set up.`);
        }
        return id;
    }

    /** The code of the seat role `roleTypeID`; throws when Collaboration holds no such role. */
    public static async RoleCode(roleTypeID: string, provider: IMetadataProvider, system: UserInfo): Promise<string> {
        const code = (await CollaborationCodes.RoleTypes(provider, system)).CodeByID.Get(roleTypeID);
        if (code == null) {
            throw new Error(`Seat role ${roleTypeID} was not found.`);
        }
        return code;
    }

    private static async table(
        cache: WeakMap<IMetadataProvider, CollaborationCodeTable>,
        entityName: string,
        label: string,
        filter: string | null,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<CollaborationCodeTable> {
        const known = cache.get(provider);
        if (known != null) {
            return known;
        }
        const res = await RunView.FromMetadataProvider(provider).RunView<IDCodeRow>(
            {
                EntityName: entityName,
                ExtraFilter: filter ?? undefined,
                Fields: ['ID', 'Code'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading the Collaboration ${label} failed: ${res.ErrorMessage}`);
        }
        const idByCode = new Map<string, string>();
        const codeByID = new UUIDMap<string>();
        for (const row of res.Results ?? []) {
            const code = row.Code.trim().toLowerCase();
            idByCode.set(code, row.ID);
            codeByID.Set(row.ID, code);
        }
        const table: CollaborationCodeTable = { IDByCode: idByCode, CodeByID: codeByID };
        cache.set(provider, table);
        return table;
    }
}
