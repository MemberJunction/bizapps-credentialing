import { CompositeKey, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    DecisionRules,
    NOT_FOUND_REASON,
    ProgramRules,
    type DecisionCandidateView,
    type DecisionConditionView,
    type DecisionNextStep,
    type DecisionOutcome,
    type DecisionProgramOutcomeOption,
    type DecisionScopeSiteView,
    type DecisionStandardOption,
    type DecisionView,
    type GetDecisionOutput,
    type OrganizationTemplateKind,
    type ProgramType,
    type RecommendationView,
    type StagePlan,
    type Standing,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingDecisionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { CommitteeWindow } from '../committee/CommitteeWindow.js';
import { ReviewAccess, type ReviewApplicationAccess } from '../guards/ReviewAccess.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { IsoStringOrNull, ParseDateOrNull } from '../operations/PipelineSupport.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import {
    ConditionRunViewParams,
    HydrateConditionViews,
    type RawConditionRow,
} from './ConditionSupport.js';
import { FormatDateOnlyIso } from './DecisionProjection.js';
import { LoadDecisionScopeSites } from './ScopeSupport.js';

export interface RawDecisionRecommendationRow {
    ID: string;
    Body: string;
    SourceObservationID: string | null;
    IsIncluded: boolean | number;
    Sequence: number;
}

export interface RawDecisionObservationRow {
    ID: string;
    StandardID: string | null;
    ObservationType: string;
    Status: string;
    Body: string;
    ReviewRunID: string | null;
    IsSuperseded: boolean | number;
    IsImported: boolean | number;
    EvaluationRunID: string | null;
    ParentObservationID: string | null;
}

interface RawStandardCodeRow {
    ID: string;
    Code: string;
    Statement: string;
    LineageKey: string;
}

interface RawIDRow {
    ID: string;
}

interface RawProgramOutcomeRow {
    ID: string;
    Code: string;
    Label: string;
    Disposition: DecisionOutcome;
    Standing: Standing | null;
    RequiresConditions: boolean | number;
    Sequence: number;
    IsActive: boolean | number;
}

const VALID_OUTCOMES: ReadonlySet<string> = new Set<DecisionOutcome>(['Approved', 'Deferred', 'Denied']);
const CANDIDATE_TYPES: ReadonlySet<string> = new Set(['Finding', 'Discrepancy']);

const UTC_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
});

/** Validates and converts an optional `YYYY-MM-DD` / ISO date input into a UTC midnight `Date`. */
export function ParseEffectiveDateInput(value: string | null | undefined): Date | null {
    if (value == null) {
        return null;
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
        return null;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        const parsed = new Date(`${trimmed}T00:00:00.000Z`);
        if (Number.isNaN(parsed.getTime()) || FormatDateOnlyIso(parsed) !== trimmed) {
            OperationSupport.Refuse('Enter a valid effective date.');
        }
        return parsed;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
        OperationSupport.Refuse('Enter a valid effective date.');
    }
    return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
}

/** Validates an optional outcome input against the Decision CHECK values. */
export function ParseOutcomeInput(value: string | null | undefined): DecisionOutcome | null {
    if (value == null) {
        return null;
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
        return null;
    }
    if (!VALID_OUTCOMES.has(trimmed)) {
        OperationSupport.Refuse('Choose Approved, Deferred or Denied.');
    }
    return trimmed as DecisionOutcome;
}

/** Formats a date for letter text (`Nov 18, 2026` in UTC), or empty string when unset. */
export function FormatLetterDate(value: Date | string | null | undefined): string {
    if (value == null) {
        return '';
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.length === 0) {
            return '';
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
            const parsed = new Date(`${trimmed}T00:00:00.000Z`);
            return Number.isNaN(parsed.getTime()) ? trimmed : UTC_DATE_FORMATTER.format(parsed);
        }
    }
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? '' : UTC_DATE_FORMATTER.format(date);
}

/** Builds the vocabulary map for an accrediting program type. */
export function OutcomeWordsForProgram(programType: ProgramType): Record<DecisionOutcome, string> {
    return {
        Approved: DecisionRules.OutcomeWord('Approved', programType),
        Deferred: DecisionRules.OutcomeWord('Deferred', programType),
        Denied: DecisionRules.OutcomeWord('Denied', programType),
    };
}

/** Sample data used by `SaveOrganizationTemplate` to verify a template renders cleanly. */
export function SampleDataForTemplateKind(kind: OrganizationTemplateKind): Record<string, unknown> {
    if (kind === 'Certificate') {
        return {
            OrganizationName: 'Sample Accrediting Body & Council',
            SubjectName: 'Sample Subject',
            ProgramName: 'Sample Program',
            OutcomeWord: 'Recognized',
            CertificateTitle: 'Certificate of Recognition',
            CredentialNumber: 'SMP-2026-00001',
            VersionLabel: '2026',
            IssuedOn: 'Jan 1, 2026',
            ExpiresOn: 'Dec 31, 2028',
            Status: 'Active',
            Standing: 'Full',
            StandingLabel: 'Recognized',
            StandingLine: '',
            CoveredSites: 'Covered sites: North Clinic, South Lab',
            SignerName: 'Sample Signatory',
            SignerTitle: 'Executive Director',
        };
    }
    return {
        OrganizationName: 'Sample Accrediting Body & Council',
        SubjectName: 'Sample Subject',
        ProgramName: 'Sample Program',
        OutcomeWord: 'Recognized',
        DecisionSentence: 'This letter confirms that your application for Sample Program has been approved. You are Recognized, effective Jan 1, 2026.',
        EffectiveDate: 'Jan 1, 2026',
        Conditions: 'Conditions:\nSample condition.',
        Recommendations: 'Recommendations:\n1. Sample recommendation.',
        SignerName: 'Sample Signatory',
        SignerTitle: 'Executive Director',
    };
}

/** Loads a `Decision` entity owned by `user` and verifies `Staff` standing on its application. */
export async function LoadStaffDecisionAccess(
    decisionID: string,
    provider: IMetadataProvider,
    user: UserInfo,
): Promise<{ Decision: mjBizAppsCredentialingDecisionEntity; Access: ReviewApplicationAccess }> {
    if (decisionID == null || !IsValidUUID(decisionID)) {
        OperationSupport.Refuse(NOT_FOUND_REASON);
    }
    const decision = await provider.GetEntityObject<mjBizAppsCredentialingDecisionEntity>(
        CredentialingEntity.Decision,
        user,
    );
    if (!(await decision.InnerLoad(CompositeKey.FromID(decisionID)))) {
        OperationSupport.Refuse(NOT_FOUND_REASON);
    }
    const access = await ReviewAccess.Application(decision.ApplicationID, provider, user);
    ReviewAccess.Require(access, 'Staff');
    return { Decision: decision, Access: access };
}

/** Projects a `Decision` entity + recommendations + conditions into `DecisionView`. */
export function ProjectDecisionView(
    decision: mjBizAppsCredentialingDecisionEntity,
    recommendations: readonly RawDecisionRecommendationRow[],
    obsByID: ReadonlyMap<string, RawDecisionObservationRow>,
    standardCodeByID: ReadonlyMap<string, string>,
    programType: ProgramType,
    outcomeLabel?: string | null,
    conditions: readonly DecisionConditionView[] = [],
    scopeSites: readonly DecisionScopeSiteView[] = [],
): DecisionView {
    const editRule = DecisionRules.CanEdit({ Status: decision.Status });
    const mappedRecs: RecommendationView[] = recommendations.map((r) => {
        const obs = r.SourceObservationID != null ? obsByID.get(r.SourceObservationID.toLowerCase()) : undefined;
        const stdCode = obs?.StandardID != null ? (standardCodeByID.get(obs.StandardID.toLowerCase()) ?? 'Application') : obs != null ? 'Application' : null;
        return {
            RecommendationID: r.ID,
            Body: r.Body,
            SourceObservationID: r.SourceObservationID ?? null,
            SourceStandardCode: stdCode,
            SourceRunID: obs?.ReviewRunID ?? null,
            IsIncluded: r.IsIncluded === true || r.IsIncluded === 1,
            Sequence: r.Sequence,
        };
    });

    return {
        DecisionID: decision.ID,
        ApplicationID: decision.ApplicationID,
        Status: decision.Status,
        ProgramOutcomeID: decision.ProgramOutcomeID ?? null,
        Outcome: decision.Outcome ?? null,
        OutcomeWord: decision.Outcome != null ? DecisionRules.OutcomeWord(decision.Outcome, programType, outcomeLabel) : null,
        Conditions: decision.Conditions ?? null,
        EffectiveDate: FormatDateOnlyIso(decision.EffectiveDate),
        LetterText: decision.LetterText ?? null,
        HasLetterFile: decision.LetterFileID != null && decision.LetterFileID.trim().length > 0,
        SignedAt: IsoStringOrNull(decision.SignedAt),
        SignerName: decision.SignerName ?? null,
        SignerTitle: decision.SignerTitle ?? null,
        ReturnedAt: IsoStringOrNull(decision.ReturnedAt),
        ReturnNote: decision.ReturnNote ?? null,
        UpdatedAt: IsoStringOrNull(decision.__mj_UpdatedAt) ?? '',
        CanEdit: editRule.Allowed,
        CannotEditReason: 'Reason' in editRule ? editRule.Reason : null,
        Recommendations: mappedRecs,
        DecisionConditions: [...conditions],
        ScopeSites: [...scopeSites],
    };
}

/** Computes `NextStep` and `BlockedReason` for a Draft decision (or missing decision). */
export function EvaluateNextStep(
    app: Pick<mjBizAppsCredentialingApplicationEntity, 'Status' | 'CommitteeWindowClosesAt'>,
    plan: StagePlan,
    decision: Pick<mjBizAppsCredentialingDecisionEntity, 'Status' | 'Outcome' | 'LetterText' | 'EffectiveDate'> | null,
    openObjections: number,
    now: Date,
    requiresConditions = false,
    conditionCount = 0,
): { NextStep: DecisionNextStep; BlockedReason: string | null } {
    if (decision != null && decision.Status !== 'Draft') {
        return { NextStep: null, BlockedReason: null };
    }
    const closesAt = ParseDateOrNull(app.CommitteeWindowClosesAt);
    const windowClosed = closesAt != null && now.getTime() >= closesAt.getTime();
    const result = DecisionRules.CanLeaveDraft({
        ApplicationStatus: app.Status,
        Outcome: decision?.Outcome ?? null,
        LetterText: decision?.LetterText ?? null,
        EffectiveDate: ParseDateOrNull(decision?.EffectiveDate),
        RequiresExecutiveApproval: plan.Enabled.has('Executive Sign-Off'),
        OpenObjections: openObjections,
        WindowClosed: windowClosed,
        WindowClosesAt: closesAt,
        RequiresConditions: requiresConditions,
        ConditionCount: conditionCount,
    });
    if (!result.Allowed) {
        return {
            NextStep: null,
            BlockedReason: 'Reason' in result ? result.Reason : 'Decision cannot leave Draft.',
        };
    }
    return {
        NextStep: 'Next' in result && result.Next === 'With Executive' ? 'Send to executive' : 'Record decision',
        BlockedReason: null,
    };
}

/** Loads the complete `GetDecisionOutput` bundle for one staff-authorized application. */
export async function LoadGetDecisionOutput(
    access: ReviewApplicationAccess,
    provider: IMetadataProvider,
    user: UserInfo,
): Promise<GetDecisionOutput> {
    const appID = EscapeSQLString(access.Application.ID);
    const versionID = EscapeSQLString(access.Version.ID);
    const rv = RunView.FromMetadataProvider(provider);

    const params: RunViewParams[] = [
        {
            EntityName: CredentialingEntity.Decision,
            ExtraFilter: `ApplicationID = '${appID}'`,
            MaxRows: 1,
            SkipTotalRowCount: true,
            ResultType: 'entity_object',
        },
        {
            EntityName: CredentialingEntity.Standard,
            ExtraFilter: `ProgramVersionID = '${versionID}'`,
            Fields: ['ID', 'Code', 'Statement', 'LineageKey'],
            OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        },
        {
            EntityName: CredentialingEntity.ReviewObservation,
            ExtraFilter: `ApplicationID = '${appID}' AND IsImported = 0 AND EvaluationRunID IS NULL AND ParentObservationID IS NULL`,
            Fields: [
                'ID',
                'StandardID',
                'ObservationType',
                'Status',
                'Body',
                'ReviewRunID',
                'IsSuperseded',
                'IsImported',
                'EvaluationRunID',
                'ParentObservationID',
            ],
            OrderBy: '__mj_CreatedAt ASC',
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        },
        {
            EntityName: CredentialingEntity.CommitteeObjection,
            ExtraFilter: `ApplicationID = '${appID}' AND Status = 'Open'`,
            Fields: ['ID'],
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        },
        {
            EntityName: CredentialingEntity.ProgramOutcome,
            ExtraFilter: `ProgramID = '${EscapeSQLString(access.Program.ID)}'`,
            Fields: ['ID', 'Code', 'Label', 'Disposition', 'Standing', 'RequiresConditions', 'Sequence', 'IsActive'],
            OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        },
    ];

    const [plan, [decRes, stdRes, obsRes, objRes, outRes]] = await Promise.all([
        StagePlanLoader.ForVersion(access.Version.ID, provider, user),
        rv.RunViews<unknown>(params, user),
    ]);
    const failed = [decRes, stdRes, obsRes, objRes, outRes].find((r) => !r.Success);
    if (failed != null) {
        throw new Error(`Loading decision failed: ${failed.ErrorMessage ?? 'unknown error'}`);
    }

    const decision = (decRes.Results as mjBizAppsCredentialingDecisionEntity[])[0] ?? null;
    const standards = stdRes.Results as RawStandardCodeRow[];
    const observations = obsRes.Results as RawDecisionObservationRow[];
    const openObjections = (objRes.Results as RawIDRow[]).length;
    const rawOutcomes = outRes.Results as RawProgramOutcomeRow[];

    const standardCodeByID = new Map(standards.map((s) => [s.ID.toLowerCase(), s.Code]));
    const obsByID = new Map(observations.map((o) => [o.ID.toLowerCase(), o]));

    let recommendations: RawDecisionRecommendationRow[] = [];
    let decisionConditions: DecisionConditionView[] = [];
    let scopeSites: DecisionScopeSiteView[] = [];
    if (decision != null) {
        const [[recRes, condRes], loadedSites] = await Promise.all([
            rv.RunViews<unknown>(
                [
                    {
                        EntityName: CredentialingEntity.Recommendation,
                        ExtraFilter: `DecisionID = '${EscapeSQLString(decision.ID)}'`,
                        Fields: ['ID', 'Body', 'SourceObservationID', 'IsIncluded', 'Sequence'],
                        OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    ConditionRunViewParams(
                        `DecisionID = '${EscapeSQLString(decision.ID)}'`,
                        'Sequence ASC, __mj_CreatedAt ASC',
                    ),
                ],
                user,
            ),
            LoadDecisionScopeSites(decision.ID, provider, user),
        ]);
        if (!recRes.Success || !condRes.Success) {
            throw new Error(
                `Loading decision children failed: ${recRes.ErrorMessage || condRes.ErrorMessage || 'unknown error'}`,
            );
        }
        recommendations = (recRes.Results ?? []) as RawDecisionRecommendationRow[];
        decisionConditions = await HydrateConditionViews(
            (condRes.Results ?? []) as RawConditionRow[],
            provider,
            user,
        );
        scopeSites = loadedSites;
    }

    const candidates: DecisionCandidateView[] = observations
        .filter(
            (o) =>
                o.Status === 'Open' &&
                !(o.IsSuperseded === true || o.IsSuperseded === 1) &&
                CANDIDATE_TYPES.has(o.ObservationType),
        )
        .map((o) => ({
            ObservationID: o.ID,
            StandardCode: o.StandardID != null ? (standardCodeByID.get(o.StandardID.toLowerCase()) ?? 'Application') : 'Application',
            Body: o.Body,
            RunID: o.ReviewRunID ?? null,
        }));

    const currentOutcomeID = decision?.ProgramOutcomeID?.toLowerCase() ?? null;
    const selectedOutcome = currentOutcomeID != null ? rawOutcomes.find((o) => UUIDsEqual(o.ID, currentOutcomeID)) : undefined;
    const programOutcomes: DecisionProgramOutcomeOption[] = rawOutcomes
        .filter((o) => o.IsActive === true || o.IsActive === 1 || (currentOutcomeID != null && UUIDsEqual(o.ID, currentOutcomeID)))
        .map((o) => ({
            OutcomeID: o.ID,
            Code: o.Code,
            Label: o.Label,
            Disposition: o.Disposition,
            Standing: o.Standing ?? null,
            RequiresConditions: o.RequiresConditions === true || o.RequiresConditions === 1,
            IsActive: o.IsActive === true || o.IsActive === 1,
        }));

    const baseWords = OutcomeWordsForProgram(access.Program.ProgramType);
    const wordFor = (disposition: DecisionOutcome): string => {
        const defaultCode = ProgramRules.DefaultOutcomeCode(disposition, access.Program.ProgramType).toLowerCase();
        const match =
            rawOutcomes.find((o) => o.Code.trim().toLowerCase() === defaultCode) ??
            rawOutcomes.find((o) => o.Disposition === disposition && (o.IsActive === true || o.IsActive === 1));
        return match?.Label ?? baseWords[disposition];
    };

    const { NextStep, BlockedReason } = EvaluateNextStep(
        access.Application,
        plan,
        decision,
        openObjections,
        CommitteeWindow.Now(),
        selectedOutcome != null && (selectedOutcome.RequiresConditions === true || selectedOutcome.RequiresConditions === 1),
        decisionConditions.length,
    );

    const versionStandards: DecisionStandardOption[] = standards.map((s) => ({
        LineageKey: s.LineageKey,
        Code: s.Code,
        Statement: s.Statement,
    }));

    return {
        Decision:
            decision != null
                ? ProjectDecisionView(
                      decision,
                      recommendations,
                      obsByID,
                      standardCodeByID,
                      access.Program.ProgramType,
                      selectedOutcome?.Label,
                      decisionConditions,
                      scopeSites,
                  )
                : null,
        Candidates: candidates,
        OutcomeWords: {
            Approved: wordFor('Approved'),
            Deferred: wordFor('Deferred'),
            Denied: wordFor('Denied'),
        },
        ProgramOutcomes: programOutcomes,
        VersionStandards: versionStandards,
        NextStep,
        BlockedReason,
    };
}

/** Loads a single saved `DecisionView` (for mutations returning `DecisionView`). */
export async function LoadDecisionViewByID(
    decision: mjBizAppsCredentialingDecisionEntity,
    versionID: string,
    programType: ProgramType,
    provider: IMetadataProvider,
    user: UserInfo,
): Promise<DecisionView> {
    const rv = RunView.FromMetadataProvider(provider);
    const params: RunViewParams[] = [
        {
            EntityName: CredentialingEntity.Recommendation,
            ExtraFilter: `DecisionID = '${EscapeSQLString(decision.ID)}'`,
            Fields: ['ID', 'Body', 'SourceObservationID', 'IsIncluded', 'Sequence'],
            OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        },
        {
            EntityName: CredentialingEntity.Standard,
            ExtraFilter: `ProgramVersionID = '${EscapeSQLString(versionID)}'`,
            Fields: ['ID', 'Code'],
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        },
        {
            EntityName: CredentialingEntity.ReviewObservation,
            ExtraFilter: `ApplicationID = '${EscapeSQLString(decision.ApplicationID)}' AND IsImported = 0 AND EvaluationRunID IS NULL`,
            Fields: [
                'ID',
                'StandardID',
                'ObservationType',
                'Status',
                'Body',
                'ReviewRunID',
                'IsSuperseded',
                'IsImported',
                'EvaluationRunID',
                'ParentObservationID',
            ],
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        },
        ConditionRunViewParams(
            `DecisionID = '${EscapeSQLString(decision.ID)}'`,
            'Sequence ASC, __mj_CreatedAt ASC',
        ),
    ];
    if (decision.ProgramOutcomeID != null && IsValidUUID(decision.ProgramOutcomeID)) {
        params.push({
            EntityName: CredentialingEntity.ProgramOutcome,
            ExtraFilter: `ID = '${EscapeSQLString(decision.ProgramOutcomeID)}'`,
            Fields: ['Label'],
            MaxRows: 1,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        });
    }
    const [results, scopeSites] = await Promise.all([
        rv.RunViews<unknown>(params, user),
        LoadDecisionScopeSites(decision.ID, provider, user),
    ]);
    const failed = results.find((r) => !r.Success);
    if (failed != null) {
        throw new Error(`Loading decision view failed: ${failed.ErrorMessage ?? 'unknown error'}`);
    }
    const recommendations = results[0].Results as RawDecisionRecommendationRow[];
    const standards = results[1].Results as RawStandardCodeRow[];
    const observations = results[2].Results as RawDecisionObservationRow[];
    const rawConditions = results[3].Results as RawConditionRow[];
    const outcomeLabel = (results[4]?.Results as Array<{ Label: string }> | undefined)?.[0]?.Label ?? null;
    const conditions = await HydrateConditionViews(rawConditions, provider, user);

    return ProjectDecisionView(
        decision,
        recommendations,
        new Map(observations.map((o) => [o.ID.toLowerCase(), o])),
        new Map(standards.map((s) => [s.ID.toLowerCase(), s.Code])),
        programType,
        outcomeLabel,
        conditions,
        scopeSites,
    );
}
