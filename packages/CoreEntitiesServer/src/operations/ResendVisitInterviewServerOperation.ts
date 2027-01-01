import {
    BaseRemotableOperation,
    CompositeKey,
    LogError,
    RunView,
    type IMetadataProvider,
    type UserInfo,
} from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    ResendVisitInterviewOperation,
    VisitInterviewRules,
    type ResendVisitInterviewInput,
    type ResendVisitInterviewOutput,
    type VisitInterviewSendOutcome,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitInterviewEntity } from '@mj-biz-apps/credentialing-entities';
import { OperationWrite } from '../guards/OperationWrite.js';
import type { ReviewApplicationAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { ErrorClassName, IsUntrustedRecord, ParseDueAt, VisitInterviews } from '../visits/VisitInterviews.js';
import { OperationSupport } from './OperationSupport.js';
import { PipelineSeams } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

interface RawTeamRow {
    ID: string;
    Kind: string;
    Status: string;
}

interface RawStandardRow {
    ID: string;
    ResponseType: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.ResendVisitInterview)
export class ResendVisitInterviewServerOperation extends ResendVisitInterviewOperation {
    protected override async Authorize(_input: ResendVisitInterviewInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ResendVisitInterviewInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ResendVisitInterviewOutput> {
        if (!IsUntrustedRecord(input)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const lookup = await VisitInterviews.LookupInterview(input.SiteVisitInterviewID, provider, user);
        const dueAt = ParseDueAt(input.DueAt);
        const initial = await VisitInterviews.RequireStaff(lookup.ApplicationID, provider, user);
        await VisitInterviews.RequireTopicStandard(initial.Version.ID, lookup.StandardID, provider);

        await OperationWrite.Run(provider, async (scope) => {
            const fresh = await VisitInterviews.LockForStaff(initial, provider, user);
            const interview = await provider.GetEntityObject<mjBizAppsCredentialingSiteVisitInterviewEntity>(
                CredentialingEntity.SiteVisitInterview,
                user,
            );
            if (!(await interview.InnerLoad(CompositeKey.FromID(lookup.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            await this.requireResendable(fresh, interview, dueAt, provider, user);

            interview.Status = 'Open';
            interview.DueAt = dueAt;
            interview.ReadByUserID = null;
            interview.ReadAt = null;
            scope.CacheParentSubject(CredentialingEntity.Application, fresh.Application.ID, fresh.Subject.ID);
            await scope.Save(interview, { IgnoreDirtyState: true });
        });

        return { Outcome: await this.sendAgain(lookup.ID, provider) };
    }

    /** Checks inside the lock that the team, standard, stage and due date allow asking again. */
    private async requireResendable(
        access: ReviewApplicationAccess,
        interview: mjBizAppsCredentialingSiteVisitInterviewEntity,
        dueAt: Date,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<void> {
        const plan = await StagePlanLoader.ForVersion(access.Version.ID, provider, user);
        const { Team: team, Standard: standard } = await this.loadTeamAndStandard(access, interview, provider);
        if (team == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (standard == null || standard.ResponseType === 'Assessment') {
            OperationSupport.Refuse(VisitInterviews.NO_TOPIC_QUESTIONS_REASON);
        }
        RequireRule(
            VisitInterviewRules.CanResend({
                ApplicationStatus: access.Application.Status,
                SiteVisitEnabled: plan.Enabled.has('Site Visit'),
                TeamKind: team.Kind,
                TeamStatus: team.Status,
                DueAt: dueAt,
                Now: PipelineSeams.Now(),
            }),
        );
    }

    private async loadTeamAndStandard(
        access: ReviewApplicationAccess,
        interview: mjBizAppsCredentialingSiteVisitInterviewEntity,
        provider: IMetadataProvider,
    ): Promise<{ Team: RawTeamRow | undefined; Standard: RawStandardRow | undefined }> {
        const [teamRes, standardRes] = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.ReviewTeam,
                    ExtraFilter: `ID = '${EscapeSQLString(interview.ReviewTeamID)}' AND ApplicationID = '${EscapeSQLString(access.Application.ID)}'`,
                    Fields: ['ID', 'Kind', 'Status'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ID = '${EscapeSQLString(interview.StandardID)}' AND ProgramVersionID = '${EscapeSQLString(access.Version.ID)}'`,
                    Fields: ['ID', 'ResponseType'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            SystemUser.Get('Reading team and standard for ResendVisitInterview'),
        );
        if (!teamRes?.Success || !standardRes?.Success) {
            const msg = teamRes?.ErrorMessage || standardRes?.ErrorMessage || 'unknown error';
            throw new Error(`Loading resend context failed: ${msg}`);
        }
        return {
            Team: ((teamRes.Results ?? []) as RawTeamRow[])[0],
            Standard: ((standardRes.Results ?? []) as RawStandardRow[])[0],
        };
    }

    /** Asks the provider for a new link after commit. A missing or failing provider counts as 'Failed'. */
    private async sendAgain(interviewID: string, provider: IMetadataProvider): Promise<VisitInterviewSendOutcome> {
        const visitProvider = VisitInterviews.GetProvider();
        if (visitProvider == null) {
            return 'Failed';
        }
        try {
            return await visitProvider.SendAgain(interviewID, provider);
        } catch (err: unknown) {
            LogError(`Resending visit interview ${interviewID} failed (${ErrorClassName(err)}).`);
            return 'Failed';
        }
    }
}
