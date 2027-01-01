import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CancelOralBoardSessionOperation,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    OralBoardSessionRules,
    type CancelOralBoardSessionInput,
    type CancelOralBoardSessionOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingOralBoardSessionEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { OralBoardSessionMeetings } from '../meetings/OralBoardSessionMeetings.js';
import { OperationSupport } from './OperationSupport.js';
import { OralBoardSessionSupport } from './OralBoardSessionSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.CancelOralBoardSession)
export class CancelOralBoardSessionServerOperation extends CancelOralBoardSessionOperation {
    protected override async Authorize(_input: CancelOralBoardSessionInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: CancelOralBoardSessionInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<CancelOralBoardSessionOutput> {
        const lookup = await OralBoardSessionSupport.LookupOralBoardSession(input.OralBoardSessionID, provider, user);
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

            const session = await provider.GetEntityObject<mjBizAppsCredentialingOralBoardSessionEntity>(
                CredentialingEntity.OralBoardSession,
                user,
            );
            if (!(await session.InnerLoad(CompositeKey.FromID(input.OralBoardSessionID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            RequireRule(OralBoardSessionRules.CanCancel({ Status: session.Status }));

            session.Status = 'Cancelled';
            await scope.Save(session);
            scope.CacheParentSubject(CredentialingEntity.OralBoardSession, session.ID, fresh.Subject.ID);
            await OralBoardSessionMeetings.Cancel(scope, session.ID, session.ReviewTeamID, user, session.MeetingID);

            return {
                OralBoardSessionID: session.ID,
                Status: session.Status,
            };
        });
    }
}
