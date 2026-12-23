import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    ApplicationLifecycleRules,
    CREDENTIALING_APPLICANT_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    WithdrawApplicationOperation,
    type WithdrawApplicationInput,
    type WithdrawApplicationOutput,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationStageChangeEntity,
    mjBizAppsCredentialingDecisionConditionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SubjectAccess } from '../guards/SubjectAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { RenewalCycles } from '../renewal/RenewalCycles.js';
import { DurableSteps, HookTriggers } from '../hooks/HookTriggers.js';
import { VisitInterviews } from '../visits/VisitInterviews.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.WithdrawApplication)
export class WithdrawApplicationServerOperation extends WithdrawApplicationOperation {
    protected override async Authorize(_input: WithdrawApplicationInput, user: UserInfo): Promise<boolean> {
        return (
            OperationSupport.HoldsRole(user, CREDENTIALING_APPLICANT_ROLE) ||
            OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE)
        );
    }

    protected override async InternalExecute(
        input: WithdrawApplicationInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<WithdrawApplicationOutput> {
        const initial = await SubjectAccess.Application(input.ApplicationID, provider, user);
        const actor = await SubjectAccess.ActorFor(user, initial.Subject, provider);
        if (actor == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const output = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);
            await RenewalCycles.LockCredentialOf(initial.Application.CycleID, provider);

            const fresh = await SubjectAccess.Application(input.ApplicationID, provider, user);
            RequireRule(ApplicationLifecycleRules.CanWithdraw(fresh.Application.Status, actor, input.Reason));

            const withdrawnAt = new Date();
            const previousStatus = fresh.Application.Status;
            const trimmedReason = input.Reason.trim();
            fresh.Application.Status = 'Withdrawn';
            fresh.Application.StageEnteredAt = withdrawnAt;
            fresh.Application.WithdrawnAt = withdrawnAt;
            fresh.Application.WithdrawnByUserID = user.ID;
            fresh.Application.WithdrawalReason = trimmedReason;
            await scope.Save(fresh.Application);
            scope.CacheParentSubject(CredentialingEntity.Application, fresh.Application.ID, fresh.Subject.ID);

            await VisitInterviews.CancelOpen(scope, { ApplicationID: fresh.Application.ID });

            const changeOwner =
                actor === 'Staff' ? user : SystemUser.Get('Recording applicant withdrawal stage change');
            const stageChange = await OperationSupport.NewRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
                provider,
                CredentialingEntity.ApplicationStageChange,
                changeOwner,
            );
            stageChange.ApplicationID = fresh.Application.ID;
            stageChange.SubjectID = fresh.Subject.ID;
            stageChange.FromStatus = previousStatus;
            stageChange.ToStatus = 'Withdrawn';
            stageChange.ChangedByUserID = user.ID;
            stageChange.ChangedAt = withdrawnAt;
            stageChange.Note = trimmedReason;
            await scope.Save(stageChange);
            await HookTriggers.Enqueue(scope, {
                TriggerEntity: 'Application Stage Changes',
                RecordID: stageChange.ID,
                Point: 'On Enter',
            });
            await HookTriggers.EnqueueWithdrawalCleanup(scope, fresh.Application.ID);
            await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', {
                ApplicationID: fresh.Application.ID,
            });
            // A withdrawn renewal ends its cycle (FR-13.4).
            await RenewalCycles.Close(scope, fresh.Application.CycleID, withdrawnAt);

            if (fresh.Application.Kind === 'Monitoring Report') {
                const condSystem = SystemUser.Get('Reopening monitoring report conditions on withdrawal');
                const condRes = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingDecisionConditionEntity>(
                    {
                        EntityName: CredentialingEntity.DecisionCondition,
                        ExtraFilter: `MonitoringApplicationID = '${EscapeSQLString(fresh.Application.ID)}'`,
                        ResultType: 'entity_object',
                    },
                    condSystem,
                );
                if (!condRes.Success) {
                    throw new Error(condRes.ErrorMessage || 'Could not reopen monitoring report conditions.');
                }
                for (const condition of condRes.Results ?? []) {
                    scope.CacheParentSubject(CredentialingEntity.Decision, condition.DecisionID, fresh.Subject.ID);
                    condition.MonitoringApplicationID = null;
                    if (condition.Status === 'Open' || condition.Status === 'Submitted') {
                        condition.Status = 'Open';
                    }
                    await scope.Save(condition);
                }
            }

            return {
                ApplicationID: fresh.Application.ID,
                Status: fresh.Application.Status,
                WithdrawnAt: withdrawnAt.toISOString(),
                WithdrawalReason: trimmedReason,
            };
        });

        await VisitInterviews.TurnOffLinks(output.ApplicationID, provider);
        return output;
    }
}
