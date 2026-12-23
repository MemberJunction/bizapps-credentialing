import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    GetDecisionModesOperation,
    PanelVoteRules,
    type GetDecisionModesInput,
    type GetDecisionModesOutput,
} from '@mj-biz-apps/credentialing-core';
import { PanelVotes } from '../panel/PanelVotes.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Returns stage-plan decision modes and whether a `BasePanelVoteProvider` is registered.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDecisionModes)
export class GetDecisionModesServerOperation extends GetDecisionModesOperation {
    protected override async Authorize(_input: GetDecisionModesInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        _input: GetDecisionModesInput,
        _provider: IMetadataProvider,
        _user: UserInfo,
    ): Promise<GetDecisionModesOutput> {
        const hasProvider = PanelVotes.IsProviderRegistered();
        return {
            Modes: [
                { Mode: 'Passive Window', Enabled: true, DisabledReason: null },
                {
                    Mode: 'Panel Vote',
                    Enabled: hasProvider,
                    DisabledReason: hasProvider ? null : PanelVoteRules.NoProviderActivationReason,
                },
            ],
        };
    }
}
