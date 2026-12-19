import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import {
    CollaborationSync,
    DurableSteps,
    OperationSupport,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Reconcile Team Spaces`
 *
 * Reconciles Collaboration team spaces (`credential-application`, `review-panel`) and their
 * Credentialing-managed seats for a single application. Callable only by `SystemUser` or `Developer`.
 */
@RegisterClass(BaseAction, 'Credentialing: Reconcile Team Spaces')
export class ReconcileTeamSpacesAction extends BaseAction {
    public static readonly AuthorizesCaller = true;

    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const system = SystemUser.Get('Reconciling application team spaces');
            const allowed =
                UUIDsEqual(caller.ID, system.ID) || OperationSupport.HoldsRole(caller, 'Developer');
            if (!allowed) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const applicationID = HookActionSupport.RequiredStringParam(params, 'ApplicationID', NOT_FOUND_REASON);
            if (!IsValidUUID(applicationID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            // A newer identical reconcile is queued, or started after this one: it reads every change this one
            // would, so running both only repeats the work under the same locks (see DurableSteps.IsSuperseded).
            if (await DurableSteps.IsSuperseded('Credentialing: Reconcile Team Spaces', { ApplicationID: applicationID }, HookActionSupport.ProviderFor(params), system, HookActionSupport.OptionalStringParam(params, 'EnqueuedAt'))) {
                return {
                    Success: true,
                    ResultCode: 'SUCCESS',
                    Message: 'A newer reconciliation of this application is queued or running; this one was skipped.',
                    Params: params.Params,
                };
            }

            await CollaborationSync.ReconcileApplication(applicationID);

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: 'Reconciled application team spaces.',
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
