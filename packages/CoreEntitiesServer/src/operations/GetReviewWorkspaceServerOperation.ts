import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    AI_REVIEW_NOT_FINISHED_MESSAGE,
    AiReviewCouldNotRunMessage,
    AssignmentRules,
    CredentialingEntity,
    CredentialingOperation,
    type GetReviewWorkspaceInput,
    GetReviewWorkspaceOperation,
    NOT_FOUND_REASON,
    type ObservationTally,
    type ObservationView,
    type Reaction,
    type ResponseStatus,
    type ReviewWorkspace,
    type ReviewWorkspaceAIReview,
    type ReviewWorkspaceAssessment,
    type ReviewWorkspaceSection,
    type WorkspaceCitation,
    type WorkspaceReviewStandard,
} from '@mj-biz-apps/credentialing-core';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess, type ReviewApplicationAccess, type Standing } from '../guards/ReviewAccess.js';
import { OralBoardScoring } from '../assessments/OralBoardScoring.js';
import { ReviewRunPlanning, type ReviewRunStatus } from '../review/ReviewRunData.js';
import { SystemUser } from '../guards/SystemUser.js';
import { ApplicationScopeSupport } from './ApplicationScopeSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { IsoStringOrNull, TrimmedOrNull } from './PipelineSupport.js';
import {
    AssertUuid,
    BuildReviewerNumberMap,
    IsObservationVisible,
    ProjectObservation,
    QuoteSql,
    type RawAssignmentRow,
    type RawObservationRow,
    type RawReactionRow,
    type RawReviewResponseRow,
    type RawSectionRow,
    type RawStandardRow,
    RunSimpleViews,
} from './WorkspaceSupport.js';

interface RawCitationRow {
    ID: string;
    StandardResponseID: string;
    EvidenceDocumentID: string;
    SourceLabel: string;
    PageReference: string | null;
    Excerpt: string;
    StartOffset: number;
    EndOffset: number;
}

interface RawReviewAssessmentResultRow {
    StandardID: string;
    Source: string;
    ExternalReference: string | null;
    Score: number | null;
    Passed: boolean | number;
    RecordedAt: Date | string;
}

const OBSERVATION_FIELDS = [
    'ID',
    'ApplicationID',
    'StandardID',
    'AuthorType',
    'AuthorUserID',
    'AuthorUser',
    'AgentName',
    'ObservationType',
    'Severity',
    'Confidence',
    'Body',
    'Reasoning',
    'Lane',
    'Status',
    'ParentObservationID',
    'IsBoardAction',
    'IsAutomatedResult',
    'IsImported',
    'IsSuperseded',
    'ReviewRunID',
    'EvaluationRunID',
    'EvidenceDocumentID',
    'Excerpt',
    'StartOffset',
    'EndOffset',
    'ExpectedValue',
    'FoundValue',
    '__mj_CreatedAt',
];

/**
 * Loads the batched section-scoped read model for `Credentialing.GetReviewWorkspace`.
 * Enforces standing, reviewer section scope, rollout-flag gating of Agent rows, reviewer identity
 * masking, and stamps `LastVisitedAt` on valid reviewer opens.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetReviewWorkspace)
export class GetReviewWorkspaceServerOperation extends GetReviewWorkspaceOperation {
    protected override async Authorize(_input: GetReviewWorkspaceInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: GetReviewWorkspaceInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ReviewWorkspace> {
        const access = await ReviewAccess.Application(input.ApplicationID, provider, user);
        const standing = ReviewAccess.Require(access, 'Reviewer', 'Staff', 'Committee', 'Signatory');

        const requestedSectionID = TrimmedOrNull(input.SectionID);
        if (requestedSectionID != null) {
            AssertUuid(requestedSectionID);
        }

        const system = SystemUser.Get('Loading review workspace read model');

        const scopedStandardIDs = await ApplicationScopeSupport.LoadScopedStandardIDs(
            access.Application.ID,
            access.Application.Kind ?? 'Initial',
            provider,
        );

        // Batch 1: Sections of the program version + Reviewer assignments on the application (+ version standards when follow-up scoped).
        const batch1Params = [
            {
                EntityName: CredentialingEntity.Section,
                ExtraFilter: `ProgramVersionID = '${QuoteSql(access.Version.ID)}'`,
                OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
                Fields: ['ID', 'Number', 'Name', 'Sequence'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple' as const,
            },
            {
                EntityName: CredentialingEntity.ReviewAssignment,
                ExtraFilter: `ApplicationID = '${QuoteSql(access.Application.ID)}'`,
                OrderBy: 'ReviewerNumber ASC',
                Fields: ['ID', 'ReviewerUserID', 'ReviewerNumber', 'Status'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple' as const,
            },
            ...(scopedStandardIDs != null
                ? [
                      {
                          EntityName: CredentialingEntity.Standard,
                          ExtraFilter: `ProgramVersionID = '${QuoteSql(access.Version.ID)}'`,
                          Fields: ['ID', 'SectionID'],
                          IgnoreMaxRows: true,
                          SkipTotalRowCount: true,
                          ResultType: 'simple' as const,
                      },
                  ]
                : []),
        ];
        const batch1Results = await RunSimpleViews(provider, system, batch1Params, 'GetReviewWorkspace.Batch1');
        const rawSections = batch1Results[0] as RawSectionRow[];
        const rawAssignments = batch1Results[1] as RawAssignmentRow[];
        const scopedSectionIDs =
            scopedStandardIDs == null
                ? null
                : new Set(
                      (batch1Results[2] as Array<{ ID: string; SectionID: string }>)
                          .filter((st) => scopedStandardIDs.has(st.ID.toLowerCase()))
                          .map((st) => st.SectionID.toLowerCase()),
                  );

        const sections: ReviewWorkspaceSection[] = (
            scopedSectionIDs == null
                ? rawSections
                : rawSections.filter((sec) => scopedSectionIDs.has(sec.ID.toLowerCase()))
        ).map((sec) => ({
            SectionID: sec.ID,
            Number: sec.Number,
            Name: sec.Name,
            InScope:
                standing.Audience === 'Reviewer'
                    ? standing.SectionIDs.some((id) => UUIDsEqual(id, sec.ID))
                    : true,
        }));

        const targetSection = requestedSectionID
            ? sections.find((s) => UUIDsEqual(s.SectionID, requestedSectionID) && s.InScope)
            : sections.find((s) => s.InScope);
        if (!targetSection) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        // Stamp LastVisitedAt only after section scope has succeeded.
        if (standing.Audience === 'Reviewer') {
            await OperationWrite.Run(provider, async (scope) => {
                standing.Assignment.LastVisitedAt = new Date();
                await scope.Save(standing.Assignment);
            });
        }

        const reviewerNumbers = BuildReviewerNumberMap(rawAssignments);
        const appIDSql = QuoteSql(access.Application.ID);
        const subjectIDSql = QuoteSql(access.Subject.ID);
        const sectionIDSql = QuoteSql(targetSection.SectionID);

        // Batch 2: Section standards, application responses, subject citations, active observations, current reactions, review runs, assessment results.
        const [rawStandards, rawResponses, rawCitations, rawObservations, rawReactions, rawRuns, rawAssessments] = (await RunSimpleViews(
            provider,
            system,
            [
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `SectionID = '${sectionIDSql}'`,
                    OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
                    Fields: [
                        'ID',
                        'SectionID',
                        'Code',
                        'Statement',
                        'Guidance',
                        'ResponseType',
                        'AssessmentTiming',
                        'PassingScore',
                        'RubricID',
                        'EvaluationMode',
                        'LineageKey',
                        'Sequence',
                    ],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.StandardResponse,
                    ExtraFilter: `ApplicationID = '${appIDSql}'`,
                    OrderBy: '__mj_CreatedAt ASC',
                    Fields: [
                        'ID',
                        'StandardID',
                        'Status',
                        'ResponseText',
                        'SelfAssessment',
                        'ConfirmedAt',
                        'SourceType',
                        'SourceLabel',
                    ],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ResponseCitation,
                    ExtraFilter: `SubjectID = '${subjectIDSql}'`,
                    OrderBy: '__mj_CreatedAt ASC',
                    Fields: [
                        'ID',
                        'StandardResponseID',
                        'EvidenceDocumentID',
                        'SourceLabel',
                        'PageReference',
                        'Excerpt',
                        'StartOffset',
                        'EndOffset',
                    ],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewObservation,
                    ExtraFilter: `ApplicationID = '${appIDSql}' AND IsSuperseded = 0 AND EvaluationRunID IS NULL`,
                    OrderBy: '__mj_CreatedAt ASC',
                    Fields: OBSERVATION_FIELDS,
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ObservationReaction,
                    ExtraFilter: `SubjectID = '${subjectIDSql}' AND IsCurrent = 1`,
                    OrderBy: '__mj_CreatedAt ASC',
                    Fields: ['ID', 'ReviewObservationID', 'ReviewerUserID', 'Reaction', 'IsCurrent'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewRun,
                    ExtraFilter: `ApplicationID = '${appIDSql}' AND Kind = 'Review' AND EvaluationRunID IS NULL AND (SectionID IS NULL OR SectionID = '${sectionIDSql}')`,
                    OrderBy: '__mj_CreatedAt DESC',
                    Fields: ['Status', 'Note'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.AssessmentResult,
                    ExtraFilter: `ApplicationID = '${appIDSql}' AND IsCurrent = 1`,
                    Fields: ['StandardID', 'Source', 'ExternalReference', 'Score', 'Passed', 'RecordedAt'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            'GetReviewWorkspace.Batch2',
        )) as [
            RawStandardRow[],
            RawReviewResponseRow[],
            RawCitationRow[],
            RawObservationRow[],
            RawReactionRow[],
            RunStateRow[],
            RawReviewAssessmentResultRow[],
        ];

        const assessmentByStandardID = new Map<string, RawReviewAssessmentResultRow>(
            rawAssessments.map((ar) => [ar.StandardID.toLowerCase(), ar]),
        );

        const responseByStandardID = new Map<string, RawReviewResponseRow>();
        for (const r of rawResponses) {
            responseByStandardID.set(r.StandardID.toLowerCase(), r);
        }

        const citationsByResponseID = new Map<string, WorkspaceCitation[]>();
        for (const c of rawCitations) {
            const key = c.StandardResponseID.toLowerCase();
            let list = citationsByResponseID.get(key);
            if (!list) {
                list = [];
                citationsByResponseID.set(key, list);
            }
            list.push({
                CitationID: c.ID,
                EvidenceDocumentID: c.EvidenceDocumentID,
                SourceLabel: c.SourceLabel,
                PageReference: c.PageReference ?? null,
                Excerpt: c.Excerpt,
                StartOffset: c.StartOffset,
                EndOffset: c.EndOffset,
            });
        }

        const reactionsByObsID = new Map<string, RawReactionRow[]>();
        for (const rx of rawReactions) {
            if (!Boolean(rx.IsCurrent)) {
                continue;
            }
            const key = rx.ReviewObservationID.toLowerCase();
            let list = reactionsByObsID.get(key);
            if (!list) {
                list = [];
                reactionsByObsID.set(key, list);
            }
            list.push(rx);
        }

        const agentVisible = Boolean(access.Version.AgentObservationsVisibleToReviewers);
        const rootsByStandardID = new Map<string, RawObservationRow[]>();
        const repliesByParentID = new Map<string, RawObservationRow[]>();
        const openDiscrepancyStandards = new Set<string>();
        for (const obs of rawObservations) {
            if (
                obs.ObservationType === 'Discrepancy' &&
                obs.Status === 'Open' &&
                !Boolean(obs.IsSuperseded) &&
                obs.EvaluationRunID == null &&
                obs.StandardID != null
            ) {
                openDiscrepancyStandards.add(obs.StandardID.toLowerCase());
            }
            if (!IsObservationVisible(obs, standing, agentVisible)) {
                continue;
            }
            if (obs.ParentObservationID != null) {
                const parentKey = obs.ParentObservationID.toLowerCase();
                let list = repliesByParentID.get(parentKey);
                if (!list) {
                    list = [];
                    repliesByParentID.set(parentKey, list);
                }
                list.push(obs);
            } else if (obs.StandardID != null) {
                const stdKey = obs.StandardID.toLowerCase();
                let list = rootsByStandardID.get(stdKey);
                if (!list) {
                    list = [];
                    rootsByStandardID.set(stdKey, list);
                }
                list.push(obs);
            }
        }

        const scopedStandards =
            scopedStandardIDs == null
                ? rawStandards
                : rawStandards.filter((std) => scopedStandardIDs.has(std.ID.toLowerCase()));
        const oralBoardByStandardID = await OralBoardScoring.LoadWorkspaceOralBoardByStandard({
            ApplicationID: access.Application.ID,
            ApplicationStatus: access.Application.Status,
            IsHistorical: Boolean(access.Application.IsHistorical),
            Standards: scopedStandards.map((std) => ({
                ID: std.ID,
                RubricID: std.RubricID ?? null,
                AssessmentTiming: std.AssessmentTiming ?? null,
            })),
            Standing: standing,
            CallerID: user.ID,
            Provider: provider,
        });
        const standards: WorkspaceReviewStandard[] = scopedStandards.map((std) => {
            const resp = responseByStandardID.get(std.ID.toLowerCase());
            const citations = resp ? (citationsByResponseID.get(resp.ID.toLowerCase()) ?? []) : [];
            const roots = rootsByStandardID.get(std.ID.toLowerCase()) ?? [];

            const myReactionByObservation: Record<string, Reaction> = {};
            const tally: Record<string, ObservationTally> = {};

            const recordReactions = (obsID: string): void => {
                const obsTally: ObservationTally = { Agree: 0, Disagree: 0, AgreeWithChanges: 0 };
                for (const rx of reactionsByObsID.get(obsID.toLowerCase()) ?? []) {
                    if (standing.Audience === 'Reviewer' && UUIDsEqual(rx.ReviewerUserID, user.ID)) {
                        myReactionByObservation[obsID] = rx.Reaction;
                    } else {
                        if (rx.Reaction === 'Agree') {
                            obsTally.Agree += 1;
                        } else if (rx.Reaction === 'Disagree') {
                            obsTally.Disagree += 1;
                        } else if (rx.Reaction === 'Agree With Changes') {
                            obsTally.AgreeWithChanges += 1;
                        }
                    }
                }
                tally[obsID] = obsTally;
            };

            const observations: ObservationView[] = roots.map((root) => {
                recordReactions(root.ID);
                const replyViews = (repliesByParentID.get(root.ID.toLowerCase()) ?? []).map((reply) => {
                    recordReactions(reply.ID);
                    return ProjectObservation(reply, [], standing, reviewerNumbers);
                });
                return ProjectObservation(root, replyViews, standing, reviewerNumbers);
            });

            const rawStatus = (resp?.Status as ResponseStatus | undefined) ?? 'Empty';
            const effectiveStatus: ResponseStatus =
                rawStatus === 'Confirmed' && openDiscrepancyStandards.has(std.ID.toLowerCase()) ? 'Flagged' : rawStatus;

            let assessment: ReviewWorkspaceAssessment | null = null;
            if (std.ResponseType === 'Assessment') {
                const ar = assessmentByStandardID.get(std.ID.toLowerCase()) ?? null;
                assessment = {
                    Timing: std.AssessmentTiming ?? 'Before Submission',
                    PassingScore: std.PassingScore != null ? Number(std.PassingScore) : null,
                    Status: ar == null ? 'Pending' : Boolean(ar.Passed) ? 'Passed' : 'Failed',
                    Score: ar?.Score != null ? Number(ar.Score) : null,
                    Source: ar?.Source ?? null,
                    ExternalReference: ar?.ExternalReference ?? null,
                    RecordedAt: IsoStringOrNull(ar?.RecordedAt),
                };
            }

            return {
                StandardID: std.ID,
                Code: std.Code,
                Statement: std.Statement,
                Guidance: std.Guidance ?? null,
                ResponseType: std.ResponseType,
                EvaluationMode: std.EvaluationMode,
                Response: {
                    Status: effectiveStatus,
                    Text: resp?.ResponseText ?? null,
                    SelfAssessment: resp?.SelfAssessment ?? null,
                    ConfirmedAt: IsoStringOrNull(resp?.ConfirmedAt),
                    SourceLabel: resp?.SourceLabel ?? null,
                    IsCarriedForward: resp?.SourceType === 'Prior Response',
                    Citations: citations,
                },
                Assessment: assessment,
                OralBoard: oralBoardByStandardID.get(std.ID.toLowerCase()) ?? null,
                Observations: observations,
                MyReactionByObservation: myReactionByObservation,
                Tally: tally,
            };
        });

        const postRights = computePostRights(standing);
        const aiReview = computeAIReview(rawRuns[0] ?? null, postRights.CanPost && standing.Audience !== 'Committee' && standing.Audience !== 'Signatory', access);

        return {
            Header: {
                ProgramName: access.Program.Name,
                VersionLabel: access.Version.Label,
                SubjectLabel: access.Subject.DisplayName,
                Status: access.Application.Status,
                Kind: access.Application.Kind ?? 'Initial',
                ConflictAttestedAt:
                    standing.Audience === 'Reviewer' ? IsoStringOrNull(standing.Assignment.ConflictAttestedAt) : null,
                Audience: standing.Audience,
                CanPost: postRights.CanPost,
                CannotPostReason: postRights.CannotPostReason,
                IsRenewal: Boolean(access.Application.IsRenewal),
                AIReview: aiReview,
            },
            Sections: sections,
            Standards: standards,
        };
    }
}

/** The latest production review run covering a section, as the workspace reads it. */
interface RunStateRow {
    Status: ReviewRunStatus;
    Note: string | null;
}

/** The AI review line of the workspace (plan Task 8): review never waits on it. */
function computeAIReview(latest: RunStateRow | null, mayPost: boolean, access: ReviewApplicationAccess): ReviewWorkspaceAIReview {
    const reviewable = ReviewRunPlanning.IsReviewable(
        { ID: access.Application.ID, SubjectID: access.Subject.ID, Status: access.Application.Status, IsHistorical: Boolean(access.Application.IsHistorical) },
        null,
    );
    const canRequest = mayPost && reviewable;
    if (latest == null) {
        return { State: 'None', Message: null, CanRequest: canRequest };
    }
    if (latest.Status === 'Pending' || latest.Status === 'Running') {
        return { State: 'Waiting', Message: AI_REVIEW_NOT_FINISHED_MESSAGE, CanRequest: canRequest };
    }
    if (latest.Status === 'Complete') {
        return { State: 'Complete', Message: null, CanRequest: canRequest };
    }
    return { State: 'Could Not Run', Message: AiReviewCouldNotRunMessage(latest.Note ?? 'no reason was recorded.'), CanRequest: canRequest };
}

function computePostRights(standing: Standing): { CanPost: boolean; CannotPostReason: string | null } {
    if (standing.Audience === 'Reviewer') {
        const res = AssignmentRules.CanPost({ Status: standing.Assignment.Status });
        if (!res.Allowed && 'Reason' in res) {
            return { CanPost: false, CannotPostReason: res.Reason };
        }
        return { CanPost: true, CannotPostReason: null };
    }
    if (standing.Audience === 'Staff') {
        return { CanPost: true, CannotPostReason: null };
    }
    return { CanPost: false, CannotPostReason: null };
}
