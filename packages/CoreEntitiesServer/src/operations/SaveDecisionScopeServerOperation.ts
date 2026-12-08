import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    SaveDecisionScopeOperation,
    type SaveDecisionScopeInput,
    type SaveDecisionScopeOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingDecisionScopeEntity } from '@mj-biz-apps/credentialing-entities';
import { LoadStaffDecisionAccess } from '../decisions/DecisionSupport.js';
import {
    LoadDecisionScopeSites,
    LoadScopeCandidates,
    NOT_SITE_OF_APPLICANT_REASON,
} from '../decisions/ScopeSupport.js';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

/**
 * Saves the covered child organizations (`DecisionScope`) for a Draft decision (staff only).
 * Every organization must be an active child site of the applicant; refuses once the decision
 * leaves Draft.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveDecisionScope)
export class SaveDecisionScopeServerOperation extends SaveDecisionScopeOperation {
    protected override async Authorize(_input: SaveDecisionScopeInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SaveDecisionScopeInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SaveDecisionScopeOutput> {
        const initial = await LoadStaffDecisionAccess(input.DecisionID, provider, user);
        const requestedIDs = SaveDecisionScopeServerOperation.normalizeRequestedIDs(input.OrganizationIDs);

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Access.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Access.Application.ID, provider, user);

            const fresh = await LoadStaffDecisionAccess(initial.Decision.ID, provider, user);
            if (fresh.Access.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }
            RequireRule(DecisionRules.CanEdit({ Status: fresh.Decision.Status }));

            const candidates = await LoadScopeCandidates(fresh.Access.Subject, provider);
            const candidateByLower = new Map(candidates.map((c) => [c.OrganizationID.toLowerCase(), c]));
            const desired = requestedIDs.map((id) => {
                const match = candidateByLower.get(id.toLowerCase());
                if (match == null) {
                    OperationSupport.Refuse(NOT_SITE_OF_APPLICANT_REASON);
                }
                return match;
            });

            const rv = RunView.FromMetadataProvider(provider);
            const existingRes = await rv.RunView<mjBizAppsCredentialingDecisionScopeEntity>(
                {
                    EntityName: CredentialingEntity.DecisionScope,
                    ExtraFilter: `DecisionID = '${EscapeSQLString(fresh.Decision.ID)}'`,
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'entity_object',
                },
                user,
            );
            if (!existingRes.Success) {
                throw new Error(`Loading existing decision scope failed: ${existingRes.ErrorMessage ?? 'unknown error'}`);
            }

            const existingRows = existingRes.Results ?? [];
            const desiredByLower = new Map(desired.map((c) => [c.OrganizationID.toLowerCase(), c]));
            const existingByLower = new Map(existingRows.map((r) => [r.OrganizationID.toLowerCase(), r]));

            scope.CacheParentSubject(CredentialingEntity.Decision, fresh.Decision.ID, fresh.Access.Subject.ID);

            for (const row of existingRows) {
                if (!desiredByLower.has(row.OrganizationID.toLowerCase())) {
                    await scope.Delete(row);
                }
            }

            for (const candidate of desired) {
                const label = candidate.Name.slice(0, 255);
                const existing = existingByLower.get(candidate.OrganizationID.toLowerCase());
                if (existing != null) {
                    if (existing.Label !== label) {
                        existing.Label = label;
                        await scope.Save(existing);
                    }
                    continue;
                }
                const created = await OperationSupport.NewRecord<mjBizAppsCredentialingDecisionScopeEntity>(
                    provider,
                    CredentialingEntity.DecisionScope,
                    user,
                );
                created.DecisionID = fresh.Decision.ID;
                created.SubjectID = fresh.Access.Subject.ID;
                created.OrganizationID = candidate.OrganizationID;
                created.Label = label;
                await scope.Save(created);
            }

            return { Sites: await LoadDecisionScopeSites(fresh.Decision.ID, provider, user) };
        });
    }

    private static normalizeRequestedIDs(rawIDs: readonly string[] | null | undefined): string[] {
        const seen = new Set<string>();
        const result: string[] = [];
        for (const raw of rawIDs ?? []) {
            const trimmed = (raw ?? '').trim();
            if (!IsValidUUID(trimmed)) {
                OperationSupport.Refuse(NOT_SITE_OF_APPLICANT_REASON);
            }
            const lower = trimmed.toLowerCase();
            if (!seen.has(lower)) {
                seen.add(lower);
                result.push(trimmed);
            }
        }
        return result;
    }
}
