import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    GetCredentialsOperation,
    type GetCredentialsInput,
    type GetCredentialsOutput,
} from '@mj-biz-apps/credentialing-core';
import { CREDENTIAL_LIST_FIELDS, CredentialAccess, STATUS_CHANGE_FIELDS, type CredentialListRow, type StatusChangeRow } from '../decisions/CredentialSupport.js';
import { InvitationSupport } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

const CREDENTIALS_PAGE_SIZE = 50;

/** A subject's display name. */
interface SubjectNameRow {
    ID: string;
    DisplayName: string;
}

/**
 * Lists an accrediting organization's credentials for its staff (review plan Task 14), newest issue
 * first, paged at 50, each with the status changes the rules allow and its status history. Read as the
 * staff member, whose row filter admits only their organizations' subjects.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetCredentials)
export class GetCredentialsServerOperation extends GetCredentialsOperation {
    protected override async Authorize(_input: GetCredentialsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(input: GetCredentialsInput, provider: IMetadataProvider, user: UserInfo): Promise<GetCredentialsOutput> {
        const org = await InvitationSupport.LoadStaffOrganization(input.AccreditingOrganizationID, provider, user);
        const page = Number.isInteger(input.Page) && input.Page >= 1 ? input.Page : 1;
        const subjects = GetCredentialsServerOperation.view(CredentialingEntity.Subject, provider);
        const ofOrganization = `SubjectID IN (SELECT s.ID FROM ${subjects} s WHERE s.AccreditingOrganizationID = '${org.ID}')`;
        const rv = RunView.FromMetadataProvider(provider);
        const credentials = await rv.RunView<CredentialListRow>(
            {
                EntityName: CredentialingEntity.Credential,
                ExtraFilter: ofOrganization,
                Fields: CREDENTIAL_LIST_FIELDS,
                OrderBy: 'IssuedOn DESC, CredentialNumber ASC',
                StartRow: (page - 1) * CREDENTIALS_PAGE_SIZE,
                MaxRows: CREDENTIALS_PAGE_SIZE,
                ResultType: 'simple',
            },
            user,
        );
        if (!credentials.Success) {
            throw new Error(`Listing credentials failed: ${credentials.ErrorMessage ?? 'unknown error'}`);
        }
        const rows = credentials.Results ?? [];
        const ids = rows.map((r) => `'${r.ID}'`).join(', ') || 'NULL';
        const subjectIDs = [...new Set(rows.map((r) => `'${r.SubjectID}'`))].join(', ') || 'NULL';
        const [names, changes] = await rv.RunViews<SubjectNameRow | StatusChangeRow>(
            [
                { EntityName: CredentialingEntity.Subject, ExtraFilter: `ID IN (${subjectIDs})`, Fields: ['ID', 'DisplayName'], ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true },
                { EntityName: CredentialingEntity.CredentialStatusChange, ExtraFilter: `CredentialID IN (${ids})`, Fields: STATUS_CHANGE_FIELDS, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true },
            ],
            user,
        );
        if (!names.Success || !changes.Success) {
            throw new Error(`Listing credentials failed: ${names.ErrorMessage ?? changes.ErrorMessage ?? 'unknown error'}`);
        }
        const nameByID = new Map((names.Results as SubjectNameRow[]).map((n) => [n.ID.toLowerCase(), n.DisplayName]));
        const history = changes.Results as StatusChangeRow[];
        return {
            Credentials: rows.map((r) => CredentialAccess.StaffView(r, nameByID.get(r.SubjectID.toLowerCase()) ?? '', history)),
            Total: credentials.TotalRowCount ?? rows.length,
            Page: page,
            PageSize: CREDENTIALS_PAGE_SIZE,
        };
    }

    private static view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`GetCredentials needs the entity ${entityName}, and this server's metadata does not hold it.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
