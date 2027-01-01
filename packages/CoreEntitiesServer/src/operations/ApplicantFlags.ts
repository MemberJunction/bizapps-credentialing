import type { IMetadataProvider, RunViewParams, UserInfo } from '@memberjunction/core';
import { CredentialingEntity, type WorkspaceFlag } from '@mj-biz-apps/credentialing-core';
import { IsoStringOrNull } from './PipelineSupport.js';
import { QuoteSql, RunSimpleViews } from './WorkspaceSupport.js';

/** An applicant-visible observation as the flag read selects it. */
export interface ApplicantFlagRow {
    ID: string;
    StandardID: string | null;
    ParentObservationID: string | null;
    AuthorType: 'Agent' | 'Human';
    Body: string;
    __mj_CreatedAt: Date | string;
}

/**
 * The observations an applicant may see on an application, by lower-case standard ID (plan Tasks 8
 * and 11, FR-8.9): every current, non-evaluation, non-imported row of the `With Applicant` lane — the
 * AI's board-action flags and the staff replies to them (a reviewer cannot write in that lane,
 * `ObservationRules.CanReply`). Read as the system user (applicants hold no permission on review data,
 * plan Decision 1); only the body, the time, whether it is a reply and a role label leave the server —
 * `Assistant` for the AI, `Staff` for a person — never a name, a number, an ID of a person or the
 * observation's own ID (review plan Task 21, probe P23).
 */
export async function LoadApplicantFlags(provider: IMetadataProvider, system: UserInfo, applicationID: string): Promise<Map<string, WorkspaceFlag[]>> {
    const [rows] = (await RunSimpleViews(provider, system, [ApplicantFlagsParams(applicationID)], 'ApplicantFlags')) as [ApplicantFlagRow[]];
    return ProjectApplicantFlags(rows);
}

/** The read of {@link LoadApplicantFlags}, for an operation that batches it with its own reads (run as the system user). */
export function ApplicantFlagsParams(applicationID: string): RunViewParams {
    return {
        EntityName: CredentialingEntity.ReviewObservation,
        ExtraFilter: `ApplicationID = '${QuoteSql(applicationID)}' AND Lane = 'With Applicant' AND IsSuperseded = 0 AND IsImported = 0 AND EvaluationRunID IS NULL AND StandardID IS NOT NULL`,
        Fields: ['ID', 'StandardID', 'ParentObservationID', 'AuthorType', 'Body', '__mj_CreatedAt'],
        OrderBy: '__mj_CreatedAt ASC',
        ResultType: 'simple',
        IgnoreMaxRows: true,
        SkipTotalRowCount: true,
    };
}

/** The flags of {@link ApplicantFlagsParams}' rows, by lower-case standard ID. */
export function ProjectApplicantFlags(rows: readonly ApplicantFlagRow[]): Map<string, WorkspaceFlag[]> {
    const byStandard = new Map<string, WorkspaceFlag[]>();
    for (const row of rows) {
        const key = (row.StandardID ?? '').toLowerCase();
        const list = byStandard.get(key) ?? [];
        list.push({
            FlagKey: `flag-${list.length + 1}`,
            IsReply: row.ParentObservationID != null,
            AuthorLabel: row.AuthorType === 'Agent' ? 'Assistant' : 'Staff',
            Body: row.Body,
            CreatedAt: IsoStringOrNull(row.__mj_CreatedAt) ?? '',
        });
        byStandard.set(key, list);
    }
    return byStandard;
}

/** A visible message's standard, for the collapsed conversations' counts. */
export interface ApplicantMessageRow {
    StandardID: string | null;
}

/**
 * The read of the messages an applicant can read on an application (`MessageRules.VisibleTo`: the
 * `With Applicant` lane, `Not Required`), for the counts of the collapsed conversations (FR-4.15).
 * Run as the system user; only the standard of each row is selected.
 */
export function ApplicantMessageCountParams(applicationID: string): RunViewParams {
    return {
        EntityName: CredentialingEntity.ReviewMessage,
        ExtraFilter: `ApplicationID = '${QuoteSql(applicationID)}' AND Lane = 'With Applicant' AND ReleaseState = 'Not Required'`,
        Fields: ['StandardID'],
        ResultType: 'simple',
        IgnoreMaxRows: true,
        SkipTotalRowCount: true,
    };
}

/** Message counts by lower-case standard ID; the application's own conversation under the empty key. */
export function CountApplicantMessages(rows: readonly ApplicantMessageRow[]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const row of rows) {
        const key = (row.StandardID ?? '').toLowerCase();
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
}
