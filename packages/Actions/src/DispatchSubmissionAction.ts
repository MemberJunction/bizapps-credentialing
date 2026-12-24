import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { ApplicationEvents, OperationSupport, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Dispatch Submission`
 *
 * The durable step a submission enqueues in its own transaction (`ApplicationEvents.EnqueueDispatch`): runs
 * the application's `OnSubmitted` subscribers once. `DispatchID` is the same on every retry of the step, so
 * a retry resumes the claim an earlier attempt left instead of waiting out the stale window. A failed
 * dispatch fails the step, and the dispatcher retries it with backoff; after the last attempt the
 * application carries the gave-up note, as before. Callable only by `SystemUser` or `Developer`.
 */
@RegisterClass(BaseAction, 'Credentialing: Dispatch Submission')
export class DispatchSubmissionAction extends BaseAction {
    public static readonly AuthorizesCaller = true;

    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const system = SystemUser.Get('Dispatching an application submission');
            if (!UUIDsEqual(caller.ID, system.ID) && !OperationSupport.HoldsRole(caller, 'Developer')) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const applicationID = HookActionSupport.RequiredStringParam(params, 'ApplicationID', NOT_FOUND_REASON);
            const dispatchID = HookActionSupport.RequiredStringParam(params, 'DispatchID', NOT_FOUND_REASON);
            if (!IsValidUUID(applicationID) || !IsValidUUID(dispatchID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const result = await ApplicationEvents.Dispatch(applicationID, dispatchID);
            if (result === 'Failed') {
                return {
                    Success: false,
                    ResultCode: 'FAILED',
                    Message: 'A submission subscriber failed; the dispatch will be retried.',
                    Params: params.Params,
                };
            }
            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: dispatchMessage(result),
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}

function dispatchMessage(result: 'Dispatched' | 'Busy' | 'GaveUp'): string {
    if (result === 'Dispatched') return 'Submission dispatched.';
    if (result === 'GaveUp') return 'Submission dispatch gave up after its last attempt; the application carries the note.';
    return 'Nothing to dispatch: already dispatched, or another dispatch holds it.';
}
