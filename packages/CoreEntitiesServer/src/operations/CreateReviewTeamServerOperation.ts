import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CreateReviewTeamOperation,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    ReviewTeamRules,
    type CreateReviewTeamInput,
    type CreateReviewTeamOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingReviewTeamEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { DurableSteps } from '../hooks/HookTriggers.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.CreateReviewTeam)
export class CreateReviewTeamServerOperation extends CreateReviewTeamOperation {
    protected override async Authorize(_input: CreateReviewTeamInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: CreateReviewTeamInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<CreateReviewTeamOutput> {
        if (input.ApplicationID == null || !IsValidUUID(input.ApplicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');
        if (initial.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await ReviewAccess.Application(input.ApplicationID, provider, user);
            ReviewAccess.Require(fresh, 'Staff');
            if (fresh.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const plan = await StagePlanLoader.ForVersion(fresh.Version.ID, provider, user);
            const oralStdRes = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter:
                        `ProgramVersionID = '${EscapeSQLString(fresh.Version.ID)}' ` +
                        `AND ResponseType = 'Assessment' AND AssessmentTiming = 'During Review' AND RubricID IS NOT NULL`,
                    Fields: ['ID'],
                    MaxRows: 1,
                    ResultType: 'simple',
                },
                SystemUser.Get('Checking oral board standards for team creation'),
            );
            const oralBoardEnabled = Boolean(oralStdRes.Success && (oralStdRes.Results?.length ?? 0) > 0);
            RequireRule(
                ReviewTeamRules.CanCreate({
                    ApplicationStatus: fresh.Application.Status,
                    Kind: input.Kind,
                    Name: typeof input.Name === 'string' ? input.Name : '',
                    SiteVisitEnabled: plan.Enabled.has('Site Visit'),
                    OralBoardEnabled: oralBoardEnabled,
                }),
            );

            const team = await OperationSupport.NewRecord<mjBizAppsCredentialingReviewTeamEntity>(
                provider,
                CredentialingEntity.ReviewTeam,
                user,
            );
            team.ApplicationID = fresh.Application.ID;
            team.SubjectID = fresh.Subject.ID;
            team.Kind = input.Kind;
            team.Name = input.Name.trim();
            team.Status = 'Active';
            await scope.Save(team);
            scope.CacheParentSubject(CredentialingEntity.ReviewTeam, team.ID, fresh.Subject.ID);
            scope.CacheParentSubject(CredentialingEntity.Application, fresh.Application.ID, fresh.Subject.ID);

            // Every team is a space of its own (a Desk Review team's included), seated by the reconcile.
            await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', {
                ApplicationID: fresh.Application.ID,
            });

            return { ReviewTeamID: team.ID };
        });
    }
}
