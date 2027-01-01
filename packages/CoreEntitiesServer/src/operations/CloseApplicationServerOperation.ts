import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    ApplicationLifecycleRules,
    CREDENTIALING_STAFF_ROLE,
    CloseApplicationOperation,
    CredentialingEntity,
    CredentialingOperation,
    type CloseApplicationInput,
    type CloseApplicationOutput,
} from '@mj-biz-apps/credentialing-core';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { RenewalCycles } from '../renewal/RenewalCycles.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { HookTriggers } from '../hooks/HookTriggers.js';
import {
    APPLICATION_ACTION_NOTIFICATION_TYPES,
    NotificationActionCompletion,
} from '../notify/NotificationActionCompletion.js';
import { VisitInterviews } from '../visits/VisitInterviews.js';
import { OperationSupport } from './OperationSupport.js';
import {
    LoadStaffMutableApplication,
    PipelineSeams,
    RecordStageChange,
    TrimmedOrNull,
} from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.CloseApplication)
export class CloseApplicationServerOperation extends CloseApplicationOperation {
    protected override async Authorize(_input: CloseApplicationInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: CloseApplicationInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<CloseApplicationOutput> {
        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');

        const { output, applicationID } = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);
            await RenewalCycles.LockCredentialOf(initial.Application.CycleID, provider);

            const fresh = await LoadStaffMutableApplication(input.ApplicationID, provider, user);
            const app = fresh.Application;
            if (app.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const fromStatus = app.Status;
            const plan = await StagePlanLoader.ForApplication(app, provider, user);
            RequireRule(
                ApplicationLifecycleRules.CanTransition(
                    fromStatus,
                    'Closed',
                    'Staff',
                    plan,
                    app.Kind ?? 'Initial',
                    Boolean(plan.FollowUpRequiresCommittee),
                ),
            );

            const now = PipelineSeams.Now();
            app.Status = 'Closed';
            app.ClosedAt = now;
            app.ClosedByUserID = user.ID;
            app.StageEnteredAt = now;
            await scope.Save(app);
            scope.CacheParentSubject(CredentialingEntity.Application, app.ID, fresh.Subject.ID);

            await VisitInterviews.CancelOpen(scope, { ApplicationID: app.ID });

            await RecordStageChange(scope, provider, user, app, fromStatus, 'Closed', now, TrimmedOrNull(input.Note));
            await HookTriggers.EnqueueWithdrawalCleanup(scope, app.ID);
            // A closed renewal ends its cycle (FR-13.4).
            await RenewalCycles.Close(scope, app.CycleID, now);

            return {
                applicationID: app.ID,
                output: {
                    Status: app.Status,
                    ClosedAt: now.toISOString(),
                    StageEnteredAt: now.toISOString(),
                },
            };
        });

        await VisitInterviews.TurnOffLinks(applicationID, provider);
        await NotificationActionCompletion.StampCompleted({
            ResourceRecordID: applicationID,
            NotificationTypeNames: APPLICATION_ACTION_NOTIFICATION_TYPES,
            Provider: provider,
        });
        return output;
    }
}
