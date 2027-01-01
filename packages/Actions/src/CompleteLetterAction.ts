import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { CredentialingServices, OperationSupport, SignAndIssue, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Complete Letter`
 *
 * The durable step a signing enqueues in its own transaction: stores the signed decision's letter unless it
 * already has one (the signing's own post-commit attempt usually got there first). A failure fails the step
 * and the dispatcher retries it with backoff. Callable only by `SystemUser` or `Developer`.
 */
@RegisterClass(BaseAction, 'Credentialing: Complete Letter')
export class CompleteLetterAction extends BaseAction {
    public static readonly AuthorizesCaller = true;

    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const system = SystemUser.Get('Completing a signed decision letter');
            if (!UUIDsEqual(caller.ID, system.ID) && !OperationSupport.HoldsRole(caller, 'Developer')) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const decisionID = HookActionSupport.RequiredStringParam(params, 'DecisionID', NOT_FOUND_REASON);
            if (!IsValidUUID(decisionID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (!CredentialingServices.IsRegistered('Store') || !CredentialingServices.IsRegistered('Documents')) {
                return {
                    Success: false,
                    ResultCode: 'FAILED',
                    Message: 'This server has no letter store or renderer registered; the step will be retried.',
                    Params: params.Params,
                };
            }
            const outcome = await SignAndIssue.CompleteLetter(decisionID);
            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: outcome === 'Recorded' ? 'Letter stored.' : 'The decision already has its letter.',
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
