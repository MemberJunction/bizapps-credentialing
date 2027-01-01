import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    ClockRules,
    CredentialingEntity,
    CredentialingOperation,
    ResumeReviewOperation,
    type ResumeReviewInput,
    type ResumeReviewOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingApplicationClockPauseEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { OperationSupport } from './OperationSupport.js';
import { LoadStaffMutableApplication, PipelineSeams, RecordStageChange } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.ResumeReview)
export class ResumeReviewServerOperation extends ResumeReviewOperation {
    protected override async Authorize(_input: ResumeReviewInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ResumeReviewInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ResumeReviewOutput> {
        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');

        const output = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await LoadStaffMutableApplication(input.ApplicationID, provider, user);
            const app = fresh.Application;
            if (app.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const openRes = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingApplicationClockPauseEntity>(
                {
                    EntityName: CredentialingEntity.ApplicationClockPause,
                    ExtraFilter: `ApplicationID = '${EscapeSQLString(app.ID)}' AND ResumedAt IS NULL`,
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'entity_object',
                },
                user,
            );
            if (!openRes.Success) {
                throw new Error(`Loading open clock pause failed: ${openRes.ErrorMessage ?? 'unknown error'}`);
            }

            const openPause = (openRes.Results ?? [])[0] ?? null;
            RequireRule(ClockRules.CanResume(app.Status, openPause != null));

            const now = PipelineSeams.Now();
            const fromStatus = app.Status;

            openPause!.ResumedByUserID = user.ID;
            openPause!.ResumedAt = now;
            await scope.Save(openPause!);

            app.Status = 'In Review';
            app.StageEnteredAt = now;
            await scope.Save(app);
            scope.CacheParentSubject(CredentialingEntity.Application, app.ID, fresh.Subject.ID);

            await RecordStageChange(scope, provider, user, app, fromStatus, 'In Review', now, null);

            return {
                Status: app.Status,
                StageEnteredAt: now.toISOString(),
                ClockPauseID: openPause!.ID,
                ResumedAt: now.toISOString(),
            };
        });

        await NotificationActionCompletion.StampCompleted({
            ResourceRecordID: initial.Application.ID,
            NotificationTypeNames: ['Credentialing: Info requested'],
            Provider: provider,
        });

        return output;
    }
}
