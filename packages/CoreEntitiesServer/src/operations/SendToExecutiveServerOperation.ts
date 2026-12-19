import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    NOT_FOUND_REASON,
    SendToExecutiveOperation,
    type DecisionView,
    type SendToExecutiveInput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingDecisionEntity } from '@mj-biz-apps/credentialing-entities';
import { CommitteeWindow } from '../committee/CommitteeWindow.js';
import { DecisionMoves } from '../decisions/DecisionMoves.js';
import { LoadDecisionViewByID, LoadStaffDecisionAccess } from '../decisions/DecisionSupport.js';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { StageGates } from '../hooks/StageGates.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { OperationSupport } from './OperationSupport.js';
import { LoadStaffMutableApplication, ParseDateOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

interface RawIDRow {
    ID: string;
}

/**
 * Validates `DecisionRules.CanLeaveDraft` under the subject and application locks on fresh reads,
 * then executes `DecisionMoves.SendToExecutive` (staff only).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SendToExecutive)
export class SendToExecutiveServerOperation extends SendToExecutiveOperation {
    protected override async Authorize(_input: SendToExecutiveInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SendToExecutiveInput,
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
            RequireRule(DecisionRules.CanEdit({ Status: decision.Status }));

            const rv = RunView.FromMetadataProvider(provider);
            const [plan, objRes, condRes, outcomeRes] = await Promise.all([
                StagePlanLoader.ForApplication(freshApp.Application, provider, user),
                rv.RunView<RawIDRow>(
                    {
                        EntityName: CredentialingEntity.CommitteeObjection,
                        ExtraFilter: `ApplicationID = '${EscapeSQLString(freshApp.Application.ID)}' AND Status = 'Open'`,
                        Fields: ['ID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    user,
                ),
                rv.RunView<RawIDRow>(
                    {
                        EntityName: CredentialingEntity.DecisionCondition,
                        ExtraFilter: `DecisionID = '${EscapeSQLString(decision.ID)}'`,
                        Fields: ['ID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    user,
                ),
                decision.ProgramOutcomeID != null && IsValidUUID(decision.ProgramOutcomeID)
                    ? rv.RunView<{ RequiresConditions: boolean | number }>(
                          {
                              EntityName: CredentialingEntity.ProgramOutcome,
                              ExtraFilter: `ID = '${EscapeSQLString(decision.ProgramOutcomeID)}'`,
                              Fields: ['RequiresConditions'],
                              MaxRows: 1,
                              SkipTotalRowCount: true,
                              ResultType: 'simple',
                          },
                          user,
                      )
                    : Promise.resolve(null),
            ]);
            if (!objRes.Success || !condRes.Success || (outcomeRes != null && !outcomeRes.Success)) {
                throw new Error(
                    `Checking decision readiness failed: ${objRes.ErrorMessage || condRes.ErrorMessage || outcomeRes?.ErrorMessage || 'unknown error'}`,
                );
            }

            const requiresConditionsRaw = outcomeRes?.Results?.[0]?.RequiresConditions;
            const requiresConditions = requiresConditionsRaw === true || requiresConditionsRaw === 1;
            const now = CommitteeWindow.Now();
            const closesAt = ParseDateOrNull(freshApp.Application.CommitteeWindowClosesAt);
            const windowClosed = closesAt != null && now.getTime() >= closesAt.getTime();
            const leave = DecisionRules.CanLeaveDraft({
                ApplicationStatus: freshApp.Application.Status,
                Outcome: decision.Outcome ?? null,
                LetterText: decision.LetterText ?? null,
                EffectiveDate: ParseDateOrNull(decision.EffectiveDate),
                RequiresExecutiveApproval: plan.Enabled.has('Executive Sign-Off'),
                OpenObjections: (objRes.Results ?? []).length,
                WindowClosed: windowClosed,
                WindowClosesAt: closesAt,
                RequiresConditions: requiresConditions,
                ConditionCount: (condRes.Results ?? []).length,
            });
            if (!leave.Allowed) {
                OperationSupport.Refuse('Reason' in leave ? leave.Reason : 'This decision cannot leave Draft.');
            }
            if (!('Next' in leave) || leave.Next !== 'With Executive') {
                OperationSupport.Refuse(
                    'This program version does not require executive approval. Record the decision directly.',
                );
            }
            if (freshApp.Application.Status === 'Committee') {
                const gateCheck = await StageGates.Check(
                    freshApp.Application.ID,
                    freshApp.Application.ProgramVersionID,
                    'Committee',
                    provider,
                    user,
                );
                if ('Reason' in gateCheck) {
                    OperationSupport.Refuse(gateCheck.Reason);
                }
            }

            await DecisionMoves.SendToExecutive({
                Scope: scope,
                Provider: provider,
                SystemUser: SystemUser.Get('Recording stage change for SendToExecutive'),
                ActingUser: user,
                Application: freshApp.Application,
                Decision: decision,
                Actor: { UserID: user.ID },
                Now: now,
            });

            return LoadDecisionViewByID(decision, freshApp.Version.ID, freshApp.Program.ProgramType, provider, user);
        });
    }
}
