import { BaseRemotableOperation, LogError, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CredentialingEntity,
    CredentialingOperation,
    GetVisitInterviewsOperation,
    NOT_FOUND_REASON,
    VisitInterviewRules,
    type GetVisitInterviewsInput,
    type GetVisitInterviewsOutput,
    type VisitInterviewDetailView,
    type VisitInterviewStatus,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import type { VisitInterviewReading, VisitInterviewResult } from '../visits/BaseVisitInterviewProvider.js';
import {
    ErrorClassName,
    IsUntrustedRecord,
    VisitInterviews,
    type VisitInterviewReadAccess,
    type VisitInterviewSectionOrderRow,
    type VisitInterviewStandardOrderRow,
} from '../visits/VisitInterviews.js';
import { OperationSupport } from './OperationSupport.js';
import { IsoStringOrNull, ParseDateOrNull, PipelineSeams } from './PipelineSupport.js';

interface VisitInterviewStandardRow extends VisitInterviewStandardOrderRow {
    Statement: string;
}

interface RawVisitInterviewRow {
    ID: string;
    ReviewTeamID: string;
    StandardID: string;
    PersonName: string;
    PersonTitle: string | null;
    DueAt: Date | string;
    Status: VisitInterviewStatus;
}

interface LoadedRows {
    Rows: RawVisitInterviewRow[];
    Sections: VisitInterviewSectionOrderRow[];
    Standards: VisitInterviewStandardRow[];
}

/**
 * True when `row` has finished answers to show: it was marked read, or its newest finished interview
 * is still open. That includes earlier answers while a new link is out.
 */
function hasAnswers(row: RawVisitInterviewRow, reading: VisitInterviewReading): boolean {
    return row.Status === 'Read' || (row.Status === 'Open' && reading.AnswersReference != null);
}

function toDetailView(
    row: RawVisitInterviewRow,
    standard: VisitInterviewStandardRow | undefined,
    reading: VisitInterviewReading,
    result: VisitInterviewResult | undefined,
    now: Date,
): VisitInterviewDetailView {
    const shown = hasAnswers(row, reading) ? result : null;
    if (shown === undefined) {
        LogError(`Visit interview result missing for interview ${row.ID}.`);
        OperationSupport.Refuse(VisitInterviews.RESULTS_UNAVAILABLE_REASON);
    }
    return {
        SiteVisitInterviewID: row.ID,
        ReviewTeamID: row.ReviewTeamID,
        StandardID: row.StandardID,
        StandardCode: standard?.Code ?? '',
        StandardStatement: standard?.Statement ?? '',
        PersonName: row.PersonName,
        PersonTitle: row.PersonTitle ?? null,
        DueAt: IsoStringOrNull(row.DueAt) ?? '',
        Label: VisitInterviewRules.Label({
            Status: row.Status,
            State: reading.State,
            DueAt: ParseDateOrNull(row.DueAt) ?? new Date(Number.NaN),
            Now: now,
        }),
        AnswersReference: shown?.AnswersReference ?? null,
        Answers: shown?.Answers ?? null,
    };
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetVisitInterviews)
export class GetVisitInterviewsServerOperation extends GetVisitInterviewsOperation {
    protected override async Authorize(_input: GetVisitInterviewsInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: GetVisitInterviewsInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetVisitInterviewsOutput> {
        if (!IsUntrustedRecord(input) || typeof input.ApplicationID !== 'string' || !IsValidUUID(input.ApplicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const readAccess = await VisitInterviews.RequireReadAccess(input.ApplicationID, provider, user);
        const { Rows: rows, Sections: sections, Standards: standards } = await this.loadRows(readAccess, provider);
        if (rows.length === 0) {
            return { Interviews: [] };
        }

        const now = PipelineSeams.Now();
        const readings = await VisitInterviews.Readings(rows, provider);
        const results = await this.loadResults(rows, readAccess.Access.Application.ID, provider);
        const standardByID = new Map(standards.map((st) => [st.ID.toLowerCase(), st]));
        const standardOrder = VisitInterviews.StandardOrderMap(sections, standards);

        const interviews = rows.map((row) => {
            const key = row.ID.toLowerCase();
            const reading = readings.get(key) ?? { State: 'Unknown', AnswersReference: null };
            return toDetailView(row, standardByID.get(row.StandardID.toLowerCase()), reading, results.get(key), now);
        });
        interviews.sort((a, b) => VisitInterviews.CompareViews(a, b, standardOrder));
        return { Interviews: interviews };
    }

    /** Reads the interviews the caller may see, with the version's sections and standards for naming and order. */
    private async loadRows(readAccess: VisitInterviewReadAccess, provider: IMetadataProvider): Promise<LoadedRows> {
        const batch = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            this.buildQueries(readAccess),
            SystemUser.Get('Reading staff interviews for GetVisitInterviews'),
        );
        const failed = batch.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Loading staff interviews failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }
        let rows = (batch[0].Results ?? []) as RawVisitInterviewRow[];
        if (readAccess.Audience === 'Staff') {
            const siteVisitTeams = new Set(
                ((batch[3]?.Results ?? []) as Array<{ ID: string }>).map((t) => t.ID.toLowerCase()),
            );
            rows = rows.filter((r) => siteVisitTeams.has(r.ReviewTeamID.toLowerCase()));
        }
        return {
            Rows: rows,
            Sections: (batch[1].Results ?? []) as VisitInterviewSectionOrderRow[],
            Standards: (batch[2].Results ?? []) as VisitInterviewStandardRow[],
        };
    }

    /** Interviews, sections and standards, plus the Site Visit teams for staff (index 3). */
    private buildQueries(readAccess: VisitInterviewReadAccess): RunViewParams[] {
        const appSql = EscapeSQLString(readAccess.Access.Application.ID);
        const verSql = EscapeSQLString(readAccess.Access.Version.ID);

        const interviewFilter =
            readAccess.ReviewTeamID != null
                ? `ApplicationID = '${appSql}' AND ReviewTeamID = '${EscapeSQLString(readAccess.ReviewTeamID)}'`
                : `ApplicationID = '${appSql}'`;

        const queries: RunViewParams[] = [
            {
                EntityName: CredentialingEntity.SiteVisitInterview,
                ExtraFilter: interviewFilter,
                Fields: ['ID', 'ReviewTeamID', 'StandardID', 'PersonName', 'PersonTitle', 'DueAt', 'Status'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Section,
                ExtraFilter: `ProgramVersionID = '${verSql}'`,
                Fields: ['ID', 'Number', 'Sequence'],
                OrderBy: 'Sequence ASC, Number ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: `ProgramVersionID = '${verSql}'`,
                Fields: ['ID', 'SectionID', 'Code', 'Statement', 'IsEligibility', 'Sequence'],
                OrderBy: 'Sequence ASC, Code ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ];
        if (readAccess.Audience === 'Staff') {
            queries.push({
                EntityName: CredentialingEntity.ReviewTeam,
                ExtraFilter: `ApplicationID = '${appSql}' AND Kind = 'Site Visit'`,
                Fields: ['ID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            });
        }
        return queries;
    }

    /**
     * Reads the newest finished answers of every interview that is not cancelled, keyed by lower-case
     * ID. Refuses when they cannot be read, or when a Read interview has no provider to read from.
     */
    private async loadResults(
        rows: readonly RawVisitInterviewRow[],
        applicationID: string,
        provider: IMetadataProvider,
    ): Promise<ReadonlyMap<string, VisitInterviewResult>> {
        const ids = rows.filter((r) => r.Status !== 'Cancelled').map((r) => r.ID);
        if (ids.length === 0) {
            return new Map();
        }
        const visitProvider = VisitInterviews.GetProvider();
        if (visitProvider == null) {
            if (rows.some((r) => r.Status === 'Read')) {
                LogError(`No visit interview provider registered to read answers for application ${applicationID}.`);
                OperationSupport.Refuse(VisitInterviews.RESULTS_UNAVAILABLE_REASON);
            }
            return new Map();
        }
        let results: VisitInterviewResult[];
        try {
            results = await visitProvider.Results(ids, provider);
        } catch (err: unknown) {
            LogError(`Reading visit interview results for [${ids.join(', ')}] failed (${ErrorClassName(err)}).`);
            OperationSupport.Refuse(VisitInterviews.RESULTS_UNAVAILABLE_REASON);
        }
        const usable = (Array.isArray(results) ? results : []).filter(
            (r) => r != null && typeof r.SiteVisitInterviewID === 'string',
        );
        return new Map(usable.map((r) => [r.SiteVisitInterviewID.toLowerCase(), r]));
    }
}
