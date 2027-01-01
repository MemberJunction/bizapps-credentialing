import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    GetReleaseQueueOperation,
    NOT_FOUND_REASON,
    type GetReleaseQueueInput,
    type HeldMessageView,
    type ReleaseQueue,
} from '@mj-biz-apps/credentialing-core';
import { MESSAGE_FIELDS, ProjectMessage, ReadRows, type MessageRow } from '../conversation/ConversationSupport.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';

/** The most held messages one read returns. */
const QUEUE_LIMIT = 200;

interface IDRow {
    ID: string;
}
interface ApplicationRow {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
}
interface SubjectRow {
    ID: string;
    DisplayName: string;
}
interface VersionRow {
    ID: string;
    Program: string | null;
    Label: string;
}
interface StandardRow {
    ID: string;
    Code: string;
}
interface AssignmentRow {
    ApplicationID: string;
    ReviewerUserID: string;
    ReviewerNumber: number;
}

/**
 * The staff release queue of one accrediting organization (FR-10.3): every `Held` message on its live
 * applications, oldest first, with the application it belongs to. Staff only, and only a member of
 * the organization; any other caller is told the organization was not found. Read as the system user
 * with the organization in every filter (the reviewer numbers come from assignments, which staff may
 * read, but one batch keeps the reads together).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetReleaseQueue)
export class GetReleaseQueueServerOperation extends GetReleaseQueueOperation {
    protected override async Authorize(_input: GetReleaseQueueInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(input: GetReleaseQueueInput, provider: IMetadataProvider, user: UserInfo): Promise<ReleaseQueue> {
        const orgID = input.AccreditingOrganizationID;
        if (orgID == null || !IsValidUUID(orgID) || !IsValidUUID(user.ID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const system = SystemUser.Get('Reading the staff release queue');
        const membership = await ReadRows<IDRow>(provider, system, {
            EntityName: CredentialingEntity.OrganizationMembership,
            ExtraFilter: `AccreditingOrganizationID = '${orgID}' AND UserID = '${user.ID}'`,
            Fields: ['ID'],
        });
        if (membership.length === 0) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const subjects = this.view(CredentialingEntity.Subject, provider);
        const applications = this.view(CredentialingEntity.Application, provider);
        const liveApps = `(SELECT a.ID FROM ${applications} a INNER JOIN ${subjects} s ON s.ID = a.SubjectID WHERE s.AccreditingOrganizationID = '${orgID}' AND a.IsHistorical = 0)`;
        const messages = await ReadRows<MessageRow>(provider, system, {
            EntityName: CredentialingEntity.ReviewMessage,
            ExtraFilter: `ReleaseState = 'Held' AND ApplicationID IN ${liveApps}`,
            Fields: MESSAGE_FIELDS,
            OrderBy: '__mj_CreatedAt ASC',
        }).then((rows) => rows.slice(0, QUEUE_LIMIT));
        if (messages.length === 0) {
            return { Held: [] };
        }
        const appIDs = [...new Set(messages.map((m) => m.ApplicationID.toLowerCase()))].map((id) => `'${id}'`).join(', ');
        const standardIDs = [...new Set(messages.map((m) => m.StandardID).filter((id): id is string => id != null).map((id) => id.toLowerCase()))];
        const [apps, subjectRows, versions, standards, assignments] = await Promise.all([
            ReadRows<ApplicationRow>(provider, system, { EntityName: CredentialingEntity.Application, ExtraFilter: `ID IN (${appIDs})`, Fields: ['ID', 'SubjectID', 'ProgramVersionID'] }),
            ReadRows<SubjectRow>(provider, system, { EntityName: CredentialingEntity.Subject, ExtraFilter: `ID IN (SELECT a.SubjectID FROM ${applications} a WHERE a.ID IN (${appIDs}))`, Fields: ['ID', 'DisplayName'] }),
            ReadRows<VersionRow>(provider, system, { EntityName: CredentialingEntity.ProgramVersion, ExtraFilter: `ID IN (SELECT a.ProgramVersionID FROM ${applications} a WHERE a.ID IN (${appIDs}))`, Fields: ['ID', 'Program', 'Label'] }),
            standardIDs.length === 0
                ? Promise.resolve<StandardRow[]>([])
                : ReadRows<StandardRow>(provider, system, { EntityName: CredentialingEntity.Standard, ExtraFilter: `ID IN (${standardIDs.map((id) => `'${id}'`).join(', ')})`, Fields: ['ID', 'Code'] }),
            ReadRows<AssignmentRow>(provider, system, { EntityName: CredentialingEntity.ReviewAssignment, ExtraFilter: `ApplicationID IN (${appIDs})`, Fields: ['ApplicationID', 'ReviewerUserID', 'ReviewerNumber'] }),
        ]);
        const appByID = new Map(apps.map((a) => [a.ID.toLowerCase(), a]));
        const subjectByID = new Map(subjectRows.map((s) => [s.ID.toLowerCase(), s]));
        const versionByID = new Map(versions.map((v) => [v.ID.toLowerCase(), v]));
        const codeByID = new Map(standards.map((s) => [s.ID.toLowerCase(), s.Code]));
        const held: HeldMessageView[] = messages.map((m) => {
            const app = appByID.get(m.ApplicationID.toLowerCase());
            const version = app != null ? versionByID.get(app.ProgramVersionID.toLowerCase()) : undefined;
            const numbers = new Map(
                assignments.filter((a) => UUIDsEqual(a.ApplicationID, m.ApplicationID)).map((a) => [a.ReviewerUserID.toLowerCase(), a.ReviewerNumber]),
            );
            return {
                ...ProjectMessage(m, { Audience: 'Staff' }, user.ID, numbers, new Map()),
                ApplicationID: m.ApplicationID,
                SubjectName: app != null ? (subjectByID.get(app.SubjectID.toLowerCase())?.DisplayName ?? '') : '',
                ProgramName: version != null ? `${version.Program ?? ''} (${version.Label})` : '',
                StandardCode: m.StandardID != null ? (codeByID.get(m.StandardID.toLowerCase()) ?? null) : null,
            };
        });
        return { Held: held };
    }

    private view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`The release queue needs the entity ${entityName}, and this server's metadata does not hold it.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
