import {
    type IMetadataProvider,
    type RunViewParams,
    RunView,
    type UserInfo,
} from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    NOT_FOUND_REASON,
    ObservationRules,
    type AssessmentTiming,
    type ObservationAuthorType,
    type ObservationLane,
    type ObservationSeverity,
    type ObservationStatus,
    type ObservationType,
    type ObservationView,
    type Reaction,
    ReactionRules,
    type SelfAssessment,
} from '@mj-biz-apps/credentialing-core';
import type { Standing } from '../guards/ReviewAccess.js';
import { OperationSupport } from './OperationSupport.js';
import { IsoStringOrNull, TrimmedOrNull } from './PipelineSupport.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Raw section row projected via simple RunView. */
export interface RawSectionRow {
    ID: string;
    Number: string;
    Name: string;
    Sequence: number;
}

/** Raw standard row projected via simple RunView. */
export interface RawStandardRow {
    ID: string;
    SectionID: string;
    Code: string;
    Statement: string;
    Guidance: string | null;
    ResponseType: string;
    AssessmentTiming: AssessmentTiming | null;
    PassingScore: number | null;
    RubricID?: string | null;
    EvaluationMode: string;
    LineageKey: string;
    Sequence: number;
}

/** Raw review assignment row projected via simple RunView. */
export interface RawAssignmentRow {
    ID: string;
    ReviewerUserID: string;
    ReviewerNumber: number;
    Status: string;
}

/** Raw standard response row projected via simple RunView. */
export interface RawReviewResponseRow {
    ID: string;
    StandardID: string;
    Status: string;
    ResponseText: string | null;
    SelfAssessment: SelfAssessment | null;
    ConfirmedAt: Date | string | null;
    SourceType: string | null;
    SourceLabel: string | null;
}

/** Raw response citation row projected via simple RunView. */
export interface RawReviewCitationRow {
    ID: string;
    StandardResponseID: string;
    EvidenceDocumentID: string;
    ExtractionID: string | null;
    SourceLabel: string;
    PageReference: string | null;
    Excerpt: string;
    StartOffset: number;
    EndOffset: number;
}

/** Raw observation row projected via simple RunView. */
export interface RawObservationRow {
    ID: string;
    ApplicationID: string;
    StandardID: string | null;
    AuthorType: ObservationAuthorType;
    AuthorUserID: string | null;
    AuthorUser: string | null;
    AgentName: string | null;
    ObservationType: ObservationType;
    Severity: ObservationSeverity;
    Confidence: number | null;
    Body: string;
    Reasoning: string | null;
    Lane: ObservationLane;
    Status: ObservationStatus;
    ParentObservationID: string | null;
    IsBoardAction: boolean | number;
    IsAutomatedResult: boolean | number;
    IsImported: boolean | number;
    IsSuperseded: boolean | number;
    ReviewRunID: string | null;
    EvaluationRunID: string | null;
    EvidenceDocumentID: string | null;
    Excerpt: string | null;
    StartOffset: number | null;
    EndOffset: number | null;
    ExpectedValue: string | null;
    FoundValue: string | null;
    __mj_CreatedAt: Date | string;
}

/** Raw observation reaction row projected via simple RunView. */
export interface RawReactionRow {
    ID: string;
    ReviewObservationID: string;
    ReviewerUserID: string;
    Reaction: Reaction;
    IsCurrent: boolean | number;
}

/** Validates that `value` is a UUID, refusing with `Record not found.` otherwise. */
export function AssertUuid(value: string): string {
    const trimmed = value?.trim() ?? '';
    if (!UUID_RE.test(trimmed)) {
        OperationSupport.Refuse(NOT_FOUND_REASON);
    }
    return trimmed;
}

/** Escapes single quotes for RunView ExtraFilter predicates. */
export function QuoteSql(value: string): string {
    return value.replace(/'/g, "''");
}

/** Runs `params` in one `RunViews` call and returns typed result arrays; throws on failure. */
export async function RunSimpleViews(
    provider: IMetadataProvider,
    user: UserInfo,
    params: RunViewParams[],
    label: string,
): Promise<unknown[][]> {
    if (params.length === 0) {
        return [];
    }
    const rv = RunView.FromMetadataProvider(provider);
    const results = await rv.RunViews(params, user);
    return results.map((res, index) => {
        if (!res.Success) {
            throw new Error(`${label} query ${index} failed: ${res.ErrorMessage}`);
        }
        return (res.Results ?? []) as unknown[];
    });
}

/** Builds a map from lower-cased `ReviewerUserID` to assigned `ReviewerNumber` on an application. */
export async function LoadReviewerNumbers(
    provider: IMetadataProvider,
    applicationID: string,
    system: UserInfo,
): Promise<Map<string, number>> {
    const [rows] = await RunSimpleViews(
        provider,
        system,
        [
            {
                EntityName: CredentialingEntity.ReviewAssignment,
                ExtraFilter: `ApplicationID = '${QuoteSql(applicationID)}'`,
                Fields: ['ID', 'ReviewerUserID', 'ReviewerNumber', 'Status'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ],
        'WorkspaceSupport.LoadReviewerNumbers',
    );
    return BuildReviewerNumberMap(rows as RawAssignmentRow[]);
}

/** Converts raw assignment rows into a lower-cased `ReviewerUserID` -> `ReviewerNumber` lookup. */
export function BuildReviewerNumberMap(assignments: readonly RawAssignmentRow[]): Map<string, number> {
    const map = new Map<string, number>();
    for (const row of assignments) {
        if (row.ReviewerUserID) {
            map.set(row.ReviewerUserID.toLowerCase(), row.ReviewerNumber);
        }
    }
    return map;
}

/**
 * Verifies that `standardID` exists under `versionID` and, for Reviewer standing, that its
 * section is in the reviewer's assigned scope. Returns the standard's ID and SectionID.
 */
export async function RequireStandardInScope(
    provider: IMetadataProvider,
    standardID: string,
    versionID: string,
    standing: Standing,
    system: UserInfo,
): Promise<{ ID: string; SectionID: string; LineageKey: string }> {
    const validStandardID = AssertUuid(standardID);
    const [standardRows, sectionRows] = await RunSimpleViews(
        provider,
        system,
        [
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: `ID = '${QuoteSql(validStandardID)}'`,
                Fields: ['ID', 'SectionID', 'LineageKey'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Section,
                ExtraFilter: `ProgramVersionID = '${QuoteSql(versionID)}'`,
                Fields: ['ID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ],
        'WorkspaceSupport.RequireStandardInScope',
    );

    const std = (standardRows as Array<{ ID: string; SectionID: string; LineageKey: string }>)[0];
    if (!std) {
        OperationSupport.Refuse(NOT_FOUND_REASON);
    }

    const versionSectionIDs = (sectionRows as Array<{ ID: string }>).map((s) => s.ID);
    if (!versionSectionIDs.some((id) => UUIDsEqual(id, std.SectionID))) {
        OperationSupport.Refuse(NOT_FOUND_REASON);
    }

    if (standing.Audience === 'Reviewer') {
        const inScope = standing.SectionIDs.some((id) => UUIDsEqual(id, std.SectionID));
        if (!inScope) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
    }

    return std;
}

/** True when `row` is non-superseded, non-evaluation, and visible to `standing` under `agentVisible`. */
export function IsObservationVisible(
    row: Pick<RawObservationRow, 'AuthorType' | 'IsSuperseded' | 'EvaluationRunID'>,
    standing: Standing,
    agentVisibleToReviewers: boolean,
): boolean {
    if (Boolean(row.IsSuperseded) || row.EvaluationRunID != null) {
        return false;
    }
    if (standing.Audience === 'Reviewer') {
        return ObservationRules.VisibleToReviewer(
            { AuthorType: row.AuthorType },
            { AgentObservationsVisibleToReviewers: agentVisibleToReviewers },
        );
    }
    return true;
}

/** Computes the author label for `row`, masking identities as `Reviewer {n}` or `Staff` for reviewers. */
export function AuthorLabelFor(
    row: Pick<RawObservationRow, 'AuthorType' | 'AuthorUserID' | 'AuthorUser' | 'AgentName'>,
    standing: Standing,
    reviewerNumbers: ReadonlyMap<string, number>,
    humanNameOverride?: string | null,
): string {
    if (row.AuthorType === 'Agent') {
        return TrimmedOrNull(row.AgentName) ?? 'Assistant';
    }
    const authorUserID = row.AuthorUserID?.toLowerCase() ?? '';
    if (standing.Audience === 'Reviewer') {
        const num = authorUserID ? reviewerNumbers.get(authorUserID) : undefined;
        return num != null ? `Reviewer ${num}` : 'Staff';
    }
    return TrimmedOrNull(humanNameOverride) ?? TrimmedOrNull(row.AuthorUser) ?? 'Staff';
}

/** Evaluates whether the calling `standing` may react to `row`. */
export function ComputeCanReact(
    row: Pick<RawObservationRow, 'AuthorType' | 'IsAutomatedResult' | 'IsSuperseded' | 'IsImported' | 'EvaluationRunID'>,
    standing: Standing,
): { CanReact: boolean; CannotReactReason: string | null } {
    if (standing.Audience !== 'Reviewer') {
        return { CanReact: false, CannotReactReason: null };
    }
    const check = ReactionRules.CanReact(
        {
            AuthorType: row.AuthorType,
            IsAutomatedResult: Boolean(row.IsAutomatedResult),
            IsSuperseded: Boolean(row.IsSuperseded),
            IsImported: Boolean(row.IsImported),
            EvaluationRunID: row.EvaluationRunID ?? null,
        },
        'Agree',
        null,
        {
            IsAssignedReviewer: true,
            AssignmentStatus: standing.Assignment.Status,
        },
    );
    if (!check.Allowed && 'Reason' in check) {
        return { CanReact: false, CannotReactReason: check.Reason };
    }
    return { CanReact: true, CannotReactReason: null };
}

/** Projects a stored observation row and its visible replies into an `ObservationView`. */
export function ProjectObservation(
    row: RawObservationRow,
    replies: ObservationView[],
    standing: Standing,
    reviewerNumbers: ReadonlyMap<string, number>,
    humanNameOverride?: string | null,
): ObservationView {
    const reactCheck = ComputeCanReact(row, standing);
    return {
        ObservationID: row.ID,
        AuthorLabel: AuthorLabelFor(row, standing, reviewerNumbers, humanNameOverride),
        AuthorType: row.AuthorType,
        Type: row.ObservationType,
        Severity: row.Severity,
        Confidence: row.Confidence ?? null,
        Body: row.Body,
        Reasoning: row.Reasoning ?? null,
        Lane: row.Lane,
        Status: row.Status,
        IsBoardAction: Boolean(row.IsBoardAction),
        IsAutomatedResult: Boolean(row.IsAutomatedResult),
        Excerpt: row.Excerpt ?? null,
        EvidenceDocumentID: row.EvidenceDocumentID ?? null,
        StartOffset: row.StartOffset ?? null,
        EndOffset: row.EndOffset ?? null,
        ExpectedValue: row.ExpectedValue ?? null,
        FoundValue: row.FoundValue ?? null,
        CreatedAt: IsoStringOrNull(row.__mj_CreatedAt) ?? new Date(0).toISOString(),
        ReviewRunID: row.ReviewRunID ?? null,
        Replies: replies,
        CanReact: reactCheck.CanReact,
        CannotReactReason: reactCheck.CannotReactReason,
    };
}
