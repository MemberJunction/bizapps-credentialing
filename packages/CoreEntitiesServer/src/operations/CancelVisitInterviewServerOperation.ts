import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CancelVisitInterviewOperation,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    type CancelVisitInterviewInput,
    type CancelVisitInterviewOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitInterviewEntity } from '@mj-biz-apps/credentialing-entities';
import { OperationWrite } from '../guards/OperationWrite.js';
import { IsUntrustedRecord, VisitInterviews } from '../visits/VisitInterviews.js';
import { OperationSupport } from './OperationSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.CancelVisitInterview)
export class CancelVisitInterviewServerOperation extends CancelVisitInterviewOperation {
    protected override async Authorize(_input: CancelVisitInterviewInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: CancelVisitInterviewInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<CancelVisitInterviewOutput> {
        if (!IsUntrustedRecord(input)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const lookup = await VisitInterviews.LookupInterview(input.SiteVisitInterviewID, provider, user);

        const initial = await VisitInterviews.RequireStaff(lookup.ApplicationID, provider, user);

        const cancelledID = await OperationWrite.Run(provider, async (scope) => {
            const fresh = await VisitInterviews.LockForStaff(initial, provider, user);

            const interview = await provider.GetEntityObject<mjBizAppsCredentialingSiteVisitInterviewEntity>(
                CredentialingEntity.SiteVisitInterview,
                user,
            );
            if (!(await interview.InnerLoad(CompositeKey.FromID(lookup.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            if (interview.Status !== 'Open') {
                OperationSupport.Refuse(VisitInterviews.ONLY_OPEN_CANCEL_REASON);
            }

            interview.Status = 'Cancelled';
            scope.CacheParentSubject(CredentialingEntity.Application, fresh.Application.ID, fresh.Subject.ID);
            await scope.Save(interview);
            return interview.ID;
        });

        const linkOff = await VisitInterviews.TurnOffForIDs([cancelledID], provider);
        return {
            Status: 'Cancelled',
            LinkOff: linkOff,
        };
    }
}
