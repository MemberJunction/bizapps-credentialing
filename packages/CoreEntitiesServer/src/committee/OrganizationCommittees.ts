import type { IMetadataProvider } from '@memberjunction/core';
import { IsValidUUID } from '@memberjunction/global';
import type { mjBizAppsCommitteesCommitteeEntity } from '@mj-biz-apps/committees-entities';
import { SystemUser } from '../guards/SystemUser.js';
import { InvitationSupport } from '../operations/InvitationSupport.js';

/** The committees entity, owned by BizApps Committees. */
const COMMITTEES_ENTITY = 'Committees: Committees';

/** The columns of a committee Credentialing's operations read. */
type CommitteeColumn = 'ID' | 'Name' | 'Status' | 'OrganizationID';

/**
 * BizApps Committees' committees as Credentialing's operations read them: as the system user, for an
 * organization the operation has already shown its caller to be staff of.
 *
 * No Credentialing role reads `Committees: Committees` in its own right. A committee is a subtype of a
 * Collaboration space, and Collaboration lets a role read a subtype only under the row filter it reads spaces
 * under; a staff member does not hold a seat on every committee of their organization. So the caller's
 * standing is decided first, from rows the caller reads (the accrediting organization, whose row filter is
 * the caller's own membership), and only then are the committees of that organization's Common organization
 * read here, and returned column by column.
 */
export class OrganizationCommittees {
    /** The committees a Common organization owns, by name. None for an ID that is not a UUID. */
    public static async Of<K extends CommitteeColumn>(
        commonOrganizationID: string,
        fields: K[],
        provider: IMetadataProvider,
    ): Promise<Pick<mjBizAppsCommitteesCommitteeEntity, K>[]> {
        if (!IsValidUUID(commonOrganizationID)) {
            return [];
        }
        const [rows] = await InvitationSupport.Read<Pick<mjBizAppsCommitteesCommitteeEntity, K>>(
            [{ EntityName: COMMITTEES_ENTITY, ExtraFilter: `OrganizationID = '${commonOrganizationID}'`, Fields: fields, OrderBy: 'Name ASC', IgnoreMaxRows: true, ResultType: 'simple' }],
            provider,
            SystemUser.Get('Reading the committees of an organization'),
            'committees of an organization',
        );
        return rows;
    }

    /**
     * One committee and the Common organization that owns it, or null when there is none with that ID. The
     * operation that asks has read its caller's accrediting organizations first, and finds the committee only
     * when one of them is the owner.
     */
    public static async Owner(committeeID: string, provider: IMetadataProvider): Promise<Pick<mjBizAppsCommitteesCommitteeEntity, 'ID' | 'OrganizationID'> | null> {
        if (!IsValidUUID(committeeID)) {
            return null;
        }
        const [rows] = await InvitationSupport.Read<Pick<mjBizAppsCommitteesCommitteeEntity, 'ID' | 'OrganizationID'>>(
            [{ EntityName: COMMITTEES_ENTITY, ExtraFilter: `ID = '${committeeID}'`, Fields: ['ID', 'OrganizationID'], MaxRows: 1, ResultType: 'simple' }],
            provider,
            SystemUser.Get('Reading a committee'),
            'committee',
        );
        return rows[0] ?? null;
    }
}
