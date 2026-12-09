import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    ClockRules,
    CredentialingEntity,
    CredentialingOperation,
    RequestInformationOperation,
    type RequestInformationInput,
    type RequestInformationOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingApplicationClockPauseEntity } from '@mj-biz-apps/credentialing-entities';
import { MessageWriter } from '../conversation/MessageWriter.js';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { Notifications } from '../notify/Notifications.js';
import { OperationSupport } from './OperationSupport.js';
import { LoadStaffMutableApplication, PipelineSeams, RecordStageChange } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.RequestInformation)
export class RequestInformationServerOperation extends RequestInformationOperation {
    protected override async Authorize(_input: RequestInformationInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: RequestInformationInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<RequestInformationOutput> {
        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await LoadStaffMutableApplication(input.ApplicationID, provider, user);
            const app = fresh.Application;
            if (app.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const openRes = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
                {
                    EntityName: CredentialingEntity.ApplicationClockPause,
                    ExtraFilter: `ApplicationID = '${EscapeSQLString(app.ID)}' AND ResumedAt IS NULL`,
                    Fields: ['ID'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                user,
            );
            if (!openRes.Success) {
                throw new Error(`Checking open clock pause failed: ${openRes.ErrorMessage ?? 'unknown error'}`);
            }

            const hasOpenPause = (openRes.Results ?? []).length > 0;
            RequireRule(ClockRules.CanPause(app.Status, hasOpenPause, input.Reason ?? null));

            const now = PipelineSeams.Now();
            const trimmedReason = input.Reason.trim();
            const fromStatus = app.Status;

            app.Status = 'Info Requested';
            app.StageEnteredAt = now;
            await scope.Save(app);
            scope.CacheParentSubject(CredentialingEntity.Application, app.ID, fresh.Subject.ID);

            await RecordStageChange(scope, provider, user, app, fromStatus, 'Info Requested', now, trimmedReason);

            const pause = await OperationSupport.NewRecord<mjBizAppsCredentialingApplicationClockPauseEntity>(
                provider,
                CredentialingEntity.ApplicationClockPause,
                user,
            );
            pause.ApplicationID = app.ID;
            pause.SubjectID = fresh.Subject.ID;
            pause.Reason = trimmedReason;
            pause.PausedByUserID = user.ID;
            pause.PausedAt = now;
            pause.ResumedByUserID = null;
            pause.ResumedAt = null;
            await scope.Save(pause);

            const message = await MessageWriter.WriteStaffMessage(scope, app, trimmedReason);

            await Notifications.Queue(scope, {
                Kind: 'Info requested',
                ClockPauseID: pause.ID,
                ApplicationID: app.ID,
                Reason: trimmedReason,
                ActorUserID: user.ID,
            });

            return {
                Status: app.Status,
                StageEnteredAt: now.toISOString(),
                ClockPauseID: pause.ID,
                PausedAt: now.toISOString(),
                MessageID: message.ID,
            };
        });
    }
}
