import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import type { IMetadataProvider } from '@memberjunction/core';
import { CredentialingServices } from '@mj-biz-apps/credentialing-core-entities-server';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * An action that reads and writes on its caller's provider, or on a provider of its own when the caller
 * gives none (`CredentialingServices.InBackground`).
 *
 * MemberJunction's task-graph dispatcher runs several actions at once and gives them no provider. On the
 * process's shared provider their transactions would join each other: one action's rollback would undo
 * another's finished writes, and their application locks would not exclude each other.
 */
export abstract class OwnProviderAction extends BaseAction {
    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        if (params.Provider != null) {
            return this.RunOn(params, params.Provider);
        }
        try {
            return await CredentialingServices.InBackground((provider) => this.RunOn(params, provider));
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }

    /** The action's work, with every read and write on `provider`. */
    protected abstract RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple>;
}
