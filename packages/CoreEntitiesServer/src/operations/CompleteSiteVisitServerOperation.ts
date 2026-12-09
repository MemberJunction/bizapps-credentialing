import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CompleteSiteVisitOperation,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    SiteVisitRules,
    type CompleteSiteVisitInput,
    type CompleteSiteVisitOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { OperationSupport } from './OperationSupport.js';
import { PipelineSeams } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { SiteVisitSupport } from './SiteVisitSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.CompleteSiteVisit)
export class CompleteSiteVisitServerOperation extends CompleteSiteVisitOperation {
    protected override async Authorize(_input: CompleteSiteVisitInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: CompleteSiteVisitInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<CompleteSiteVisitOutput> {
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

            RequireRule(SiteVisitRules.CanComplete({ Status: visit.Status }));

            const now = PipelineSeams.Now();
            visit.Status = 'Completed';
            visit.CompletedAt = now;
            await scope.Save(visit);
            scope.CacheParentSubject(CredentialingEntity.SiteVisit, visit.ID, fresh.Subject.ID);

            return {
                SiteVisitID: visit.ID,
                Status: visit.Status,
                CompletedAt: now.toISOString(),
            };
        });
    }
}
