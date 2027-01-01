import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingApplicationStageChangeEntity } from '@mj-biz-apps/credentialing-entities';
import { DurableSteps, HookTriggers } from '../hooks/HookTriggers.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import type { SendToExecutiveContext } from '../services/CredentialingServices.js';

/**
 * Shared state transition moving a drafted decision to `With Executive` (clearing `ReturnedAt`)
 * and advancing a `Committee` application to `Executive Sign-Off` with a stage-change row. When
 * the application is already at `Executive Sign-Off` (re-sending a returned decision), the
 * application stays where it is with no extra stage-change row.
 */
export class DecisionMoves {
    public static async SendToExecutive(context: SendToExecutiveContext): Promise<void> {
        const { Scope, Provider, SystemUser, ActingUser, Application, Decision, Actor, Now } = context;
        const fromStatus = Application.Status;

        if (fromStatus !== 'Committee' && fromStatus !== 'Executive Sign-Off') {
            OperationSupport.Refuse('A decision can be sent to the executive only from Committee or Executive Sign-Off.');
        }

        if (fromStatus === 'Committee') {
            Application.Status = 'Executive Sign-Off';
            Application.StageEnteredAt = Now;
            await Scope.Save(Application);
            Scope.CacheParentSubject(CredentialingEntity.Application, Application.ID, Application.SubjectID);

            const changeOwner = Actor === 'System' ? SystemUser : (ActingUser ?? SystemUser);
            const change = await OperationSupport.NewRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
                Provider,
                CredentialingEntity.ApplicationStageChange,
                changeOwner,
            );
            change.ApplicationID = Application.ID;
            change.SubjectID = Application.SubjectID;
            change.FromStatus = fromStatus;
            change.ToStatus = 'Executive Sign-Off';
            change.ChangedByUserID = Actor === 'System' ? null : Actor.UserID;
            change.ChangedAt = Now;
            change.Note = null;
            await Scope.Save(change);
            await HookTriggers.Enqueue(Scope, {
                TriggerEntity: 'Application Stage Changes',
                RecordID: change.ID,
                Point: 'On Enter',
            });
            await DurableSteps.Enqueue(Scope, 'Credentialing: Reconcile Team Spaces', {
                ApplicationID: Application.ID,
            });
        }

        Decision.Status = 'With Executive';
        Decision.ReturnedAt = null;
        await Scope.Save(Decision);
    }
}
