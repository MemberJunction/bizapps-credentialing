import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_REVIEWER_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    SubmitTeamReportOperation,
    TeamReportRules,
    type SubmitTeamReportInput,
    type SubmitTeamReportOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingTeamReportEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';
import { PipelineSeams } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { TeamReportSupport } from './TeamReportSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.SubmitTeamReport)
export class SubmitTeamReportServerOperation extends SubmitTeamReportOperation {
    protected override async Authorize(_input: SubmitTeamReportInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_REVIEWER_ROLE);
    }

    protected override async InternalExecute(
        input: SubmitTeamReportInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SubmitTeamReportOutput> {
        const system = SystemUser.Get('Submitting team report');
        const lookup = await TeamReportSupport.LookupTeamReport(input.TeamReportID, provider, system);

        const initial = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
        const initialStanding = ReviewAccess.Require(initial, 'Reviewer');
        if (initial.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }
        if (
            initialStanding.Audience !== 'Reviewer' ||
            initialStanding.Assignment.ReviewTeamID == null ||
            !UUIDsEqual(initialStanding.Assignment.ReviewTeamID, lookup.ReviewTeamID)
        ) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
            const standing = ReviewAccess.Require(fresh, 'Reviewer');
            if (fresh.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }
            if (
                standing.Audience !== 'Reviewer' ||
                standing.Assignment.ReviewTeamID == null ||
                !UUIDsEqual(standing.Assignment.ReviewTeamID, lookup.ReviewTeamID)
            ) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const teamScope = await TeamReportSupport.LoadTeamScope(
                fresh.Application.ID,
                lookup.ReviewTeamID,
                provider,
            );
            if (teamScope == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (teamScope.Team.Status === 'Dissolved') {
                OperationSupport.Refuse('A dissolved team cannot change.');
            }

            const report = await provider.GetEntityObject<mjBizAppsCredentialingTeamReportEntity>(
                CredentialingEntity.TeamReport,
                system,
            );
            if (!(await report.InnerLoad(CompositeKey.FromID(lookup.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            RequireRule(
                TeamReportRules.CanSubmitReport(standing.Assignment.Role, {
                    Status: report.Status,
                    Body: report.Body,
                }),
            );

            const now = PipelineSeams.Now();
            report.Status = 'Submitted';
            report.SubmittedByUserID = user.ID;
            report.SubmittedAt = now;
            await scope.Save(report);

            return {
                TeamReportID: report.ID,
                Status: report.Status,
                SubmittedAt: now.toISOString(),
            };
        });
    }
}
