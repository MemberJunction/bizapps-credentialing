import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    AdvanceApplicationOperation,
    ApplicationLifecycleRules,
    AssessmentRules,
    CREDENTIALING_STAFF_ROLE,
    CommitteeWindowRules,
    CredentialingEntity,
    CredentialingOperation,
    FollowUpRules,
    STALE_RECORD_REASON,
    SiteVisitRules,
    StagePlanRules,
    TeamReportRules,
    type AdvanceApplicationInput,
    type AdvanceApplicationOutput,
    type ApplicationKind,
    type ApplicationStatus,
    type StagePlan,
    type TeamReportStatus,
} from '@mj-biz-apps/credentialing-core';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { StageGates } from '../hooks/StageGates.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { ApplicationScopeSupport } from './ApplicationScopeSupport.js';
import { OperationSupport } from './OperationSupport.js';
import {
    LoadStaffMutableApplication,
    ParseDateOrNull,
    PipelineSeams,
    RecordStageChange,
    TrimmedOrNull,
} from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

/** A `Standard` row read by the During Review assessment gate. */
interface AssessmentStandardRow {
    ID: string;
    Code: string;
    AssessmentTiming: string | null;
}

/** A current `Assessment Result` row read by the During Review assessment gate. */
interface AssessmentResultRow {
    StandardID: string;
    Passed: boolean | number;
}

function isAssessmentStandardRow(row: AssessmentStandardRow | AssessmentResultRow): row is AssessmentStandardRow {
    return 'Code' in row && typeof row.Code === 'string';
}

function isAssessmentResultRow(row: AssessmentStandardRow | AssessmentResultRow): row is AssessmentResultRow {
    return 'StandardID' in row && typeof row.StandardID === 'string';
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.AdvanceApplication)
export class AdvanceApplicationServerOperation extends AdvanceApplicationOperation {
    protected override async Authorize(_input: AdvanceApplicationInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: AdvanceApplicationInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<AdvanceApplicationOutput> {
        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await LoadStaffMutableApplication(input.ApplicationID, provider, user);
            const app = fresh.Application;
            if (app.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }
            const fromStatus = app.Status;
            if (fromStatus !== input.ExpectedStatus) {
                OperationSupport.Refuse(STALE_RECORD_REASON);
            }

            const plan = await StagePlanLoader.ForApplication(app, provider, user);
            const kind = app.Kind ?? 'Initial';
            const followUpRequiresCommittee = Boolean(plan.FollowUpRequiresCommittee);
            this.assertAdvanceScope(fromStatus, input.To, plan, kind, followUpRequiresCommittee);
            RequireRule(
                ApplicationLifecycleRules.CanTransition(fromStatus, input.To, 'Staff', plan, kind, followUpRequiresCommittee),
            );
            const gateCheck = await StageGates.Check(app.ID, app.ProgramVersionID, fromStatus, provider, user);
            if ('Reason' in gateCheck) {
                OperationSupport.Refuse(gateCheck.Reason);
            }
            const now = PipelineSeams.Now();
            if (fromStatus === 'In Review') {
                await this.checkDuringReviewAssessments(app.ID, app.ProgramVersionID, kind, provider);
            }
            if (fromStatus === 'Site Visit') {
                const visits = await this.loadSiteVisitStatuses(app.ID, provider);
                RequireRule(SiteVisitRules.CanLeaveStage(visits));
            }
            if (fromStatus === 'Team Report') {
                const reports = await this.loadTeamReportStatuses(app.ID, provider);
                RequireRule(TeamReportRules.CanLeaveReportStage(reports));
            }
            if (fromStatus === 'Response to Report') {
                const state = await this.loadResponseStageState(app.ID, provider);
                if (state.ReleasedAt == null) {
                    RequireRule(TeamReportRules.CanLeaveReportStage([]));
                }
                const windowDays = plan.ResponseWindowDays ?? 14;
                RequireRule(
                    TeamReportRules.CanLeaveResponseStage(
                        state.ResponseSubmittedAt != null ? { SubmittedAt: state.ResponseSubmittedAt } : null,
                        state.ReleasedAt!,
                        windowDays,
                        now,
                    ),
                );
            }

            app.Status = input.To;
            app.StageEnteredAt = now;
            if (input.To === 'Committee') {
                app.CommitteeWindowClosesAt = CommitteeWindowRules.ClosesAt(
                    now,
                    fresh.Version.PassiveApprovalWindowDays,
                );
            }
            await scope.Save(app);
            scope.CacheParentSubject(CredentialingEntity.Application, app.ID, fresh.Subject.ID);

            await RecordStageChange(
                scope,
                provider,
                user,
                app,
                fromStatus,
                input.To,
                now,
                StageGates.MergeNote(TrimmedOrNull(input.Note), gateCheck.OverriddenNotes),
            );

            return {
                Status: app.Status,
                StageEnteredAt: now.toISOString(),
                CommitteeWindowClosesAt: app.CommitteeWindowClosesAt ? app.CommitteeWindowClosesAt.toISOString() : null,
            };
        });
    }

    private assertAdvanceScope(
        fromStatus: ApplicationStatus,
        toStatus: ApplicationStatus,
        plan: StagePlan,
        kind: ApplicationKind,
        followUpRequiresCommittee: boolean,
    ): void {
        if (fromStatus === 'Committee' || fromStatus === 'Executive Sign-Off') {
            OperationSupport.Refuse('Decisions and committee actions advance an application from this stage.');
        }
        if (FollowUpRules.IsFollowUpKind(kind) && !followUpRequiresCommittee && toStatus === 'Decided') {
            OperationSupport.Refuse('Use Resolve follow-up to record the outcome of this follow-up application.');
        }
        if (fromStatus === 'Decided' || StagePlanRules.Next(fromStatus, plan, kind, followUpRequiresCommittee) !== toStatus) {
            OperationSupport.Refuse(`An application cannot move from ${fromStatus} to ${toStatus}.`);
        }
    }

    private async loadSiteVisitStatuses(
        applicationID: string,
        provider: IMetadataProvider,
    ): Promise<Array<{ Status: string }>> {
        const system = SystemUser.Get('Checking site visit completion before leaving Site Visit stage');
        const res = await RunView.FromMetadataProvider(provider).RunView<{ Status: string }>(
            {
                EntityName: CredentialingEntity.SiteVisit,
                ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}'`,
                Fields: ['Status'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load site visits: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return res.Results ?? [];
    }

    private async loadTeamReportStatuses(
        applicationID: string,
        provider: IMetadataProvider,
    ): Promise<Array<{ Status: TeamReportStatus }>> {
        const system = SystemUser.Get('Checking team report release before leaving Team Report stage');
        const res = await RunView.FromMetadataProvider(provider).RunView<{ Status: TeamReportStatus }>(
            {
                EntityName: CredentialingEntity.TeamReport,
                ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}'`,
                Fields: ['Status'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load team reports: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return res.Results ?? [];
    }

    private async loadResponseStageState(
        applicationID: string,
        provider: IMetadataProvider,
    ): Promise<{ ReleasedAt: Date | null; ResponseSubmittedAt: Date | null }> {
        const system = SystemUser.Get('Checking team report response before leaving Response to Report stage');
        const reportRes = await RunView.FromMetadataProvider(provider).RunView<{ ID: string; ReleasedAt: Date | string | null }>(
            {
                EntityName: CredentialingEntity.TeamReport,
                ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}' AND Status = 'Released'`,
                Fields: ['ID', 'ReleasedAt'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!reportRes.Success) {
            throw new Error(`Could not load released team report: ${reportRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [report] = reportRes.Results ?? [];
        if (report == null) {
            return { ReleasedAt: null, ResponseSubmittedAt: null };
        }
        const responseRes = await RunView.FromMetadataProvider(provider).RunView<{ SubmittedAt: Date | string }>(
            {
                EntityName: CredentialingEntity.ReportResponse,
                ExtraFilter: `TeamReportID = '${EscapeSQLString(report.ID)}'`,
                Fields: ['SubmittedAt'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!responseRes.Success) {
            throw new Error(`Could not load report response: ${responseRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [response] = responseRes.Results ?? [];
        return {
            ReleasedAt: ParseDateOrNull(report.ReleasedAt),
            ResponseSubmittedAt: response != null ? ParseDateOrNull(response.SubmittedAt) : null,
        };
    }

    private async checkDuringReviewAssessments(
        applicationID: string,
        programVersionID: string,
        kind: ApplicationKind,
        provider: IMetadataProvider,
    ): Promise<void> {
        const system = SystemUser.Get('Checking During Review assessments before leaving In Review');
        const rv = RunView.FromMetadataProvider(provider);
        const [stdRes, resultRes] = await rv.RunViews<AssessmentStandardRow | AssessmentResultRow>(
            [
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID = '${EscapeSQLString(programVersionID)}' AND ResponseType = 'Assessment'`,
                    Fields: ['ID', 'Code', 'AssessmentTiming'],
                    OrderBy: 'Sequence ASC, Code ASC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.AssessmentResult,
                    ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}' AND IsCurrent = 1`,
                    Fields: ['StandardID', 'Passed'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        if (!stdRes.Success || !resultRes.Success) {
            throw new Error(
                `Could not load assessment results: ${stdRes.ErrorMessage ?? resultRes.ErrorMessage ?? 'unknown error'}`,
            );
        }
        const scopedStandardIDs = await ApplicationScopeSupport.LoadScopedStandardIDs(applicationID, kind, provider);
        const rawStandards = (stdRes.Results ?? []).filter(isAssessmentStandardRow);
        const standards =
            scopedStandardIDs == null
                ? rawStandards
                : rawStandards.filter((s) => scopedStandardIDs.has(s.ID.toLowerCase()));
        if (standards.length === 0) {
            return;
        }
        const rawResults = (resultRes.Results ?? []).filter(isAssessmentResultRow);
        const codeById = new Map(standards.map((s) => [s.ID.toLowerCase(), s.Code]));
        const resultsByCode = new Map<string, { Passed: boolean }>();
        for (const r of rawResults) {
            const code = codeById.get(r.StandardID.toLowerCase());
            if (code != null) {
                resultsByCode.set(code, { Passed: Boolean(r.Passed) });
            }
        }
        RequireRule(
            AssessmentRules.CanLeaveReview(
                standards.map((s) => ({ Code: s.Code, Timing: s.AssessmentTiming ?? '' })),
                resultsByCode,
            ),
        );
    }
}
