import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import {
    CredentialingEntity,
    EVALUATION_ALREADY_RUNNING_REASON,
    NO_HISTORICAL_REVIEW_REASON,
    ReplayMath,
    type EvaluationLineage,
    type EvaluationPanel,
    type EvaluationRunStatus,
    type ReplayMatch,
} from '@mj-biz-apps/credentialing-core';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { QuoteSql, RunSimpleViews } from '../operations/WorkspaceSupport.js';
import { ReplayCorpusApplicationIDs } from './Replay.js';

/** The columns of an evaluation the panel shows. */
interface EvaluationRow {
    ID: string;
    ProgramVersionID: string;
    Status: EvaluationRunStatus;
    StartedAt: Date | string | null;
    FinishedAt: Date | string | null;
    ApplicationsPlanned: number;
    ApplicationsDone: number;
    PairsJudged: number;
    Agreement: number | string | null;
    Note: string | null;
    ConfigurationHash: string;
}

interface PanelStandardRow {
    ID: string;
    SectionID: string;
    Code: string;
    Statement: string;
    LineageKey: string;
    Sequence: number;
}

const EVALUATION_FIELDS = ['ID', 'ProgramVersionID', 'Status', 'StartedAt', 'FinishedAt', 'ApplicationsPlanned', 'ApplicationsDone', 'PairsJudged', 'Agreement', 'Note', 'ConfigurationHash'];

function isoOrNull(value: Date | string | null): string | null {
    return ParseDateOrNull(value)?.toISOString() ?? null;
}

/**
 * The evaluation panel of the Trust screen (review plan Task 17): read as the calling staff member
 * (the evaluation and its matches are filtered to their version's organization), so another
 * organization's evaluation reads as not found.
 */
export class EvaluationPanels {
    /** The evaluation `evaluationRunID` as `user` reads it, or null when it does not exist for them. */
    public static async Load(evaluationRunID: string, provider: IMetadataProvider, user: UserInfo): Promise<EvaluationPanel | null> {
        const [rows] = (await RunSimpleViews(
            provider,
            user,
            [{ EntityName: CredentialingEntity.EvaluationRun, ExtraFilter: `ID = '${QuoteSql(evaluationRunID)}'`, Fields: EVALUATION_FIELDS, ResultType: 'simple', MaxRows: 1, SkipTotalRowCount: true }],
            'EvaluationPanels.Load',
        )) as [EvaluationRow[]];
        return rows[0] == null ? null : EvaluationPanels.project(rows[0], provider, user);
    }

    /** The latest evaluation of a version as `user` reads it, or null when none has run. */
    public static async Latest(programVersionID: string, provider: IMetadataProvider, user: UserInfo): Promise<EvaluationPanel | null> {
        const [rows] = (await RunSimpleViews(
            provider,
            user,
            [{ EntityName: CredentialingEntity.EvaluationRun, ExtraFilter: `ProgramVersionID = '${QuoteSql(programVersionID)}'`, Fields: EVALUATION_FIELDS, OrderBy: '__mj_CreatedAt DESC', ResultType: 'simple', MaxRows: 1, SkipTotalRowCount: true }],
            'EvaluationPanels.Latest',
        )) as [EvaluationRow[]];
        return rows[0] == null ? null : EvaluationPanels.project(rows[0], provider, user);
    }

    /**
     * Whether an evaluation may start on a version of `programID` now, read as the system user after the
     * caller's standing on the version was established: not while one of the program is running, and
     * not without a historical application carrying human commentary.
     */
    public static async StartRefusal(programID: string, provider: IMetadataProvider, system: UserInfo): Promise<string | null> {
        const running = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
            {
                EntityName: CredentialingEntity.EvaluationRun,
                ExtraFilter: `Status IN ('Pending', 'Running') AND ProgramVersionID IN (SELECT v.ID FROM [__mj_BizAppsCredentialing].[vwProgramVersions] v WHERE v.ProgramID = '${QuoteSql(programID)}')`,
                Fields: ['ID'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            system,
        );
        if (!running.Success) {
            throw new Error(`Reading running evaluations failed: ${running.ErrorMessage ?? 'unknown error'}`);
        }
        if (running.Results.length > 0) {
            return EVALUATION_ALREADY_RUNNING_REASON;
        }
        const corpus = await ReplayCorpusApplicationIDs(programID, provider, system);
        return corpus.length === 0 ? NO_HISTORICAL_REVIEW_REASON : null;
    }

    private static async project(row: EvaluationRow, provider: IMetadataProvider, user: UserInfo): Promise<EvaluationPanel> {
        const [sections, standards, matches] = (await RunSimpleViews(
            provider,
            user,
            [
                { EntityName: CredentialingEntity.Section, ExtraFilter: `ProgramVersionID = '${QuoteSql(row.ProgramVersionID)}'`, Fields: ['ID', 'Sequence'], OrderBy: 'Sequence ASC', ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID = '${QuoteSql(row.ProgramVersionID)}'`,
                    Fields: ['ID', 'SectionID', 'Code', 'Statement', 'LineageKey', 'Sequence'],
                    OrderBy: 'Sequence ASC, Code ASC',
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.EvaluationMatch,
                    ExtraFilter: `EvaluationRunID = '${QuoteSql(row.ID)}'`,
                    Fields: ['LineageKey', 'AgentObservationID', 'HumanObservationID', 'Verdict'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
            ],
            'EvaluationPanels.Project',
        )) as [{ ID: string; Sequence: number }[], PanelStandardRow[], ReplayMatch[]];
        const sectionOrder = new Map(sections.map((section, index) => [section.ID.toLowerCase(), index]));
        const ordered = [...standards].sort(
            (a, b) => (sectionOrder.get(a.SectionID.toLowerCase()) ?? 0) - (sectionOrder.get(b.SectionID.toLowerCase()) ?? 0) || a.Sequence - b.Sequence,
        );
        const floors = new Map(ReplayMath.Floors(matches).map((f) => [f.LineageKey.toLowerCase(), f]));
        const complete = row.Status === 'Complete';
        const lineages: EvaluationLineage[] = ordered.map((s) => {
            const floor = floors.get(s.LineageKey.toLowerCase());
            return {
                LineageKey: s.LineageKey,
                Code: s.Code,
                Statement: s.Statement,
                HumanObservations: floor?.HumanObservations ?? 0,
                Matched: floor?.Matched ?? 0,
                Agreement: complete && floor != null ? floor.Floor : null,
            };
        });
        return {
            EvaluationRunID: row.ID,
            ProgramVersionID: row.ProgramVersionID,
            Status: row.Status,
            StartedAt: isoOrNull(row.StartedAt),
            FinishedAt: isoOrNull(row.FinishedAt),
            ApplicationsPlanned: Number(row.ApplicationsPlanned),
            ApplicationsDone: Number(row.ApplicationsDone),
            PairsJudged: Number(row.PairsJudged),
            Agreement: row.Agreement == null ? null : Number(row.Agreement),
            Note: row.Note,
            ConfigurationHash: row.ConfigurationHash,
            Lineages: lineages,
        };
    }
}
