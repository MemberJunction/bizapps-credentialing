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
    type VisitInterviewAnswer,
    type VisitInterviewDetailView,
    type VisitInterviewStatus,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import type { VisitInterviewResult } from '../visits/BaseVisitInterviewProvider.js';
import {
    ErrorClassName,
    IsUntrustedRecord,
    VisitInterviews,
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
        const appSql = EscapeSQLString(readAccess.Access.Application.ID);
        const verSql = EscapeSQLString(readAccess.Access.Version.ID);
        const system = SystemUser.Get('Reading staff interviews for GetVisitInterviews');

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

        const batch = await RunView.FromMetadataProvider(provider).RunViews<unknown>(queries, system);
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

        if (rows.length === 0) {
            return { Interviews: [] };
        }

        const sections = (batch[1].Results ?? []) as VisitInterviewSectionOrderRow[];
        const standards = (batch[2].Results ?? []) as VisitInterviewStandardRow[];
        const standardByID = new Map(standards.map((st) => [st.ID.toLowerCase(), st]));
        const standardOrder = VisitInterviews.StandardOrderMap(sections, standards);

        const now = PipelineSeams.Now();
        const readings = await VisitInterviews.Readings(rows, provider);

        const nonCancelledIDs = rows.filter((r) => r.Status !== 'Cancelled').map((r) => r.ID);
        const resultsByID = new Map<string, VisitInterviewResult>();
        if (nonCancelledIDs.length > 0) {
            const visitProvider = VisitInterviews.GetProvider();
            if (visitProvider == null) {
                if (rows.some((r) => r.Status === 'Read')) {
                    LogError(
                        `No visit interview provider registered to read answers for application ${readAccess.Access.Application.ID}.`,
                    );
                    OperationSupport.Refuse(VisitInterviews.RESULTS_UNAVAILABLE_REASON);
                }
            } else {
                let rawResults: VisitInterviewResult[];
                try {
                    rawResults = await visitProvider.Results(nonCancelledIDs, provider);
                } catch (err: unknown) {
                    LogError(
                        `Reading visit interview results for [${nonCancelledIDs.join(', ')}] failed (${ErrorClassName(err)}).`,
                    );
                    OperationSupport.Refuse(VisitInterviews.RESULTS_UNAVAILABLE_REASON);
                }
                if (Array.isArray(rawResults)) {
                    for (const result of rawResults) {
                        if (result != null && typeof result.SiteVisitInterviewID === 'string') {
                            resultsByID.set(result.SiteVisitInterviewID.toLowerCase(), result);
                        }
                    }
                }
            }
        }

        const interviews: VisitInterviewDetailView[] = rows.map((row) => {
            const key = row.ID.toLowerCase();
            const standard = standardByID.get(row.StandardID.toLowerCase());
            const reading = readings.get(key) ?? { State: 'Unknown', AnswersReference: null };
            const dueAt = ParseDateOrNull(row.DueAt) ?? new Date(Number.NaN);
            const label = VisitInterviewRules.Label({
                Status: row.Status,
                State: reading.State,
                DueAt: dueAt,
                Now: now,
            });

            let answersReference: string | null = null;
            let answers: VisitInterviewAnswer[] | null = null;
            if (row.Status === 'Read' || (row.Status === 'Open' && reading.State === 'Finished')) {
                const result = resultsByID.get(key);
                if (result == null) {
                    LogError(`Visit interview result missing for interview ${row.ID}.`);
                    OperationSupport.Refuse(VisitInterviews.RESULTS_UNAVAILABLE_REASON);
                }
                answersReference = result.AnswersReference;
                answers = result.Answers;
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
                Label: label,
                AnswersReference: answersReference,
                Answers: answers,
            };
        });

        interviews.sort((a, b) => VisitInterviews.CompareViews(a, b, standardOrder));
        return { Interviews: interviews };
    }
}
