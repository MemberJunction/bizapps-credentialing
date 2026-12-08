import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    ChangeEvaluationModeOperation,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    PromotionRules,
    type ChangeEvaluationModeInput,
    type EvaluationMode,
    type TrustRow,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingModeChangeEntity } from '@mj-biz-apps/credentialing-entities';
import { OperationWrite } from '../guards/OperationWrite.js';
import { VersionTree } from '../guards/VersionTree.js';
import { StandardEntityServer } from '../StandardEntityServer.js';
import { TrustSupport } from '../trust/TrustSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { QuoteSql } from './WorkspaceSupport.js';

const EVALUATION_MODES: readonly EvaluationMode[] = ['Human Only', 'AI Assisted', 'AI Automated'];

/**
 * Server body of `Credentialing.ChangeEvaluationMode` (FR-15.2, FR-15.3): promotes or demotes a
 * standard's evaluation mode under the version lock on fresh reads, enforcing `PromotionRules`,
 * saving through `StandardEntityServer.MarkAsModeChange`, and recording a `ModeChange` row with
 * the thresholds and statistics evidence.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ChangeEvaluationMode)
export class ChangeEvaluationModeServerOperation extends ChangeEvaluationModeOperation {
    protected override async Authorize(_input: ChangeEvaluationModeInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ChangeEvaluationModeInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<TrustRow> {
        if (!IsValidUUID(input.StandardID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const toMode = EVALUATION_MODES.find((m) => m === input.To);
        if (toMode == null) {
            OperationSupport.Refuse('Choose Human Only, AI Assisted or AI Automated.');
        }

        const preloaded = await this.loadVersionID(input.StandardID, provider, user);

        return OperationWrite.Run(provider, async (scope) => {
            await VersionTree.LockVersion(preloaded.ProgramVersionID, user, provider);

            const standard = await provider.GetEntityObject<StandardEntityServer>(CredentialingEntity.Standard, user);
            if (!(await standard.InnerLoad(CompositeKey.FromID(input.StandardID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (!(standard instanceof StandardEntityServer)) {
                throw new Error('Expected StandardEntityServer for evaluation mode change.');
            }

            const version = await TrustSupport.LoadAuthorizedVersion(standard.ProgramVersionID, provider, user);
            const allStat = await TrustSupport.LoadAllStatForLineage(version.ProgramID, standard.LineageKey, provider, user);
            const fromMode = standard.EvaluationMode;
            const thresholds = TrustSupport.ThresholdsOf(version);
            const stats = TrustSupport.PromotionStatsOf(allStat);
            const promotionEnabled = version.PromotionEnabled === true || version.PromotionEnabled === 1;

            if (toMode === fromMode) {
                OperationSupport.Refuse('This standard is already in that evaluation mode.');
            }

            if (
                EVALUATION_MODES.indexOf(toMode) > EVALUATION_MODES.indexOf(fromMode)
            ) {
                RequireRule(
                    PromotionRules.CanRaise({
                        From: fromMode,
                        To: toMode,
                        IsInterpretive: standard.IsInterpretive,
                        VersionStatus: version.Status,
                        PromotionEnabled: promotionEnabled,
                        Thresholds: thresholds,
                        Statistics: stats,
                    }),
                );
            } else {
                RequireRule(PromotionRules.CanLower(fromMode, toMode));
            }

            standard.MarkAsModeChange(toMode);
            standard.EvaluationMode = toMode;
            await OperationSupport.Save(standard);

            const modeChange = await OperationSupport.NewRecord<mjBizAppsCredentialingModeChangeEntity>(
                provider,
                CredentialingEntity.ModeChange,
                user,
            );
            modeChange.StandardID = standard.ID;
            modeChange.ProgramVersionID = version.ID;
            modeChange.FromMode = fromMode;
            modeChange.ToMode = toMode;
            modeChange.ChangedByUserID = user.ID;
            modeChange.ChangedAt = new Date();
            modeChange.Evidence = JSON.stringify({
                VersionStatus: version.Status,
                PromotionEnabled: promotionEnabled,
                Thresholds: thresholds,
                Statistics: stats,
            });
            await scope.Save(modeChange);

            return TrustSupport.BuildTrustRow(
                {
                    ID: standard.ID,
                    SectionID: standard.SectionID,
                    ProgramVersionID: standard.ProgramVersionID,
                    Code: standard.Code,
                    Statement: standard.Statement,
                    EvaluationMode: standard.EvaluationMode,
                    IsInterpretive: standard.IsInterpretive,
                    LineageKey: standard.LineageKey,
                    Sequence: standard.Sequence,
                },
                version,
                allStat,
            );
        });
    }

    private async loadVersionID(
        standardID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<{ ID: string; ProgramVersionID: string }> {
        const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string; ProgramVersionID: string }>(
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: `ID = '${QuoteSql(standardID)}'`,
                Fields: ['ID', 'ProgramVersionID'],
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Reading standard failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const row = res.Results?.[0];
        if (row == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return row;
    }
}
