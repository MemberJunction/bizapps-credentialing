import { BaseRemotableOperation, RemoteOperationError, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CredentialingEntity,
    CredentialingOperation,
    type GetProvenanceInput,
    GetProvenanceOperation,
    NOT_FOUND_REASON,
    ObservationRules,
    type ObservationAuthorType,
    type ProvenanceStep,
    type ProvenanceView,
} from '@mj-biz-apps/credentialing-core';
import { ReviewAccess, type ReviewApplicationAccess, type Standing } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';
import { IsoStringOrNull } from './PipelineSupport.js';
import { AssertUuid, QuoteSql, RequireStandardInScope, RunSimpleViews } from './WorkspaceSupport.js';

/** The platform's prompt-run entity (MJ v6.2.2, `__mj.vwAIPromptRuns`). */
const PROMPT_RUNS_ENTITY = 'MJ: AI Prompt Runs';

/** The line every composed credentialing template ends with (`scripts/dev/check-prompt-drift.mjs`). */
const TEMPLATE_VERSION_PATTERN = /Template version: ([0-9a-f]{12})/;

/** The audiences that may read provenance; applicants keep their own What / Why / How text. */
const AUDIENCES = ['Staff', 'Reviewer', 'Committee', 'Signatory'] as const;

interface ObservationRow {
    ID: string;
    ApplicationID: string;
    StandardID: string | null;
    AuthorType: ObservationAuthorType;
    Body: string;
    Reasoning: string | null;
    ReviewRunID: string | null;
    AIPromptRunID: string | null;
    IsSuperseded: boolean | number;
    EvaluationRunID: string | null;
}

interface ExtractionRow {
    ID: string;
    SubjectID: string;
    StandardID: string;
    EvidenceDocumentID: string;
    Value: string;
    Reasoning: string | null;
    AIPromptRunID: string | null;
}

interface PromptRunRow {
    ID: string;
    Prompt: string | null;
    Model: string | null;
    TokensUsed: number | null;
    ExecutionTimeMS: number | null;
    TotalCost: number | null;
    RunAt: Date | string | null;
    Messages: string | null;
}

/**
 * `Credentialing.GetProvenance` (plan Task 8, FR-8.4): the What / Why / How of an AI-written
 * observation or extraction. Standing is decided first (`ReviewAccess`: staff, an assigned reviewer for
 * a standard in scope who may see Agent rows, the committee, the signatory); only then are the
 * platform's prompt-run rows read, as the system user — no credentialing role holds a permission on
 * any AI entity. A cost the platform did not record is null, never 0.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetProvenance)
export class GetProvenanceServerOperation extends GetProvenanceOperation {
    protected override async Authorize(_input: GetProvenanceInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(input: GetProvenanceInput, provider: IMetadataProvider, user: UserInfo): Promise<ProvenanceView> {
        const system = SystemUser.Get('Reading the provenance of an AI row');
        if ('ObservationID' in input && input.ObservationID != null) {
            return GetProvenanceServerOperation.observation(AssertUuid(input.ObservationID), provider, user, system);
        }
        if ('ExtractionID' in input && input.ExtractionID != null) {
            return GetProvenanceServerOperation.extraction(AssertUuid(input.ExtractionID), provider, user, system);
        }
        OperationSupport.Refuse(NOT_FOUND_REASON);
    }

    private static async observation(observationID: string, provider: IMetadataProvider, user: UserInfo, system: UserInfo): Promise<ProvenanceView> {
        const [rows] = (await RunSimpleViews(
            provider,
            system,
            [
                {
                    EntityName: CredentialingEntity.ReviewObservation,
                    ExtraFilter: `ID = '${QuoteSql(observationID)}'`,
                    Fields: ['ID', 'ApplicationID', 'StandardID', 'AuthorType', 'Body', 'Reasoning', 'ReviewRunID', 'AIPromptRunID', 'IsSuperseded', 'EvaluationRunID'],
                    ResultType: 'simple',
                },
            ],
            'GetProvenance.Observation',
        )) as [ObservationRow[]];
        const row = rows[0];
        if (row == null || row.EvaluationRunID != null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const access = await ReviewAccess.Application(row.ApplicationID, provider, user);
        const standing = ReviewAccess.Require(access, ...AUDIENCES);
        await GetProvenanceServerOperation.requireVisible(row, access, standing, provider, system);
        const run = await GetProvenanceServerOperation.run(provider, system, row.ReviewRunID);
        const steps = await GetProvenanceServerOperation.steps(provider, system, row.AIPromptRunID);
        return {
            What: row.Body,
            Why: row.Reasoning ?? '',
            How: { RunID: run?.ID ?? null, StartedAt: IsoStringOrNull(run?.StartedAt ?? null), Steps: steps.map((s) => s.Step) },
        };
    }

    /** The review run that wrote a row, or null for a row of none. */
    private static async run(provider: IMetadataProvider, system: UserInfo, runID: string | null): Promise<{ ID: string; StartedAt: Date | string | null } | null> {
        if (runID == null) {
            return null;
        }
        const [runs] = (await RunSimpleViews(
            provider,
            system,
            [{ EntityName: CredentialingEntity.ReviewRun, ExtraFilter: `ID = '${QuoteSql(runID)}'`, Fields: ['ID', 'StartedAt'], ResultType: 'simple' }],
            'GetProvenance.Run',
        )) as [{ ID: string; StartedAt: Date | string | null }[]];
        return runs[0] ?? null;
    }

    /** A reviewer sees an Agent row only under the rollout flag, on a standard in scope; a superseded row only staff see. */
    private static async requireVisible(row: ObservationRow, access: ReviewApplicationAccess, standing: Standing, provider: IMetadataProvider, system: UserInfo): Promise<void> {
        const superseded = row.IsSuperseded === true || row.IsSuperseded === 1;
        if (superseded && standing.Audience !== 'Staff') {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (standing.Audience !== 'Reviewer') {
            return;
        }
        if (!ObservationRules.VisibleToReviewer({ AuthorType: row.AuthorType }, { AgentObservationsVisibleToReviewers: Boolean(access.Version.AgentObservationsVisibleToReviewers) })) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (row.StandardID != null) {
            await RequireStandardInScope(provider, row.StandardID, access.Version.ID, standing, system);
        }
    }

    private static async extraction(extractionID: string, provider: IMetadataProvider, user: UserInfo, system: UserInfo): Promise<ProvenanceView> {
        const [rows] = (await RunSimpleViews(
            provider,
            system,
            [
                {
                    EntityName: CredentialingEntity.Extraction,
                    ExtraFilter: `ID = '${QuoteSql(extractionID)}'`,
                    Fields: ['ID', 'SubjectID', 'StandardID', 'EvidenceDocumentID', 'Value', 'Reasoning', 'AIPromptRunID'],
                    ResultType: 'simple',
                },
            ],
            'GetProvenance.Extraction',
        )) as [ExtractionRow[]];
        const row = rows[0];
        if (row == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        await GetProvenanceServerOperation.requireExtractionStanding(row, provider, user, system);
        const steps = await GetProvenanceServerOperation.steps(provider, system, row.AIPromptRunID);
        return {
            What: row.Value,
            Why: row.Reasoning ?? '',
            How: { RunID: null, StartedAt: steps[0]?.RunAt ?? null, Steps: steps.map((s) => s.Step) },
        };
    }

    /**
     * The caller's standing on an extraction: on a live application of the extraction's subject, on the
     * standard's version, that froze the extraction's document — the only applications whose reviewers
     * read that document. A reviewer needs the standard in scope.
     */
    private static async requireExtractionStanding(row: ExtractionRow, provider: IMetadataProvider, user: UserInfo, system: UserInfo): Promise<void> {
        const [applications] = (await RunSimpleViews(
            provider,
            system,
            [
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter:
                        `SubjectID = '${QuoteSql(row.SubjectID)}' AND IsHistorical = 0` +
                        ` AND ProgramVersionID IN (SELECT s.ProgramVersionID FROM [__mj_BizAppsCredentialing].[vwStandards] s WHERE s.ID = '${QuoteSql(row.StandardID)}')` +
                        ` AND ID IN (SELECT d.ApplicationID FROM [__mj_BizAppsCredentialing].[vwApplicationDocuments] d WHERE d.EvidenceDocumentID = '${QuoteSql(row.EvidenceDocumentID)}')`,
                    Fields: ['ID'],
                    OrderBy: '__mj_CreatedAt DESC',
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                },
            ],
            'GetProvenance.ExtractionApplications',
        )) as [{ ID: string }[]];
        for (const application of applications) {
            const standing = await GetProvenanceServerOperation.standingOn(application.ID, provider, user);
            if (standing == null) {
                continue;
            }
            if (standing.Standing.Audience === 'Reviewer') {
                await RequireStandardInScope(provider, row.StandardID, standing.Access.Version.ID, standing.Standing, system);
            }
            return;
        }
        OperationSupport.Refuse(NOT_FOUND_REASON);
    }

    /** The caller's standing on one application, or null when it holds none of {@link AUDIENCES}. */
    private static async standingOn(applicationID: string, provider: IMetadataProvider, user: UserInfo): Promise<{ Access: ReviewApplicationAccess; Standing: Standing } | null> {
        try {
            const access = await ReviewAccess.Application(applicationID, provider, user);
            return { Access: access, Standing: ReviewAccess.Require(access, ...AUDIENCES) };
        } catch (err: unknown) {
            if (err instanceof RemoteOperationError) {
                return null;
            }
            throw err;
        }
    }

    /** The model call behind a row, read from the platform's prompt runs as the system user. */
    private static async steps(provider: IMetadataProvider, system: UserInfo, promptRunID: string | null): Promise<{ Step: ProvenanceStep; RunAt: string | null }[]> {
        if (promptRunID == null) {
            return [];
        }
        const [rows] = (await RunSimpleViews(
            provider,
            system,
            [
                {
                    EntityName: PROMPT_RUNS_ENTITY,
                    ExtraFilter: `ID = '${QuoteSql(promptRunID)}'`,
                    Fields: ['ID', 'Prompt', 'Model', 'TokensUsed', 'ExecutionTimeMS', 'TotalCost', 'RunAt', 'Messages'],
                    ResultType: 'simple',
                },
            ],
            'GetProvenance.PromptRun',
        )) as [PromptRunRow[]];
        return rows.map((r) => ({
            RunAt: IsoStringOrNull(r.RunAt),
            Step: {
                Prompt: r.Prompt ?? '',
                TemplateVersion: TEMPLATE_VERSION_PATTERN.exec(r.Messages ?? '')?.[1] ?? null,
                Model: r.Model ?? null,
                Tokens: r.TokensUsed ?? null,
                LatencyMs: r.ExecutionTimeMS ?? null,
                Cost: r.TotalCost == null ? null : Number(r.TotalCost),
            },
        }));
    }
}
