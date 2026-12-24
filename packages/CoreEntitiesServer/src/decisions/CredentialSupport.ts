import { LogError, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_APPLICANT_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialRules,
    NOT_FOUND_REASON,
    type CredentialStatus,
    type CredentialStatusChangeView,
    type ManualCredentialStatus,
    type StaffCredentialView,
    type Standing,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingCredentialEntity, mjBizAppsCredentialingSubjectEntity } from '@mj-biz-apps/credentialing-entities';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { IsoStringOrNull } from '../operations/PipelineSupport.js';
import { FormatDateOnlyIso } from './DecisionProjection.js';

/** How a user stands toward one credential: a contact of its subject, staff of its subject's organization, or both. */
export interface CredentialStanding {
    Credential: mjBizAppsCredentialingCredentialEntity;
    Subject: mjBizAppsCredentialingSubjectEntity;
    IsContact: boolean;
    IsStaff: boolean;
}

/** A credential row as the staff list reads it. */
export interface CredentialListRow {
    ID: string;
    SubjectID: string;
    Program: string;
    CredentialNumber: string;
    VersionLabel: string;
    Status: CredentialStatus;
    Standing: Standing;
    IssuedOn: Date | string;
    ExpiresOn: Date | string;
    IssuingApplicationID: string | null;
}

/** A status-change row as the staff list reads it. */
export interface StatusChangeRow {
    CredentialID: string;
    ChangeKind: 'Status' | 'Standing';
    FromStatus: string;
    ToStatus: string;
    Reason: string;
    ChangedAt: Date | string;
    ChangedByUser: string | null;
}

/** The manual changes `CredentialRules.CanChangeStatus` is asked about, in the order a screen offers them. */
const MANUAL_STATUSES: readonly ManualCredentialStatus[] = ['Suspended', 'Active', 'Revoked'];

/** All standing values in display order. */
const STANDINGS: readonly Standing[] = ['Full', 'Conditional', 'Probation'];

/** An ID-only row. */
interface IDRow {
    ID: string;
}

/**
 * Who may act on a credential (review plan Task 14). A credential may have no application (an imported
 * one), so standing is decided from its subject: a contact holding `Credentialing Applicant`, or a member
 * of the subject's accrediting organization holding `Credentialing Staff`. The rows are read as the
 * system user, by the credential's ID and the caller's own user ID; a credential the caller has no
 * standing on refuses exactly as one that does not exist.
 */
export class CredentialAccess {
    public static async Load(credentialID: string, provider: IMetadataProvider, user: UserInfo): Promise<CredentialStanding> {
        if (credentialID == null || !IsValidUUID(credentialID) || user == null || !IsValidUUID(user.ID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const system = SystemUser.Get('Deciding the standing of a user on a credential');
        const subjects = CredentialAccess.view(CredentialingEntity.Subject, provider);
        const credentials = CredentialAccess.view(CredentialingEntity.Credential, provider);
        const subjectOf = `(SELECT c.SubjectID FROM ${credentials} c WHERE c.ID = '${credentialID}')`;
        const params: RunViewParams[] = [
            { EntityName: CredentialingEntity.Credential, ExtraFilter: `ID = '${credentialID}'`, ResultType: 'entity_object', MaxRows: 1, SkipTotalRowCount: true },
            { EntityName: CredentialingEntity.Subject, ExtraFilter: `ID IN ${subjectOf}`, ResultType: 'entity_object', MaxRows: 1, SkipTotalRowCount: true },
            { EntityName: CredentialingEntity.SubjectContact, ExtraFilter: `UserID = '${user.ID}' AND SubjectID IN ${subjectOf}`, Fields: ['ID'], ResultType: 'simple', MaxRows: 1, SkipTotalRowCount: true },
            {
                EntityName: CredentialingEntity.OrganizationMembership,
                ExtraFilter: `UserID = '${user.ID}' AND AccreditingOrganizationID IN (SELECT s.AccreditingOrganizationID FROM ${subjects} s WHERE s.ID IN ${subjectOf})`,
                Fields: ['ID'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
        ];
        const results = await RunView.FromMetadataProvider(provider).RunViews<mjBizAppsCredentialingCredentialEntity | mjBizAppsCredentialingSubjectEntity | IDRow>(params, system);
        if (results.some((r) => !r.Success)) {
            LogError(`CredentialAccess: reading the standing on credential ${credentialID} failed: ${results.find((r) => !r.Success)?.ErrorMessage ?? 'unknown error'}`);
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const credential = results[0].Results[0] as mjBizAppsCredentialingCredentialEntity | undefined;
        const subject = results[1].Results[0] as mjBizAppsCredentialingSubjectEntity | undefined;
        if (credential == null || subject == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const isContact = results[2].Results.length > 0 && OperationSupport.HoldsRole(user, CREDENTIALING_APPLICANT_ROLE);
        const isStaff = results[3].Results.length > 0 && OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
        if (!isContact && !isStaff) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return { Credential: credential, Subject: subject, IsContact: isContact, IsStaff: isStaff };
    }

    /** The manual status changes the rules allow from `status` (a reason is supplied, so only the machine decides). */
    public static AllowedChanges(status: CredentialStatus): ManualCredentialStatus[] {
        return MANUAL_STATUSES.filter((to) => CredentialRules.CanChangeStatus(status, to, 'reason').Allowed);
    }

    /** The standing changes `CredentialRules.CanChangeStanding` allows for `status` and `standing`. */
    public static AllowedStandingChanges(status: CredentialStatus, standing: Standing): Standing[] {
        return STANDINGS.filter((to) => CredentialRules.CanChangeStanding(status, standing, to, 'reason').Allowed);
    }

    /** One credential as the staff list shows it, with its status and standing history (newest first). */
    public static StaffView(row: CredentialListRow, subjectName: string, history: readonly StatusChangeRow[]): StaffCredentialView {
        const standing = row.Standing ?? 'Full';
        const changes: CredentialStatusChangeView[] = history
            .filter((h) => UUIDsEqual(h.CredentialID, row.ID))
            .map((h): CredentialStatusChangeView => ({
                ChangeKind: h.ChangeKind === 'Standing' ? 'Standing' : 'Status',
                FromStatus: h.FromStatus,
                ToStatus: h.ToStatus,
                Reason: h.Reason,
                ChangedAt: IsoStringOrNull(h.ChangedAt) ?? '',
                ChangedByName: h.ChangedByUser != null && h.ChangedByUser.trim().length > 0 ? h.ChangedByUser : null,
            }))
            .sort((a, b) => b.ChangedAt.localeCompare(a.ChangedAt));
        return {
            CredentialID: row.ID,
            SubjectID: row.SubjectID,
            SubjectName: subjectName,
            ProgramName: row.Program,
            CredentialNumber: row.CredentialNumber,
            VersionLabel: row.VersionLabel,
            Status: row.Status,
            Standing: standing,
            IssuedOn: FormatDateOnlyIso(row.IssuedOn) ?? '',
            ExpiresOn: FormatDateOnlyIso(row.ExpiresOn) ?? '',
            IssuingApplicationID: row.IssuingApplicationID,
            AllowedChanges: CredentialAccess.AllowedChanges(row.Status),
            AllowedStandingChanges: CredentialAccess.AllowedStandingChanges(row.Status, standing),
            History: changes,
        };
    }

    private static view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`CredentialAccess needs the entity ${entityName}, and this server's metadata does not hold it.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}

export { MintVerificationToken } from './VerificationToken.js';

/** The fields the staff credential list reads. */
export const CREDENTIAL_LIST_FIELDS: string[] = ['ID', 'SubjectID', 'Program', 'CredentialNumber', 'VersionLabel', 'Status', 'Standing', 'IssuedOn', 'ExpiresOn', 'IssuingApplicationID'];

/** The fields the staff credential list reads of each status change. */
export const STATUS_CHANGE_FIELDS: string[] = ['CredentialID', 'ChangeKind', 'FromStatus', 'ToStatus', 'Reason', 'ChangedAt', 'ChangedByUser'];
