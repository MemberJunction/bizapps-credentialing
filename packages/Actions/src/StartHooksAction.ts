import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import type { IMetadataProvider } from '@memberjunction/core';
import { IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { CREDENTIALING_AUTOMATION_ROLE, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import {
    HookRuns,
    OperationSupport,
    SystemUser,
    type HookTriggerEntity,
    type HookTriggerPoint,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { OwnProviderAction } from './OwnProviderAction.js';
import { HookActionSupport } from './HookActionSupport.js';

const VALID_ENTITIES = new Set<HookTriggerEntity>(['Application Stage Changes', 'Decisions', 'Credentials', 'Cycles']);
const VALID_POINTS = new Set<HookTriggerPoint>(['On Enter', 'On Signed', 'On Issued', 'On Cycle Opened']);

/**
 * Action: `Credentialing: Start Hooks`
 *
 * Starts matching hooks for a lifecycle trigger record idempotently and submits durable workflows as
 * the `Credentialing Automation` principal. Only callable by `SystemUser` or `Credentialing Automation`.
 */
@RegisterClass(BaseAction, 'Credentialing: Start Hooks')
export class StartHooksAction extends OwnProviderAction {
    public static readonly AuthorizesCaller = true;

    protected override async RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const system = SystemUser.Get('Starting stage automations');
            const allowed =
                UUIDsEqual(caller.ID, system.ID) || OperationSupport.HoldsRole(caller, CREDENTIALING_AUTOMATION_ROLE);
            if (!allowed) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const triggerEntity = HookActionSupport.RequiredStringParam(params, 'TriggerEntity', 'TriggerEntity is required.');
            const recordID = HookActionSupport.RequiredStringParam(params, 'RecordID', NOT_FOUND_REASON);
            const point = HookActionSupport.RequiredStringParam(params, 'Point', 'Point is required.');

            if (
                !VALID_ENTITIES.has(triggerEntity as HookTriggerEntity) ||
                !VALID_POINTS.has(point as HookTriggerPoint) ||
                !IsValidUUID(recordID)
            ) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const result = await HookRuns.RunForTrigger(
                provider,
                {
                    TriggerEntity: triggerEntity as HookTriggerEntity,
                    RecordID: recordID,
                    Point: point as HookTriggerPoint,
                },
                system,
            );

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: `Processed hooks (${result.HookRunsStarted} started).`,
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
