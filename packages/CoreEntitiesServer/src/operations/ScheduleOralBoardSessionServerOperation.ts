import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    OralBoardSessionRules,
    ScheduleOralBoardSessionOperation,
    type ScheduleOralBoardSessionInput,
    type ScheduleOralBoardSessionOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingOralBoardSessionEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OralBoardSessionMeetings } from '../meetings/OralBoardSessionMeetings.js';
import { OperationSupport } from './OperationSupport.js';
import { TrimmedOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { SiteVisitSupport } from './SiteVisitSupport.js';

interface RawTeamRow {
    ID: string;
    Kind: string;
    Status: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.ScheduleOralBoardSession)
export class ScheduleOralBoardSessionServerOperation extends ScheduleOralBoardSessionOperation {
    protected override async Authorize(_input: ScheduleOralBoardSessionInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ScheduleOralBoardSessionInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ScheduleOralBoardSessionOutput> {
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

            const teamRes = await RunView.FromMetadataProvider(provider).RunView<RawTeamRow>(
                {
                    EntityName: CredentialingEntity.ReviewTeam,
                    ExtraFilter: `ID = '${EscapeSQLString(input.ReviewTeamID)}' AND ApplicationID = '${EscapeSQLString(fresh.Application.ID)}'`,
                    Fields: ['ID', 'Kind', 'Status'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                SystemUser.Get('Reading review team for ScheduleOralBoardSession'),
            );
            if (!teamRes.Success) {
                throw new Error(`Loading review team failed: ${teamRes.ErrorMessage ?? 'unknown error'}`);
            }
            const [team] = teamRes.Results ?? [];
            if (team == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            RequireRule(
                OralBoardSessionRules.CanSchedule({
                    ApplicationStatus: fresh.Application.Status,
                    TeamKind: team.Kind,
                    TeamStatus: team.Status,
                    StartsAt: typeof input.StartsAt === 'string' ? input.StartsAt : '',
                    EndsAt: typeof input.EndsAt === 'string' ? input.EndsAt : '',
                    Format: typeof input.Format === 'string' ? input.Format : '',
                }),
            );

            const session = await OperationSupport.NewRecord<mjBizAppsCredentialingOralBoardSessionEntity>(
                provider,
                CredentialingEntity.OralBoardSession,
                user,
            );
            session.ApplicationID = fresh.Application.ID;
            session.SubjectID = fresh.Subject.ID;
            session.ReviewTeamID = team.ID;
            session.StartsAt = new Date(input.StartsAt.trim());
            session.EndsAt = new Date(input.EndsAt.trim());
            session.Format = input.Format;
            session.Location = TrimmedOrNull(input.Location);
            session.Agenda = TrimmedOrNull(input.Agenda);
            session.Status = 'Scheduled';
            session.CompletedAt = null;
            await scope.Save(session);
            scope.CacheParentSubject(CredentialingEntity.OralBoardSession, session.ID, fresh.Subject.ID);

            const teamUserIDs = await SiteVisitSupport.LoadTeamMemberUserIDs(fresh.Application.ID, team.ID, provider);
            await OralBoardSessionMeetings.Sync(scope, session, fresh.Subject.DisplayName, teamUserIDs, user);

            return { OralBoardSessionID: session.ID };
        });
    }
}
