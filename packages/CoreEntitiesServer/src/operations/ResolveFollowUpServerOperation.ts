import { BaseRemotableOperation, LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    FollowUpRules,
    NOT_FOUND_REASON,
    ResolveFollowUpOperation,
    type ResolveFollowUpInput,
    type ResolveFollowUpOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingDecisionConditionEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { Notifications } from '../notify/Notifications.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { OperationSupport } from './OperationSupport.js';
import {
    LoadStaffMutableApplication,
    PipelineSeams,
    RecordStageChange,
    TrimmedOrNull,
} from './PipelineSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.ResolveFollowUp)
export class ResolveFollowUpServerOperation extends ResolveFollowUpOperation {
    protected override async Authorize(_input: ResolveFollowUpInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ResolveFollowUpInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ResolveFollowUpOutput> {
        if (!IsValidUUID(input.ApplicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');

        for (const res of input.Resolutions) {
            if (!IsValidUUID(res.ConditionID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (res.Outcome !== 'Met' && res.Outcome !== 'Not Met') {
                OperationSupport.Refuse('Each condition resolution must be Met or Not Met.');
            }
        }

        const { applicationID, decisionIDs } = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await LoadStaffMutableApplication(input.ApplicationID, provider, user);
            const app = fresh.Application;
            if (app.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const system = SystemUser.Get('Resolving follow-up application');
            const [plan, condRes] = await Promise.all([
                StagePlanLoader.ForApplication(app, provider, user),
                RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingDecisionConditionEntity>(
                    {
                        EntityName: CredentialingEntity.DecisionCondition,
                        ExtraFilter: `MonitoringApplicationID = '${EscapeSQLString(app.ID)}'`,
                        ResultType: 'entity_object',
                    },
                    system,
                ),
            ]);
            if (!condRes.Success) {
                throw new Error(condRes.ErrorMessage || 'Could not load follow-up conditions.');
            }
            const linkedConditions = condRes.Results ?? [];

            const refusal = FollowUpRules.ValidateResolve({
                Kind: app.Kind ?? 'Initial',
                Status: app.Status,
                FollowUpRequiresCommittee: Boolean(plan.FollowUpRequiresCommittee),
                LinkedConditionIDs: linkedConditions.map((c) => c.ID),
                Resolutions: input.Resolutions,
            });
            if (refusal != null) {
                OperationSupport.Refuse(refusal);
            }

            const now = PipelineSeams.Now();
            let notMetCount = 0;
            const touchedDecisionIDs = new Set<string>();
            for (const cond of linkedConditions) {
                const res = input.Resolutions.find((r) => UUIDsEqual(r.ConditionID, cond.ID));
                if (res == null) continue;
                scope.CacheParentSubject(CredentialingEntity.Decision, cond.DecisionID, fresh.Subject.ID);
                cond.Status = res.Outcome;
                cond.ResolvedByUserID = user.ID;
                cond.ResolvedAt = now;
                cond.ResolutionNote = TrimmedOrNull(res.Note);
                await scope.Save(cond);
                touchedDecisionIDs.add(cond.DecisionID);
                if (res.Outcome === 'Not Met') {
                    notMetCount += 1;
                }
            }

            const fromStatus = app.Status;
            app.Status = 'Decided';
            app.DecidedAt = now;
            app.StageEnteredAt = now;
            await scope.Save(app);
            scope.CacheParentSubject(CredentialingEntity.Application, app.ID, fresh.Subject.ID);

            await RecordStageChange(scope, provider, user, app, fromStatus, 'Decided', now, null);

            if (notMetCount > 0) {
                await Notifications.Queue(scope, {
                    Kind: 'Condition not met',
                    ApplicationID: app.ID,
                    ActorUserID: system.ID,
                    ConditionCount: notMetCount,
                });
            }

            return { applicationID: app.ID, decisionIDs: [...touchedDecisionIDs] };
        });

        await NotificationActionCompletion.StampCompleted({
            ResourceRecordID: applicationID,
            NotificationTypeNames: ['Credentialing: Follow-up requested'],
            Provider: provider,
        });

        if (decisionIDs.length > 0) {
            try {
                const todayIso = NotificationActionCompletion.TodayUtcIso();
                const system = SystemUser.Get('Resolving overdue condition notifications after follow-up');
                const decisionIn = decisionIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
                const decRes = await RunView.FromMetadataProvider(provider).RunView<{ ID: string; ApplicationID: string }>(
                    {
                        EntityName: CredentialingEntity.Decision,
                        ExtraFilter: `ID IN (${decisionIn})`,
                        Fields: ['ID', 'ApplicationID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    system,
                );
                if (decRes.Success) {
                    for (const dec of decRes.Results ?? []) {
                        await NotificationActionCompletion.StampConditionOverdueIfNoneRemain(
                            dec.ID,
                            dec.ApplicationID,
                            provider,
                            todayIso,
                        );
                    }
                }
            } catch (err: unknown) {
                LogError(
                    `ResolveFollowUp: stamping overdue condition notifications failed: ${err instanceof Error ? err.message : String(err)}`,
                );
            }
        }

        return { ApplicationID: applicationID };
    }
}
