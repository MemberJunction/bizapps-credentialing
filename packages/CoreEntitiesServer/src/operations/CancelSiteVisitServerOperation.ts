import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CancelSiteVisitOperation,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    SiteVisitRules,
    type CancelSiteVisitInput,
    type CancelSiteVisitOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SiteVisitMeetings } from '../meetings/SiteVisitMeetings.js';
import { Notifications } from '../notify/Notifications.js';
import { OperationSupport } from './OperationSupport.js';
import { ParseDateOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { SiteVisitSupport } from './SiteVisitSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.CancelSiteVisit)
export class CancelSiteVisitServerOperation extends CancelSiteVisitOperation {
    protected override async Authorize(_input: CancelSiteVisitInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: CancelSiteVisitInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<CancelSiteVisitOutput> {
        const lookup = await SiteVisitSupport.LookupSiteVisit(input.SiteVisitID, provider, user);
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

            const visit = await provider.GetEntityObject<mjBizAppsCredentialingSiteVisitEntity>(
                CredentialingEntity.SiteVisit,
                user,
            );
            if (!(await visit.InnerLoad(CompositeKey.FromID(input.SiteVisitID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            RequireRule(SiteVisitRules.CanCancel({ Status: visit.Status }));

            visit.Status = 'Cancelled';
            await scope.Save(visit);
            scope.CacheParentSubject(CredentialingEntity.SiteVisit, visit.ID, fresh.Subject.ID);
            await SiteVisitMeetings.Cancel(scope, visit.ID, user);

            const startsAt = ParseDateOrNull(visit.StartsAt) ?? new Date(0);
            const endsAt = ParseDateOrNull(visit.EndsAt) ?? new Date(0);
            const teamUserIDs = await SiteVisitSupport.LoadTeamMemberUserIDs(
                fresh.Application.ID,
                visit.ReviewTeamID,
                provider,
            );
            await Notifications.Queue(scope, {
                Kind: 'Site visit changed',
                ApplicationID: fresh.Application.ID,
                ActorUserID: user.ID,
                SiteVisitID: visit.ID,
                StartsAt: startsAt.toISOString(),
                EndsAt: endsAt.toISOString(),
                Format: visit.Format,
                Status: 'Cancelled',
                ChangeKey: 'cancelled',
                TeamUserIDs: teamUserIDs,
            });

            return {
                SiteVisitID: visit.ID,
                Status: visit.Status,
            };
        });
    }
}
