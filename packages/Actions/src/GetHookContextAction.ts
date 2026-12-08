import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { RegisterClass } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { HookRunAccess } from '@mj-biz-apps/credentialing-core-entities-server';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Get Hook Context`
 *
 * Returns the application or credential context for a live `Running` `HookRun` as JSON on the
 * `Context` output parameter, authorized through `HookRunAccess.RequireRunning`. Never returns
 * reviewer, committee, or staff identities.
 */
@RegisterClass(BaseAction, 'Credentialing: Get Hook Context')
export class GetHookContextAction extends BaseAction {
    public static readonly AuthorizesCaller = true;

    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        try {
            const provider = HookActionSupport.ProviderFor(params);
            const caller = HookActionSupport.CallerFor(params);
            const hookRunID = HookActionSupport.RequiredStringParam(params, 'HookRunID', NOT_FOUND_REASON);
            const applicationID = HookActionSupport.OptionalStringParam(params, 'ApplicationID');

            const run = await HookRunAccess.RequireRunning(hookRunID, applicationID, provider, caller);
            const context = await HookActionSupport.LoadHookContext(run, provider);
            HookActionSupport.SetOutputParam(params, 'Context', JSON.stringify(context));

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: 'Hook context loaded.',
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
