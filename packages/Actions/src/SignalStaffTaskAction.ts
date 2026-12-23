import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import type { IMetadataProvider } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { StaffTasks } from '@mj-biz-apps/credentialing-core-entities-server';
import { OwnProviderAction } from './OwnProviderAction.js';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Signal Staff Task`
 *
 * Signals the waiting TaskGraph Human step when a `StaffTask` finishes as `Done` or `Rejected`.
 * Only callable by `SystemUser`. Idempotent when the waiting step is already completed in the
 * matching status; any other refusal fails the action so durable retry and error logs surface it,
 * and records the refusal reason on `StaffTask.Note`.
 */
@RegisterClass(BaseAction, 'Credentialing: Signal Staff Task')
export class SignalStaffTaskAction extends OwnProviderAction {
    public static readonly AuthorizesCaller = true;

    protected override async RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const staffTaskID = HookActionSupport.RequiredStringParam(params, 'StaffTaskID', NOT_FOUND_REASON);

            const outcome = await StaffTasks.Signal(staffTaskID, provider, caller);
            if ('Reason' in outcome) {
                return {
                    Success: false,
                    ResultCode: outcome.ResultCode,
                    Message: outcome.Reason,
                    Params: params.Params,
                };
            }

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: 'Staff task signalled.',
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
