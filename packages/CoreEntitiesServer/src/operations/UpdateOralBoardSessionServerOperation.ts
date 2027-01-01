import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    OralBoardSessionRules,
    UpdateOralBoardSessionOperation,
    type UpdateOralBoardSessionInput,
    type UpdateOralBoardSessionOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingOralBoardSessionEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { OralBoardSessionMeetings } from '../meetings/OralBoardSessionMeetings.js';
import { OperationSupport } from './OperationSupport.js';
import { OralBoardSessionSupport } from './OralBoardSessionSupport.js';
import { ParseDateOrNull, TrimmedOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { SiteVisitSupport } from './SiteVisitSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.UpdateOralBoardSession)
export class UpdateOralBoardSessionServerOperation extends UpdateOralBoardSessionOperation {
    protected override async Authorize(_input: UpdateOralBoardSessionInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: UpdateOralBoardSessionInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<UpdateOralBoardSessionOutput> {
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

            RequireRule(
                OralBoardSessionRules.CanUpdate(
                    { Status: session.Status },
                    {
                        StartsAt: typeof input.StartsAt === 'string' ? input.StartsAt : '',
                        EndsAt: typeof input.EndsAt === 'string' ? input.EndsAt : '',
                        Format: typeof input.Format === 'string' ? input.Format : '',
                    },
                ),
            );

            const nextStartsAt = new Date(input.StartsAt.trim());
            const nextEndsAt = new Date(input.EndsAt.trim());
            const nextLocation = TrimmedOrNull(input.Location);
            const nextAgenda = TrimmedOrNull(input.Agenda);

            const changed =
                (ParseDateOrNull(session.StartsAt)?.getTime() ?? null) !== nextStartsAt.getTime() ||
                (ParseDateOrNull(session.EndsAt)?.getTime() ?? null) !== nextEndsAt.getTime() ||
                session.Format !== input.Format ||
                TrimmedOrNull(session.Location) !== nextLocation ||
                TrimmedOrNull(session.Agenda) !== nextAgenda;

            session.StartsAt = nextStartsAt;
            session.EndsAt = nextEndsAt;
            session.Format = input.Format;
            session.Location = nextLocation;
            session.Agenda = nextAgenda;

            if (changed) {
                await scope.Save(session);
                scope.CacheParentSubject(CredentialingEntity.OralBoardSession, session.ID, fresh.Subject.ID);

                const teamUserIDs = await SiteVisitSupport.LoadTeamMemberUserIDs(
                    fresh.Application.ID,
                    session.ReviewTeamID,
                    provider,
                );
                await OralBoardSessionMeetings.Sync(scope, session, fresh.Subject.DisplayName, teamUserIDs, user);
            }

            return {
                OralBoardSessionID: session.ID,
                Status: session.Status,
                StartsAt: nextStartsAt.toISOString(),
                EndsAt: nextEndsAt.toISOString(),
                Format: session.Format,
                Location: nextLocation,
                Agenda: nextAgenda,
            };
        });
    }
}
