import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    type DecisionScopeSiteView,
    type ScopeCandidateSite,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';

const COMMON_ORGANIZATIONS_ENTITY = 'MJ_BizApps_Common: Organizations';

/** Refusal when `SaveDecisionScope` is given an organization that is not an active child site of the applicant. */
export const NOT_SITE_OF_APPLICANT_REASON = 'This organization is not a site of the applicant.';

interface CommonChildOrgRow {
    ID: string;
    Name: string;
}

interface RawDecisionScopeRow {
    ID: string;
    OrganizationID: string;
    Label: string;
}

/**
 * Reads the active child organizations (`ParentID`) of an Organization subject's linked BizApps
 * Common organization as the system user. Returns `[]` for Person subjects or subjects without a
 * Common organization party link.
 */
export async function LoadScopeCandidates(
    subject: { SubjectType: string; PartyEntityID: string | null; PartyRecordID: string | null },
    provider: IMetadataProvider,
): Promise<ScopeCandidateSite[]> {
    if (
        subject.SubjectType !== 'Organization' ||
        subject.PartyEntityID == null ||
        subject.PartyRecordID == null ||
        !IsValidUUID(subject.PartyRecordID)
    ) {
        return [];
    }
    const commonOrgEntity = provider.EntityByName(COMMON_ORGANIZATIONS_ENTITY);
    if (commonOrgEntity == null || !UUIDsEqual(subject.PartyEntityID, commonOrgEntity.ID)) {
        return [];
    }
    const system = SystemUser.Get('Reading child site organizations for accreditation scope');
    const parentID = EscapeSQLString(subject.PartyRecordID);
    const res = await RunView.FromMetadataProvider(provider).RunView<CommonChildOrgRow>(
        {
            EntityName: COMMON_ORGANIZATIONS_ENTITY,
            ExtraFilter: `ParentID = '${parentID}' AND ID <> '${parentID}' AND Status = 'Active'`,
            Fields: ['ID', 'Name'],
            OrderBy: 'Name ASC',
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        },
        system,
    );
    if (!res.Success) {
        throw new Error(`Loading scope candidates failed: ${res.ErrorMessage ?? 'unknown error'}`);
    }
    return (res.Results ?? []).map((row) => ({
        OrganizationID: row.ID,
        Name: (row.Name ?? '').trim(),
    }));
}

/** Loads the saved `DecisionScope` rows for `decisionID`, ordered alphabetically by site label. */
export async function LoadDecisionScopeSites(
    decisionID: string,
    provider: IMetadataProvider,
    user: UserInfo,
): Promise<DecisionScopeSiteView[]> {
    const res = await RunView.FromMetadataProvider(provider).RunView<RawDecisionScopeRow>(
        {
            EntityName: CredentialingEntity.DecisionScope,
            ExtraFilter: `DecisionID = '${EscapeSQLString(decisionID)}'`,
            Fields: ['ID', 'OrganizationID', 'Label'],
            OrderBy: 'Label ASC, __mj_CreatedAt ASC',
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        },
        user,
    );
    if (!res.Success) {
        throw new Error(`Loading decision scope failed: ${res.ErrorMessage ?? 'unknown error'}`);
    }
    return (res.Results ?? []).map((row) => ({
        ScopeID: row.ID,
        OrganizationID: row.OrganizationID,
        Label: row.Label,
    }));
}
