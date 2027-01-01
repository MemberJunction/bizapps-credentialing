import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    ConditionRules,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    WaiveConditionOperation,
    type WaiveConditionInput,
    type WaiveConditionOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingDecisionConditionEntity } from '@mj-biz-apps/credentialing-entities';
import {
    ConditionRunViewParams,
    HydrateConditionViews,
    type RawConditionRow,
} from '../decisions/ConditionSupport.js';
import { LoadStaffDecisionAccess } from '../decisions/DecisionSupport.js';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

/**
 * Waives an open or submitted condition on a signed decision with a mandatory reason (staff only).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.WaiveCondition)
export class WaiveConditionServerOperation extends WaiveConditionOperation {
    protected override async Authorize(_input: WaiveConditionInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: WaiveConditionInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<WaiveConditionOutput> {
        if (input.ConditionID == null || !IsValidUUID(input.ConditionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const initialCondition = await provider.GetEntityObject<mjBizAppsCredentialingDecisionConditionEntity>(
            CredentialingEntity.DecisionCondition,
            user,
        );
        if (!(await initialCondition.InnerLoad(CompositeKey.FromID(input.ConditionID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const initialDecision = await LoadStaffDecisionAccess(initialCondition.DecisionID, provider, user);

        const output = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initialDecision.Access.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initialDecision.Access.Application.ID, provider, user);

            const freshDecision = await LoadStaffDecisionAccess(initialDecision.Decision.ID, provider, user);
            if (freshDecision.Access.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }
            if (freshDecision.Decision.Status !== 'Signed') {
                OperationSupport.Refuse('Only conditions of a signed decision can be waived.');
            }

            const condition = await provider.GetEntityObject<mjBizAppsCredentialingDecisionConditionEntity>(
                CredentialingEntity.DecisionCondition,
                user,
            );
            if (!(await condition.InnerLoad(CompositeKey.FromID(input.ConditionID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            RequireRule(ConditionRules.CanWaive(condition.Status, input.Reason));

            condition.Status = 'Waived';
            condition.ResolvedByUserID = user.ID;
            condition.ResolvedAt = new Date();
            condition.ResolutionNote = input.Reason.trim();
            scope.CacheParentSubject(CredentialingEntity.DecisionCondition, condition.ID, freshDecision.Access.Subject.ID);
            await scope.Save(condition);

            const refreshedRes = await RunView.FromMetadataProvider(provider).RunView<RawConditionRow>(
                ConditionRunViewParams(`ID = '${EscapeSQLString(condition.ID)}'`),
                user,
            );
            if (!refreshedRes.Success || (refreshedRes.Results ?? []).length === 0) {
                throw new Error(`Loading waived condition failed: ${refreshedRes.ErrorMessage ?? 'unknown error'}`);
            }
            const views = await HydrateConditionViews(refreshedRes.Results ?? [], provider, user);
            return { Condition: views[0] };
        });

        await NotificationActionCompletion.StampConditionOverdueIfNoneRemain(
            initialDecision.Decision.ID,
            initialDecision.Access.Application.ID,
            provider,
            NotificationActionCompletion.TodayUtcIso(),
        );

        return output;
    }
}
