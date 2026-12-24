import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    BindingRules,
    CredentialingEntity,
    NOT_FOUND_REASON,
    type BindingSourceMode,
    type BindingSourceType,
    type BindingStandardView,
    type BindingView,
    type DryRunOutcome,
    type IntakeMode,
    type SourceStatus,
    type VersionStatus,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingResponseSourceEntity } from '@mj-biz-apps/credentialing-entities';
import { BindableQueryStore, type BindableQueryDetail } from '../bindings/BindableQueryStore.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';

const PURPOSE = 'Reading bindable query metadata for Data Bindings';

export interface AuthorizedProgramRow {
    ID: string;
    AccreditingOrganizationID: string;
    Name: string;
}

export interface AuthorizedVersionRow {
    ID: string;
    ProgramID: string;
    Status: VersionStatus;
    Label: string;
}

export interface AuthorizedStandardRow {
    ID: string;
    ProgramVersionID: string;
    Code: string;
    Statement: string;
    IntakeMode: IntakeMode;
    Sequence: number;
}

interface BindingSourceRow {
    ID: string;
    StandardID: string;
    ProgramVersionID: string;
    SourceType: BindingSourceType;
    Mode: BindingSourceMode;
    Status: SourceStatus;
    Rank: number;
    Sequence: number;
    DocumentRequirementID: string | null;
    QueryID: string | null;
    ResultField: string | null;
    PartyParameter: string | null;
    LastDryRunAt: Date | string | null;
    LastDryRunOutcome: DryRunOutcome | null;
    LastDryRunNote: string | null;
}

interface RequirementNameRow {
    ID: string;
    Name: string;
}

function toIsoStringOrNull(raw: Date | string | null | undefined): string | null {
    if (raw == null) {
        return null;
    }
    const parsed = raw instanceof Date ? raw : new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** Shared authorization and projection helpers for the Data Bindings server operations. */
export class BindingSupport {
    /** Reads a program as the caller, refusing with `Record not found.` if unreadable or invalid. */
    public static async LoadAuthorizedProgram(
        programID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<AuthorizedProgramRow> {
        if (!IsValidUUID(programID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const res = await RunView.FromMetadataProvider(provider).RunView<AuthorizedProgramRow>(
            {
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `ID = '${EscapeSQLString(programID)}'`,
                Fields: ['ID', 'AccreditingOrganizationID', 'Name'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Reading program failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const row = res.Results?.[0];
        if (row == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return row;
    }

    /** Reads a program version as the caller, refusing with `Record not found.` if unreadable. */
    public static async LoadAuthorizedVersion(
        versionID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<AuthorizedVersionRow> {
        if (!IsValidUUID(versionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const res = await RunView.FromMetadataProvider(provider).RunView<AuthorizedVersionRow>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ID = '${EscapeSQLString(versionID)}'`,
                Fields: ['ID', 'ProgramID', 'Status', 'Label'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Reading program version failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const row = res.Results?.[0];
        if (row == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return row;
    }

    /** Reads a standard and its parent version as the caller, refusing with `Record not found.`. */
    public static async LoadAuthorizedStandard(
        standardID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<{ Standard: AuthorizedStandardRow; Version: AuthorizedVersionRow }> {
        if (!IsValidUUID(standardID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const stdRes = await RunView.FromMetadataProvider(provider).RunView<AuthorizedStandardRow>(
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: `ID = '${EscapeSQLString(standardID)}'`,
                Fields: ['ID', 'ProgramVersionID', 'Code', 'Statement', 'IntakeMode', 'Sequence'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            user,
        );
        if (!stdRes.Success) {
            throw new Error(`Reading standard failed: ${stdRes.ErrorMessage ?? 'unknown error'}`);
        }
        const standard = stdRes.Results?.[0];
        if (standard == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const version = await BindingSupport.LoadAuthorizedVersion(standard.ProgramVersionID, provider, user);
        return { Standard: standard, Version: version };
    }

    /** Loads a `ResponseSource` entity object and its version as the caller. */
    public static async LoadAuthorizedBinding(
        responseSourceID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<{
        Entity: mjBizAppsCredentialingResponseSourceEntity;
        Version: AuthorizedVersionRow;
    }> {
        if (!IsValidUUID(responseSourceID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const res = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingResponseSourceEntity>(
            {
                EntityName: CredentialingEntity.ResponseSource,
                ExtraFilter: `ID = '${EscapeSQLString(responseSourceID)}'`,
                ResultType: 'entity_object',
                MaxRows: 1,
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Reading response source failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const entity = res.Results?.[0];
        if (entity == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const version = await BindingSupport.LoadAuthorizedVersion(entity.ProgramVersionID, provider, user);
        return { Entity: entity, Version: version };
    }

    /** Projects all standards of one version with their ranked bindings, runnability, and dry runs. */
    public static async LoadBindingsForVersion(
        versionID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<BindingStandardView[]> {
        const filter = `ProgramVersionID = '${EscapeSQLString(versionID)}'`;
        const results = await RunView.FromMetadataProvider(provider).RunViews<
            AuthorizedStandardRow | BindingSourceRow | RequirementNameRow
        >(
            [
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: filter,
                    Fields: ['ID', 'ProgramVersionID', 'Code', 'Statement', 'IntakeMode', 'Sequence'],
                    OrderBy: 'Sequence ASC, Code ASC',
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.ResponseSource,
                    ExtraFilter: filter,
                    Fields: [
                        'ID',
                        'StandardID',
                        'ProgramVersionID',
                        'SourceType',
                        'Mode',
                        'Status',
                        'Rank',
                        'Sequence',
                        'DocumentRequirementID',
                        'QueryID',
                        'ResultField',
                        'PartyParameter',
                        'LastDryRunAt',
                        'LastDryRunOutcome',
                        'LastDryRunNote',
                    ],
                    OrderBy: 'Rank ASC, Sequence ASC',
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.DocumentRequirement,
                    ExtraFilter: filter,
                    Fields: ['ID', 'Name'],
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
            ],
            user,
        );
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Reading bindings for version failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }

        const standards = (results[0].Results ?? []) as AuthorizedStandardRow[];
        const sources = (results[1].Results ?? []) as BindingSourceRow[];
        const requirements = (results[2].Results ?? []) as RequirementNameRow[];
        const reqNames = new Map(requirements.map((r) => [r.ID.toLowerCase(), r.Name]));

        const queryIDs = sources
            .filter((s) => s.SourceType === 'Host Query' && s.QueryID != null)
            .map((s) => s.QueryID!);
        const queryDetails =
            queryIDs.length > 0
                ? await BindableQueryStore.LoadByIDs(queryIDs, provider, SystemUser.Get(PURPOSE))
                : new Map<string, BindableQueryDetail>();

        const byStandard = new Map<string, BindingView[]>();
        for (const source of sources) {
            const view = BindingSupport.ProjectBindingRow(source, reqNames, queryDetails);
            const key = source.StandardID.toLowerCase();
            const list = byStandard.get(key) ?? [];
            list.push(view);
            byStandard.set(key, list);
        }

        return standards.map((std) => ({
            StandardID: std.ID,
            Code: std.Code,
            Statement: std.Statement,
            IntakeMode: std.IntakeMode,
            Bindings: byStandard.get(std.ID.toLowerCase()) ?? [],
        }));
    }

    /** Projects all bindings for one standard in rank order. */
    public static async LoadBindingsForStandard(
        standardID: string,
        versionID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<BindingView[]> {
        const standards = await BindingSupport.LoadBindingsForVersion(versionID, provider, user);
        const match = standards.find((s) => UUIDsEqual(s.StandardID, standardID));
        return match?.Bindings ?? [];
    }

    /** Loads requirement names and bindable query details for a single binding row and projects it. */
    public static async ProjectSingleBinding(
        entity: mjBizAppsCredentialingResponseSourceEntity,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<BindingView> {
        const reqNames = new Map<string, string>();
        if (entity.DocumentRequirementID != null && IsValidUUID(entity.DocumentRequirementID)) {
            const reqRes = await RunView.FromMetadataProvider(provider).RunView<RequirementNameRow>(
                {
                    EntityName: CredentialingEntity.DocumentRequirement,
                    ExtraFilter: `ID = '${EscapeSQLString(entity.DocumentRequirementID)}'`,
                    Fields: ['ID', 'Name'],
                    ResultType: 'simple',
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                },
                user,
            );
            if (reqRes.Success && reqRes.Results?.[0] != null) {
                const req = reqRes.Results[0];
                reqNames.set(req.ID.toLowerCase(), req.Name);
            }
        }
        const queryDetails =
            entity.SourceType === 'Host Query' && entity.QueryID != null
                ? await BindableQueryStore.LoadByIDs([entity.QueryID], provider, SystemUser.Get(PURPOSE))
                : new Map<string, BindableQueryDetail>();

        return BindingSupport.ProjectBindingRow(
            {
                ID: entity.ID,
                StandardID: entity.StandardID,
                ProgramVersionID: entity.ProgramVersionID,
                SourceType: entity.SourceType,
                Mode: entity.Mode,
                Status: entity.Status,
                Rank: entity.Rank,
                Sequence: entity.Sequence,
                DocumentRequirementID: entity.DocumentRequirementID,
                QueryID: entity.QueryID,
                ResultField: entity.ResultField,
                PartyParameter: entity.PartyParameter,
                LastDryRunAt: entity.LastDryRunAt,
                LastDryRunOutcome: entity.LastDryRunOutcome,
                LastDryRunNote: entity.LastDryRunNote,
            },
            reqNames,
            queryDetails,
        );
    }

    public static ProjectBindingRow(
        source: BindingSourceRow,
        reqNames: ReadonlyMap<string, string>,
        queryDetails: ReadonlyMap<string, BindableQueryDetail>,
    ): BindingView {
        const queryMeta = source.QueryID ? (queryDetails.get(source.QueryID.toLowerCase()) ?? null) : null;
        const queryName = queryMeta?.Name ?? null;
        const docReqName = source.DocumentRequirementID
            ? (reqNames.get(source.DocumentRequirementID.toLowerCase()) ?? null)
            : null;

        let canActivate = true;
        let cannotActivateReason: string | null = null;
        if (source.SourceType === 'Host Query' && queryMeta != null && !queryMeta.InBindableCategory) {
            canActivate = false;
            cannotActivateReason = 'This binding references a query that is not in the bindable category.';
        } else {
            const runnable = BindingRules.IsRunnable(
                {
                    SourceType: source.SourceType,
                    Mode: source.Mode,
                    QueryID: source.QueryID,
                    ResultField: source.ResultField,
                    PartyParameter: source.PartyParameter,
                    DocumentRequirementID: source.DocumentRequirementID,
                },
                queryMeta != null && queryMeta.InBindableCategory
                    ? { Fields: queryMeta.Fields, Parameters: queryMeta.Parameters }
                    : null,
            );
            canActivate = runnable.Allowed;
            cannotActivateReason = 'Reason' in runnable ? runnable.Reason : null;
        }

        const dryRunAt = toIsoStringOrNull(source.LastDryRunAt);
        const lastDryRun =
            dryRunAt != null && source.LastDryRunOutcome != null
                ? {
                      At: dryRunAt,
                      Outcome: source.LastDryRunOutcome,
                      Note: source.LastDryRunNote ?? '',
                  }
                : null;

        return {
            ResponseSourceID: source.ID,
            Sentence: BindingRules.FormatSentence({
                Rank: source.Rank,
                SourceType: source.SourceType,
                Mode: source.Mode,
                ResultField: source.ResultField,
                QueryName: queryName,
                DocumentRequirementName: docReqName,
            }),
            SourceType: source.SourceType,
            Mode: source.Mode,
            Status: source.Status,
            Rank: source.Rank,
            QueryID: source.QueryID,
            QueryName: queryName,
            ResultField: source.ResultField,
            PartyParameter: source.PartyParameter,
            DocumentRequirementID: source.DocumentRequirementID,
            DocumentRequirementName: docReqName,
            LastDryRun: lastDryRun,
            CanActivate: canActivate,
            CannotActivateReason: cannotActivateReason,
        };
    }
}
