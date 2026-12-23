import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import type { IMetadataProvider } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { HookRuns } from '@mj-biz-apps/credentialing-core-entities-server';
import { OwnProviderAction } from './OwnProviderAction.js';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Clean Up After Withdrawal`
 *
 * Supersedes live `Running` `HookRun` rows for a withdrawn or closed application and cancels their
 * durable task graphs. Only callable by `SystemUser`.
 */
@RegisterClass(BaseAction, 'Credentialing: Clean Up After Withdrawal')
export class CleanUpAfterWithdrawalAction extends OwnProviderAction {
    public static readonly AuthorizesCaller = true;

    protected override async RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const applicationID = HookActionSupport.RequiredStringParam(params, 'ApplicationID', NOT_FOUND_REASON);

            const cleaned = await HookRuns.CleanUpAfterWithdrawal(applicationID, provider, caller);

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: `Superseded and cancelled ${cleaned} running hook(s).`,
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
