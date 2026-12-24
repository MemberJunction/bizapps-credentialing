import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    DissolveReviewTeamOperation,
    NOT_FOUND_REASON,
    ReviewTeamRules,
    type DissolveReviewTeamInput,
    type DissolveReviewTeamOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingReviewTeamEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { DurableSteps } from '../hooks/HookTriggers.js';
import { VisitInterviews } from '../visits/VisitInterviews.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { SiteVisitSupport } from './SiteVisitSupport.js';

interface TeamLookupRow {
    ID: string;
    ApplicationID: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.DissolveReviewTeam)
export class DissolveReviewTeamServerOperation extends DissolveReviewTeamOperation {
    protected override async Authorize(_input: DissolveReviewTeamInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: DissolveReviewTeamInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<DissolveReviewTeamOutput> {
        if (input.ReviewTeamID == null || !IsValidUUID(input.ReviewTeamID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const lookupRes = await RunView.FromMetadataProvider(provider).RunView<TeamLookupRow>(
            {
                EntityName: CredentialingEntity.ReviewTeam,
                ExtraFilter: `ID = '${EscapeSQLString(input.ReviewTeamID)}'`,
                Fields: ['ID', 'ApplicationID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!lookupRes.Success) {
            throw new Error(`Loading review team failed: ${lookupRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [lookup] = lookupRes.Results ?? [];
        if (lookup == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initial = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');
        if (initial.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }

        const { output, applicationID } = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
            ReviewAccess.Require(fresh, 'Staff');
            if (fresh.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const team = await provider.GetEntityObject<mjBizAppsCredentialingReviewTeamEntity>(
                CredentialingEntity.ReviewTeam,
                user,
            );
            if (!(await team.InnerLoad(CompositeKey.FromID(input.ReviewTeamID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            RequireRule(ReviewTeamRules.CanDissolve({ Status: team.Status }));

            team.Status = 'Dissolved';
            await scope.Save(team);
            scope.CacheParentSubject(CredentialingEntity.Application, fresh.Application.ID, fresh.Subject.ID);

            await SiteVisitSupport.CancelOpenOfTeam(scope, team.ID, fresh.Subject.ID, user);
            await VisitInterviews.CancelOpen(scope, { ReviewTeamID: team.ID });

            await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', {
                ApplicationID: fresh.Application.ID,
            });

            return {
                applicationID: fresh.Application.ID,
                output: {
                    ReviewTeamID: team.ID,
                    Status: team.Status,
                },
            };
        });

        await VisitInterviews.TurnOffLinks(applicationID, provider);
        return output;
    }
}
