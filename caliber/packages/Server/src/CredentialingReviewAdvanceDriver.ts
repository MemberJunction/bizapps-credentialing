import { LogError, LogStatus, RemoteOperationError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    ReviewAdvanceDriverBase,
    RunOnCallerOrIsolatedProvider,
    type ReviewAdvanceDriverDeps,
    type ReviewAdvanceInput,
    type ReviewAdvanceResult,
} from '@mj-biz-apps/caliber-server';
import type { mjBizAppsCaliberAssessmentEntity, mjBizAppsCaliberAssessmentSessionEntity } from '@mj-biz-apps/caliber-entities';
import {
    APPLICATIONS_ENTITY,
    CALIBER_ASSESSMENT_ENTITY,
    CALIBER_ASSESSMENT_SESSION_ENTITY,
    CALIBER_INVITE_SCOPE_ENTITY,
    INTERVIEW_INVITE_ENTITY,
} from '@mj-biz-apps/credentialing-caliber-actions';
import { Assessments, QuoteSql, SystemUser, type RecordAssessmentInput } from '@mj-biz-apps/credentialing-core-entities-server';
import { MapReviewToResults, type InterviewInviteRef, type ReviewFacts } from './ReviewResultMapping.js';

/** The `ReviewAdvance` key a Caliber Step's `DriverOverrides` selects: `[{"key":"ReviewAdvance","driver":"Credentialing"}]`. */
export const CREDENTIALING_REVIEW_ADVANCE_DRIVER = 'Credentialing';

/** The session fields the driver reads. */
export interface ReviewSessionFacts {
    StepID: string;
    SubjectEntityName: string | null;
    SubjectID: string | null;
}

/** Test seams: each replaces one boundary (the Caliber and add-on reads, Credentialing's write). */
export interface CredentialingReviewAdvanceSeams {
    LoadFacts?: (input: ReviewAdvanceInput, contextUser: UserInfo, provider: IMetadataProvider | undefined) => Promise<{ Session: ReviewSessionFacts | null; Facts: ReviewFacts | null }>;
    RecordResult?: (record: RecordAssessmentInput, provider: IMetadataProvider | undefined) => Promise<void>;
}

const NOTHING_MOVED: ReviewAdvanceResult = { entityName: null, recordId: null, outcome: 'none', stageId: null, stageName: null, stageSequence: null };

/**
 * Caliber's `ReviewAdvance` driver for Credentialing interviews. When a reviewer decides an interview this add-on
 * invited, it finds the `InterviewInvite` rows of the session's invite scopes (the scopes Caliber minted for the
 * session's Step and subject — the application; one row per standard mapped to that Step, which all share the one
 * interview) and records the decision as each standard's `AssessmentResult`
 * through `Assessments.RecordResult` (`Source: 'Interview'`, `Passed` from `Advance`, the assessment's
 * `RubricEvaluationID` and `OverallScore`). It calls the server helper, not the hook-bound Action: the hook run
 * finished when the invitation was sent, long before a human reviews the interview.
 *
 * A refusal from Credentialing (the application has left In Review, or is historical) is permanent and reported
 * as `unchanged`; any other failure throws, so Caliber's follow-up retries it.
 */
@RegisterClass(ReviewAdvanceDriverBase, CREDENTIALING_REVIEW_ADVANCE_DRIVER)
export class CredentialingReviewAdvanceDriver extends ReviewAdvanceDriverBase {
    public static readonly Seams: CredentialingReviewAdvanceSeams = {};

    public constructor(deps?: ReviewAdvanceDriverDeps) {
        super(deps);
    }

    public async Advance(input: ReviewAdvanceInput, contextUser: UserInfo, provider?: IMetadataProvider): Promise<ReviewAdvanceResult> {
        const load = CredentialingReviewAdvanceDriver.Seams.LoadFacts ?? ((i, u, p) => this.loadFacts(i, u, p));
        const { Session: session, Facts: facts } = await load(input, contextUser, provider);
        if (session == null || facts == null) {
            LogStatus(`Credentialing Caliber: assessment ${input.assessmentId} is not about a Credentialing application; nothing recorded.`);
            return NOTHING_MOVED;
        }
        const records = MapReviewToResults(facts, input.disposition);
        if (records.length === 0) {
            if (facts.Invites.length === 0) {
                LogStatus(`Credentialing Caliber: session ${input.assessmentSessionId} has no interview invitation from this add-on; nothing recorded.`);
                return NOTHING_MOVED;
            }
            return { entityName: APPLICATIONS_ENTITY, recordId: facts.Invites[0].ApplicationID, outcome: 'unchanged', stageId: null, stageName: null, stageSequence: null };
        }
        // One interview of the Step satisfies every standard mapped to it: the decision is recorded on each.
        const record = CredentialingReviewAdvanceDriver.Seams.RecordResult ?? CredentialingReviewAdvanceDriver.recordResult;
        let recorded = 0;
        for (const r of records) {
            try {
                await record(r, provider);
                recorded++;
            } catch (err: unknown) {
                if (!(err instanceof RemoteOperationError)) {
                    throw err;
                }
                // A refusal (the application left In Review, or is historical) is permanent; the other standards still record.
                LogError(`Credentialing Caliber: application ${r.ApplicationID} refused the interview result of assessment ${input.assessmentId} for standard ${r.StandardID}: ${err.message}`);
            }
        }
        return {
            entityName: APPLICATIONS_ENTITY,
            recordId: records[0].ApplicationID,
            outcome: recorded > 0 ? 'advanced' : 'unchanged',
            stageId: null,
            stageName: null,
            stageSequence: null,
        };
    }

    private static async recordResult(record: RecordAssessmentInput, provider: IMetadataProvider | undefined): Promise<void> {
        // No provider (a follow-up retried outside a request): an instance of its own, never the shared one.
        await RunOnCallerOrIsolatedProvider('Credentialing Caliber review result', provider, (p) =>
            Assessments.RecordResult(record, SystemUser.Get('Recording a Caliber interview result'), p),
        );
    }

    /**
     * Reads the assessment and session as the reviewer (Caliber's own gateway, the reads the review itself made),
     * then the session's invite scope and its `InterviewInvite` as the system user: both are bookkeeping rows the
     * reviewer holds no grant on.
     */
    private async loadFacts(
        input: ReviewAdvanceInput,
        contextUser: UserInfo,
        provider: IMetadataProvider | undefined,
    ): Promise<{ Session: ReviewSessionFacts | null; Facts: ReviewFacts | null }> {
        const assessment = await this.Data.LoadEntity<mjBizAppsCaliberAssessmentEntity>(CALIBER_ASSESSMENT_ENTITY, input.assessmentId, contextUser, provider);
        const session = await this.Data.LoadEntity<mjBizAppsCaliberAssessmentSessionEntity>(
            CALIBER_ASSESSMENT_SESSION_ENTITY, input.assessmentSessionId, contextUser, provider);
        if (assessment == null || session == null) {
            throw new Error(`Caliber assessment ${input.assessmentId} or its session ${input.assessmentSessionId} could not be read.`);
        }
        if (session.SubjectEntityName !== APPLICATIONS_ENTITY || session.SubjectID == null) {
            return { Session: null, Facts: null };
        }
        const invites = await RunOnCallerOrIsolatedProvider('Credentialing Caliber invite lookup', provider, (p) =>
            CredentialingReviewAdvanceDriver.findInvites(session.StepID, session.SubjectID ?? '', p));
        return {
            Session: { StepID: session.StepID, SubjectEntityName: session.SubjectEntityName, SubjectID: session.SubjectID },
            Facts: {
                AssessmentID: assessment.ID,
                RubricEvaluationID: assessment.RubricEvaluationID,
                OverallScore: assessment.OverallScore,
                Invites: invites,
            },
        };
    }

    /**
     * Every sent `InterviewInvite` on a Caliber invite scope of `stepID` for application `applicationID`: one per
     * standard mapped to the Step (pending rows carry no scope, so none is read).
     */
    private static async findInvites(stepID: string, applicationID: string, provider: IMetadataProvider): Promise<InterviewInviteRef[]> {
        const system = SystemUser.Get('Mapping a Caliber session to its interview invitation');
        const view = RunView.FromMetadataProvider(provider);
        const scopes = await view.RunView<{ ID: string }>(
            {
                EntityName: CALIBER_INVITE_SCOPE_ENTITY,
                ExtraFilter: `StepID = '${QuoteSql(stepID)}' AND SubjectEntityName = N'${QuoteSql(APPLICATIONS_ENTITY)}' AND SubjectID = '${QuoteSql(applicationID)}'`,
                Fields: ['ID'],
                IgnoreMaxRows: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!scopes.Success) {
            throw new Error(`Reading Caliber invite scopes failed: ${scopes.ErrorMessage ?? 'unknown error'}`);
        }
        const scopeIDs = (scopes.Results ?? []).map((s) => `'${QuoteSql(s.ID)}'`);
        if (scopeIDs.length === 0) {
            return [];
        }
        const invites = await view.RunView<InterviewInviteRef>(
            {
                EntityName: INTERVIEW_INVITE_ENTITY,
                ExtraFilter: `InviteScopeID IN (${scopeIDs.join(',')}) AND SentAt IS NOT NULL AND ApplicationID = '${QuoteSql(applicationID)}' AND CaliberStepID = '${QuoteSql(stepID)}'`,
                OrderBy: 'SentAt DESC',
                Fields: ['ApplicationID', 'StandardID'],
                IgnoreMaxRows: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!invites.Success) {
            throw new Error(`Reading interview invitations failed: ${invites.ErrorMessage ?? 'unknown error'}`);
        }
        return invites.Results ?? [];
    }
}
