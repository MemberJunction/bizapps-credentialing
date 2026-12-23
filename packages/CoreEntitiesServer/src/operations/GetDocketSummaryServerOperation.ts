import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    GetDocketSummaryOperation,
    type DecisionOutcome,
    type DecisionStatus,
    type DocketFlagView,
    type DocketSigningView,
    type DocketObjectionView,
    type DocketSummary,
    type GetDocketSummaryInput,
    type ObjectionStatus,
} from '@mj-biz-apps/credentialing-core';
import {
    MESSAGE_FIELDS,
    ProjectConversation,
    ProjectMessage,
    Truthy,
    type MessageRow,
} from '../conversation/ConversationSupport.js';
import { FormatDateOnlyIso } from '../decisions/DecisionProjection.js';
import { SignAndIssue } from '../decisions/SignAndIssue.js';
import { ReviewAccess, type ReviewApplicationAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { PanelVotes } from '../panel/PanelVotes.js';

interface StandardRow {
    ID: string;
    Code: string;
}

interface DecisionIDRow {
    ID: string;
    Status: DecisionStatus;
    ProgramOutcomeID: string | null;
    Outcome: DecisionOutcome | null;
    EffectiveDate: Date | string | null;
    Conditions: string | null;
    LetterText: string | null;
}

interface RecommendationRow {
    Body: string;
}

interface ObservationSummaryRow {
    StandardID: string | null;
    ObservationType: string;
    Status: string;
    Body: string;
}

interface AssignmentStatusRow {
    Status: string;
}

interface ObjectionRow {
    ID: string;
    RaisedByUser: string | null;
    Note: string;
    Status: ObjectionStatus;
    Outcome: string | null;
}

interface RunSummaryRow {
    SectionID: string | null;
    Summary: string | null;
}

const FLAG_OBSERVATION_TYPES: ReadonlySet<string> = new Set(['Finding', 'Discrepancy', 'Flag']);
const EMPTY_NUMBERS = new Map<string, number>();

/**
 * Loads the committee docket summary for one application for an active committee member or signatory:
 * recommendations, unresolved flags, anonymous reviewer counts, notes placed before the committee,
 * the applicant conversation, committee objections (with member names), and the AI run summary.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDocketSummary)
export class GetDocketSummaryServerOperation extends GetDocketSummaryOperation {
    protected override async Authorize(_input: GetDocketSummaryInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: GetDocketSummaryInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<DocketSummary> {
        const access = await ReviewAccess.Application(input.ApplicationID, provider, user);
        const standing = ReviewAccess.Require(access, 'Committee', 'Signatory');

        const system = SystemUser.Get('Loading committee docket summary');
        const appID = EscapeSQLString(access.Application.ID);
        const versionID = EscapeSQLString(access.Version.ID);
        const rv = RunView.FromMetadataProvider(provider);

        const loadingVote = PanelVotes.ForDocket(
            { ApplicationID: access.Application.ID, DecisionMode: access.Version.DecisionMode, Standings: access.Standings },
            provider,
        );
        const loadingRows = rv.RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID = '${versionID}'`,
                    Fields: ['ID', 'Code'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Decision,
                    ExtraFilter: `ApplicationID = '${appID}'`,
                    Fields: ['ID', 'Status', 'ProgramOutcomeID', 'Outcome', 'EffectiveDate', 'Conditions', 'LetterText'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewObservation,
                    ExtraFilter:
                        `ApplicationID = '${appID}' AND IsSuperseded = 0 AND IsImported = 0 ` +
                        `AND EvaluationRunID IS NULL AND ParentObservationID IS NULL`,
                    Fields: ['StandardID', 'ObservationType', 'Status', 'Body'],
                    OrderBy: '__mj_CreatedAt ASC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewAssignment,
                    ExtraFilter: `ApplicationID = '${appID}' AND Status <> 'Withdrawn'`,
                    Fields: ['Status'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewMessage,
                    ExtraFilter: `ApplicationID = '${appID}' AND Lane = 'With Applicant' AND ReleaseState = 'Not Required'`,
                    Fields: MESSAGE_FIELDS,
                    OrderBy: '__mj_CreatedAt ASC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.CommitteeObjection,
                    ExtraFilter: `ApplicationID = '${appID}'`,
                    Fields: ['ID', 'RaisedByUser', 'Note', 'Status', 'Outcome'],
                    OrderBy: '__mj_CreatedAt ASC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewRun,
                    ExtraFilter: `ApplicationID = '${appID}' AND Kind = 'Review' AND EvaluationRunID IS NULL AND Summary IS NOT NULL`,
                    Fields: ['SectionID', 'Summary'],
                    OrderBy: '__mj_CreatedAt DESC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        const [panelVote, [stdRes, decRes, obsRes, assignRes, msgRes, objRes, runRes]] = await Promise.all([loadingVote, loadingRows]);

        const failed = [stdRes, decRes, obsRes, assignRes, msgRes, objRes, runRes].find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Loading docket summary failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }

        const standards = stdRes.Results as StandardRow[];
        const decision = (decRes.Results as DecisionIDRow[])[0] ?? null;
        const observations = obsRes.Results as ObservationSummaryRow[];
        const assignments = assignRes.Results as AssignmentStatusRow[];
        const messages = msgRes.Results as MessageRow[];
        const rawObjections = objRes.Results as ObjectionRow[];
        const runs = runRes.Results as RunSummaryRow[];

        let recommendations: string[] = [];
        let outcomeLabel: string | null = null;
        if (decision != null) {
            const recRes = await rv.RunView<RecommendationRow>(
                {
                    EntityName: CredentialingEntity.Recommendation,
                    ExtraFilter: `DecisionID = '${EscapeSQLString(decision.ID)}' AND IsIncluded = 1`,
                    Fields: ['Body'],
                    OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                system,
            );
            if (!recRes.Success) {
                throw new Error(`Loading decision recommendations failed: ${recRes.ErrorMessage ?? 'unknown error'}`);
            }
            recommendations = (recRes.Results ?? []).map((r) => r.Body);
            if (decision.ProgramOutcomeID != null && IsValidUUID(decision.ProgramOutcomeID)) {
                const outcomeRes = await rv.RunView<{ Label: string }>(
                    {
                        EntityName: CredentialingEntity.ProgramOutcome,
                        ExtraFilter: `ID = '${EscapeSQLString(decision.ProgramOutcomeID)}'`,
                        Fields: ['Label'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    system,
                );
                if (outcomeRes.Success) {
                    outcomeLabel = outcomeRes.Results?.[0]?.Label ?? null;
                }
            }
        }
        if (recommendations.length === 0) {
            recommendations = observations
                .filter((o) => o.ObservationType === 'Recommendation' && o.Status === 'Open')
                .map((o) => o.Body);
        }

        const codeByStandardID = new Map(standards.map((s) => [s.ID.toLowerCase(), s.Code]));
        const unresolvedFlags: DocketFlagView[] = observations
            .filter((o) => o.Status === 'Open' && FLAG_OBSERVATION_TYPES.has(o.ObservationType))
            .map((o) => ({
                StandardCode: o.StandardID != null ? (codeByStandardID.get(o.StandardID.toLowerCase()) ?? 'Application') : 'Application',
                Body: o.Body,
            }));

        const reviewerCount = assignments.length;
        const concurringReviewers = assignments.filter((a) => a.Status === 'Complete').length;

        const msgByID = new Map(messages.map((m) => [m.ID.toLowerCase(), m]));
        const notesForCommittee = messages
            .filter((m) => Truthy(m.IsForCommittee))
            .map((m) => ProjectMessage(m, standing, user.ID, EMPTY_NUMBERS, msgByID));
        const appConversation = messages.filter((m) => m.StandardID == null);
        const conversation = ProjectConversation(appConversation, standing, user.ID, EMPTY_NUMBERS);

        const objections: DocketObjectionView[] = rawObjections.map((o) => ({
            ObjectionID: o.ID,
            RaisedBy: o.RaisedByUser?.trim() || 'Committee member',
            Note: o.Note,
            Status: o.Status,
            Outcome: o.Outcome ?? null,
        }));

        const appRun = runs.find((r) => r.SectionID == null && r.Summary != null && r.Summary.trim().length > 0);
        const anyRun = runs.find((r) => r.Summary != null && r.Summary.trim().length > 0);
        const runSummary = appRun?.Summary?.trim() ?? anyRun?.Summary?.trim() ?? null;

        return {
            DecisionID: decision?.ID ?? null,
            Recommendations: recommendations,
            UnresolvedFlags: unresolvedFlags,
            ConcurringReviewers: concurringReviewers,
            ReviewerCount: reviewerCount,
            NotesForCommittee: notesForCommittee,
            Conversation: conversation,
            Objections: objections,
            RunSummary: runSummary,
            Signing: GetDocketSummaryServerOperation.signing(access, decision, outcomeLabel, user),
            PanelVote: panelVote,
        };
    }

    /** The sign panel's decision: only for an active signatory, only while the decision awaits sign-off. */
    private static signing(
        access: ReviewApplicationAccess,
        decision: DecisionIDRow | null,
        outcomeLabel: string | null,
        user: UserInfo,
    ): DocketSigningView | null {
        const signatory = access.Standings.find((s) => s.Audience === 'Signatory');
        if (
            signatory == null ||
            signatory.Audience !== 'Signatory' ||
            decision == null ||
            decision.Outcome == null ||
            !DecisionRules.CanSign({ DecisionStatus: decision.Status, ApplicationStatus: access.Application.Status, IsActiveSignatory: true }).Allowed
        ) {
            return null;
        }
        return {
            DecisionID: decision.ID,
            OutcomeWord: DecisionRules.OutcomeWord(decision.Outcome, access.Program.ProgramType, outcomeLabel),
            EffectiveDate: FormatDateOnlyIso(decision.EffectiveDate),
            Conditions: decision.Conditions ?? null,
            LetterText: decision.LetterText ?? '',
            OrganizationName: access.Program.AccreditingOrganization,
            SignerName: SignAndIssue.NameOf(user),
            SignerTitle: signatory.Title,
        };
    }
}
