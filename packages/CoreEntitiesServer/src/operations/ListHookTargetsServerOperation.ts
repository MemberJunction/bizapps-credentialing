import {
    BaseRemotableOperation,
    RunView,
    type IMetadataProvider,
    type UserInfo,
} from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_INTERNAL_ACTION_NAMES,
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    ListHookTargetsOperation,
    type HookTargetActionView,
    type HookTargetAgentView,
    type ListHookTargetsInput,
    type ListHookTargetsOutput,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';

const INTERNAL_ACTION_NAMES = new Set<string>(CREDENTIALING_INTERNAL_ACTION_NAMES);

interface RawActionRow {
    ID: string;
    Name: string;
    Description: string | null;
}

interface RawAgentRow {
    ID: string;
    Name: string;
    Description: string | null;
    Type: string | null;
}

/**
 * Server body of `Credentialing.ListHookTargets`: lists active platform Actions (excluding
 * Credentialing's own hook infrastructure Actions) and active AI Agents for staff.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ListHookTargets)
export class ListHookTargetsServerOperation extends ListHookTargetsOperation {
    protected override async Authorize(_input: ListHookTargetsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        _input: ListHookTargetsInput,
        provider: IMetadataProvider,
        _user: UserInfo,
    ): Promise<ListHookTargetsOutput> {
        const system = SystemUser.Get('Listing active hook targets');
        const rv = RunView.FromMetadataProvider(provider);
        const [actionsRes, agentsRes] = await Promise.all([
            rv.RunView<RawActionRow>(
                {
                    EntityName: 'MJ: Actions',
                    ExtraFilter: `Status = 'Active'`,
                    Fields: ['ID', 'Name', 'Description'],
                    OrderBy: 'Name ASC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                system,
            ),
            rv.RunView<RawAgentRow>(
                {
                    EntityName: 'MJ: AI Agents',
                    ExtraFilter: `Status = 'Active'`,
                    Fields: ['ID', 'Name', 'Description', 'Type'],
                    OrderBy: 'Name ASC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                system,
            ),
        ]);

        if (!actionsRes.Success) {
            throw new Error(actionsRes.ErrorMessage || 'Failed to list active actions.');
        }
        if (!agentsRes.Success) {
            throw new Error(agentsRes.ErrorMessage || 'Failed to list active AI agents.');
        }

        const actions: HookTargetActionView[] = (actionsRes.Results ?? [])
            .filter((row) => !INTERNAL_ACTION_NAMES.has(row.Name))
            .map((row) => ({
                ID: row.ID,
                Name: row.Name,
                Description: row.Description ?? '',
            }));

        const agents: HookTargetAgentView[] = (agentsRes.Results ?? []).map((row) => ({
            ID: row.ID,
            Name: row.Name,
            Description: row.Description ?? '',
            IsFlow: (row.Type ?? '').trim().toLowerCase() === 'flow',
        }));

        return { Actions: actions, Agents: agents };
    }
}
