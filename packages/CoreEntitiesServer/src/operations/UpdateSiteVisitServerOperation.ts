import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    SiteVisitRules,
    UpdateSiteVisitOperation,
    type UpdateSiteVisitInput,
    type UpdateSiteVisitOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SiteVisitMeetings } from '../meetings/SiteVisitMeetings.js';
import { Notifications } from '../notify/Notifications.js';
import { OperationSupport } from './OperationSupport.js';
import { ParseDateOrNull, TrimmedOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { SiteVisitSupport } from './SiteVisitSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.UpdateSiteVisit)
export class UpdateSiteVisitServerOperation extends UpdateSiteVisitOperation {
    protected override async Authorize(_input: UpdateSiteVisitInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: UpdateSiteVisitInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<UpdateSiteVisitOutput> {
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

            RequireRule(
                SiteVisitRules.CanUpdate(
                    { Status: visit.Status },
                    {
                        StartsAt: typeof input.StartsAt === 'string' ? input.StartsAt : '',
                        EndsAt: typeof input.EndsAt === 'string' ? input.EndsAt : '',
                        Format: typeof input.Format === 'string' ? input.Format : '',
                        Status: input.Status,
                    },
                ),
            );

            const prevStartsAt = ParseDateOrNull(visit.StartsAt)?.getTime() ?? null;
            const prevEndsAt = ParseDateOrNull(visit.EndsAt)?.getTime() ?? null;
            const prevFormat = visit.Format;
            const prevLocation = TrimmedOrNull(visit.Location);
            const prevAgenda = TrimmedOrNull(visit.Agenda);
            const prevStatus = visit.Status;

            const nextStartsAt = new Date(input.StartsAt.trim());
            const nextEndsAt = new Date(input.EndsAt.trim());
            const nextLocation = TrimmedOrNull(input.Location);
            const nextAgenda = TrimmedOrNull(input.Agenda);
            const nextStatus = input.Status ?? (visit.Status === 'Confirmed' ? 'Confirmed' : 'Planned');

            const changed =
                prevStartsAt !== nextStartsAt.getTime() ||
                prevEndsAt !== nextEndsAt.getTime() ||
                prevFormat !== input.Format ||
                prevLocation !== nextLocation ||
                prevAgenda !== nextAgenda ||
                prevStatus !== nextStatus;

            visit.StartsAt = nextStartsAt;
            visit.EndsAt = nextEndsAt;
            visit.Format = input.Format;
            visit.Location = nextLocation;
            visit.Agenda = nextAgenda;
            visit.Status = nextStatus;

            if (changed) {
                await scope.Save(visit);
                scope.CacheParentSubject(CredentialingEntity.SiteVisit, visit.ID, fresh.Subject.ID);

                const teamUserIDs = await SiteVisitSupport.LoadTeamMemberUserIDs(
                    fresh.Application.ID,
                    visit.ReviewTeamID,
                    provider,
                );
                await SiteVisitMeetings.Sync(scope, visit, fresh.Subject.DisplayName, teamUserIDs, user);
                const changeKey = SiteVisitSupport.ComputeChangeKey({
                    StartsAt: nextStartsAt,
                    EndsAt: nextEndsAt,
                    Format: visit.Format,
                    Location: nextLocation,
                    Agenda: nextAgenda,
                    Status: nextStatus,
                });
                await Notifications.Queue(scope, {
                    Kind: 'Site visit changed',
                    ApplicationID: fresh.Application.ID,
                    ActorUserID: user.ID,
                    SiteVisitID: visit.ID,
                    StartsAt: nextStartsAt.toISOString(),
                    EndsAt: nextEndsAt.toISOString(),
                    Format: visit.Format,
                    Status: nextStatus,
                    ChangeKey: changeKey,
                    TeamUserIDs: teamUserIDs,
                });
            }

            return {
                SiteVisitID: visit.ID,
                Status: visit.Status,
                StartsAt: nextStartsAt.toISOString(),
                EndsAt: nextEndsAt.toISOString(),
                Format: visit.Format,
                Location: nextLocation,
                Agenda: nextAgenda,
            };
        });
    }
}
