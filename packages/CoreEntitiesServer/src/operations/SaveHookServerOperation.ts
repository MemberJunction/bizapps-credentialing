import {
    BaseRemotableOperation,
    RunView,
    type IMetadataProvider,
    type UserInfo,
} from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_INTERNAL_ACTION_NAMES,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    HOOKABLE_STAGES,
    HookRules,
    NOT_FOUND_REASON,
    SaveHookOperation,
    type SaveHookInput,
    type SaveHookOutput,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ParentVersionLoader } from '../guards/ParentVersionLoader.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';

type HookEntity = mjBizAppsCredentialingProgramVersionHookEntity;
type VersionEntity = mjBizAppsCredentialingProgramVersionEntity;

const DRAFT_ONLY_REASON = 'Only a draft version can be changed.';
const INTERNAL_ACTION_NAMES = new Set<string>(CREDENTIALING_INTERNAL_ACTION_NAMES);
const VALID_HOOK_STAGES = new Set<string>(HOOKABLE_STAGES);

type HookStageCode = NonNullable<HookEntity['StageCode']>;

function isHookStageCode(code: unknown): code is HookStageCode {
    return typeof code === 'string' && VALID_HOOK_STAGES.has(code);
}

interface RawActionTargetRow {
    ID: string;
    Name: string;
    Status: string;
}

interface RawAgentTargetRow {
    ID: string;
    Status: string;
}

/**
 * Server body of `Credentialing.SaveHook`: creates or updates one `ProgramVersionHook`
 * on a Draft program version, validating stage/timeout rules and target Active status.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveHook)
export class SaveHookServerOperation extends SaveHookOperation {
    protected override async Authorize(_input: SaveHookInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SaveHookInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SaveHookOutput> {
        if (!IsValidUUID(input.ProgramVersionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        return OperationWrite.Run(provider, async (scope) => {
            const summary = await ParentVersionLoader.LoadVersion(input.ProgramVersionID, user, provider);
            if (summary == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            await AuthoringLock.ForProgram(summary.ProgramID, provider, user);
            await AuthoringLock.ForVersion(summary.ID, provider, user);

            const version = await this.loadVersion(summary.ID, provider, user);
            if (version == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (version.Status !== 'Draft') {
                OperationSupport.Refuse(DRAFT_ONLY_REASON);
            }

            const existing = await this.loadExistingIfUpdating(input.HookID, version.ID, provider, user);

            const normalizedName = (input.Name ?? '').trim();
            const validation = HookRules.ValidateBinding({
                Name: normalizedName,
                StageCode: input.StageCode ?? null,
                HookPoint: input.HookPoint,
                TargetKind: input.TargetKind,
                TargetID: input.TargetID ?? '',
                IsBlocking: Boolean(input.IsBlocking),
                TimeoutHours: input.TimeoutHours ?? null,
                OnFailure: input.OnFailure,
                Sequence: input.Sequence,
            });
            if (!validation.Allowed && 'Reason' in validation) {
                OperationSupport.Refuse(validation.Reason);
            }

            await this.verifyActiveTarget(input.TargetKind, input.TargetID, provider);

            const hook =
                existing ??
                (await OperationSupport.NewRecord<HookEntity>(
                    provider,
                    CredentialingEntity.ProgramVersionHook,
                    user,
                ));
            if (existing == null) {
                hook.ProgramVersionID = version.ID;
            }
            hook.Name = normalizedName;
            hook.StageCode = isHookStageCode(input.StageCode) ? input.StageCode : null;
            hook.HookPoint = input.HookPoint;
            hook.TargetKind = input.TargetKind;
            hook.ActionID = input.TargetKind === 'Action' ? input.TargetID : null;
            hook.AgentID = input.TargetKind === 'Agent' ? input.TargetID : null;
            hook.IsBlocking = Boolean(input.IsBlocking);
            hook.TimeoutHours = input.TimeoutHours ?? null;
            hook.OnFailure = input.OnFailure;
            hook.Sequence = input.Sequence;

            await scope.Save(hook);
            return { HookID: hook.ID };
        });
    }

    private async loadVersion(
        versionID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<VersionEntity | null> {
        const result = await RunView.FromMetadataProvider(provider).RunView<VersionEntity>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ID = '${EscapeSQLString(versionID)}'`,
                MaxRows: 1,
                ResultType: 'entity_object',
            },
            user,
        );
        if (!result.Success) {
            throw new Error(result.ErrorMessage || 'Failed to load program version.');
        }
        return result.Results[0] ?? null;
    }

    private async loadExistingIfUpdating(
        hookID: string | null,
        versionID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<HookEntity | null> {
        if (hookID == null) {
            return null;
        }
        if (!IsValidUUID(hookID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const hook = await provider.GetEntityObject<HookEntity>(CredentialingEntity.ProgramVersionHook, user);
        const loaded = await hook.Load(hookID);
        if (!loaded || !UUIDsEqual(hook.ProgramVersionID, versionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return hook;
    }

    private async verifyActiveTarget(
        targetKind: SaveHookInput['TargetKind'],
        targetID: string,
        provider: IMetadataProvider,
    ): Promise<void> {
        if (!IsValidUUID(targetID)) {
            OperationSupport.Refuse('Choose an active action or AI agent for this hook.');
        }
        const system = SystemUser.Get('Validating hook target status');
        const rv = RunView.FromMetadataProvider(provider);
        const quoted = EscapeSQLString(targetID);
        if (targetKind === 'Action') {
            const res = await rv.RunView<RawActionTargetRow>(
                {
                    EntityName: 'MJ: Actions',
                    ExtraFilter: `ID = '${quoted}'`,
                    Fields: ['ID', 'Name', 'Status'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                system,
            );
            if (!res.Success) {
                throw new Error(res.ErrorMessage || 'Failed to verify target action.');
            }
            const row = res.Results[0];
            if (!row || row.Status !== 'Active') {
                OperationSupport.Refuse('The selected action is not active and cannot be bound.');
            }
            if (INTERNAL_ACTION_NAMES.has(row.Name)) {
                OperationSupport.Refuse('Internal Credentialing hook actions cannot be bound as targets.');
            }
            return;
        }

        const res = await rv.RunView<RawAgentTargetRow>(
            {
                EntityName: 'MJ: AI Agents',
                ExtraFilter: `ID = '${quoted}'`,
                Fields: ['ID', 'Status'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(res.ErrorMessage || 'Failed to verify target AI agent.');
        }
        const row = res.Results[0];
        if (!row || row.Status !== 'Active') {
            OperationSupport.Refuse('The selected AI agent is not active and cannot be bound.');
        }
    }
}
