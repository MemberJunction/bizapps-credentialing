import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID } from '@memberjunction/global';
import { ConditionRules, CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { Notifications } from '../notify/Notifications.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { FormatDateOnlyIso } from './DecisionProjection.js';

interface ConditionLookupRow {
    ID: string;
    DecisionID: string;
    Status: string;
    DueOn: Date | string;
    Body: string;
}

interface DecisionLookupRow {
    ID: string;
    ApplicationID: string;
    Status: string;
}

interface ExistingKeyRow {
    ID: string;
}

export interface OverdueConditionNotifyResult {
    Notified: boolean;
    Reason?: string;
}

export interface ConditionOverdueNotifierSeams {
    Now?: () => Date;
}

/**
 * Queues a once-per-day `Condition overdue` notification to organization staff for an open
 * `DecisionCondition` on a signed decision whose due date has passed.
 */
export class ConditionOverdueNotifier {
    public static readonly Seams: ConditionOverdueNotifierSeams = {};

    public static async Notify(conditionID: string, provider: IMetadataProvider): Promise<OverdueConditionNotifyResult> {
        if (!IsValidUUID(conditionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const system = SystemUser.Get('Notifying overdue decision condition');
        const initialCond = await ConditionOverdueNotifier.loadCondition(conditionID, provider, system);
        if (initialCond == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const initialDecision = await ConditionOverdueNotifier.loadDecision(initialCond.DecisionID, provider, system);
        if (initialDecision == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (initialDecision.Status !== 'Signed') {
            return { Notified: false, Reason: 'Decision is not signed.' };
        }

        const now = ConditionOverdueNotifier.Seams.Now?.() ?? new Date();
        const today = FormatDateOnlyIso(now) ?? now.toISOString().slice(0, 10);
        const initialDue = FormatDateOnlyIso(initialCond.DueOn) ?? '';
        if (!ConditionRules.IsOverdue({ Status: initialCond.Status, DueOn: initialDue }, today)) {
            return { Notified: false, Reason: 'Condition is not overdue.' };
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForApplication(initialDecision.ApplicationID, provider, system);

            const freshCond = await ConditionOverdueNotifier.loadCondition(conditionID, provider, system);
            const freshDecision = freshCond != null ? await ConditionOverdueNotifier.loadDecision(freshCond.DecisionID, provider, system) : null;
            if (freshCond == null || freshDecision == null || freshDecision.Status !== 'Signed') {
                return { Notified: false, Reason: 'Decision is not signed.' };
            }
            const freshDue = FormatDateOnlyIso(freshCond.DueOn) ?? '';
            if (!ConditionRules.IsOverdue({ Status: freshCond.Status, DueOn: freshDue }, today)) {
                return { Notified: false, Reason: 'Condition is not overdue.' };
            }

            const dayPrefix = `condition-overdue:${EscapeSQLString(freshCond.ID.toLowerCase())}:${EscapeSQLString(today)}:%`;
            const existingRes = await RunView.FromMetadataProvider(provider).RunView<ExistingKeyRow>(
                {
                    EntityName: CredentialingEntity.NotificationLog,
                    ExtraFilter: `EventKey LIKE '${dayPrefix}'`,
                    Fields: ['ID'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                system,
            );
            if (!existingRes.Success) {
                throw new Error(`Checking existing overdue notifications failed: ${existingRes.ErrorMessage ?? 'unknown error'}`);
            }
            if ((existingRes.Results ?? []).length > 0) {
                return { Notified: false, Reason: 'Already notified today.' };
            }

            const bodyText = freshCond.Body.trim();
            const preview = bodyText.length > 180 ? `${bodyText.slice(0, 177)}...` : bodyText;
            await Notifications.Queue(scope, {
                Kind: 'Condition overdue',
                ApplicationID: freshDecision.ApplicationID,
                ActorUserID: system.ID,
                ConditionID: freshCond.ID,
                DueOn: freshDue,
                DayKey: today,
                BodyPreview: preview,
            });
            return { Notified: true };
        });
    }

    private static async loadCondition(
        conditionID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<ConditionLookupRow | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<ConditionLookupRow>(
            {
                EntityName: CredentialingEntity.DecisionCondition,
                ExtraFilter: `ID = '${EscapeSQLString(conditionID)}'`,
                Fields: ['ID', 'DecisionID', 'Status', 'DueOn', 'Body'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading decision condition failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return res.Results?.[0] ?? null;
    }

    private static async loadDecision(
        decisionID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<DecisionLookupRow | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<DecisionLookupRow>(
            {
                EntityName: CredentialingEntity.Decision,
                ExtraFilter: `ID = '${EscapeSQLString(decisionID)}'`,
                Fields: ['ID', 'ApplicationID', 'Status'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading decision failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return res.Results?.[0] ?? null;
    }
}
