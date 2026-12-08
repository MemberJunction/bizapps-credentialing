/**
 * Server body of `Credentialing.SaveStagePlan`: replaces a Draft version's optional stages
 * (`ProgramVersionStage` rows), `DecisionMode`, `AIPreReviewOnSubmit`, and the legacy
 * `RequiresScreening` / `RequiresExecutiveApproval` booleans in one transaction.
 *
 * Acquires the program and version authoring locks (in that order, matching
 * `ProgramVersionEntityServer`) before reading and saving, and coordinates with
 * `ProgramVersionEntityServer`'s legacy boolean sync by saving `ProgramVersion` first and then
 * reconciling the `ProgramVersionStage` rows to match the requested plan.
 */
import {
    BaseRemotableOperation,
    RunView,
    type IMetadataProvider,
    type UserInfo,
} from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    SaveStagePlanOperation,
    StagePlanRules,
    type DecisionMode,
    type OptionalStage,
    type SaveStagePlanInput,
    type SaveStagePlanOutput,
    type StagePlanStageDto,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingProgramVersionStageEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { ParentVersionLoader } from '../guards/ParentVersionLoader.js';
import { OperationSupport } from './OperationSupport.js';

type VersionEntity = mjBizAppsCredentialingProgramVersionEntity;
type VersionStageEntity = mjBizAppsCredentialingProgramVersionStageEntity;

const DRAFT_ONLY_STAGE_PLAN_REASON = 'Only a draft version can be changed.';

const OPTIONAL_STAGES_ORDER: readonly OptionalStage[] = [
    'Screening',
    'Site Visit',
    'Team Report',
    'Response to Report',
    'Executive Sign-Off',
];

const VALID_OPTIONAL_STAGES: ReadonlySet<string> = new Set<OptionalStage>(OPTIONAL_STAGES_ORDER);

function isOptionalStage(code: unknown): code is OptionalStage {
    return typeof code === 'string' && VALID_OPTIONAL_STAGES.has(code);
}

function isDecisionMode(mode: unknown): mode is DecisionMode {
    return mode === 'Passive Window' || mode === 'Panel Vote';
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveStagePlan)
export class SaveStagePlanServerOperation extends SaveStagePlanOperation {
    protected override async Authorize(_input: SaveStagePlanInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SaveStagePlanInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SaveStagePlanOutput> {
        if (!IsValidUUID(input.ProgramVersionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        return OperationSupport.InTransaction(provider, async () => {
            const summary = await ParentVersionLoader.LoadVersion(input.ProgramVersionID, user, provider);
            if (summary == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            // ProgramVersionEntityServer locks program -> version; take them in that order here too.
            await AuthoringLock.ForProgram(summary.ProgramID, provider, user);
            await AuthoringLock.ForVersion(summary.ID, provider, user);

            const version = await this.loadVersionForUpdate(summary.ID, provider, user);
            if (version == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (version.Status !== 'Draft') {
                OperationSupport.Refuse(DRAFT_ONLY_STAGE_PLAN_REASON);
            }

            const normalized = this.normalizeAndValidate(input);
            const plan = StagePlanRules.FromRows(normalized.Stages, {
                DecisionMode: normalized.DecisionMode,
                AIPreReviewOnSubmit: normalized.AIPreReviewOnSubmit,
                FollowUpRequiresCommittee: Boolean(version.FollowUpRequiresCommittee),
            });
            const validation = StagePlanRules.Validate(plan);
            if (!validation.Allowed && 'Reason' in validation) {
                OperationSupport.Refuse(validation.Reason);
            }

            const legacy = StagePlanRules.Legacy(plan);
            version.DecisionMode = normalized.DecisionMode;
            version.AIPreReviewOnSubmit = normalized.AIPreReviewOnSubmit;
            version.RequiresScreening = legacy.RequiresScreening;
            version.RequiresExecutiveApproval = legacy.RequiresExecutiveApproval;
            if (version.Dirty) {
                // Saving the version lets ProgramVersionEntityServer sync Screening / Executive Sign-Off first.
                await OperationSupport.Save(version);
            }

            await this.reconcileStageRows(version.ID, normalized.Stages, provider, user);

            return {
                Plan: {
                    Stages: normalized.Stages,
                    DecisionMode: version.DecisionMode,
                    AIPreReviewOnSubmit: Boolean(version.AIPreReviewOnSubmit),
                },
            };
        });
    }

    private normalizeAndValidate(input: SaveStagePlanInput): {
        Stages: StagePlanStageDto[];
        DecisionMode: DecisionMode;
        AIPreReviewOnSubmit: boolean;
    } {
        if (!isDecisionMode(input.DecisionMode)) {
            OperationSupport.Refuse('Choose a valid decision mode.');
        }
        if (typeof input.AIPreReviewOnSubmit !== 'boolean') {
            OperationSupport.Refuse('Choose whether to run the AI pre-review on submission.');
        }
        if (!Array.isArray(input.Stages)) {
            OperationSupport.Refuse('Choose valid optional stages.');
        }

        const byCode = new Map<OptionalStage, StagePlanStageDto>();
        for (const item of input.Stages) {
            if (!isOptionalStage(item?.StageCode)) {
                OperationSupport.Refuse('Choose valid optional stages.');
            }
            if (byCode.has(item.StageCode)) {
                OperationSupport.Refuse(`Duplicate stage ${item.StageCode} in stage plan.`);
            }
            const windowDays =
                item.StageCode === 'Response to Report' ? (item.WindowDays ?? null) : null;
            byCode.set(item.StageCode, { StageCode: item.StageCode, WindowDays: windowDays });
        }

        const ordered: StagePlanStageDto[] = [];
        for (const code of OPTIONAL_STAGES_ORDER) {
            const entry = byCode.get(code);
            if (entry != null) {
                ordered.push(entry);
            }
        }
        return {
            Stages: ordered,
            DecisionMode: input.DecisionMode,
            AIPreReviewOnSubmit: input.AIPreReviewOnSubmit,
        };
    }

    private async loadVersionForUpdate(
        versionID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<VersionEntity | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<VersionEntity>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ID = '${EscapeSQLString(versionID)}'`,
                ResultType: 'entity_object',
                MaxRows: 1,
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Reading program version failed: ${res.ErrorMessage ?? 'unknown'}`);
        }
        return res.Results[0] ?? null;
    }

    private async reconcileStageRows(
        versionID: string,
        desired: readonly StagePlanStageDto[],
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<void> {
        const res = await RunView.FromMetadataProvider(provider).RunView<VersionStageEntity>(
            {
                EntityName: CredentialingEntity.ProgramVersionStage,
                ExtraFilter: `ProgramVersionID = '${EscapeSQLString(versionID)}'`,
                ResultType: 'entity_object',
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Reading stage plan rows failed: ${res.ErrorMessage ?? 'unknown'}`);
        }

        const existing = res.Results ?? [];
        const desiredByCode = new Map<OptionalStage, StagePlanStageDto>(
            desired.map((stage) => [stage.StageCode, stage]),
        );

        for (const row of existing) {
            if (!desiredByCode.has(row.StageCode)) {
                if (!(await row.Delete())) {
                    OperationSupport.Refuse(
                        row.LatestResult?.CompleteMessage || `Failed to remove ${row.StageCode} stage.`,
                    );
                }
            }
        }

        const existingByCode = new Map<OptionalStage, VersionStageEntity>();
        for (const row of existing) {
            if (desiredByCode.has(row.StageCode)) {
                existingByCode.set(row.StageCode, row);
            }
        }

        for (const stage of desired) {
            const current = existingByCode.get(stage.StageCode);
            if (current != null) {
                if (current.WindowDays !== stage.WindowDays) {
                    current.WindowDays = stage.WindowDays;
                    await OperationSupport.Save(current);
                }
            } else {
                const created = await OperationSupport.NewRecord<VersionStageEntity>(
                    provider,
                    CredentialingEntity.ProgramVersionStage,
                    user,
                );
                created.ProgramVersionID = versionID;
                created.StageCode = stage.StageCode;
                created.WindowDays = stage.WindowDays;
                await OperationSupport.Save(created);
            }
        }
    }
}
