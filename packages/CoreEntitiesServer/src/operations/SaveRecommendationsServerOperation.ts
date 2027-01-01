import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    NOT_FOUND_REASON,
    RequiredTextRule,
    SaveRecommendationsOperation,
    type SaveRecommendationItem,
    type SaveRecommendationsInput,
    type SaveRecommendationsOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingRecommendationEntity } from '@mj-biz-apps/credentialing-entities';
import { LoadDecisionViewByID, LoadStaffDecisionAccess } from '../decisions/DecisionSupport.js';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

interface ValidatedObsRow {
    ID: string;
}

/**
 * Saves the ordered list of recommendations on a Draft decision (staff only), retaining
 * `SourceObservationID` traceability and removing recommendations dropped from the list.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveRecommendations)
export class SaveRecommendationsServerOperation extends SaveRecommendationsOperation {
    protected override async Authorize(_input: SaveRecommendationsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SaveRecommendationsInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SaveRecommendationsOutput> {
        const initial = await LoadStaffDecisionAccess(input.DecisionID, provider, user);
        const items = input.Items ?? [];
        for (const item of items) {
            if (RequiredTextRule.IsBlank(item.Body)) {
                OperationSupport.Refuse('Enter text for each recommendation.');
            }
            if (item.RecommendationID != null && !IsValidUUID(item.RecommendationID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (item.SourceObservationID != null && !IsValidUUID(item.SourceObservationID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Access.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Access.Application.ID, provider, user);

            const fresh = await LoadStaffDecisionAccess(initial.Decision.ID, provider, user);
            if (fresh.Access.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }
            RequireRule(DecisionRules.CanEdit({ Status: fresh.Decision.Status }));

            const rv = RunView.FromMetadataProvider(provider);
            const [existingRes, validObsRes] = await rv.RunViews<unknown>(
                [
                    {
                        EntityName: CredentialingEntity.Recommendation,
                        ExtraFilter: `DecisionID = '${EscapeSQLString(fresh.Decision.ID)}'`,
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'entity_object',
                    },
                    {
                        EntityName: CredentialingEntity.ReviewObservation,
                        ExtraFilter: `ApplicationID = '${EscapeSQLString(fresh.Access.Application.ID)}' AND IsImported = 0 AND EvaluationRunID IS NULL`,
                        Fields: ['ID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                ],
                user,
            );
            if (!existingRes.Success || !validObsRes.Success) {
                throw new Error(
                    `Loading decision recommendations failed: ${existingRes.ErrorMessage || validObsRes.ErrorMessage || 'unknown error'}`,
                );
            }

            const existingRows = existingRes.Results as mjBizAppsCredentialingRecommendationEntity[];
            const existingByID = new Map(existingRows.map((r) => [r.ID.toLowerCase(), r]));
            const validObsIDs = new Set((validObsRes.Results as ValidatedObsRow[]).map((o) => o.ID.toLowerCase()));

            this.validateItems(items, existingByID, validObsIDs);
            scope.CacheParentSubject(CredentialingEntity.Decision, fresh.Decision.ID, fresh.Access.Subject.ID);

            const keptIDs = new Set<string>();
            for (const item of items) {
                if (item.RecommendationID != null) {
                    keptIDs.add(item.RecommendationID.toLowerCase());
                }
            }
            for (const row of existingRows) {
                if (!keptIDs.has(row.ID.toLowerCase())) {
                    await scope.Delete(row);
                }
            }

            for (let idx = 0; idx < items.length; idx++) {
                const item = items[idx];
                const existing = item.RecommendationID != null ? existingByID.get(item.RecommendationID.toLowerCase()) : undefined;
                if (existing != null) {
                    existing.Body = item.Body.trim();
                    existing.IsIncluded = item.IsIncluded;
                    existing.Sequence = idx;
                    if (item.SourceObservationID !== undefined) {
                        existing.SourceObservationID = item.SourceObservationID ?? null;
                    }
                    await scope.Save(existing);
                } else {
                    const created = await OperationSupport.NewRecord<mjBizAppsCredentialingRecommendationEntity>(
                        provider,
                        CredentialingEntity.Recommendation,
                        user,
                    );
                    created.DecisionID = fresh.Decision.ID;
                    created.SubjectID = fresh.Access.Subject.ID;
                    created.Body = item.Body.trim();
                    created.SourceObservationID = item.SourceObservationID ?? null;
                    created.IsIncluded = item.IsIncluded;
                    created.Sequence = idx;
                    await scope.Save(created);
                }
            }

            const view = await LoadDecisionViewByID(
                fresh.Decision,
                fresh.Access.Version.ID,
                fresh.Access.Program.ProgramType,
                provider,
                user,
            );
            return { Recommendations: view.Recommendations };
        });
    }

    private validateItems(
        items: readonly SaveRecommendationItem[],
        existingByID: ReadonlyMap<string, mjBizAppsCredentialingRecommendationEntity>,
        validObsIDs: ReadonlySet<string>,
    ): void {
        const seen = new Set<string>();
        for (const item of items) {
            if (item.RecommendationID != null) {
                const key = item.RecommendationID.toLowerCase();
                if (!existingByID.has(key) || seen.has(key)) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                seen.add(key);
            }
            if (item.SourceObservationID != null && !validObsIDs.has(item.SourceObservationID.toLowerCase())) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
        }
    }
}
