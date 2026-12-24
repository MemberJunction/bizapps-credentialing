import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    ReleaseTeamReportOperation,
    TeamReportRules,
    type ReleaseTeamReportInput,
    type ReleaseTeamReportOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingTeamReportEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { Notifications } from '../notify/Notifications.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { OperationSupport } from './OperationSupport.js';
import { PipelineSeams } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { TeamReportSupport } from './TeamReportSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.ReleaseTeamReport)
export class ReleaseTeamReportServerOperation extends ReleaseTeamReportOperation {
    protected override async Authorize(_input: ReleaseTeamReportInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ReleaseTeamReportInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ReleaseTeamReportOutput> {
        const lookup = await TeamReportSupport.LookupTeamReport(input.TeamReportID, provider, user);
        const initial = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');
        if (initial.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
            ReviewAccess.Require(fresh, 'Staff');
            if (fresh.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const report = await provider.GetEntityObject<mjBizAppsCredentialingTeamReportEntity>(
                CredentialingEntity.TeamReport,
                user,
            );
            if (!(await report.InnerLoad(CompositeKey.FromID(lookup.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            RequireRule(TeamReportRules.CanRelease({ Status: report.Status }));

            const system = SystemUser.Get('Checking for existing released team report on application');
            const otherRes = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
                {
                    EntityName: CredentialingEntity.TeamReport,
                    ExtraFilter: `ApplicationID = '${EscapeSQLString(fresh.Application.ID)}' AND Status = 'Released'`,
                    Fields: ['ID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                system,
            );
            if (!otherRes.Success) {
                throw new Error(`Checking released team reports failed: ${otherRes.ErrorMessage ?? 'unknown error'}`);
            }
            if ((otherRes.Results ?? []).some((row) => !UUIDsEqual(row.ID, report.ID))) {
                OperationSupport.Refuse('A team report has already been released for this application.');
            }

            const plan = await StagePlanLoader.ForApplication(fresh.Application, provider, user);
            const now = PipelineSeams.Now();
            report.Status = 'Released';
            report.ReleasedByUserID = user.ID;
            report.ReleasedAt = now;
            await scope.Save(report);
            scope.CacheParentSubject(CredentialingEntity.TeamReport, report.ID, fresh.Subject.ID);

            const responseDueOn =
                plan.Enabled.has('Response to Report') && plan.ResponseWindowDays != null
                    ? TeamReportRules.ResponseDue(now, plan.ResponseWindowDays).toISOString()
                    : null;

            await Notifications.Queue(scope, {
                Kind: 'Team report released',
                ApplicationID: fresh.Application.ID,
                ActorUserID: user.ID,
                TeamReportID: report.ID,
                ResponseDueOn: responseDueOn,
            });

            return {
                TeamReportID: report.ID,
                Status: report.Status,
                ReleasedAt: now.toISOString(),
                ResponseDueOn: responseDueOn,
            };
        });
    }
}
