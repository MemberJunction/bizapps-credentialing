import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import {
    CredentialingEntity,
    ExcerptLocator,
    ObservationRules,
    RESPONSE_VERIFIER_AGENT,
    STANDARDS_REVIEWER_AGENT,
    type AgentVerdict,
    type EvaluationMode,
    type ObservationLane,
    type ObservationSeverity,
    type ObservationType,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingReviewObservationEntity, mjBizAppsCredentialingStandardEntity } from '@mj-biz-apps/credentialing-entities';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { QuoteSql, RunSimpleViews } from '../operations/WorkspaceSupport.js';
import type { ReviewerAnswer } from '../services/CredentialingServices.js';
import { UUIDsEqual } from '@memberjunction/global';

type ReviewObservationEntity = mjBizAppsCredentialingReviewObservationEntity;
type ResponseType = mjBizAppsCredentialingStandardEntity['ResponseType'];

/** A reviewer answer that carries a verdict. */
export type VerdictAnswer = Extract<ReviewerAnswer, { Kind: 'Verdict' }>;

/** The run an Agent row belongs to. A `ReviewRunEntity` is one. */
export interface ReviewRunRef {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    EvaluationRunID: string | null;
}

/** One Agent row the writer will insert; every routed column comes from `ObservationRules.Route`. */
export interface AgentRowDraft {
    StandardID: string;
    AgentName: string;
    ObservationType: ObservationType;
    Severity: ObservationSeverity;
    Lane: ObservationLane;
    Verdict: AgentVerdict | null;
    Body: string;
    Reasoning: string | null;
    Confidence: number | null;
    IsBoardAction: boolean;
    IsAutomatedResult: boolean;
    EvidenceDocumentID: string | null;
    Excerpt: string | null;
    StartOffset: number | null;
    EndOffset: number | null;
    AIPromptRunID: string | null;
}

/** What one answer becomes: the rows to insert, and how many findings were refused (FR-8.12). */
export interface WritePlan {
    Rows: AgentRowDraft[];
    Refused: number;
}

/** What {@link ObservationWriter.Plan} needs to decide. */
export interface PlanInput {
    StandardID: string;
    Answer: VerdictAnswer;
    Mode: EvaluationMode;
    ResponseType: ResponseType;
    /** The stored text of the application's own documents, the only text an excerpt may be found in. */
    Documents: readonly { ID: string; Text: string | null }[];
}

/** An existing observation, as far as supersession reads it. */
export interface SupersedeCandidate {
    ID: string;
    ApplicationID: string;
    StandardID: string | null;
    AuthorType: ReviewObservationEntity['AuthorType'];
    AgentName: string | null;
    EvaluationRunID: string | null;
    IsSuperseded: boolean;
    ParentObservationID: string | null;
    IsImported: boolean;
}

/** Where a quoted excerpt was found. */
interface Located {
    DocumentID: string;
    Excerpt: string;
    Start: number;
    End: number;
}

/** Discrepancy row input produced by `Verifier` (plan Task 10). */
export interface DiscrepancyDraft {
    ExpectedValue: string;
    FoundValue: string;
    Confidence: number;
    AIPromptRunID: string | null;
}

/** Input for writing an Internal-lane Agent observation from a credentialing hook action. */
export interface HookObservationDraft {
    ApplicationID: string;
    SubjectID: string;
    StandardID: string;
    AgentName: string;
    ObservationType: ObservationType;
    Severity: ObservationSeverity;
    Body: string;
    Excerpt: string | null;
}

/** Fixed body of a discrepancy observation (FR-8 Response Verifier: never model wording). */
export function DiscrepancyBody(expectedValue: string, foundValue: string): string {
    return `Instance data says "${expectedValue}". The confirmed answer says "${foundValue}".`;
}

/** The body of the automated-result row of an `AI Automated` standard. */
export function AutomatedResultBody(verdict: AgentVerdict): string {
    return `Automated result: ${verdict}.`;
}

/**
 * The only code that writes an Agent row (plan Task 8, FR-8.1). Severity, type and lane come only from
 * `ObservationRules.Route`; a quoted excerpt is located in the stored text of the application's own
 * documents by `ExcerptLocator`, never taken as an offset. An excerpt that cannot be located refuses
 * the finding on an `Evidence` standard (where a citation is required) and is dropped from it on any
 * other; a refused answer writes nothing and supersedes nothing, so the earlier rows stay current.
 */
export class ObservationWriter {
    /** Decides the rows for one answer; pure. */
    public static Plan(input: PlanInput): WritePlan {
        const answer = input.Answer;
        const located = ObservationWriter.locate(answer, input.Documents);
        const citationRequired = input.ResponseType === 'Evidence';
        if (citationRequired && (answer.Excerpt ?? '').trim().length > 0 && located == null) {
            return { Rows: [], Refused: 1 };
        }
        if (citationRequired && answer.Verdict === 'Met' && located == null) {
            return { Rows: [], Refused: 1 };
        }
        const routes = ObservationRules.Route(answer.Verdict, answer.BoardAction);
        const confidence = Math.min(1, Math.max(0, Number.isFinite(answer.Confidence) ? answer.Confidence : 0));
        const base = { StandardID: input.StandardID, AgentName: STANDARDS_REVIEWER_AGENT, Confidence: confidence, AIPromptRunID: answer.PromptRunID, IsAutomatedResult: false };
        const finding: AgentRowDraft = {
            ...base,
            ObservationType: routes[0].Type,
            Severity: routes[0].Severity,
            Lane: routes[0].Lane,
            Verdict: answer.Verdict,
            Body: answer.Body.trim(),
            Reasoning: answer.Reasoning.trim().length > 0 ? answer.Reasoning.trim() : null,
            IsBoardAction: false,
            EvidenceDocumentID: located?.DocumentID ?? null,
            Excerpt: located?.Excerpt ?? null,
            StartOffset: located?.Start ?? null,
            EndOffset: located?.End ?? null,
        };
        const rows: AgentRowDraft[] = [finding];
        if (routes.length > 1) {
            rows.push({ ...base, ObservationType: routes[1].Type, Severity: routes[1].Severity, Lane: routes[1].Lane, Verdict: null, Body: ObservationRules.BoardActionBody, Reasoning: null, IsBoardAction: true, EvidenceDocumentID: null, Excerpt: null, StartOffset: null, EndOffset: null });
        }
        if (input.Mode === 'AI Automated') {
            rows.push({ ...finding, Body: AutomatedResultBody(answer.Verdict), IsAutomatedResult: true, Lane: 'Internal' });
        }
        return { Rows: rows, Refused: 0 };
    }

    /** The IDs of the current rows a new answer for `standardID` replaces: same application, standard, agent and evaluation lane (FR-8.11). */
    public static ToSupersede(
        current: readonly SupersedeCandidate[],
        run: { ApplicationID: string; EvaluationRunID: string | null },
        standardID: string,
        agentName: string = STANDARDS_REVIEWER_AGENT,
    ): string[] {
        const scope = ObservationRules.SupersedeScope({ ApplicationID: run.ApplicationID, StandardID: standardID, AgentName: agentName, EvaluationRunID: run.EvaluationRunID });
        return current
            .filter((row) => row.AuthorType === 'Agent' && !row.IsSuperseded && !row.IsImported && row.ParentObservationID == null)
            .filter((row) => ObservationRules.SupersedeScope({ ApplicationID: row.ApplicationID, StandardID: row.StandardID, AgentName: row.AgentName, EvaluationRunID: row.EvaluationRunID }) === scope)
            .map((row) => row.ID);
    }

    /**
     * Supersedes current `Response Verifier` rows for `(run.ApplicationID, standardID, run.EvaluationRunID)`
     * and inserts one Discrepancy observation per draft (Internal, severity from `ObservationRules.Route`).
     */
    public static async WriteDiscrepancies(
        run: ReviewRunRef,
        standardID: string,
        drafts: readonly DiscrepancyDraft[],
        scope: OperationWriteScope,
    ): Promise<number> {
        const system = SystemUser.Get('Writing response verification discrepancies');
        const current = await ObservationWriter.readCurrentObservations(scope.Provider, system, run.ApplicationID, standardID);
        await ObservationWriter.supersedeRows(current, run, standardID, RESPONSE_VERIFIER_AGENT, scope);
        const route = ObservationRules.Route('Discrepancy', false)[0];
        for (const draft of drafts) {
            const row = await ObservationWriter.newRow(scope.Provider, system, run, {
                StandardID: standardID,
                AgentName: RESPONSE_VERIFIER_AGENT,
                ObservationType: route.Type,
                Severity: route.Severity,
                Lane: route.Lane,
                Verdict: 'Discrepancy',
                Body: DiscrepancyBody(draft.ExpectedValue, draft.FoundValue),
                Reasoning: null,
                Confidence: Math.min(1, Math.max(0, Number.isFinite(draft.Confidence) ? draft.Confidence : 0)),
                IsBoardAction: false,
                IsAutomatedResult: false,
                EvidenceDocumentID: null,
                Excerpt: null,
                StartOffset: null,
                EndOffset: null,
                AIPromptRunID: draft.AIPromptRunID,
            });
            row.ExpectedValue = draft.ExpectedValue;
            row.FoundValue = draft.FoundValue;
            await scope.Save(row);
        }
        return drafts.length;
    }

    /**
     * Writes one answer's rows inside the caller's transaction (`scope`), as the system user: supersedes
     * the current rows of the same scope and inserts the routed rows. A `CouldNotRun` or `Failed` answer
     * writes nothing. Returns how many rows were written and how many findings were refused.
     */
    public static async WriteAgentRows(run: ReviewRunRef, standardID: string, answer: ReviewerAnswer, mode: EvaluationMode, scope: OperationWriteScope): Promise<{ Written: number; Refused: number }> {
        if (answer.Kind !== 'Verdict') {
            return { Written: 0, Refused: 0 };
        }
        const system = SystemUser.Get('Writing AI review findings');
        const context = await ObservationWriter.readContext(scope.Provider, system, run, standardID);
        const plan = ObservationWriter.Plan({ StandardID: standardID, Answer: answer, Mode: mode, ResponseType: context.ResponseType, Documents: context.Documents });
        if (plan.Refused > 0) {
            return { Written: 0, Refused: plan.Refused };
        }
        await ObservationWriter.supersedeRows(context.Current, run, standardID, STANDARDS_REVIEWER_AGENT, scope);
        for (const draft of plan.Rows) {
            await scope.Save(await ObservationWriter.newRow(scope.Provider, system, run, draft));
        }
        return { Written: plan.Rows.length, Refused: 0 };
    }

    private static async supersedeRows(
        current: readonly { Candidate: SupersedeCandidate; Entity: ReviewObservationEntity }[],
        run: ReviewRunRef,
        standardID: string,
        agentName: string,
        scope: OperationWriteScope,
    ): Promise<void> {
        const supersede = new Set(ObservationWriter.ToSupersede(current.map((c) => c.Candidate), run, standardID, agentName).map((id) => id.toLowerCase()));
        for (const row of current) {
            if (supersede.has(row.Candidate.ID.toLowerCase())) {
                row.Entity.IsSuperseded = true;
                await scope.Save(row.Entity);
            }
        }
    }

    /**
     * Writes an Internal-lane `Agent` observation from a live hook run (`Credentialing: Post Observation`),
     * locating any quoted `Excerpt` against the application's frozen documents when present.
     */
    public static async WriteHookObservation(
        draft: HookObservationDraft,
        scope: OperationWriteScope,
    ): Promise<ReviewObservationEntity> {
        const system = SystemUser.Get('Writing a hook review observation');
        const trimmedExcerpt = draft.Excerpt != null && draft.Excerpt.trim().length > 0 ? draft.Excerpt.trim() : null;
        let located: Located | null = null;
        if (trimmedExcerpt != null) {
            const documents = await ObservationWriter.readApplicationDocuments(scope.Provider, system, draft.ApplicationID, draft.SubjectID);
            located = ObservationWriter.locateText(trimmedExcerpt, null, documents);
        }
        const row = await OperationSupport.NewRecord<ReviewObservationEntity>(scope.Provider, CredentialingEntity.ReviewObservation, system);
        row.ApplicationID = draft.ApplicationID;
        row.SubjectID = draft.SubjectID;
        row.StandardID = draft.StandardID;
        row.AuthorType = 'Agent';
        row.AuthorUserID = null;
        row.AgentName = draft.AgentName.trim().slice(0, 50);
        row.ObservationType = draft.ObservationType;
        row.Severity = draft.Severity;
        row.Lane = 'Internal';
        row.Verdict = null;
        row.Body = draft.Body.trim();
        row.Reasoning = null;
        row.Confidence = null;
        row.Status = 'Open';
        row.IsBoardAction = false;
        row.IsAutomatedResult = false;
        row.IsImported = false;
        row.IsSuperseded = false;
        row.ReviewRunID = null;
        row.AIPromptRunID = null;
        row.EvaluationRunID = null;
        row.EvidenceDocumentID = located?.DocumentID ?? null;
        row.Excerpt = located?.Excerpt ?? trimmedExcerpt;
        row.StartOffset = located?.Start ?? null;
        row.EndOffset = located?.End ?? null;
        await scope.Save(row);
        return row;
    }

    private static locate(answer: VerdictAnswer, documents: PlanInput['Documents']): Located | null {
        const excerpt = answer.Excerpt ?? '';
        if (excerpt.trim().length === 0) {
            return null;
        }
        return ObservationWriter.locateText(excerpt, answer.DocumentID, documents);
    }

    private static locateText(excerpt: string, documentID: string | null, documents: PlanInput['Documents']): Located | null {
        const candidates = documentID != null ? documents.filter((d) => UUIDsEqual(d.ID, documentID)) : documents;
        const found: Located[] = [];
        for (const document of candidates) {
            if (document.Text == null) continue;
            const span = ExcerptLocator.Locate(document.Text, excerpt);
            if (!('Reason' in span)) {
                found.push({ DocumentID: document.ID, Excerpt: document.Text.slice(span.Start, span.End), Start: span.Start, End: span.End });
            }
        }
        return found.length === 1 ? found[0] : null;
    }

    private static async readApplicationDocuments(
        provider: IMetadataProvider,
        system: UserInfo,
        applicationID: string,
        subjectID: string,
    ): Promise<{ ID: string; Text: string | null }[]> {
        const app = `'${QuoteSql(applicationID)}'`;
        const subject = `'${QuoteSql(subjectID)}'`;
        const frozen = `(SELECT d.EvidenceDocumentID FROM [__mj_BizAppsCredentialing].[vwApplicationDocuments] d WHERE d.ApplicationID = ${app} AND d.EvidenceDocumentID IS NOT NULL)`;
        const [documents] = (await RunSimpleViews(
            provider,
            system,
            [
                { EntityName: CredentialingEntity.EvidenceDocument, ExtraFilter: `SubjectID = ${subject} AND ID IN ${frozen}`, Fields: ['ID', 'ExtractedText'], ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true },
            ],
            'ObservationWriter.Documents',
        )) as [{ ID: string; ExtractedText: string | null }[]];
        return documents.map((d) => ({ ID: d.ID, Text: d.ExtractedText }));
    }

    private static async readContext(
        provider: IMetadataProvider,
        system: UserInfo,
        run: ReviewRunRef,
        standardID: string,
    ): Promise<{ ResponseType: ResponseType; Documents: { ID: string; Text: string | null }[]; Current: { Candidate: SupersedeCandidate; Entity: ReviewObservationEntity }[] }> {
        const app = `'${QuoteSql(run.ApplicationID)}'`;
        const std = `'${QuoteSql(standardID)}'`;
        const subject = `'${QuoteSql(run.SubjectID)}'`;
        const frozen = `(SELECT d.EvidenceDocumentID FROM [__mj_BizAppsCredentialing].[vwApplicationDocuments] d WHERE d.ApplicationID = ${app} AND d.EvidenceDocumentID IS NOT NULL)`;
        const [standards, documents] = (await RunSimpleViews(
            provider,
            system,
            [
                { EntityName: CredentialingEntity.Standard, ExtraFilter: `ID = ${std}`, Fields: ['ResponseType'], ResultType: 'simple', SkipTotalRowCount: true },
                { EntityName: CredentialingEntity.EvidenceDocument, ExtraFilter: `SubjectID = ${subject} AND ID IN ${frozen}`, Fields: ['ID', 'ExtractedText'], ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true },
            ],
            'ObservationWriter.Context',
        )) as [{ ResponseType: ResponseType }[], { ID: string; ExtractedText: string | null }[]];
        if (standards[0] == null) {
            throw new Error(`The standard ${standardID} of review run ${run.ID} was not found.`);
        }
        const current = await ObservationWriter.readCurrentObservations(provider, system, run.ApplicationID, standardID);
        return {
            ResponseType: standards[0].ResponseType,
            Documents: documents.map((d) => ({ ID: d.ID, Text: d.ExtractedText })),
            Current: current,
        };
    }

    private static async readCurrentObservations(
        provider: IMetadataProvider,
        system: UserInfo,
        applicationID: string,
        standardID: string,
    ): Promise<{ Candidate: SupersedeCandidate; Entity: ReviewObservationEntity }[]> {
        const app = `'${QuoteSql(applicationID)}'`;
        const std = `'${QuoteSql(standardID)}'`;
        const current = await RunView.FromMetadataProvider(provider).RunView<ReviewObservationEntity>(
            {
                EntityName: CredentialingEntity.ReviewObservation,
                ExtraFilter: `ApplicationID = ${app} AND StandardID = ${std} AND AuthorType = 'Agent' AND IsSuperseded = 0 AND ParentObservationID IS NULL`,
                ResultType: 'entity_object',
                IgnoreMaxRows: true,
            },
            system,
        );
        if (!current.Success) {
            throw new Error(`Reading the current AI rows failed: ${current.ErrorMessage ?? 'unknown error'}`);
        }
        return current.Results.map((entity) => ({
            Entity: entity,
            Candidate: {
                ID: entity.ID,
                ApplicationID: entity.ApplicationID,
                StandardID: entity.StandardID,
                AuthorType: entity.AuthorType,
                AgentName: entity.AgentName,
                EvaluationRunID: entity.EvaluationRunID,
                IsSuperseded: entity.IsSuperseded,
                ParentObservationID: entity.ParentObservationID,
                IsImported: entity.IsImported,
            },
        }));
    }

    /**
     * Writes a `Reply` run's answer in a finding's thread (plan Task 11): one Agent reply under the
     * thread's root, in the root's lane and standard, a `Comment` of `Low` severity that asserts no
     * verdict, carrying the run and the prompt run. A reply is never in a supersede scope (supersession
     * touches only roots). Returns false when the thread is gone.
     */
    public static async WriteAgentReply(run: ReviewRunRef, triggerObservationID: string, agentName: string, text: string, promptRunID: string | null, scope: OperationWriteScope): Promise<boolean> {
        const system = SystemUser.Get('Writing an AI reply in a finding thread');
        const [rows] = await RunSimpleViews(
            scope.Provider,
            system,
            [
                {
                    EntityName: CredentialingEntity.ReviewObservation,
                    ExtraFilter: `ID = '${QuoteSql(triggerObservationID)}' AND ApplicationID = '${QuoteSql(run.ApplicationID)}'`,
                    Fields: ['ID', 'StandardID', 'Lane', 'ParentObservationID'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
            ],
            'ObservationWriter.WriteAgentReply',
        );
        const [trigger] = rows as { ID: string; StandardID: string | null; Lane: ObservationLane; ParentObservationID: string | null }[];
        if (trigger == null || trigger.StandardID == null) {
            return false;
        }
        const row = await ObservationWriter.newRow(scope.Provider, system, run, {
            StandardID: trigger.StandardID,
            AgentName: agentName,
            ObservationType: 'Comment',
            Severity: 'Low',
            Lane: trigger.Lane,
            Verdict: null,
            Body: text,
            Reasoning: null,
            Confidence: null,
            IsBoardAction: false,
            IsAutomatedResult: false,
            EvidenceDocumentID: null,
            Excerpt: null,
            StartOffset: null,
            EndOffset: null,
            AIPromptRunID: promptRunID,
        });
        row.ParentObservationID = trigger.ParentObservationID ?? trigger.ID;
        await scope.Save(row);
        return true;
    }

    private static async newRow(provider: IMetadataProvider, system: UserInfo, run: ReviewRunRef, draft: AgentRowDraft): Promise<ReviewObservationEntity> {
        const row = await OperationSupport.NewRecord<ReviewObservationEntity>(provider, CredentialingEntity.ReviewObservation, system);
        row.ApplicationID = run.ApplicationID;
        row.SubjectID = run.SubjectID;
        row.StandardID = draft.StandardID;
        row.AuthorType = 'Agent';
        row.AuthorUserID = null;
        row.AgentName = draft.AgentName;
        row.ObservationType = draft.ObservationType;
        row.Severity = draft.Severity;
        row.Lane = draft.Lane;
        row.Verdict = draft.Verdict;
        row.Body = draft.Body;
        row.Reasoning = draft.Reasoning;
        row.Confidence = draft.Confidence == null ? null : Math.round(draft.Confidence * 10_000) / 10_000;
        row.Status = 'Open';
        row.IsBoardAction = draft.IsBoardAction;
        row.IsAutomatedResult = draft.IsAutomatedResult;
        row.IsImported = false;
        row.IsSuperseded = false;
        row.ReviewRunID = run.ID;
        row.AIPromptRunID = draft.AIPromptRunID;
        row.EvaluationRunID = run.EvaluationRunID;
        row.EvidenceDocumentID = draft.EvidenceDocumentID;
        row.Excerpt = draft.Excerpt;
        row.StartOffset = draft.StartOffset;
        row.EndOffset = draft.EndOffset;
        return row;
    }
}
