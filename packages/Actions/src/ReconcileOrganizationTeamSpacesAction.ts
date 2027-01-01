import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import type { IMetadataProvider } from '@memberjunction/core';
import { IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import {
    CollaborationSync,
    DurableSteps,
    OperationSupport,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { OwnProviderAction } from './OwnProviderAction.js';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Reconcile Organization Team Spaces`
 *
 * Reconciles Collaboration team spaces for each live application past `Draft` belonging to an
 * accrediting organization. Callable only by `SystemUser` or `Developer`.
 */
const RECONCILE_ORGANIZATION_ACTION = 'Credentialing: Reconcile Organization Team Spaces';

@RegisterClass(BaseAction, RECONCILE_ORGANIZATION_ACTION)
export class ReconcileOrganizationTeamSpacesAction extends OwnProviderAction {
    public static readonly AuthorizesCaller = true;

    protected override async RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const system = SystemUser.Get('Reconciling organization team spaces');
            const allowed =
                UUIDsEqual(caller.ID, system.ID) || OperationSupport.HoldsRole(caller, 'Developer');
            if (!allowed) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const organizationID = HookActionSupport.RequiredStringParam(
                params,
                'AccreditingOrganizationID',
                NOT_FOUND_REASON,
            );
            if (!IsValidUUID(organizationID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            // A newer identical reconcile is queued, or started after this one: it reads every change this one
            // would, so running both only repeats the work under the same locks (see DurableSteps.IsSuperseded).
            // The walk asks again as it goes, so an older walk stops once a newer one has started.
            const enqueuedAt = HookActionSupport.OptionalStringParam(params, 'EnqueuedAt');
            const superseded = (): Promise<boolean> =>
                DurableSteps.IsSuperseded(RECONCILE_ORGANIZATION_ACTION, { AccreditingOrganizationID: organizationID }, provider, system, enqueuedAt);

            const result = await CollaborationSync.ReconcileOrganization(organizationID, superseded);
            // One application's failure does not stop the walk, but the step must fail so it is retried: a retry
            // repeats the applications already reconciled (each reconcile is idempotent) and the failed ones.
            if (result.FailedApplicationIDs.length > 0) {
                return {
                    Success: false,
                    ResultCode: 'ERROR',
                    Message: `Reconciling ${result.FailedApplicationIDs.length} of ${result.Total} application(s) failed: ${result.FailedApplicationIDs.join(', ')}.`,
                    Params: params.Params,
                };
            }
            if (result.Superseded) {
                return {
                    Success: true,
                    ResultCode: 'SUCCESS',
                    Message:
                        result.Reconciled === 0
                            ? 'A newer reconciliation of this organization is queued or running; this one was skipped.'
                            : `A newer reconciliation of this organization started; this one stopped after ${result.Reconciled} of ${result.Total} live application(s).`,
                    Params: params.Params,
                };
            }

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: `Reconciled team spaces for ${result.Reconciled} live application(s).`,
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
