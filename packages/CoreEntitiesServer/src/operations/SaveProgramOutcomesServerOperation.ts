/**
 * Server body of `Credentialing.SaveProgramOutcomes`: replaces a program's decision outcome
 * vocabulary in one transaction under the program authoring lock. `ProgramOutcomeEntityServer`
 * freezes definition fields (`Code`, `Disposition`, `Standing`, `RequiresConditions`) and refuses
 * delete once any decision references an outcome.
 */
import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    ProgramRules,
    SaveProgramOutcomesOperation,
    type ProgramOutcomeItemInput,
    type ProgramOutcomeView,
    type SaveProgramOutcomesInput,
    type SaveProgramOutcomesOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingProgramOutcomeEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ParentVersionLoader } from '../guards/ParentVersionLoader.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

type ProgramOutcomeEntity = mjBizAppsCredentialingProgramOutcomeEntity;

interface UsedOutcomeRow {
    ProgramOutcomeID: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveProgramOutcomes)
export class SaveProgramOutcomesServerOperation extends SaveProgramOutcomesOperation {
    protected override async Authorize(_input: SaveProgramOutcomesInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SaveProgramOutcomesInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SaveProgramOutcomesOutput> {
        if (input.ProgramID == null || !IsValidUUID(input.ProgramID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        return OperationWrite.Run(provider, async (scope) => {
            const program = await ParentVersionLoader.LoadProgram(input.ProgramID, user, provider);
            if (program == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (!Array.isArray(input.Outcomes)) {
                OperationSupport.Refuse('Provide the program outcomes list.');
            }

            const normalized: ProgramOutcomeItemInput[] = input.Outcomes.map((item) => ({
                OutcomeID: item.OutcomeID != null && item.OutcomeID.trim().length > 0 ? item.OutcomeID.trim() : null,
                Code: (item.Code ?? '').trim(),
                Label: (item.Label ?? '').trim(),
                Disposition: item.Disposition,
                Standing: item.Standing ?? null,
                RequiresConditions: Boolean(item.RequiresConditions),
                IsActive: item.IsActive !== false,
            }));
            RequireRule(ProgramRules.ValidateOutcomes(normalized));

            await AuthoringLock.ForProgram(program.ID, provider, user);

            const rv = RunView.FromMetadataProvider(provider);
            const existingRes = await rv.RunView<ProgramOutcomeEntity>(
                {
                    EntityName: CredentialingEntity.ProgramOutcome,
                    ExtraFilter: `ProgramID = '${EscapeSQLString(program.ID)}'`,
                    OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'entity_object',
                },
                user,
            );
            if (!existingRes.Success) {
                throw new Error(`Reading program outcomes failed: ${existingRes.ErrorMessage ?? 'unknown error'}`);
            }
            const existing = existingRes.Results ?? [];
            const existingByID = new Map(existing.map((o) => [o.ID.toLowerCase(), o]));

            const keptIDs = new Set<string>();
            for (const item of normalized) {
                if (item.OutcomeID != null) {
                    if (!IsValidUUID(item.OutcomeID) || !existingByID.has(item.OutcomeID.toLowerCase())) {
                        OperationSupport.Refuse(NOT_FOUND_REASON);
                    }
                    const key = item.OutcomeID.toLowerCase();
                    if (keptIDs.has(key)) {
                        OperationSupport.Refuse('Duplicate outcome entry.');
                    }
                    keptIDs.add(key);
                }
            }

            // Delete removed outcomes before inserts/updates so freed codes can be reused cleanly.
            for (const row of existing) {
                if (!keptIDs.has(row.ID.toLowerCase())) {
                    await scope.Delete(row);
                }
            }

            const savedEntities: ProgramOutcomeEntity[] = [];
            for (let index = 0; index < normalized.length; index++) {
                const item = normalized[index];
                const sequence = index + 1;
                if (item.OutcomeID != null) {
                    const row = existingByID.get(item.OutcomeID.toLowerCase())!;
                    row.Code = item.Code;
                    row.Label = item.Label;
                    row.Disposition = item.Disposition;
                    row.Standing = item.Standing;
                    row.RequiresConditions = item.RequiresConditions;
                    row.Sequence = sequence;
                    row.IsActive = item.IsActive;
                    await scope.Save(row);
                    savedEntities.push(row);
                } else {
                    const created = await OperationSupport.NewRecord<ProgramOutcomeEntity>(
                        provider,
                        CredentialingEntity.ProgramOutcome,
                        user,
                    );
                    created.ProgramID = program.ID;
                    created.Code = item.Code;
                    created.Label = item.Label;
                    created.Disposition = item.Disposition;
                    created.Standing = item.Standing;
                    created.RequiresConditions = item.RequiresConditions;
                    created.Sequence = sequence;
                    created.IsActive = item.IsActive;
                    await scope.Save(created);
                    savedEntities.push(created);
                }
            }

            const usedIDs = await this.loadUsedOutcomeIDs(savedEntities, provider);
            const views: ProgramOutcomeView[] = savedEntities.map((row) => ({
                OutcomeID: row.ID,
                Code: row.Code,
                Label: row.Label,
                Disposition: row.Disposition,
                Standing: row.Standing ?? null,
                RequiresConditions: Boolean(row.RequiresConditions),
                Sequence: row.Sequence,
                IsActive: Boolean(row.IsActive),
                InUse: usedIDs.has(row.ID.toLowerCase()),
            }));
            return { Outcomes: views };
        });
    }

    private async loadUsedOutcomeIDs(
        outcomes: readonly ProgramOutcomeEntity[],
        provider: IMetadataProvider,
    ): Promise<Set<string>> {
        if (outcomes.length === 0) {
            return new Set<string>();
        }
        const ids = outcomes.map((o) => `'${EscapeSQLString(o.ID)}'`).join(', ');
        const res = await RunView.FromMetadataProvider(provider).RunView<UsedOutcomeRow>(
            {
                EntityName: CredentialingEntity.Decision,
                ExtraFilter: `ProgramOutcomeID IN (${ids})`,
                Fields: ['ProgramOutcomeID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            SystemUser.Get('Reading program outcome usage'),
        );
        if (!res.Success) {
            throw new Error(`Checking program outcome usage failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return new Set((res.Results ?? []).map((r) => r.ProgramOutcomeID.toLowerCase()));
    }
}
