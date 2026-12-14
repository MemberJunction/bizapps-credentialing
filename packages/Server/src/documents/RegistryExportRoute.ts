import { BaseEngine, BaseEngineRegistry, RunView, UserInfo, type IMetadataProvider } from '@memberjunction/core';
import { IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    CredentialRules,
    PublicVerificationRules,
    type CredentialStatus,
    type ProgramType,
    type Standing,
    type SubjectType,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingCredentialEntity } from '@mj-biz-apps/credentialing-entities';
import { CredentialingServices, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';

export type IssuingSource = mjBizAppsCredentialingCredentialEntity['IssuingSource'];

/** API key scope required to call the registry bulk export endpoint (FR-12.7 / FR-19.2). */
export const REGISTRY_EXPORT_SCOPE = 'registry:export';
/** Failure message returned when a request is not authenticated. */
export const REGISTRY_SIGN_IN_REQUIRED_REASON = 'Sign in to export the credential registry.';
/** Failure message returned when a request uses user auth instead of an MJ API key. */
export const REGISTRY_API_KEY_REQUIRED_REASON = 'Registry export requires an API key.';

const VALID_STATUSES: ReadonlySet<CredentialStatus> = new Set(['Active', 'Suspended', 'Revoked', 'Expired']);

/** Parsed filter options for a registry export request. */
export interface RegistryExportQuery {
    ProgramID: string | null;
    Statuses: ReadonlyArray<CredentialStatus> | null;
}

/** One credential row emitted to the registry export CSV (no application or reviewer content). */
export interface RegistryExportRow {
    AccreditingOrganizationID: string;
    ProgramID: string;
    CredentialNumber: string;
    SubjectName: string;
    SubjectType: SubjectType;
    Program: string;
    CertificateTitle: string;
    Status: CredentialStatus;
    Standing: Standing;
    IssuedOn: string;
    ExpiresOn: string;
    VersionLabel: string;
    IssuingSource: IssuingSource;
    ExternalIssuerName: string | null;
    ExternalReference: string | null;
    OrganizationName: string;
    /** The credential's public verification URL (absolute), or empty when it has no token. */
    VerificationURL: string;
}

/** Pluggable data reader for {@link RegistryExportRoute}, testable without a live database. */
export interface RegistryExportDataReader {
    ReadExportRows(
        provider: IMetadataProvider,
        caller: UserInfo,
        filter: RegistryExportQuery,
    ): Promise<ReadonlyArray<RegistryExportRow>>;
}

/** Scope authorization check + audit logger (backed by `CheckAPIKeyScopeAndLog` in production). */
export type RegistryScopeAuthorizer = (
    apiKeyId: string | undefined,
    scope: string,
    caller: UserInfo,
    usageDetails: { endpoint: string; method: string; ipAddress?: string; userAgent?: string },
) => Promise<{ Allowed: boolean; Reason?: string }>;

/** Normalized HTTP request inputs passed into {@link RegistryExportRoute.Handle}. */
export interface RegistryExportRequest {
    Caller: UserInfo | null;
    ApiKeyId: string | undefined;
    Query: Record<string, string | undefined>;
    Provider: IMetadataProvider;
    Endpoint: string;
    Method: string;
    IpAddress?: string;
    UserAgent?: string;
}

/** HTTP response produced by {@link RegistryExportRoute.Handle}. */
export interface RegistryExportResponse {
    StatusCode: number;
    Headers: Record<string, string>;
    Body: string;
}

interface MembershipOrgRow {
    AccreditingOrganizationID: string;
}

interface OrganizationRow {
    ID: string;
    Name: string;
}

interface ProgramRow {
    ID: string;
    AccreditingOrganizationID: string;
    Name: string;
    ProgramType: ProgramType;
}

interface SubjectRow {
    ID: string;
    AccreditingOrganizationID: string;
    DisplayName: string;
    SubjectType: SubjectType;
}

interface CredentialRow {
    ID: string;
    SubjectID: string;
    ProgramID: string;
    CredentialNumber: string;
    Status: CredentialStatus;
    Standing: Standing;
    IssuedOn: Date | string;
    ExpiresOn: Date | string;
    VersionLabel: string;
    IssuingSource: IssuingSource;
    ExternalIssuerName: string | null;
    ExternalReference: string | null;
    VerificationToken: string | null;
}

const CSV_HEADERS = [
    'CredentialNumber',
    'SubjectName',
    'SubjectType',
    'Program',
    'CertificateTitle',
    'Status',
    'Standing',
    'IssuedOn',
    'ExpiresOn',
    'VersionLabel',
    'IssuingSource',
    'ExternalIssuerName',
    'ExternalReference',
    'OrganizationName',
    'VerificationURL',
] as const;

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

function formatIsoDate(value: Date | string): string {
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
    }
    const trimmed = String(value ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
        return trimmed.slice(0, 10);
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? trimmed : parsed.toISOString().slice(0, 10);
}

/** Escapes one CSV cell per RFC 4180 while neutralizing spreadsheet formula prefixes. */
export function EscapeCsvCell(raw: string | null | undefined): string {
    let text = raw ?? '';
    if (FORMULA_PREFIX.test(text)) {
        text = `'${text}`;
    }
    if (text.includes(',') || text.includes('"') || text.includes('\n') || text.includes('\r')) {
        return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
}

/** Serializes registry rows to CSV (header row first). */
export function FormatRegistryCsv(rows: ReadonlyArray<RegistryExportRow>): string {
    const lines = [CSV_HEADERS.join(',')];
    for (const row of rows) {
        lines.push(
            [
                row.CredentialNumber,
                row.SubjectName,
                row.SubjectType,
                row.Program,
                row.CertificateTitle,
                row.Status,
                row.Standing,
                row.IssuedOn,
                row.ExpiresOn,
                row.VersionLabel,
                row.IssuingSource,
                row.ExternalIssuerName,
                row.ExternalReference,
                row.OrganizationName,
                row.VerificationURL,
            ]
                .map((cell) => EscapeCsvCell(cell))
                .join(','),
        );
    }
    return `${lines.join('\n')}\n`;
}

function sqlInList(ids: ReadonlyArray<string>): string {
    return ids.map((id) => `'${id.replace(/'/g, "''")}'`).join(', ');
}

/** Production {@link RegistryExportDataReader} running all queries strictly as `caller` (never bypassing RLS). */
export class DatabaseRegistryExportDataReader implements RegistryExportDataReader {
    public async ReadExportRows(
        provider: IMetadataProvider,
        caller: UserInfo,
        filter: RegistryExportQuery,
    ): Promise<ReadonlyArray<RegistryExportRow>> {
        const rv = RunView.FromMetadataProvider(provider);
        const [membershipsRes, orgsRes] = await rv.RunViews<MembershipOrgRow | OrganizationRow>(
            [
                {
                    EntityName: CredentialingEntity.OrganizationMembership,
                    ExtraFilter: `UserID = '${caller.ID.replace(/'/g, "''")}'`,
                    Fields: ['AccreditingOrganizationID'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                },
                {
                    EntityName: CredentialingEntity.AccreditingOrganization,
                    Fields: ['ID', 'Name'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                },
            ],
            caller,
        );
        if (!membershipsRes?.Success) {
            throw new Error(membershipsRes?.ErrorMessage ?? 'Failed to verify organization memberships.');
        }
        if (!orgsRes?.Success) {
            throw new Error(orgsRes?.ErrorMessage ?? 'Failed to read accrediting organizations.');
        }

        const membershipOrgIds = new Set(
            (membershipsRes.Results as MembershipOrgRow[]).map((m) => String(m.AccreditingOrganizationID).toLowerCase()),
        );
        const orgMap = new Map<string, OrganizationRow>();
        for (const org of orgsRes.Results as OrganizationRow[]) {
            if (membershipOrgIds.has(String(org.ID).toLowerCase())) {
                orgMap.set(String(org.ID).toLowerCase(), org);
            }
        }
        if (orgMap.size === 0) {
            return [];
        }

        const orgIdList = [...orgMap.values()].map((o) => o.ID);
        const programFilterParts = [`AccreditingOrganizationID IN (${sqlInList(orgIdList)})`];
        if (filter.ProgramID != null) {
            programFilterParts.push(`ID = '${filter.ProgramID.replace(/'/g, "''")}'`);
        }
        const [programsRes, subjectsRes] = await rv.RunViews<ProgramRow | SubjectRow>(
            [
                {
                    EntityName: CredentialingEntity.Program,
                    ExtraFilter: programFilterParts.join(' AND '),
                    Fields: ['ID', 'AccreditingOrganizationID', 'Name', 'ProgramType'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                },
                {
                    EntityName: CredentialingEntity.Subject,
                    ExtraFilter: `AccreditingOrganizationID IN (${sqlInList(orgIdList)})`,
                    Fields: ['ID', 'AccreditingOrganizationID', 'DisplayName', 'SubjectType'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                },
            ],
            caller,
        );
        if (!programsRes?.Success) {
            throw new Error(programsRes?.ErrorMessage ?? 'Failed to read programs.');
        }
        if (!subjectsRes?.Success) {
            throw new Error(subjectsRes?.ErrorMessage ?? 'Failed to read subjects.');
        }

        const programMap = new Map<string, ProgramRow>();
        for (const program of programsRes.Results as ProgramRow[]) {
            if (orgMap.has(String(program.AccreditingOrganizationID).toLowerCase())) {
                programMap.set(String(program.ID).toLowerCase(), program);
            }
        }
        const subjectMap = new Map<string, SubjectRow>();
        for (const subject of subjectsRes.Results as SubjectRow[]) {
            if (orgMap.has(String(subject.AccreditingOrganizationID).toLowerCase())) {
                subjectMap.set(String(subject.ID).toLowerCase(), subject);
            }
        }
        if (programMap.size === 0 || subjectMap.size === 0) {
            return [];
        }

        const programIds = [...programMap.values()].map((p) => p.ID);
        const credFilters = [`ProgramID IN (${sqlInList(programIds)})`];
        if (filter.Statuses != null && filter.Statuses.length > 0) {
            credFilters.push(`Status IN (${sqlInList(filter.Statuses)})`);
        }
        const credRes = await rv.RunView<CredentialRow>(
            {
                EntityName: CredentialingEntity.Credential,
                ExtraFilter: credFilters.join(' AND '),
                OrderBy: 'IssuedOn DESC, CredentialNumber ASC',
                Fields: [
                    'ID',
                    'SubjectID',
                    'ProgramID',
                    'CredentialNumber',
                    'Status',
                    'Standing',
                    'IssuedOn',
                    'ExpiresOn',
                    'VersionLabel',
                    'IssuingSource',
                    'ExternalIssuerName',
                    'ExternalReference',
                    'VerificationToken',
                ],
                ResultType: 'simple',
                IgnoreMaxRows: true,
            },
            caller,
        );
        if (!credRes.Success) {
            throw new Error(credRes.ErrorMessage ?? 'Failed to read credentials.');
        }

        const rows: RegistryExportRow[] = [];
        for (const cred of credRes.Results) {
            const program = programMap.get(String(cred.ProgramID).toLowerCase());
            const subject = subjectMap.get(String(cred.SubjectID).toLowerCase());
            if (program == null || subject == null) {
                continue;
            }
            if (!UUIDsEqual(program.AccreditingOrganizationID, subject.AccreditingOrganizationID)) {
                continue;
            }
            const org = orgMap.get(String(program.AccreditingOrganizationID).toLowerCase());
            if (org == null) {
                continue;
            }
            rows.push({
                AccreditingOrganizationID: org.ID,
                ProgramID: program.ID,
                CredentialNumber: cred.CredentialNumber,
                SubjectName: subject.DisplayName,
                SubjectType: subject.SubjectType,
                Program: program.Name,
                CertificateTitle: CredentialRules.CertificateTitle(program.ProgramType),
                Status: cred.Status,
                Standing: cred.Standing,
                IssuedOn: formatIsoDate(cred.IssuedOn),
                ExpiresOn: formatIsoDate(cred.ExpiresOn),
                VersionLabel: cred.VersionLabel,
                IssuingSource: cred.IssuingSource,
                ExternalIssuerName: cred.ExternalIssuerName ?? null,
                ExternalReference: cred.ExternalReference ?? null,
                OrganizationName: org.Name,
                VerificationURL: cred.VerificationToken != null && cred.VerificationToken.trim().length > 0
                    ? await CredentialingServices.PublicLink(PublicVerificationRules.VerificationPath(cred.VerificationToken))
                    : '',
            });
        }
        return rows;
    }
}

/** Default authorizer calling MJ's `CheckAPIKeyScopeAndLog` for `MJAPI` and logging every allow/deny. */
export const DefaultRegistryScopeAuthorizer: RegistryScopeAuthorizer = async (apiKeyId, scope, _caller, usageDetails) => {
    // Lazy import avoids triggering @memberjunction/server config initialization during non-server unit tests.
    const { CheckAPIKeyScopeAndLog } = await import('@memberjunction/server');
    const system = SystemUser.Get('Evaluating registry API key scope and logging usage');
    const apiKeysBase = BaseEngineRegistry.Instance.GetEngine<BaseEngine<unknown>>('APIKeysEngineBase');
    if (apiKeysBase != null && !apiKeysBase.Loaded) {
        await apiKeysBase.Config(false, system);
    }
    const result = await CheckAPIKeyScopeAndLog(
        apiKeyId,
        scope,
        system,
        {
            endpoint: usageDetails.endpoint,
            method: usageDetails.method,
            operationName: 'CredentialRegistryExport',
            ipAddress: usageDetails.ipAddress,
            userAgent: usageDetails.userAgent,
        },
        {
            applicationName: 'MJAPI',
            resource: '*',
            throwOnDenied: false,
        },
    );
    return {
        Allowed: result.Allowed,
        Reason: result.Reason,
    };
};

function jsonError(statusCode: number, message: string): RegistryExportResponse {
    return {
        StatusCode: statusCode,
        Headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
        },
        Body: JSON.stringify({ Message: message }),
    };
}

/**
 * Bulk CSV credential registry export (FR-12.7 / FR-19.2):
 * requires an MJ API key carrying the `registry:export` scope, filters optionally by
 * `programId` and `status`, and exports strictly the caller organization's credentials.
 */
export class RegistryExportRoute {
    public constructor(
        private readonly reader: RegistryExportDataReader = new DatabaseRegistryExportDataReader(),
        private readonly authorizer: RegistryScopeAuthorizer = DefaultRegistryScopeAuthorizer,
    ) {}

    public async Handle(request: RegistryExportRequest): Promise<RegistryExportResponse> {
        if (request.Caller == null) {
            return jsonError(401, REGISTRY_SIGN_IN_REQUIRED_REASON);
        }
        if (request.ApiKeyId == null || request.ApiKeyId.trim().length === 0) {
            return jsonError(403, REGISTRY_API_KEY_REQUIRED_REASON);
        }

        const scopeCheck = await this.authorizer(request.ApiKeyId, REGISTRY_EXPORT_SCOPE, request.Caller, {
            endpoint: request.Endpoint,
            method: request.Method,
            ipAddress: request.IpAddress,
            userAgent: request.UserAgent,
        });
        if (!scopeCheck.Allowed) {
            return jsonError(403, scopeCheck.Reason ?? `Access denied: missing scope ${REGISTRY_EXPORT_SCOPE}.`);
        }

        const parsedQuery = RegistryExportRoute.parseQuery(request.Query);
        if ('Error' in parsedQuery) {
            return jsonError(400, parsedQuery.Error);
        }

        const rows = await this.reader.ReadExportRows(request.Provider, request.Caller, parsedQuery);
        return {
            StatusCode: 200,
            Headers: {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': 'attachment; filename="credential-registry.csv"',
                'Cache-Control': 'private, no-store',
                'X-Content-Type-Options': 'nosniff',
            },
            Body: FormatRegistryCsv(rows),
        };
    }

    private static parseQuery(query: Record<string, string | undefined>): RegistryExportQuery | { Error: string } {
        const rawProgramId = query.programId?.trim();
        let programId: string | null = null;
        if (rawProgramId != null && rawProgramId.length > 0) {
            if (!IsValidUUID(rawProgramId)) {
                return { Error: 'The programId parameter must be a valid UUID.' };
            }
            programId = rawProgramId;
        }

        const rawStatus = query.status?.trim();
        let statuses: CredentialStatus[] | null = null;
        if (rawStatus != null && rawStatus.length > 0) {
            statuses = [];
            for (const part of rawStatus.split(',').map((s) => s.trim()).filter((s) => s.length > 0)) {
                if (!VALID_STATUSES.has(part as CredentialStatus)) {
                    return { Error: 'The status parameter must be Active, Suspended, Revoked, or Expired.' };
                }
                statuses.push(part as CredentialStatus);
            }
        }

        return { ProgramID: programId, Statuses: statuses };
    }
}
