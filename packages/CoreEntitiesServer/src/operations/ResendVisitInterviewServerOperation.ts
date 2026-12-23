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
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitInterviewEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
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

        const initial = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');
        if (initial.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }

        await VisitInterviews.RequireTopicStandard(initial.Version.ID, lookup.StandardID, provider);

        const interviewID = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
            ReviewAccess.Require(fresh, 'Staff');
            if (fresh.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const interview = await provider.GetEntityObject<mjBizAppsCredentialingSiteVisitInterviewEntity>(
                CredentialingEntity.SiteVisitInterview,
                user,
            );
            if (!(await interview.InnerLoad(CompositeKey.FromID(lookup.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const plan = await StagePlanLoader.ForVersion(fresh.Version.ID, provider, user);
            const system = SystemUser.Get('Reading team and standard for ResendVisitInterview');
            const [teamRes, standardRes] = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
                [
                    {
                        EntityName: CredentialingEntity.ReviewTeam,
                        ExtraFilter: `ID = '${EscapeSQLString(interview.ReviewTeamID)}' AND ApplicationID = '${EscapeSQLString(fresh.Application.ID)}'`,
                        Fields: ['ID', 'Kind', 'Status'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.Standard,
                        ExtraFilter: `ID = '${EscapeSQLString(interview.StandardID)}' AND ProgramVersionID = '${EscapeSQLString(fresh.Version.ID)}'`,
                        Fields: ['ID', 'ResponseType'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                ],
                system,
            );
            if (!teamRes?.Success || !standardRes?.Success) {
                const msg = teamRes?.ErrorMessage || standardRes?.ErrorMessage || 'unknown error';
                throw new Error(`Loading resend context failed: ${msg}`);
            }

            const [team] = (teamRes.Results ?? []) as RawTeamRow[];
            if (team == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const [standard] = (standardRes.Results ?? []) as RawStandardRow[];
            if (standard == null || standard.ResponseType === 'Assessment') {
                OperationSupport.Refuse(VisitInterviews.NO_TOPIC_QUESTIONS_REASON);
            }

            RequireRule(
                VisitInterviewRules.CanResend({
                    ApplicationStatus: fresh.Application.Status,
                    SiteVisitEnabled: plan.Enabled.has('Site Visit'),
                    TeamKind: team.Kind,
                    TeamStatus: team.Status,
                    DueAt: dueAt,
                    Now: PipelineSeams.Now(),
                }),
            );

            interview.Status = 'Open';
            interview.DueAt = dueAt;
            interview.ReadByUserID = null;
            interview.ReadAt = null;
            scope.CacheParentSubject(CredentialingEntity.Application, fresh.Application.ID, fresh.Subject.ID);
            await scope.Save(interview, { IgnoreDirtyState: true });
            return interview.ID;
        });

        const visitProvider = VisitInterviews.GetProvider();
        if (visitProvider == null) {
            return { Sent: false };
        }
        try {
            const outcome = await visitProvider.SendAgain(interviewID, provider);
            return { Sent: outcome === 'Sent' };
        } catch (err: unknown) {
            LogError(`Resending visit interview ${interviewID} failed (${ErrorClassName(err)}).`);
            return { Sent: false };
        }
    }
}
