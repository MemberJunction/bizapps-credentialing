import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import type { IMetadataProvider } from '@memberjunction/core';
import { IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import {
    ConditionOverdueNotifier,
    OperationSupport,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { OwnProviderAction } from './OwnProviderAction.js';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Notify Overdue Condition`
 *
 * Writes a once-per-day `Condition overdue` notification to organization staff for an open
 * `DecisionCondition` on a signed decision whose due date has passed. Callable only by
 * `SystemUser` or `Developer`.
 */
@RegisterClass(BaseAction, 'Credentialing: Notify Overdue Condition')
export class NotifyOverdueConditionAction extends OwnProviderAction {
    public static readonly AuthorizesCaller = true;

    protected override async RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const system = SystemUser.Get('Notifying overdue decision condition');
            const allowed =
                UUIDsEqual(caller.ID, system.ID) || OperationSupport.HoldsRole(caller, 'Developer');
            if (!allowed) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const conditionID = HookActionSupport.RequiredStringParam(params, 'DecisionConditionID', NOT_FOUND_REASON);
            if (!IsValidUUID(conditionID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const result = await ConditionOverdueNotifier.Notify(conditionID, provider);

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: result.Notified
                    ? 'Overdue condition notification queued.'
                    : `No overdue notification queued (${result.Reason ?? 'skipped'}).`,
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
