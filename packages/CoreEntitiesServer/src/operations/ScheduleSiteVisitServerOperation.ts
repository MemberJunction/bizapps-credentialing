import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    ScheduleSiteVisitOperation,
    SiteVisitRules,
    type ScheduleSiteVisitInput,
    type ScheduleSiteVisitOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { SiteVisitMeetings } from '../meetings/SiteVisitMeetings.js';
import { Notifications } from '../notify/Notifications.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { OperationSupport } from './OperationSupport.js';
import { TrimmedOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { SiteVisitSupport } from './SiteVisitSupport.js';

interface RawTeamRow {
    ID: string;
    Kind: string;
    Status: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.ScheduleSiteVisit)
export class ScheduleSiteVisitServerOperation extends ScheduleSiteVisitOperation {
    protected override async Authorize(_input: ScheduleSiteVisitInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ScheduleSiteVisitInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ScheduleSiteVisitOutput> {
        if (input.ApplicationID == null || !IsValidUUID(input.ApplicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (input.ReviewTeamID == null || !IsValidUUID(input.ReviewTeamID)) {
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

            const system = SystemUser.Get('Reading review team for ScheduleSiteVisit');
            const [plan, teamRes] = await Promise.all([
                StagePlanLoader.ForVersion(fresh.Version.ID, provider, user),
                RunView.FromMetadataProvider(provider).RunView<RawTeamRow>(
                    {
                        EntityName: CredentialingEntity.ReviewTeam,
                        ExtraFilter: `ID = '${EscapeSQLString(input.ReviewTeamID)}' AND ApplicationID = '${EscapeSQLString(fresh.Application.ID)}'`,
                        Fields: ['ID', 'Kind', 'Status'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    system,
                ),
            ]);
            if (!teamRes.Success) {
                throw new Error(`Loading review team failed: ${teamRes.ErrorMessage ?? 'unknown error'}`);
            }
            const [team] = teamRes.Results ?? [];
            if (team == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            RequireRule(
                SiteVisitRules.CanSchedule({
                    ApplicationStatus: fresh.Application.Status,
                    SiteVisitEnabled: plan.Enabled.has('Site Visit'),
                    TeamKind: team.Kind,
                    TeamStatus: team.Status,
                    StartsAt: typeof input.StartsAt === 'string' ? input.StartsAt : '',
                    EndsAt: typeof input.EndsAt === 'string' ? input.EndsAt : '',
                    Format: typeof input.Format === 'string' ? input.Format : '',
                }),
            );

            const visit = await OperationSupport.NewRecord<mjBizAppsCredentialingSiteVisitEntity>(
                provider,
                CredentialingEntity.SiteVisit,
                user,
            );
            visit.ApplicationID = fresh.Application.ID;
            visit.SubjectID = fresh.Subject.ID;
            visit.ReviewTeamID = team.ID;
            visit.StartsAt = new Date(input.StartsAt.trim());
            visit.EndsAt = new Date(input.EndsAt.trim());
            visit.Format = input.Format;
            visit.Location = TrimmedOrNull(input.Location);
            visit.Agenda = TrimmedOrNull(input.Agenda);
            visit.Status = 'Planned';
            visit.CompletedAt = null;
            await scope.Save(visit);
            scope.CacheParentSubject(CredentialingEntity.SiteVisit, visit.ID, fresh.Subject.ID);

            const teamUserIDs = await SiteVisitSupport.LoadTeamMemberUserIDs(
                fresh.Application.ID,
                team.ID,
                provider,
            );
            await SiteVisitMeetings.Sync(scope, visit, fresh.Subject.DisplayName, teamUserIDs, user);
            await Notifications.Queue(scope, {
                Kind: 'Site visit scheduled',
                ApplicationID: fresh.Application.ID,
                ActorUserID: user.ID,
                SiteVisitID: visit.ID,
                StartsAt: visit.StartsAt.toISOString(),
                EndsAt: visit.EndsAt.toISOString(),
                Format: visit.Format,
                TeamUserIDs: teamUserIDs,
            });

            return { SiteVisitID: visit.ID };
        });
    }
}
