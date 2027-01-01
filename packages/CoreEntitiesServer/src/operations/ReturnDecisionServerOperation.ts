import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    NOT_FOUND_REASON,
    ReturnDecisionOperation,
    type DecisionView,
    type ReturnDecisionInput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingDecisionEntity } from '@mj-biz-apps/credentialing-entities';
import { CommitteeWindow } from '../committee/CommitteeWindow.js';
import { LoadDecisionViewByID, LoadStaffDecisionAccess } from '../decisions/DecisionSupport.js';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { OperationSupport } from './OperationSupport.js';
import { LoadStaffMutableApplication, TrimmedOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

/**
 * Recalls a `With Executive` decision back to `Draft` for staff revision while leaving its
 * application at `Executive Sign-Off` (staff only).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ReturnDecision)
export class ReturnDecisionServerOperation extends ReturnDecisionOperation {
    protected override async Authorize(_input: ReturnDecisionInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ReturnDecisionInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<DecisionView> {
        const initial = await LoadStaffDecisionAccess(input.DecisionID, provider, user);

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Access.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Access.Application.ID, provider, user);

            const freshApp = await LoadStaffMutableApplication(initial.Access.Application.ID, provider, user);
            if (freshApp.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const decision = await provider.GetEntityObject<mjBizAppsCredentialingDecisionEntity>(
                CredentialingEntity.Decision,
                user,
            );
            if (!(await decision.InnerLoad(CompositeKey.FromID(initial.Decision.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            RequireRule(DecisionRules.CanReturn({ DecisionStatus: decision.Status, By: 'Staff' }));

            decision.Status = 'Draft';
            decision.ReturnedAt = CommitteeWindow.Now();
            decision.ReturnNote = TrimmedOrNull(input.Note);
            await scope.Save(decision);

            return LoadDecisionViewByID(decision, freshApp.Version.ID, freshApp.Program.ProgramType, provider, user);
        });
    }
}
