import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_REVIEWER_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    GetRecordHistoryOperation,
    NOT_FOUND_REASON,
    type GetRecordHistoryInput,
    type GetRecordHistoryOutput,
    type RecordHistoryEntity,
    type RecordHistoryEntry,
    type RecordHistoryFieldChange,
} from '@mj-biz-apps/credentialing-core';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { InvitationSupport } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

const RECORD_CHANGES_ENTITY = 'MJ: Record Changes';
const USERS_ENTITY = 'MJ: Users';
const USER_ROLES_ENTITY = 'MJ: User Roles';

const ENTITY_NAME_BY_KEY: Record<RecordHistoryEntity, string> = {
    Application: CredentialingEntity.Application,
    Decision: CredentialingEntity.Decision,
    Standard: CredentialingEntity.Standard,
    Credential: CredentialingEntity.Credential,
};

const APPLICATION_FIELDS: readonly string[] = [
    'Status',
    'SubmittedAt',
    'StageEnteredAt',
    'CommitteeWindowClosesAt',
    'DecidedAt',
    'ClosedAt',
    'WithdrawnAt',
];

const DECISION_NON_STAFF_FIELDS: readonly string[] = ['Outcome', 'Conditions', 'EffectiveDate', 'Status'];
const DECISION_STAFF_FIELDS: readonly string[] = ['Outcome', 'Conditions', 'EffectiveDate', 'Status', 'LetterText', 'SignedAt', 'ReturnedAt', 'ReturnNote'];

const STANDARD_FIELDS: readonly string[] = [
    'Code',
    'Statement',
    'Guidance',
    'ResponseType',
    'IntakeMode',
    'EvaluationMode',
    'IsInterpretive',
    'IsEligibility',
    'IsNewForVersion',
    'EvidenceHint',
    'Sequence',
];

const CREDENTIAL_FIELDS: readonly string[] = ['CredentialNumber', 'VersionLabel', 'Status', 'IssuedOn', 'ExpiresOn'];

interface RecordChangeRow {
    ID: string;
    Type: 'Create' | 'Update' | 'Delete' | 'Snapshot';
    UserID: string | null;
    User: string | null;
    ChangedAt: Date | string;
    ChangesJSON: string | null;
    FullRecordJSON: string | null;
}

interface ChangeEntryJSON {
    field?: unknown;
    oldValue?: unknown;
    newValue?: unknown;
}

interface UserDisplayRow {
    ID: string;
    Name: string | null;
    FirstName: string | null;
    LastName: string | null;
    Email: string;
}

interface UserIDRow {
    UserID: string;
}

interface UserRoleRow {
    UserID: string;
    Role: string;
}

interface DecisionParentRow {
    ID: string;
    ApplicationID: string;
}

interface StandingContext {
    EntityName: string;
    IsStaffViewer: boolean;
    AllowedFields: readonly string[];
    AccreditingOrganizationID: string | null;
    SubjectID: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value != null && !Array.isArray(value);
}

function formatScalar(value: unknown): string | null {
    if (value == null) return null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    return JSON.stringify(value);
}

function extractFields(row: RecordChangeRow, allowed: readonly string[]): RecordHistoryFieldChange[] {
    const allowedSet = new Set(allowed);
    const out: RecordHistoryFieldChange[] = [];

    if (row.Type === 'Update' && row.ChangesJSON != null && row.ChangesJSON.trim().length > 0) {
        let parsed: unknown;
        try {
            parsed = JSON.parse(row.ChangesJSON);
        } catch {
            return out;
        }
        if (!isRecord(parsed)) return out;
        for (const fieldName of allowed) {
            const entry = parsed[fieldName] as ChangeEntryJSON | undefined;
            if (entry == null || !isRecord(entry)) continue;
            const name = typeof entry.field === 'string' && allowedSet.has(entry.field) ? entry.field : fieldName;
            out.push({
                Name: name,
                From: formatScalar(entry.oldValue),
                To: formatScalar(entry.newValue),
            });
        }
        return out;
    }

    if (row.Type === 'Create' && row.FullRecordJSON != null && row.FullRecordJSON.trim().length > 0) {
        let parsed: unknown;
        try {
            parsed = JSON.parse(row.FullRecordJSON);
        } catch {
            return out;
        }
        if (!isRecord(parsed)) return out;
        for (const fieldName of allowed) {
            const formatted = formatScalar(parsed[fieldName]);
            if (formatted != null && formatted.length > 0) {
                out.push({ Name: fieldName, From: null, To: formatted });
            }
        }
    }

    return out;
}

/**
 * Server body of `Credentialing.GetRecordHistory` (FRD FR-2.10, NFR-2.2):
 * - Enforces the frozen allowlist of four entities (`Application`, `Decision`, `Standard`, `Credential`);
 * - Establishes caller standing on the record itself before reading platform change rows;
 * - Reads `MJ: Record Changes` as the system user (no credentialing role holds permission there);
 * - Projects only per-entity allowlisted fields (never letter text diffs for non-staff);
 * - Returns user display names to staff viewers and role labels (`Staff`, `Committee`, `Signatory`,
 *   `Applicant`, `Reviewer`, `System`) to non-staff viewers.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetRecordHistory)
export class GetRecordHistoryServerOperation extends GetRecordHistoryOperation {
    protected override async Authorize(_input: GetRecordHistoryInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: GetRecordHistoryInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetRecordHistoryOutput> {
        if (typeof input.Entity !== 'string' || !(input.Entity in ENTITY_NAME_BY_KEY)) {
            OperationSupport.Refuse('Change history is available only for applications, decisions, standards, and credentials.');
        }
        if (input.RecordID == null || !IsValidUUID(input.RecordID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const standing = await this.checkStanding(input.Entity, input.RecordID, provider, user);
        const entityInfo = provider.EntityByName(standing.EntityName);
        if (entityInfo == null) {
            throw new Error(`GetRecordHistory could not find entity ${standing.EntityName}.`);
        }

        const system = SystemUser.Get('Reading allowlisted record change history after standing check');
        const canonicalKey = CompositeKey.FromID(input.RecordID).ToRecordID();
        const rv = RunView.FromMetadataProvider(provider);
        const changesRes = await rv.RunView<RecordChangeRow>(
            {
                EntityName: RECORD_CHANGES_ENTITY,
                ExtraFilter:
                    `EntityID = '${EscapeSQLString(entityInfo.ID)}' ` +
                    `AND RecordID IN ('${EscapeSQLString(canonicalKey)}', '${EscapeSQLString(input.RecordID)}') ` +
                    `AND Type IN ('Create', 'Update')`,
                Fields: ['ID', 'Type', 'UserID', 'User', 'ChangedAt', 'ChangesJSON', 'FullRecordJSON'],
                OrderBy: 'ChangedAt DESC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!changesRes.Success) {
            throw new Error(`Reading record change history failed: ${changesRes.ErrorMessage ?? 'unknown error'}`);
        }

        const rawRows = changesRes.Results ?? [];
        const projectedRows = rawRows
            .map((row) => ({ row, fields: extractFields(row, standing.AllowedFields) }))
            .filter((item) => item.fields.length > 0);

        if (projectedRows.length === 0) {
            return { Changes: [] };
        }

        const userIDs = [
            ...new Set(
                projectedRows
                    .map((p) => p.row.UserID)
                    .filter((id): id is string => id != null && IsValidUUID(id) && !UUIDsEqual(id, system.ID)),
            ),
        ];

        const actorLabelByUserID = standing.IsStaffViewer
            ? await this.loadStaffActorNames(userIDs, provider, system)
            : await this.loadRoleLabels(userIDs, standing, provider, system);

        const changes: RecordHistoryEntry[] = projectedRows.map(({ row, fields }) => {
            const changedAt = row.ChangedAt instanceof Date ? row.ChangedAt.toISOString() : new Date(row.ChangedAt).toISOString();
            const changedBy = this.actorLabel(row, system.ID, standing.IsStaffViewer, actorLabelByUserID);
            return {
                ChangedAt: changedAt,
                ChangedBy: changedBy,
                Fields: fields,
            };
        });

        return { Changes: changes };
    }

    private async checkStanding(
        entityKey: RecordHistoryEntity,
        recordID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<StandingContext> {
        switch (entityKey) {
            case 'Application': {
                const access = await ReviewAccess.Application(recordID, provider, user);
                ReviewAccess.Require(access, 'Staff', 'Committee', 'Signatory');
                const isStaff = access.Standings.some((s) => s.Audience === 'Staff');
                return {
                    EntityName: ENTITY_NAME_BY_KEY.Application,
                    IsStaffViewer: isStaff,
                    AllowedFields: APPLICATION_FIELDS,
                    AccreditingOrganizationID: access.Subject.AccreditingOrganizationID,
                    SubjectID: access.Subject.ID,
                };
            }
            case 'Decision': {
                const system = SystemUser.Get('Resolving decision application for change history standing');
                const decRes = await RunView.FromMetadataProvider(provider).RunView<DecisionParentRow>(
                    {
                        EntityName: CredentialingEntity.Decision,
                        ExtraFilter: `ID = '${EscapeSQLString(recordID)}'`,
                        Fields: ['ID', 'ApplicationID'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    system,
                );
                if (!decRes.Success) {
                    throw new Error(`Reading decision failed: ${decRes.ErrorMessage ?? 'unknown error'}`);
                }
                const dec = decRes.Results[0];
                if (dec == null) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                const access = await ReviewAccess.Application(dec.ApplicationID, provider, user);
                ReviewAccess.Require(access, 'Staff', 'Committee', 'Signatory');
                const isStaff = access.Standings.some((s) => s.Audience === 'Staff');
                return {
                    EntityName: ENTITY_NAME_BY_KEY.Decision,
                    IsStaffViewer: isStaff,
                    AllowedFields: isStaff ? DECISION_STAFF_FIELDS : DECISION_NON_STAFF_FIELDS,
                    AccreditingOrganizationID: access.Subject.AccreditingOrganizationID,
                    SubjectID: access.Subject.ID,
                };
            }
            case 'Standard': {
                if (!OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE)) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
                    {
                        EntityName: CredentialingEntity.Standard,
                        ExtraFilter: `ID = '${EscapeSQLString(recordID)}'`,
                        Fields: ['ID'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    user,
                );
                if (!res.Success || res.Results.length === 0) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                return {
                    EntityName: ENTITY_NAME_BY_KEY.Standard,
                    IsStaffViewer: true,
                    AllowedFields: STANDARD_FIELDS,
                    AccreditingOrganizationID: null,
                    SubjectID: null,
                };
            }
            case 'Credential': {
                if (!OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE)) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
                    {
                        EntityName: CredentialingEntity.Credential,
                        ExtraFilter: `ID = '${EscapeSQLString(recordID)}'`,
                        Fields: ['ID'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    user,
                );
                if (!res.Success || res.Results.length === 0) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                return {
                    EntityName: ENTITY_NAME_BY_KEY.Credential,
                    IsStaffViewer: true,
                    AllowedFields: CREDENTIAL_FIELDS,
                    AccreditingOrganizationID: null,
                    SubjectID: null,
                };
            }
        }
    }

    private async loadStaffActorNames(
        userIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Map<string, string>> {
        const names = new Map<string, string>();
        if (userIDs.length === 0) return names;
        const inList = userIDs.map((id) => `'${EscapeSQLString(id)}'`).join(',');
        const res = await RunView.FromMetadataProvider(provider).RunView<UserDisplayRow>(
            {
                EntityName: USERS_ENTITY,
                ExtraFilter: `ID IN (${inList})`,
                Fields: ['ID', 'Name', 'FirstName', 'LastName', 'Email'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading user names failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        for (const u of res.Results ?? []) {
            names.set(u.ID.toLowerCase(), InvitationSupport.FormatPersonName(u));
        }
        return names;
    }

    private async loadRoleLabels(
        userIDs: readonly string[],
        standing: StandingContext,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Map<string, string>> {
        const labels = new Map<string, string>();
        if (userIDs.length === 0) return labels;

        const inList = userIDs.map((id) => `'${EscapeSQLString(id)}'`).join(',');
        const rv = RunView.FromMetadataProvider(provider);
        const [memRes, sigRes, contactRes, rolesRes] = await rv.RunViews<UserIDRow | UserRoleRow>(
            [
                standing.AccreditingOrganizationID != null
                    ? {
                          EntityName: CredentialingEntity.OrganizationMembership,
                          ExtraFilter: `AccreditingOrganizationID = '${EscapeSQLString(standing.AccreditingOrganizationID)}' AND UserID IN (${inList})`,
                          Fields: ['UserID'],
                          IgnoreMaxRows: true,
                          SkipTotalRowCount: true,
                          ResultType: 'simple',
                      }
                    : { EntityName: CredentialingEntity.OrganizationMembership, ExtraFilter: '1 = 0', Fields: ['UserID'], MaxRows: 0, ResultType: 'simple' },
                standing.AccreditingOrganizationID != null
                    ? {
                          EntityName: CredentialingEntity.OrganizationSignatory,
                          ExtraFilter: `AccreditingOrganizationID = '${EscapeSQLString(standing.AccreditingOrganizationID)}' AND UserID IN (${inList})`,
                          Fields: ['UserID'],
                          IgnoreMaxRows: true,
                          SkipTotalRowCount: true,
                          ResultType: 'simple',
                      }
                    : { EntityName: CredentialingEntity.OrganizationSignatory, ExtraFilter: '1 = 0', Fields: ['UserID'], MaxRows: 0, ResultType: 'simple' },
                standing.SubjectID != null
                    ? {
                          EntityName: CredentialingEntity.SubjectContact,
                          ExtraFilter: `SubjectID = '${EscapeSQLString(standing.SubjectID)}' AND UserID IN (${inList})`,
                          Fields: ['UserID'],
                          IgnoreMaxRows: true,
                          SkipTotalRowCount: true,
                          ResultType: 'simple',
                      }
                    : { EntityName: CredentialingEntity.SubjectContact, ExtraFilter: '1 = 0', Fields: ['UserID'], MaxRows: 0, ResultType: 'simple' },
                {
                    EntityName: USER_ROLES_ENTITY,
                    ExtraFilter: `UserID IN (${inList})`,
                    Fields: ['UserID', 'Role'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );

        const members = new Set((memRes.Success ? (memRes.Results as UserIDRow[]) : []).map((r) => r.UserID.toLowerCase()));
        const signatories = new Set((sigRes.Success ? (sigRes.Results as UserIDRow[]) : []).map((r) => r.UserID.toLowerCase()));
        const contacts = new Set((contactRes.Success ? (contactRes.Results as UserIDRow[]) : []).map((r) => r.UserID.toLowerCase()));
        const rolesByUser = new Map<string, Set<string>>();
        for (const r of rolesRes.Success ? (rolesRes.Results as UserRoleRow[]) : []) {
            const key = r.UserID.toLowerCase();
            let set = rolesByUser.get(key);
            if (set == null) {
                set = new Set<string>();
                rolesByUser.set(key, set);
            }
            set.add(r.Role);
        }

        for (const uid of userIDs) {
            const key = uid.toLowerCase();
            const roles = rolesByUser.get(key) ?? new Set<string>();
            if (members.has(key)) {
                labels.set(key, 'Staff');
            } else if (contacts.has(key)) {
                labels.set(key, 'Applicant');
            } else if (signatories.has(key)) {
                labels.set(key, 'Signatory');
            } else if (roles.has(CREDENTIALING_COMMITTEE_ROLE)) {
                labels.set(key, 'Committee');
            } else if (roles.has(CREDENTIALING_REVIEWER_ROLE)) {
                labels.set(key, 'Reviewer');
            } else {
                labels.set(key, 'Staff');
            }
        }
        return labels;
    }

    private actorLabel(
        row: RecordChangeRow,
        systemUserID: string,
        isStaffViewer: boolean,
        labelsByUserID: ReadonlyMap<string, string>,
    ): string {
        if (row.UserID == null || UUIDsEqual(row.UserID, systemUserID) || row.User?.trim() === 'System') {
            return 'System';
        }
        const key = row.UserID.toLowerCase();
        const found = labelsByUserID.get(key);
        if (found != null) {
            return found;
        }
        return isStaffViewer ? (row.User?.trim() || 'Staff') : 'Staff';
    }
}
