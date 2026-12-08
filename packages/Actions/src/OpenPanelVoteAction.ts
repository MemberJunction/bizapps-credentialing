import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { RegisterClass } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { PanelVotes } from '@mj-biz-apps/credentialing-core-entities-server';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Open Panel Vote`
 *
 * Opens an external panel vote through the registered `BasePanelVoteProvider` when an application
 * enters `Committee` on a `Panel Vote` program version. Only callable by `SystemUser` or
 * `Credentialing Automation`.
 */
@RegisterClass(BaseAction, 'Credentialing: Open Panel Vote')
export class OpenPanelVoteAction extends BaseAction {
    public static readonly AuthorizesCaller = true;

    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        try {
            const provider = HookActionSupport.ProviderFor(params);
            const caller = HookActionSupport.CallerFor(params);
            const stageChangeID = HookActionSupport.RequiredStringParam(params, 'StageChangeID', NOT_FOUND_REASON);

            const result = await PanelVotes.OpenForStageChange(stageChangeID, provider, caller);

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: `Panel vote stage change outcome: ${result.Outcome}.`,
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
