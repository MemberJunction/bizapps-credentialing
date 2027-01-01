import {
    DatabaseProviderBase,
    Metadata,
    ProviderBase,
    RunQuery,
    RunView,
    type IMetadataProvider,
    type IRunQueryProvider,
    type UserInfo,
} from '@memberjunction/core';
import { QueryEngine } from '@memberjunction/core-entities';
import { EscapeSQLString, IsValidUUID } from '@memberjunction/global';
import {
    BindingRules,
    CredentialingEntity,
    type DryRunOutcome,
    type ResponseSourceType,
    type SourceCandidate,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import type { PrefillContext, ResponseSourceRow, SourceEvaluator } from '../prefill/SourceEvaluators.js';
import { BindableQueryStore } from './BindableQueryStore.js';

const PURPOSE = 'Evaluating host-query data binding';
const MAX_DRY_RUN_NOTE = 500;

/** Query metadata required by {@link HostQueryEvaluator}. */
export interface BindableQueryMeta {
    QueryID: string;
    Name: string;
    Fields: readonly string[];
    Parameters: readonly string[];
    InBindableCategory: boolean;
    SQL?: string | null;
}

/** Result of evaluating one binding against one subject. */
export interface BindingEvaluationResult {
    Outcome: DryRunOutcome;
    Value: string | null;
    Note: string;
    QueryName: string | null;
}

/** Data adapter separating database/QueryEngine access from host-query evaluation logic. */
export interface HostQueryData {
    LoadSubjectParty(subjectID: string, provider: IMetadataProvider, system: UserInfo): Promise<string | null>;
    LoadBindableQueries(
        queryIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Map<string, BindableQueryMeta>>;
    ExecuteQuery(
        queryID: string,
        parameters: Record<string, string>,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<{ Success: boolean; Results: Record<string, unknown>[]; ErrorMessage?: string }>;
}

/**
 * The provider a host query runs on: the caller's, unless a transaction is open on it and the process's
 * global provider has none. A query with `AuditQueryRuns` writes its audit row fire-and-forget on the
 * provider that ran it (MJ 6.2.2 `GenericDatabaseProvider.auditQueryExecution`); on a provider inside a
 * transaction that write is enqueued behind the commit and fails ("The ambient transaction ended
 * before this query ran"), so the read — which needs nothing of the transaction — runs outside it.
 */
export function ProviderOutsideTransaction(provider: IMetadataProvider): IMetadataProvider {
    const global = Metadata.Provider;
    if (
        provider instanceof DatabaseProviderBase &&
        provider.TransactionDepth > 0 &&
        global instanceof DatabaseProviderBase &&
        global !== provider &&
        global.TransactionDepth === 0
    ) {
        return global;
    }
    return provider;
}

/** Validates that `provider` is a {@link ProviderBase} implementing {@link IRunQueryProvider}. */
export function RequireQueryProvider(provider: IMetadataProvider): IRunQueryProvider {
    if (provider instanceof ProviderBase) {
        return provider;
    }
    throw new Error('Evaluating a host-query data binding requires a ProviderBase that implements IRunQueryProvider.');
}

function truncateNote(text: string): string {
    return text.length > MAX_DRY_RUN_NOTE ? `${text.slice(0, MAX_DRY_RUN_NOTE - 3)}...` : text;
}

function readFieldValue(row: Record<string, unknown>, fieldName: string): { Found: boolean; Value: unknown } {
    if (Object.prototype.hasOwnProperty.call(row, fieldName)) {
        return { Found: true, Value: row[fieldName] };
    }
    const wanted = fieldName.toLowerCase();
    for (const key of Object.keys(row)) {
        if (key.toLowerCase() === wanted) {
            return { Found: true, Value: row[key] };
        }
    }
    return { Found: false, Value: undefined };
}

function formatScalarText(raw: unknown): string | null {
    if (raw == null) {
        return null;
    }
    if (raw instanceof Date) {
        return Number.isNaN(raw.getTime()) ? null : raw.toISOString();
    }
    const trimmed = String(raw).trim();
    return trimmed.length > 0 ? trimmed : null;
}

/** Default database-backed {@link HostQueryData} using `SystemUser` and MJ's `RunQuery`. */
export class DatabaseHostQueryData implements HostQueryData {
    public async LoadSubjectParty(
        subjectID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<string | null> {
        if (!IsValidUUID(subjectID)) {
            return null;
        }
        const res = await RunView.FromMetadataProvider(provider).RunView<{ PartyRecordID: string | null }>(
            {
                EntityName: CredentialingEntity.Subject,
                ExtraFilter: `ID = '${EscapeSQLString(subjectID)}'`,
                Fields: ['PartyRecordID'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading subject party failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return res.Results?.[0]?.PartyRecordID ?? null;
    }

    public async LoadBindableQueries(
        queryIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Map<string, BindableQueryMeta>> {
        const details = await BindableQueryStore.LoadByIDs(queryIDs, provider, system);
        const out = new Map<string, BindableQueryMeta>();
        for (const [key, detail] of details.entries()) {
            out.set(key, detail);
        }
        return out;
    }

    public async ExecuteQuery(
        queryID: string,
        parameters: Record<string, string>,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<{ Success: boolean; Results: Record<string, unknown>[]; ErrorMessage?: string }> {
        const runOn = ProviderOutsideTransaction(provider);
        await QueryEngine.Instance.Config(false, system, runOn);
        const engineQuery = QueryEngine.Instance.FindQueryByID(queryID);
        if (engineQuery == null) {
            await QueryEngine.Instance.Config(true, system, runOn);
        }
        const rq = new RunQuery(RequireQueryProvider(runOn));
        const result = await rq.RunQuery(
            {
                QueryID: queryID,
                Parameters: parameters,
                MaxRows: 1,
            },
            system,
        );
        return {
            Success: result.Success,
            Results: (result.Results ?? []) as Record<string, unknown>[],
            ErrorMessage: result.ErrorMessage,
        };
    }
}

/**
 * Evaluates `'Host Query'` bindings as the system user using MJ's `RunQuery` and platform parameter
 * validation after `BindingRules.ValidatePartyValue` and `BindingRules.IsRunnable` (FR-7.7).
 */
export class HostQueryEvaluator implements SourceEvaluator {
    public readonly SourceType: ResponseSourceType = 'Host Query';

    public constructor(private readonly data: HostQueryData = new DatabaseHostQueryData()) {}

    /** Evaluates one host-query binding against `subjectID` (used by `DryRunBinding` and `Verifier`). */
    public async EvaluateOne(
        source: Pick<ResponseSourceRow, 'SourceType' | 'Mode' | 'QueryID' | 'ResultField' | 'PartyParameter'>,
        subjectID: string,
        provider: IMetadataProvider,
    ): Promise<BindingEvaluationResult> {
        const system = SystemUser.Get(PURPOSE);
        const partyRecordID = await this.data.LoadSubjectParty(subjectID, provider, system);
        const queries = source.QueryID
            ? await this.data.LoadBindableQueries([source.QueryID], provider, system)
            : new Map<string, BindableQueryMeta>();
        const meta = source.QueryID ? (queries.get(source.QueryID.toLowerCase()) ?? null) : null;
        return this.evaluateWithLoaded(source, partyRecordID, meta, provider, system);
    }

    public async Evaluate(
        sources: ResponseSourceRow[],
        context: PrefillContext,
    ): Promise<Map<string, SourceCandidate[]>> {
        const result = new Map<string, SourceCandidate[]>();
        const matching = sources.filter((s) => s.SourceType === 'Host Query' && s.QueryID != null);
        if (matching.length === 0) {
            return result;
        }

        const system = SystemUser.Get(PURPOSE);
        const queryIDs = matching.map((s) => s.QueryID!).filter((id) => IsValidUUID(id));
        const [partyRecordID, queries] = await Promise.all([
            this.data.LoadSubjectParty(context.SubjectID, context.Provider, system),
            this.data.LoadBindableQueries(queryIDs, context.Provider, system),
        ]);

        for (const source of matching) {
            const meta = source.QueryID ? (queries.get(source.QueryID.toLowerCase()) ?? null) : null;
            const evalResult = await this.evaluateWithLoaded(
                source,
                partyRecordID,
                meta,
                context.Provider,
                system,
            );
            if (evalResult.Outcome !== 'Value Found' || evalResult.Value == null) {
                continue;
            }
            const standardKey = source.StandardID.toLowerCase();
            const list = result.get(standardKey) ?? [];
            list.push({
                SourceID: source.ID,
                SourceType: 'Host Query',
                Rank: source.Rank,
                Sequence: source.Sequence,
                Value: evalResult.Value,
                Label: evalResult.QueryName ?? meta?.Name ?? 'Host query',
                Reference: source.QueryID!,
                Citation: null,
            });
            result.set(standardKey, list);
        }
        return result;
    }

    private async evaluateWithLoaded(
        source: Pick<ResponseSourceRow, 'SourceType' | 'Mode' | 'QueryID' | 'ResultField' | 'PartyParameter'>,
        partyRecordID: string | null,
        meta: BindableQueryMeta | null,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<BindingEvaluationResult> {
        const queryName = meta?.Name ?? null;
        if (meta == null || !meta.InBindableCategory) {
            return {
                Outcome: 'Failed',
                Value: null,
                Note: 'This binding references a query that is not in the bindable category.',
                QueryName: queryName,
            };
        }

        const runnable = BindingRules.IsRunnable(
            {
                SourceType: source.SourceType,
                Mode: source.Mode,
                QueryID: source.QueryID,
                ResultField: source.ResultField,
                PartyParameter: source.PartyParameter,
            },
            { Fields: meta.Fields, Parameters: meta.Parameters },
        );
        if ('Reason' in runnable) {
            return {
                Outcome: 'Failed',
                Value: null,
                Note: truncateNote(runnable.Reason),
                QueryName: queryName,
            };
        }

        if (partyRecordID == null || partyRecordID.trim().length === 0) {
            return {
                Outcome: 'Failed',
                Value: null,
                Note: 'This subject has no host party record.',
                QueryName: queryName,
            };
        }

        const partyCheck = BindingRules.ValidatePartyValue(partyRecordID);
        if ('Reason' in partyCheck) {
            return {
                Outcome: 'Failed',
                Value: null,
                Note: truncateNote(partyCheck.Reason),
                QueryName: queryName,
            };
        }

        const queryRes = await this.data.ExecuteQuery(
            meta.QueryID,
            { [source.PartyParameter!]: partyRecordID },
            provider,
            system,
        );
        if (!queryRes.Success) {
            return {
                Outcome: 'Failed',
                Value: null,
                Note: truncateNote(queryRes.ErrorMessage || 'The host query failed.'),
                QueryName: queryName,
            };
        }
        const firstRow = queryRes.Results?.[0];
        if (firstRow == null) {
            return {
                Outcome: 'Nothing Found',
                Value: null,
                Note: 'The query returned no rows for this subject.',
                QueryName: queryName,
            };
        }

        const field = readFieldValue(firstRow, source.ResultField!);
        if (!field.Found) {
            return {
                Outcome: 'Failed',
                Value: null,
                Note: 'This binding names a field the query does not return.',
                QueryName: queryName,
            };
        }

        const text = formatScalarText(field.Value);
        if (text == null) {
            return {
                Outcome: 'Nothing Found',
                Value: null,
                Note: 'The query returned an empty value for this subject.',
                QueryName: queryName,
            };
        }

        return {
            Outcome: 'Value Found',
            Value: text,
            Note: truncateNote(`Value found from ${meta.Name}.`),
            QueryName: queryName,
        };
    }
}
