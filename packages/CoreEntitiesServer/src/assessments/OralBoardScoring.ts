import { BaseAction } from '@memberjunction/actions';
import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, MJGlobal, UUIDsEqual } from '@memberjunction/global';
import { ProviderRubricEngine, SubmitHumanRubricAction } from '@memberjunction/rubrics';
import {
    AssessmentRules,
    CredentialingEntity,
    NOT_FOUND_REASON,
    ORAL_BOARD_TOO_FEW_EVALUATIONS_REASON,
    type ApplicationKind,
    type ApplicationStatus,
    type AssessmentTiming,
    type OralBoardScoreAnswer,
    type ReviewWorkspaceOralBoard,
    type ReviewWorkspaceRubricCriterion,
    type ReviewWorkspaceRubricScaleLevel,
} from '@mj-biz-apps/credentialing-core';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess, type Standing } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { ApplicationScopeSupport } from '../operations/ApplicationScopeSupport.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { RequireRule } from '../operations/ResponseWorkspaceHelper.js';
import { IsoStringOrNull } from '../operations/PipelineSupport.js';
import { Assessments } from './Assessments.js';

/** MJ's action that commits a human evaluation, its scores and the Submitted status together. */
const SUBMIT_HUMAN_RUBRIC_ACTION = 'Submit Human Rubric';
/** The provider and the evaluation, as the action's writer takes them. */
type RubricWriteProvider = Parameters<SubmitHumanRubricAction['Invoke']>[0];
type HumanEvaluation = Parameters<SubmitHumanRubricAction['Invoke']>[2];

interface AppRow {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: ApplicationStatus;
    Kind: ApplicationKind | null;
    IsHistorical: boolean | number | null;
}

interface StdRow {
    ID: string;
    ProgramVersionID: string;
    Code: string;
    ResponseType: string;
    AssessmentTiming: AssessmentTiming | null;
    PassingScore: number | null;
    RubricID: string | null;
}

interface TeamRow {
    ID: string;
    Kind: string;
    Status: string;
}

interface RubricVersionRow {
    ID: string;
    RubricID: string;
    Rubric?: string;
    MajorVersion: number;
    Status: string;
}

interface RubricRow {
    ID: string;
    Name: string;
}

interface RubricCriterionRow {
    ID: string;
    RubricVersionID: string;
    Name: string;
    Description: string | null;
    NodeType: 'Criterion' | 'Group';
    ScaleID: string | null;
    Weight: number;
    Sequence: number;
}

interface RubricScaleRow {
    ID: string;
    ScaleType: string;
    MinValue: number | null;
    MaxValue: number | null;
}

interface RubricScaleLevelRow {
    ID: string;
    ScaleID: string;
    Label: string;
    Value: number;
    Description: string | null;
    Sequence: number;
}

interface RubricEvaluationRow {
    ID: string;
    EvaluatorUserID: string;
    ContextRecordID: string | null;
    NormalizedScore: number | null;
    SubmittedAt: Date | string | null;
}

interface RubricEvaluationScoreRow {
    EvaluationID: string;
    CriterionID: string;
    ScaleLevelID: string | null;
    RawValue: number | null;
    Rationale: string | null;
}

/**
 * Server helpers for oral board examiner scoring via the core `'Submit Human Rubric'` action
 * and mean consensus closing via `ProviderRubricEngine.ConsensusForSubject`.
 */
export class OralBoardScoring {
    /**
     * Submits one examiner's rubric scores for an oral board assessment standard by invoking
     * `'Submit Human Rubric'` as `input.Caller`.
     */
    public static async SubmitScore(input: {
        ApplicationID: string;
        StandardID: string;
        Answers: OralBoardScoreAnswer[];
        Caller: UserInfo;
        Provider: IMetadataProvider;
    }): Promise<{ EvaluationID: string; Status: string; NormalizedScore: number | null }> {
        if (!IsValidUUID(input.ApplicationID) || !IsValidUUID(input.StandardID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (!Array.isArray(input.Answers) || input.Answers.length === 0) {
            OperationSupport.Refuse('Score at least one rubric criterion before submitting.');
        }
        for (const ans of input.Answers) {
            if (!ans || !IsValidUUID(ans.CriterionID)) {
                OperationSupport.Refuse('Choose a valid rubric criterion for each score.');
            }
            if (ans.ScaleLevelID != null && !IsValidUUID(ans.ScaleLevelID)) {
                OperationSupport.Refuse('Choose a valid scale level.');
            }
            if (ans.RawValue != null && (typeof ans.RawValue !== 'number' || !Number.isFinite(ans.RawValue))) {
                OperationSupport.Refuse('Enter a valid numeric score.');
            }
        }

        const access = await ReviewAccess.Application(input.ApplicationID, input.Provider, input.Caller);
        const reviewerStanding = ReviewAccess.Require(access, 'Reviewer');
        if (reviewerStanding.Audience !== 'Reviewer') {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const system = SystemUser.Get('Oral board examiner score');
        const rv = RunView.FromMetadataProvider(input.Provider);

        const [teamRes, stdRes] = await rv.RunViews<TeamRow | StdRow>(
            [
                reviewerStanding.Assignment.ReviewTeamID != null
                    ? {
                          EntityName: CredentialingEntity.ReviewTeam,
                          ExtraFilter: `ID = '${EscapeSQLString(reviewerStanding.Assignment.ReviewTeamID)}'`,
                          Fields: ['ID', 'Kind', 'Status'],
                          MaxRows: 1,
                          ResultType: 'simple',
                      }
                    : {
                          EntityName: CredentialingEntity.ReviewTeam,
                          ExtraFilter: '1 = 0',
                          Fields: ['ID', 'Kind', 'Status'],
                          MaxRows: 1,
                          ResultType: 'simple',
                      },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ID = '${EscapeSQLString(input.StandardID)}' AND ProgramVersionID = '${EscapeSQLString(access.Application.ProgramVersionID)}'`,
                    Fields: ['ID', 'ProgramVersionID', 'Code', 'ResponseType', 'AssessmentTiming', 'PassingScore', 'RubricID'],
                    MaxRows: 1,
                    ResultType: 'simple',
                },
            ],
            system,
        );

        const team = (teamRes?.Results?.[0] as TeamRow | undefined) ?? null;
        const standard = (stdRes?.Results?.[0] as StdRow | undefined) ?? null;
        if (!standard) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const scoped = await ApplicationScopeSupport.LoadScopedStandardIDs(
            access.Application.ID,
            access.Application.Kind ?? 'Initial',
            input.Provider,
        );
        if (scoped != null && !scoped.has(standard.ID.toLowerCase())) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (standard.ResponseType !== 'Assessment') {
            OperationSupport.Refuse('Choose a During Review assessment standard with a rubric.');
        }

        RequireRule(
            AssessmentRules.CanExaminerScore({
                ApplicationStatus: access.Application.Status,
                IsHistorical: Boolean(access.Application.IsHistorical),
                TeamKind: team?.Kind ?? null,
                TeamStatus: team?.Status ?? null,
                Role: reviewerStanding.Assignment.Role,
                AssignmentStatus: reviewerStanding.Assignment.Status,
                HasRubric: standard.RubricID != null,
                AssessmentTiming: standard.AssessmentTiming,
            }),
        );

        const rubricID = standard.RubricID!;
        const verRes = await rv.RunView<RubricVersionRow>(
            {
                EntityName: 'MJ: Rubric Versions',
                ExtraFilter: `RubricID = '${EscapeSQLString(rubricID)}' AND Status = 'Published'`,
                OrderBy: 'MajorVersion DESC',
                Fields: ['ID', 'RubricID', 'MajorVersion', 'Status'],
                MaxRows: 1,
                ResultType: 'simple',
            },
            system,
        );
        const publishedVersion = verRes.Results?.[0] ?? null;
        if (!publishedVersion) {
            OperationSupport.Refuse('This rubric has no published version.');
        }

        const appEntity = input.Provider.EntityByName(CredentialingEntity.Application);
        const stdEntity = input.Provider.EntityByName(CredentialingEntity.Standard);
        if (!appEntity || !stdEntity) {
            throw new Error('Required credentialing entity metadata was not found for oral board scoring.');
        }

        const priorEvalRes = await rv.RunView<{ ID: string }>(
            {
                EntityName: 'MJ: Rubric Evaluations',
                ExtraFilter:
                    `RubricID = '${EscapeSQLString(rubricID)}' ` +
                    `AND SubjectEntityID = '${EscapeSQLString(appEntity.ID)}' ` +
                    `AND SubjectRecordID = '${EscapeSQLString(access.Application.ID)}' ` +
                    `AND ContextEntityID = '${EscapeSQLString(stdEntity.ID)}' ` +
                    `AND ContextRecordID = '${EscapeSQLString(standard.ID)}' ` +
                    `AND EvaluatorUserID = '${EscapeSQLString(input.Caller.ID)}' ` +
                    `AND Status = 'Submitted'`,
                Fields: ['ID'],
                OrderBy: '__mj_CreatedAt DESC',
                MaxRows: 1,
                ResultType: 'simple',
            },
            system,
        );
        const priorEvalID = priorEvalRes.Results?.[0]?.ID ?? null;

        const evaluationID = await OralBoardScoring.writeEvaluation(
            {
                rubricVersionId: publishedVersion.ID,
                subjectEntityId: appEntity.ID,
                subjectRecordId: access.Application.ID,
                contextEntityId: stdEntity.ID,
                contextRecordId: standard.ID,
                evaluatorUserId: input.Caller.ID,
                supersedesEvaluationId: priorEvalID,
                answers: input.Answers.map((a) => ({
                    CriterionId: a.CriterionID,
                    ScaleLevelId: a.ScaleLevelID ?? null,
                    RawValue: a.RawValue ?? null,
                    Rationale: a.Rationale ?? null,
                })),
            },
            input.Provider,
            system,
        );

        let normalizedScore: number | null = null;
        const evalRowRes = await rv.RunView<{ NormalizedScore: number | null }>(
            {
                EntityName: 'MJ: Rubric Evaluations',
                ExtraFilter: `ID = '${EscapeSQLString(evaluationID)}'`,
                Fields: ['NormalizedScore'],
                MaxRows: 1,
                ResultType: 'simple',
            },
            system,
        );
        if (evalRowRes.Success && evalRowRes.Results?.[0]?.NormalizedScore != null) {
            normalizedScore = Number(evalRowRes.Results[0].NormalizedScore);
        }

        return {
            EvaluationID: evaluationID,
            Status: 'Submitted',
            NormalizedScore: normalizedScore,
        };
    }

    /**
     * Writes the examiner's evaluation and its scores as the system user, with the examiner recorded as the evaluator.
     * Reviewers hold no Create or Update on the two rubric entities, so `SubmitScore` (which has already checked the
     * application, the standard's scope and the rubric) is the only way a score is written. MJ's `Submit Human Rubric`
     * action commits the evaluation, its scores and the Submitted status in one transaction.
     */
    private static async writeEvaluation(evaluation: HumanEvaluation, provider: IMetadataProvider, system: UserInfo): Promise<string> {
        const action = MJGlobal.Instance.ClassFactory.CreateInstance<SubmitHumanRubricAction>(BaseAction, SUBMIT_HUMAN_RUBRIC_ACTION);
        if (!(action instanceof SubmitHumanRubricAction)) {
            throw new Error(`The '${SUBMIT_HUMAN_RUBRIC_ACTION}' action is not registered.`);
        }
        const submitted = await action.Invoke(provider as RubricWriteProvider, system, evaluation);
        if (!submitted.id) {
            throw new Error(`The '${SUBMIT_HUMAN_RUBRIC_ACTION}' action did not return an evaluation.`);
        }
        return submitted.id;
    }

    /**
     * Computes mean rubric consensus across submitted oral board evaluations via
     * `ProviderRubricEngine.ConsensusForSubject` and writes an `AssessmentResult` with
     * `Source = 'Oral Board'`. Refuses with fewer than two submitted evaluations.
     */
    public static async Consensus(input: {
        ApplicationID: string;
        StandardID: string;
        ActingUser: UserInfo;
        Provider: IMetadataProvider;
        Method?: 'Mean' | 'Median' | 'TrimmedMean';
    }): Promise<{
        AssessmentResultID: string;
        Score: number;
        Passed: boolean;
        SampleSize: number;
        RecordedAt: string;
    }> {
        if (!IsValidUUID(input.ApplicationID) || !IsValidUUID(input.StandardID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const access = await ReviewAccess.Application(input.ApplicationID, input.Provider, input.ActingUser);
        const system = SystemUser.Get('Closing oral board assessment');
        const rv = RunView.FromMetadataProvider(input.Provider);

        const standing = ReviewAccess.Require(access, 'Staff', 'Reviewer');
        const isStaff = standing.Audience === 'Staff';
        let teamKind: string | null = null;
        let teamStatus: string | null = null;
        let role: string | null = null;
        let assignmentStatus: string | null = null;

        if (!isStaff) {
            if (standing.Audience !== 'Reviewer') {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            role = standing.Assignment.Role;
            assignmentStatus = standing.Assignment.Status;
            if (standing.Assignment.ReviewTeamID != null) {
                const teamRes = await rv.RunView<TeamRow>(
                    {
                        EntityName: CredentialingEntity.ReviewTeam,
                        ExtraFilter: `ID = '${EscapeSQLString(standing.Assignment.ReviewTeamID)}'`,
                        Fields: ['ID', 'Kind', 'Status'],
                        MaxRows: 1,
                        ResultType: 'simple',
                    },
                    system,
                );
                const team = teamRes.Results?.[0] ?? null;
                teamKind = team?.Kind ?? null;
                teamStatus = team?.Status ?? null;
            }
        }

        RequireRule(
            AssessmentRules.CanCloseOralBoard({
                ApplicationStatus: access.Application.Status,
                IsHistorical: Boolean(access.Application.IsHistorical),
                IsStaff: isStaff,
                TeamKind: teamKind,
                TeamStatus: teamStatus,
                Role: role,
                AssignmentStatus: assignmentStatus,
                EvaluationCount: 2,
            }),
        );

        return OperationWrite.Run(input.Provider, async (scope) => {
            await AuthoringLock.ForSubject(access.Subject.ID, input.Provider, input.ActingUser);
            await AuthoringLock.ForApplication(access.Application.ID, input.Provider, input.ActingUser);

            const [appRes, stdRes] = await rv.RunViews<AppRow | StdRow>(
                [
                    {
                        EntityName: CredentialingEntity.Application,
                        ExtraFilter: `ID = '${EscapeSQLString(access.Application.ID)}'`,
                        Fields: ['ID', 'SubjectID', 'ProgramVersionID', 'Status', 'Kind', 'IsHistorical'],
                        MaxRows: 1,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.Standard,
                        ExtraFilter: `ID = '${EscapeSQLString(input.StandardID)}'`,
                        Fields: ['ID', 'ProgramVersionID', 'Code', 'ResponseType', 'AssessmentTiming', 'PassingScore', 'RubricID'],
                        MaxRows: 1,
                        ResultType: 'simple',
                    },
                ],
                system,
            );

            const app = (appRes?.Results?.[0] as AppRow | undefined) ?? null;
            const std = (stdRes?.Results?.[0] as StdRow | undefined) ?? null;
            if (!app || !std || !UUIDsEqual(std.ProgramVersionID, app.ProgramVersionID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (std.ResponseType !== 'Assessment' || std.AssessmentTiming !== 'During Review') {
                OperationSupport.Refuse('Choose a During Review assessment standard with a rubric.');
            }
            if (std.RubricID == null) {
                OperationSupport.Refuse('This assessment standard does not have a rubric.');
            }

            const scoped = await ApplicationScopeSupport.LoadScopedStandardIDs(
                app.ID,
                app.Kind ?? 'Initial',
                input.Provider,
            );
            if (scoped != null && !scoped.has(std.ID.toLowerCase())) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const engine = ProviderRubricEngine(input.Provider, system);
            const consensus = await engine.ConsensusForSubject({
                rubricId: std.RubricID,
                subjectEntityName: CredentialingEntity.Application,
                subjectRecordId: app.ID,
                contextEntityName: CredentialingEntity.Standard,
                contextRecordId: std.ID,
                method: input.Method ?? 'Mean',
            });

            if (consensus.SampleSize < 2 || consensus.Overall == null) {
                OperationSupport.Refuse(ORAL_BOARD_TOO_FEW_EVALUATIONS_REASON);
            }

            RequireRule(
                AssessmentRules.CanCloseOralBoard({
                    ApplicationStatus: app.Status,
                    IsHistorical: Boolean(app.IsHistorical),
                    IsStaff: isStaff,
                    TeamKind: teamKind,
                    TeamStatus: teamStatus,
                    Role: role,
                    AssignmentStatus: assignmentStatus,
                    EvaluationCount: consensus.SampleSize,
                }),
            );

            const overall = Number(consensus.Overall);
            const passingScore = std.PassingScore != null ? Number(std.PassingScore) : null;
            const passed = AssessmentRules.OralBoardPassed(overall, passingScore);

            const saved = await Assessments.WriteInLockedScope(
                {
                    ApplicationID: app.ID,
                    StandardID: std.ID,
                    Passed: passed,
                    Score: overall,
                    Source: 'Oral Board',
                    ExternalReference: null,
                    RubricEvaluationID: null,
                    RecordedByUserID: input.ActingUser.ID,
                    HookRunID: null,
                    WriterUser: system,
                },
                scope,
                input.Provider,
            );

            return {
                AssessmentResultID: saved.ID,
                Score: overall,
                Passed: passed,
                SampleSize: consensus.SampleSize,
                RecordedAt: (saved.RecordedAt instanceof Date ? saved.RecordedAt : new Date(saved.RecordedAt)).toISOString(),
            };
        });
    }

    /**
     * Builds oral board scoring metadata for `GetReviewWorkspace` without ever exposing another
     * examiner's name, ID, or individual scores.
     */
    public static async LoadWorkspaceOralBoardByStandard(input: {
        ApplicationID: string;
        ApplicationStatus: ApplicationStatus;
        IsHistorical: boolean;
        Standards: readonly { ID: string; RubricID: string | null; AssessmentTiming: AssessmentTiming | null }[];
        Standing: Standing;
        CallerID: string;
        Provider: IMetadataProvider;
    }): Promise<Map<string, ReviewWorkspaceOralBoard>> {
        const result = new Map<string, ReviewWorkspaceOralBoard>();
        const rubricStds = input.Standards.filter((s) => s.RubricID != null);
        if (rubricStds.length === 0) {
            return result;
        }

        const system = SystemUser.Get('Loading oral board rubric workspace');
        const rv = RunView.FromMetadataProvider(input.Provider);

        const rubricIDs = [...new Set(rubricStds.map((s) => s.RubricID!.toUpperCase()))];
        const rubricListSql = rubricIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
        const stdListSql = rubricStds.map((s) => `'${EscapeSQLString(s.ID)}'`).join(', ');

        const appEntity = input.Provider.EntityByName(CredentialingEntity.Application);
        const stdEntity = input.Provider.EntityByName(CredentialingEntity.Standard);

        const [rubricRes, versionRes, evalRes, teamRes] = await rv.RunViews<
            RubricRow | RubricVersionRow | RubricEvaluationRow | TeamRow
        >(
            [
                {
                    EntityName: 'MJ: Rubrics',
                    ExtraFilter: `ID IN (${rubricListSql})`,
                    Fields: ['ID', 'Name'],
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: 'MJ: Rubric Versions',
                    ExtraFilter: `RubricID IN (${rubricListSql}) AND Status = 'Published'`,
                    OrderBy: 'MajorVersion DESC',
                    Fields: ['ID', 'RubricID', 'MajorVersion', 'Status'],
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                },
                appEntity && stdEntity
                    ? {
                          EntityName: 'MJ: Rubric Evaluations',
                          ExtraFilter:
                              `SubjectEntityID = '${EscapeSQLString(appEntity.ID)}' ` +
                              `AND SubjectRecordID = '${EscapeSQLString(input.ApplicationID)}' ` +
                              `AND ContextEntityID = '${EscapeSQLString(stdEntity.ID)}' ` +
                              `AND ContextRecordID IN (${stdListSql}) ` +
                              `AND Status = 'Submitted'`,
                          Fields: ['ID', 'EvaluatorUserID', 'ContextRecordID', 'NormalizedScore', 'SubmittedAt'],
                          IgnoreMaxRows: true,
                          ResultType: 'simple',
                      }
                    : {
                          EntityName: 'MJ: Rubric Evaluations',
                          ExtraFilter: '1 = 0',
                          Fields: ['ID', 'EvaluatorUserID', 'ContextRecordID', 'NormalizedScore', 'SubmittedAt'],
                          MaxRows: 1,
                          ResultType: 'simple',
                      },
                input.Standing.Audience === 'Reviewer' && input.Standing.Assignment.ReviewTeamID != null
                    ? {
                          EntityName: CredentialingEntity.ReviewTeam,
                          ExtraFilter: `ID = '${EscapeSQLString(input.Standing.Assignment.ReviewTeamID)}'`,
                          Fields: ['ID', 'Kind', 'Status'],
                          MaxRows: 1,
                          ResultType: 'simple',
                      }
                    : {
                          EntityName: CredentialingEntity.ReviewTeam,
                          ExtraFilter: '1 = 0',
                          Fields: ['ID', 'Kind', 'Status'],
                          MaxRows: 1,
                          ResultType: 'simple',
                      },
            ],
            system,
        );

        const rubricNameByID = new Map<string, string>(
            (rubricRes.Results as RubricRow[]).map((r) => [r.ID.toLowerCase(), r.Name]),
        );
        const versionByRubricID = new Map<string, RubricVersionRow>();
        for (const v of versionRes.Results as RubricVersionRow[]) {
            const key = v.RubricID.toLowerCase();
            if (!versionByRubricID.has(key)) {
                versionByRubricID.set(key, v);
            }
        }
        const versionIDs = [...versionByRubricID.values()].map((v) => v.ID);
        if (versionIDs.length === 0) {
            return result;
        }
        const verListSql = versionIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
        const evalRows = evalRes.Results as RubricEvaluationRow[];
        const myEvals =
            input.Standing.Audience === 'Reviewer'
                ? evalRows.filter((e) => UUIDsEqual(e.EvaluatorUserID, input.CallerID))
                : [];
        const myEvalIDs = myEvals.map((e) => `'${EscapeSQLString(e.ID)}'`).join(', ');

        const [criteriaRes, myScoresRes] = await rv.RunViews<RubricCriterionRow | RubricEvaluationScoreRow>(
            [
                {
                    EntityName: 'MJ: Rubric Criteria',
                    ExtraFilter: `RubricVersionID IN (${verListSql})`,
                    OrderBy: 'Sequence ASC, Name ASC',
                    Fields: ['ID', 'RubricVersionID', 'Name', 'Description', 'NodeType', 'ScaleID', 'Weight', 'Sequence'],
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                },
                myEvalIDs.length > 0
                    ? {
                          EntityName: 'MJ: Rubric Evaluation Scores',
                          ExtraFilter: `EvaluationID IN (${myEvalIDs})`,
                          Fields: ['EvaluationID', 'CriterionID', 'ScaleLevelID', 'RawValue', 'Rationale'],
                          IgnoreMaxRows: true,
                          ResultType: 'simple',
                      }
                    : {
                          EntityName: 'MJ: Rubric Evaluation Scores',
                          ExtraFilter: '1 = 0',
                          Fields: ['EvaluationID', 'CriterionID', 'ScaleLevelID', 'RawValue', 'Rationale'],
                          MaxRows: 1,
                          ResultType: 'simple',
                      },
            ],
            system,
        );

        const criteriaRows = (criteriaRes.Results as RubricCriterionRow[]).filter((c) => c.NodeType === 'Criterion');
        const scaleIDs = new Set<string>();
        for (const c of criteriaRows) {
            if (c.ScaleID != null) scaleIDs.add(c.ScaleID);
        }

        const scaleByID = new Map<string, RubricScaleRow>();
        const levelsByScaleID = new Map<string, ReviewWorkspaceRubricScaleLevel[]>();
        if (scaleIDs.size > 0) {
            const scaleListSql = [...scaleIDs].map((id) => `'${EscapeSQLString(id)}'`).join(', ');
            const [scaleRes, levelRes] = await rv.RunViews<RubricScaleRow | RubricScaleLevelRow>(
                [
                    {
                        EntityName: 'MJ: Rubric Scales',
                        ExtraFilter: `ID IN (${scaleListSql})`,
                        Fields: ['ID', 'ScaleType', 'MinValue', 'MaxValue'],
                        IgnoreMaxRows: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: 'MJ: Rubric Scale Levels',
                        ExtraFilter: `ScaleID IN (${scaleListSql})`,
                        OrderBy: 'Sequence ASC, Value ASC',
                        Fields: ['ID', 'ScaleID', 'Label', 'Value', 'Description', 'Sequence'],
                        IgnoreMaxRows: true,
                        ResultType: 'simple',
                    },
                ],
                system,
            );
            for (const s of (scaleRes?.Results ?? []) as RubricScaleRow[]) {
                scaleByID.set(s.ID.toLowerCase(), s);
            }
            for (const lvl of (levelRes?.Results ?? []) as RubricScaleLevelRow[]) {
                const key = lvl.ScaleID.toLowerCase();
                let list = levelsByScaleID.get(key);
                if (!list) {
                    list = [];
                    levelsByScaleID.set(key, list);
                }
                list.push({
                    ScaleLevelID: lvl.ID,
                    Label: lvl.Label,
                    Value: Number(lvl.Value),
                    Description: lvl.Description ?? null,
                    Sequence: lvl.Sequence,
                });
            }
        }

        const criteriaByVersionID = new Map<string, ReviewWorkspaceRubricCriterion[]>();
        for (const c of criteriaRows) {
            const verKey = c.RubricVersionID.toLowerCase();
            const scale = c.ScaleID ? (scaleByID.get(c.ScaleID.toLowerCase()) ?? null) : null;
            const scaleLevels = c.ScaleID ? (levelsByScaleID.get(c.ScaleID.toLowerCase()) ?? []) : [];
            const scoringType: 'Levels' | 'Numeric' =
                scale?.ScaleType === 'Levels' || scaleLevels.length > 0 ? 'Levels' : 'Numeric';
            let list = criteriaByVersionID.get(verKey);
            if (!list) {
                list = [];
                criteriaByVersionID.set(verKey, list);
            }
            list.push({
                CriterionID: c.ID,
                Name: c.Name,
                Description: c.Description ?? null,
                ScoringType: scoringType,
                Weight: Number(c.Weight),
                MinValue: scale?.MinValue != null ? Number(scale.MinValue) : null,
                MaxValue: scale?.MaxValue != null ? Number(scale.MaxValue) : null,
                Sequence: c.Sequence,
                ScaleLevels: scaleLevels,
            });
        }

        const team = (teamRes.Results as TeamRow[])[0] ?? null;
        const scoresByEvalID = new Map<string, RubricEvaluationScoreRow[]>();
        for (const sc of myScoresRes.Results as RubricEvaluationScoreRow[]) {
            const key = sc.EvaluationID.toLowerCase();
            let list = scoresByEvalID.get(key);
            if (!list) {
                list = [];
                scoresByEvalID.set(key, list);
            }
            list.push(sc);
        }

        for (const std of rubricStds) {
            const rubKey = std.RubricID!.toLowerCase();
            const ver = versionByRubricID.get(rubKey);
            if (!ver) continue;

            const stdEvals = evalRows.filter((e) => e.ContextRecordID != null && UUIDsEqual(e.ContextRecordID, std.ID));
            const myEval =
                input.Standing.Audience === 'Reviewer'
                    ? (stdEvals.find((e) => UUIDsEqual(e.EvaluatorUserID, input.CallerID)) ?? null)
                    : null;
            const myScores = myEval ? (scoresByEvalID.get(myEval.ID.toLowerCase()) ?? []) : [];

            let canScore = false;
            let cannotScoreReason: string | null = null;
            let canClose = false;

            if (input.Standing.Audience === 'Reviewer') {
                const scoreCheck = AssessmentRules.CanExaminerScore({
                    ApplicationStatus: input.ApplicationStatus,
                    IsHistorical: input.IsHistorical,
                    TeamKind: team?.Kind ?? null,
                    TeamStatus: team?.Status ?? null,
                    Role: input.Standing.Assignment.Role,
                    AssignmentStatus: input.Standing.Assignment.Status,
                    HasRubric: true,
                    AssessmentTiming: std.AssessmentTiming,
                });
                canScore = scoreCheck.Allowed;
                cannotScoreReason = 'Reason' in scoreCheck ? scoreCheck.Reason : null;
                canClose =
                    AssessmentRules.CanRecordOnApplication(input.ApplicationStatus, input.IsHistorical).Allowed &&
                    team?.Kind === 'Oral Board' &&
                    team?.Status === 'Active' &&
                    input.Standing.Assignment.Status !== 'Withdrawn' &&
                    input.Standing.Assignment.Role === 'Chair';
            } else if (input.Standing.Audience === 'Staff') {
                canScore = false;
                cannotScoreReason = 'Only oral board examiners submit rubric scores.';
                canClose = AssessmentRules.CanRecordOnApplication(input.ApplicationStatus, input.IsHistorical).Allowed;
            }

            result.set(std.ID.toLowerCase(), {
                RubricID: std.RubricID!,
                RubricName: rubricNameByID.get(rubKey) ?? 'Rubric',
                CanScore: canScore,
                CannotScoreReason: cannotScoreReason,
                CanClose: canClose,
                SubmittedEvaluationCount: stdEvals.length,
                Criteria: criteriaByVersionID.get(ver.ID.toLowerCase()) ?? [],
                MyAnswers: myScores.map((sc) => ({
                    CriterionID: sc.CriterionID,
                    ScaleLevelID: sc.ScaleLevelID ?? null,
                    RawValue: sc.RawValue != null ? Number(sc.RawValue) : null,
                    Rationale: sc.Rationale ?? null,
                })),
                MySubmittedAt: IsoStringOrNull(myEval?.SubmittedAt),
                MyNormalizedScore: myEval?.NormalizedScore != null ? Number(myEval.NormalizedScore) : null,
            });
        }

        return result;
    }
}
