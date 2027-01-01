import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import type { IMetadataProvider } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { HookRuns, OperationSupport } from '@mj-biz-apps/credentialing-core-entities-server';
import { OwnProviderAction } from './OwnProviderAction.js';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Finish Hook Run`
 *
 * The sole workflow-edge writer of a `HookRun`'s final status (`Complete` or `Failed`), and of the
 * Gate fallback check when the target completed without recording a check or failed.
 */
@RegisterClass(BaseAction, 'Credentialing: Finish Hook Run')
export class FinishHookRunAction extends OwnProviderAction {
    public static readonly AuthorizesCaller = true;

    protected override async RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const hookRunID = HookActionSupport.RequiredStringParam(params, 'HookRunID', NOT_FOUND_REASON);
            const rawOutcome = HookActionSupport.RequiredStringParam(params, 'Outcome', 'Outcome must be Complete or Failed.');
            if (rawOutcome !== 'Complete' && rawOutcome !== 'Failed') {
                OperationSupport.Refuse('Outcome must be Complete or Failed.');
            }
            const error = HookActionSupport.OptionalStringParam(params, 'Error');

            const result = await HookRuns.Finish(
                { HookRunID: hookRunID, Outcome: rawOutcome, Error: error },
                provider,
                caller,
            );

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: result.AlreadyTerminal ? 'Hook run already finished.' : `Hook run finished (${rawOutcome}).`,
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
