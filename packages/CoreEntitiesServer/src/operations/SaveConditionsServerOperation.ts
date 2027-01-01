import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    ConditionRules,
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    NOT_FOUND_REASON,
    RequiredTextRule,
    SaveConditionsOperation,
    type SaveConditionItemInput,
    type SaveConditionsInput,
    type SaveConditionsOutput,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingDecisionConditionEntity,
    mjBizAppsCredentialingDecisionConditionStandardEntity,
} from '@mj-biz-apps/credentialing-entities';
import {
    ConditionRunViewParams,
    HydrateConditionViews,
    type RawConditionRow,
} from '../decisions/ConditionSupport.js';
import { LoadStaffDecisionAccess } from '../decisions/DecisionSupport.js';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

interface VersionStandardRow {
    ID: string;
    LineageKey: string;
}

/**
 * Saves the ordered list of structured conditions and their linked standard lineage keys for a
 * Draft decision (staff only). Refuses once the decision leaves Draft.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveConditions)
export class SaveConditionsServerOperation extends SaveConditionsOperation {
    protected override async Authorize(_input: SaveConditionsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SaveConditionsInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SaveConditionsOutput> {
        const initial = await LoadStaffDecisionAccess(input.DecisionID, provider, user);
        const items = input.Conditions ?? [];
        for (const item of items) {
            if (RequiredTextRule.IsBlank(item.Body)) {
                OperationSupport.Refuse('Enter the text of every condition.');
            }
            if (!ConditionRules.IsValidDueDate(item.DueOn)) {
                OperationSupport.Refuse('Choose a valid due date for every condition.');
            }
            if (item.ID != null && !IsValidUUID(item.ID)) {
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
            const [existingCondRes, existingStdRes, versionStdRes] = await rv.RunViews<unknown>(
                [
                    {
                        EntityName: CredentialingEntity.DecisionCondition,
                        ExtraFilter: `DecisionID = '${EscapeSQLString(fresh.Decision.ID)}'`,
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'entity_object',
                    },
                    {
                        EntityName: CredentialingEntity.DecisionConditionStandard,
                        ExtraFilter:
                            `DecisionConditionID IN (SELECT c.ID FROM ${this.view(CredentialingEntity.DecisionCondition, provider)} c ` +
                            `WHERE c.DecisionID = '${EscapeSQLString(fresh.Decision.ID)}')`,
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'entity_object',
                    },
                    {
                        EntityName: CredentialingEntity.Standard,
                        ExtraFilter: `ProgramVersionID = '${EscapeSQLString(fresh.Access.Version.ID)}'`,
                        Fields: ['ID', 'LineageKey'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                ],
                user,
            );
            if (!existingCondRes.Success || !existingStdRes.Success || !versionStdRes.Success) {
                throw new Error(
                    `Loading decision conditions failed: ${existingCondRes.ErrorMessage || existingStdRes.ErrorMessage || versionStdRes.ErrorMessage || 'unknown error'}`,
                );
            }

            const existingRows = existingCondRes.Results as mjBizAppsCredentialingDecisionConditionEntity[];
            const existingStdRows = existingStdRes.Results as mjBizAppsCredentialingDecisionConditionStandardEntity[];
            const versionStandards = versionStdRes.Results as VersionStandardRow[];
            const existingByID = new Map(existingRows.map((r) => [r.ID.toLowerCase(), r]));
            const canonicalLineageByLower = new Map(
                versionStandards.map((s) => [s.LineageKey.toLowerCase(), s.LineageKey]),
            );

            const normalizedLineageKeysByItem = this.validateItems(items, existingByID, canonicalLineageByLower);
            scope.CacheParentSubject(CredentialingEntity.Decision, fresh.Decision.ID, fresh.Access.Subject.ID);

            const keptIDs = new Set(
                items
                    .map((item) => item.ID?.toLowerCase())
                    .filter((id): id is string => id != null),
            );
            for (const stdRow of existingStdRows) {
                if (!keptIDs.has(stdRow.DecisionConditionID.toLowerCase())) {
                    await scope.Delete(stdRow);
                }
            }
            for (const condRow of existingRows) {
                if (!keptIDs.has(condRow.ID.toLowerCase())) {
                    await scope.Delete(condRow);
                }
            }

            const stdRowsByCondID = new Map<string, mjBizAppsCredentialingDecisionConditionStandardEntity[]>();
            for (const stdRow of existingStdRows) {
                if (!keptIDs.has(stdRow.DecisionConditionID.toLowerCase())) {
                    continue;
                }
                const key = stdRow.DecisionConditionID.toLowerCase();
                const list = stdRowsByCondID.get(key) ?? [];
                list.push(stdRow);
                stdRowsByCondID.set(key, list);
            }

            for (let idx = 0; idx < items.length; idx++) {
                const item = items[idx];
                const dueDate = new Date(`${item.DueOn.trim()}T00:00:00.000Z`);
                const existing = item.ID != null ? existingByID.get(item.ID.toLowerCase()) : undefined;
                let condEntity: mjBizAppsCredentialingDecisionConditionEntity;
                if (existing != null) {
                    existing.Body = item.Body.trim();
                    existing.DueOn = dueDate;
                    existing.Sequence = idx + 1;
                    await scope.Save(existing);
                    condEntity = existing;
                } else {
                    const created = await OperationSupport.NewRecord<mjBizAppsCredentialingDecisionConditionEntity>(
                        provider,
                        CredentialingEntity.DecisionCondition,
                        user,
                    );
                    created.DecisionID = fresh.Decision.ID;
                    created.SubjectID = fresh.Access.Subject.ID;
                    created.Body = item.Body.trim();
                    created.DueOn = dueDate;
                    created.Sequence = idx + 1;
                    created.Status = 'Open';
                    await scope.Save(created);
                    condEntity = created;
                }
                scope.CacheParentSubject(CredentialingEntity.DecisionCondition, condEntity.ID, fresh.Access.Subject.ID);

                const desiredKeys = normalizedLineageKeysByItem[idx];
                const desiredLower = new Set(desiredKeys.map((k) => k.toLowerCase()));
                const currentLinks = stdRowsByCondID.get(condEntity.ID.toLowerCase()) ?? [];
                const currentLower = new Set(currentLinks.map((l) => l.StandardLineageKey.toLowerCase()));

                for (const link of currentLinks) {
                    if (!desiredLower.has(link.StandardLineageKey.toLowerCase())) {
                        await scope.Delete(link);
                    }
                }
                for (const lk of desiredKeys) {
                    if (!currentLower.has(lk.toLowerCase())) {
                        const createdLink = await OperationSupport.NewRecord<mjBizAppsCredentialingDecisionConditionStandardEntity>(
                            provider,
                            CredentialingEntity.DecisionConditionStandard,
                            user,
                        );
                        createdLink.DecisionConditionID = condEntity.ID;
                        createdLink.SubjectID = fresh.Access.Subject.ID;
                        createdLink.StandardLineageKey = lk;
                        await scope.Save(createdLink);
                    }
                }
            }

            const refreshedRes = await rv.RunView<RawConditionRow>(
                ConditionRunViewParams(`DecisionID = '${EscapeSQLString(fresh.Decision.ID)}'`, 'Sequence ASC, __mj_CreatedAt ASC'),
                user,
            );
            if (!refreshedRes.Success) {
                throw new Error(`Loading saved conditions failed: ${refreshedRes.ErrorMessage ?? 'unknown error'}`);
            }
            const views = await HydrateConditionViews(refreshedRes.Results ?? [], provider, user);
            return { Conditions: views };
        });
    }

    private validateItems(
        items: readonly SaveConditionItemInput[],
        existingByID: ReadonlyMap<string, mjBizAppsCredentialingDecisionConditionEntity>,
        canonicalLineageByLower: ReadonlyMap<string, string>,
    ): string[][] {
        const seenIDs = new Set<string>();
        const result: string[][] = [];
        for (const item of items) {
            if (item.ID != null) {
                const key = item.ID.toLowerCase();
                if (!existingByID.has(key) || seenIDs.has(key)) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                seenIDs.add(key);
            }
            const seenKeys = new Set<string>();
            const canonicalKeys: string[] = [];
            for (const rawKey of item.StandardLineageKeys ?? []) {
                const trimmed = rawKey.trim();
                if (trimmed.length === 0) {
                    continue;
                }
                const canonical = canonicalLineageByLower.get(trimmed.toLowerCase());
                if (canonical == null) {
                    OperationSupport.Refuse('Choose standards from this program version.');
                }
                if (!seenKeys.has(canonical.toLowerCase())) {
                    seenKeys.add(canonical.toLowerCase());
                    canonicalKeys.push(canonical);
                }
            }
            result.push(canonicalKeys);
        }
        return result;
    }

    private view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`SaveConditions needs entity ${entityName}, which is not registered.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
