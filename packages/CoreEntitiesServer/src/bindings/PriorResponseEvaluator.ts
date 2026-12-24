import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    type ResponseSourceType,
    type SourceCandidate,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import type { PrefillContext, ResponseSourceRow, SourceEvaluator } from '../prefill/SourceEvaluators.js';
import type { BindingEvaluationResult } from './HostQueryEvaluator.js';

const PURPOSE = 'Evaluating prior-response data binding';
const APPLICATIONS_VIEW = '[__mj_BizAppsCredentialing].[vwApplications]';
const STANDARDS_VIEW = '[__mj_BizAppsCredentialing].[vwStandards]';
const VERSIONS_VIEW = '[__mj_BizAppsCredentialing].[vwProgramVersions]';
const EVIDENCE_DOCUMENTS_VIEW = '[__mj_BizAppsCredentialing].[vwEvidenceDocuments]';

/** A statement compared for renewal staleness: trimmed, with runs of whitespace collapsed. */
function normalizedStatement(statement: string | undefined): string | null {
    return statement == null ? null : statement.trim().replace(/\s+/g, ' ');
}

/** Confirmed answer on another application of the same program and standard lineage. */
export interface PriorConfirmedRow {
    ResponseID: string;
    ApplicationID: string;
    /** The standard the prior answer was given on (another version's standard of the same lineage). */
    StandardID: string;
    LineageKey: string;
    ResponseText: string;
    IsHistorical: boolean;
    ConfirmedAt: Date;
}

/** Prior-answer candidates by standard, and the standard each prior answer was confirmed on (lower-cased IDs). */
interface EvaluatedPriorAnswers {
    Candidates: Map<string, SourceCandidate[]>;
    PriorStandardByResponse: Map<string, string>;
}

/** Data adapter separating database reads from prior-response resolution logic. */
export interface PriorResponseData {
    LoadVersionProgram(programVersionID: string, provider: IMetadataProvider, system: UserInfo): Promise<string | null>;
    LoadStandardLineages(
        standardIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Map<string, string>>;
    LoadPriorConfirmedAnswers(
        subjectID: string,
        programID: string,
        lineageKeys: readonly string[],
        excludeApplicationID: string | null,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<PriorConfirmedRow[]>;
    /** The statement of each standard in `standardIDs`, keyed by lower-cased ID (renewal staleness). */
    LoadStatements(standardIDs: readonly string[], provider: IMetadataProvider, system: UserInfo): Promise<Map<string, string>>;
    /** The lower-cased IDs among `responseIDs` of answers that cite a document since superseded (renewal staleness). */
    LoadSupersededCitedResponses(responseIDs: readonly string[], provider: IMetadataProvider, system: UserInfo): Promise<Set<string>>;
}

function toDate(value: Date | string | null | undefined): Date | null {
    if (value == null) return null;
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
}

function uuidInList(ids: readonly string[]): string {
    return ids.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
}

interface RawVersionRow {
    ProgramID: string;
}

interface RawStandardRow {
    ID: string;
    LineageKey: string;
}

interface RawApplicationRow {
    ID: string;
    IsHistorical: boolean | number;
    DecidedAt: Date | string | null;
    SubmittedAt: Date | string | null;
}

interface RawStatementRow {
    ID: string;
    Statement: string;
}

interface RawCitationRow {
    StandardResponseID: string;
}

interface RawConfirmedResponseRow {
    ID: string;
    ApplicationID: string;
    StandardID: string;
    ResponseText: string | null;
    ConfirmedAt: Date | string | null;
    __mj_UpdatedAt: Date | string | null;
}

/** Default database-backed {@link PriorResponseData} reading as `SystemUser`. */
export class DatabasePriorResponseData implements PriorResponseData {
    public async LoadVersionProgram(
        programVersionID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<string | null> {
        if (!IsValidUUID(programVersionID)) return null;
        const res = await RunView.FromMetadataProvider(provider).RunView<RawVersionRow>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ID = '${EscapeSQLString(programVersionID)}'`,
                Fields: ['ProgramID'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading version program failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return res.Results?.[0]?.ProgramID ?? null;
    }

    public async LoadStandardLineages(
        standardIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Map<string, string>> {
        const valid = Array.from(new Set(standardIDs.filter((id) => IsValidUUID(id))));
        const map = new Map<string, string>();
        if (valid.length === 0) return map;
        const res = await RunView.FromMetadataProvider(provider).RunView<RawStandardRow>(
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: `ID IN (${uuidInList(valid)})`,
                Fields: ['ID', 'LineageKey'],
                ResultType: 'simple',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading standard lineages failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        for (const row of res.Results ?? []) {
            map.set(row.ID.toLowerCase(), row.LineageKey);
        }
        return map;
    }

    public async LoadPriorConfirmedAnswers(
        subjectID: string,
        programID: string,
        lineageKeys: readonly string[],
        excludeApplicationID: string | null,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<PriorConfirmedRow[]> {
        const validLineages = Array.from(new Set(lineageKeys.filter((id) => IsValidUUID(id))));
        if (!IsValidUUID(subjectID) || !IsValidUUID(programID) || validLineages.length === 0) {
            return [];
        }
        const escapedSubject = EscapeSQLString(subjectID);
        const escapedProgram = EscapeSQLString(programID);
        const excludeClause =
            excludeApplicationID != null && IsValidUUID(excludeApplicationID)
                ? ` AND ID <> '${EscapeSQLString(excludeApplicationID)}'`
                : '';

        const rv = RunView.FromMetadataProvider(provider);
        const [appsRes, stdsRes] = await rv.RunViews<RawApplicationRow | RawStandardRow>(
            [
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter:
                        `SubjectID = '${escapedSubject}'` +
                        excludeClause +
                        ` AND ProgramVersionID IN (SELECT v.ID FROM ${VERSIONS_VIEW} v WHERE v.ProgramID = '${escapedProgram}')`,
                    Fields: ['ID', 'IsHistorical', 'DecidedAt', 'SubmittedAt'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter:
                        `LineageKey IN (${uuidInList(validLineages)})` +
                        ` AND ProgramVersionID IN (SELECT v.ID FROM ${VERSIONS_VIEW} v WHERE v.ProgramID = '${escapedProgram}')`,
                    Fields: ['ID', 'LineageKey'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
            ],
            system,
        );
        if (!appsRes.Success || !stdsRes.Success) {
            throw new Error(
                `Reading prior applications and standards failed: ${appsRes.ErrorMessage ?? stdsRes.ErrorMessage ?? 'unknown error'}`,
            );
        }
        const apps = (appsRes.Results ?? []) as RawApplicationRow[];
        const stds = (stdsRes.Results ?? []) as RawStandardRow[];
        if (apps.length === 0 || stds.length === 0) {
            return [];
        }

        const appById = new Map(apps.map((a) => [a.ID.toLowerCase(), a]));
        const lineageByStdId = new Map(stds.map((s) => [s.ID.toLowerCase(), s.LineageKey]));
        const respRes = await rv.RunView<RawConfirmedResponseRow>(
            {
                EntityName: CredentialingEntity.StandardResponse,
                ExtraFilter:
                    `SubjectID = '${escapedSubject}' AND Status = 'Confirmed'` +
                    ` AND ApplicationID IN (${uuidInList(apps.map((a) => a.ID))})` +
                    ` AND StandardID IN (${uuidInList(stds.map((s) => s.ID))})`,
                Fields: ['ID', 'ApplicationID', 'StandardID', 'ResponseText', 'ConfirmedAt', '__mj_UpdatedAt'],
                ResultType: 'simple',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
            },
            system,
        );
        if (!respRes.Success) {
            throw new Error(`Reading prior confirmed answers failed: ${respRes.ErrorMessage ?? 'unknown error'}`);
        }

        const rows: PriorConfirmedRow[] = [];
        for (const r of respRes.Results ?? []) {
            const text = (r.ResponseText ?? '').trim();
            if (text.length === 0) continue;
            const app = appById.get(r.ApplicationID.toLowerCase());
            const lineage = lineageByStdId.get(r.StandardID.toLowerCase());
            if (app == null || lineage == null) continue;
            const stamped =
                toDate(r.ConfirmedAt) ??
                toDate(app.DecidedAt) ??
                toDate(app.SubmittedAt) ??
                toDate(r.__mj_UpdatedAt) ??
                new Date(0);
            rows.push({
                ResponseID: r.ID,
                ApplicationID: r.ApplicationID,
                StandardID: r.StandardID,
                LineageKey: lineage,
                ResponseText: r.ResponseText!,
                IsHistorical: Boolean(app.IsHistorical),
                ConfirmedAt: stamped,
            });
        }
        return rows;
    }

    public async LoadStatements(standardIDs: readonly string[], provider: IMetadataProvider, system: UserInfo): Promise<Map<string, string>> {
        const valid = Array.from(new Set(standardIDs.filter((id) => IsValidUUID(id))));
        const map = new Map<string, string>();
        if (valid.length === 0) return map;
        const res = await RunView.FromMetadataProvider(provider).RunView<RawStatementRow>(
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: `ID IN (${uuidInList(valid)})`,
                Fields: ['ID', 'Statement'],
                ResultType: 'simple',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading standard statements failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        for (const row of res.Results ?? []) {
            map.set(row.ID.toLowerCase(), row.Statement);
        }
        return map;
    }

    public async LoadSupersededCitedResponses(responseIDs: readonly string[], provider: IMetadataProvider, system: UserInfo): Promise<Set<string>> {
        const valid = Array.from(new Set(responseIDs.filter((id) => IsValidUUID(id))));
        if (valid.length === 0) return new Set();
        const res = await RunView.FromMetadataProvider(provider).RunView<RawCitationRow>(
            {
                EntityName: CredentialingEntity.ResponseCitation,
                ExtraFilter:
                    `StandardResponseID IN (${uuidInList(valid)})` +
                    ` AND EvidenceDocumentID IN (SELECT d.ID FROM ${EVIDENCE_DOCUMENTS_VIEW} d WHERE d.Status = 'Superseded')`,
                Fields: ['StandardResponseID'],
                ResultType: 'simple',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading superseded citations failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return new Set((res.Results ?? []).map((r) => r.StandardResponseID.toLowerCase()));
    }
}

/**
 * Evaluates `'Prior Response'` bindings: the subject's most recent confirmed answer on the same
 * standard lineage in another application of the same program (historical ones included). Never used
 * for verification.
 */
export class PriorResponseEvaluator implements SourceEvaluator {
    public readonly SourceType: ResponseSourceType = 'Prior Response';

    public constructor(private readonly data: PriorResponseData = new DatabasePriorResponseData()) {}

    /** Evaluates one prior-response binding for `subjectID` (used by `DryRunBinding`). */
    public async EvaluateOne(
        source: Pick<ResponseSourceRow, 'ID' | 'StandardID' | 'ProgramVersionID' | 'Mode' | 'Rank' | 'Sequence'>,
        subjectID: string,
        excludeApplicationID: string | null,
        provider: IMetadataProvider,
    ): Promise<BindingEvaluationResult> {
        if (source.Mode !== 'Prefill Only') {
            return {
                Outcome: 'Failed',
                Value: null,
                Note: 'Prior responses can be used only for prefill, never for verification.',
                QueryName: null,
            };
        }
        const candidates = await this.evaluateSources(
            [{ ...source, SourceType: 'Prior Response', DocumentRequirementID: null }],
            subjectID,
            excludeApplicationID,
            provider,
        );
        const picked = candidates.Candidates.get(source.StandardID.toLowerCase())?.[0];
        if (picked == null || picked.Value == null) {
            return {
                Outcome: 'Nothing Found',
                Value: null,
                Note: 'No prior confirmed answer on this lineage was found for this subject.',
                QueryName: null,
            };
        }
        return {
            Outcome: 'Value Found',
            Value: picked.Value,
            Note: 'Found a prior confirmed answer for this subject.',
            QueryName: null,
        };
    }

    public async Evaluate(
        sources: ResponseSourceRow[],
        context: PrefillContext,
    ): Promise<Map<string, SourceCandidate[]>> {
        const evaluated = await this.evaluateSources(
            sources,
            context.SubjectID,
            context.ApplicationID ?? null,
            context.Provider,
        );
        if (context.IsRenewal === true) {
            await this.markCarriedStaleness(evaluated.Candidates, evaluated.PriorStandardByResponse, context.Provider);
        }
        return evaluated.Candidates;
    }

    /**
     * On a renewal, marks each prior-answer candidate `MarkStale` when its standard's statement differs
     * from the statement of the standard the prior answer was confirmed on, or when that answer cited a
     * document since superseded (FR-13.2). Two batched reads for the whole application.
     */
    private async markCarriedStaleness(
        result: Map<string, SourceCandidate[]>,
        priorStandardByResponse: ReadonlyMap<string, string>,
        provider: IMetadataProvider,
    ): Promise<void> {
        const entries = [...result.entries()].flatMap(([standardKey, list]) => list.filter((c) => c.SourceType === 'Prior Response').map((c) => ({ standardKey, candidate: c })));
        if (entries.length === 0) {
            return;
        }
        const system = SystemUser.Get(PURPOSE);
        const standardIDs = new Set<string>();
        for (const { standardKey, candidate } of entries) {
            standardIDs.add(standardKey);
            const priorStandard = priorStandardByResponse.get(candidate.Reference.toLowerCase());
            if (priorStandard != null) standardIDs.add(priorStandard);
        }
        const [statements, superseded] = await Promise.all([
            this.data.LoadStatements([...standardIDs], provider, system),
            this.data.LoadSupersededCitedResponses(entries.map((e) => e.candidate.Reference), provider, system),
        ]);
        for (const { standardKey, candidate } of entries) {
            const reference = candidate.Reference.toLowerCase();
            const priorStandard = priorStandardByResponse.get(reference);
            const now = normalizedStatement(statements.get(standardKey));
            const then = priorStandard != null ? normalizedStatement(statements.get(priorStandard)) : null;
            candidate.MarkStale = (now != null && then != null && now !== then) || superseded.has(reference);
        }
    }

    private async evaluateSources(
        sources: readonly ResponseSourceRow[],
        subjectID: string,
        excludeApplicationID: string | null,
        provider: IMetadataProvider,
    ): Promise<EvaluatedPriorAnswers> {
        const result = new Map<string, SourceCandidate[]>();
        const empty: EvaluatedPriorAnswers = { Candidates: result, PriorStandardByResponse: new Map() };
        const matching = sources.filter(
            (s) => s.SourceType === 'Prior Response' && s.Mode === 'Prefill Only',
        );
        if (matching.length === 0) {
            return empty;
        }

        const system = SystemUser.Get(PURPOSE);
        const programID = await this.data.LoadVersionProgram(matching[0].ProgramVersionID, provider, system);
        if (programID == null) {
            return empty;
        }

        const lineagesByStandard = await this.data.LoadStandardLineages(
            matching.map((s) => s.StandardID),
            provider,
            system,
        );
        const lineageKeys = Array.from(new Set(lineagesByStandard.values()));
        if (lineageKeys.length === 0) {
            return empty;
        }

        const confirmed = await this.data.LoadPriorConfirmedAnswers(
            subjectID,
            programID,
            lineageKeys,
            excludeApplicationID,
            provider,
            system,
        );

        const priorStandardByResponse = new Map(confirmed.map((row) => [row.ResponseID.toLowerCase(), row.StandardID.toLowerCase()]));
        const bestByLineage = new Map<string, PriorConfirmedRow>();
        for (const row of confirmed) {
            if (excludeApplicationID != null && UUIDsEqual(row.ApplicationID, excludeApplicationID)) {
                continue;
            }
            const key = row.LineageKey.toLowerCase();
            const current = bestByLineage.get(key);
            if (current == null || row.ConfirmedAt.getTime() > current.ConfirmedAt.getTime()) {
                bestByLineage.set(key, row);
            }
        }

        for (const source of matching) {
            const lineage = lineagesByStandard.get(source.StandardID.toLowerCase());
            if (lineage == null) continue;
            const best = bestByLineage.get(lineage.toLowerCase());
            if (best == null) continue;
            const stdKey = source.StandardID.toLowerCase();
            const list = result.get(stdKey) ?? [];
            list.push({
                SourceID: source.ID,
                SourceType: 'Prior Response',
                Rank: source.Rank,
                Sequence: source.Sequence,
                Value: best.ResponseText,
                Label: 'Prior application',
                Reference: best.ResponseID,
                Citation: null,
            });
            result.set(stdKey, list);
        }
        return { Candidates: result, PriorStandardByResponse: priorStandardByResponse };
    }
}
