import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RunView, UserInfo, type IMetadataProvider, type RunViewResult } from '@memberjunction/core';
import { NOT_FOUND_REASON, type ApplicationActor } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingApplicationEntity, mjBizAppsCredentialingSubjectEntity } from '@mj-biz-apps/credentialing-entities';

const APPLICATION_ID = 'c0000000-0000-4000-8000-000000000001';
const SUBJECT_ID = 'b0000000-0000-4000-8000-000000000001';
const STAGE_CHANGE_ID = 'e0000000-0000-4000-8000-000000000001';

vi.mock('@memberjunction/generic-database-provider', () => ({
    UserCache: { Instance: { GetSystemUser: () => ({ ID: 'system', UserRoles: [] }) } },
}));
/** The operation reaches the SQL Server provider only through code these tests replace. */
vi.mock('@memberjunction/sqlserver-dataprovider', () => ({ SQLServerDataProvider: class {} }));

const { SubjectAccess } = await import('../guards/SubjectAccess.js');
const { HookRuns } = await import('../hooks/HookRuns.js');
const { RunStageHooksServerOperation } = await import('../operations/RunStageHooksServerOperation.js');

const state = { actor: 'Staff' as ApplicationActor | null };
const provider = {} as Partial<IMetadataProvider> as IMetadataProvider;
const staff = new UserInfo(null, { ID: '0d000000-0000-4000-8000-00000000000d', UserRoles: [{ Role: 'Credentialing Staff' }] });

beforeEach(() => {
    state.actor = 'Staff';
    vi.restoreAllMocks();
    const application = { ID: APPLICATION_ID, SubjectID: SUBJECT_ID } as Partial<mjBizAppsCredentialingApplicationEntity> as mjBizAppsCredentialingApplicationEntity;
    const subject = { ID: SUBJECT_ID } as Partial<mjBizAppsCredentialingSubjectEntity> as mjBizAppsCredentialingSubjectEntity;
    vi.spyOn(SubjectAccess, 'OwnedApplication').mockResolvedValue(application);
    vi.spyOn(SubjectAccess, 'Subject').mockResolvedValue(subject);
    vi.spyOn(SubjectAccess, 'ActorFor').mockImplementation(async () => state.actor);
    vi.spyOn(HookRuns, 'RunForTrigger').mockResolvedValue({ HookRunsStarted: 2 });
    const latest = { Success: true, Results: [{ ID: STAGE_CHANGE_ID }] } as Partial<RunViewResult<{ ID: string }>> as RunViewResult<{ ID: string }>;
    vi.spyOn(RunView, 'FromMetadataProvider').mockReturnValue({ RunView: async () => latest } as Partial<RunView> as RunView);
});

function run(): ReturnType<InstanceType<typeof RunStageHooksServerOperation>['ExecuteServer']> {
    return new RunStageHooksServerOperation().ExecuteServer({ ApplicationID: APPLICATION_ID }, { provider, user: staff, emitProgress: () => undefined });
}

describe('RunStageHooksServerOperation', () => {
    it('re-runs the latest stage change\'s hooks for staff of the subject\'s accrediting organization', async () => {
        const out = await run();
        expect(out.Success, out.ErrorMessage).toBe(true);
        expect(out.Output).toEqual({ HookRunsStarted: 2 });
        expect(HookRuns.RunForTrigger).toHaveBeenCalledTimes(1);
    });

    it('refuses as not found a staff user who reaches the application only as a contact of its subject', async () => {
        state.actor = 'Applicant';
        const out = await run();
        expect(out.Success).toBe(false);
        expect(out.ErrorMessage).toBe(NOT_FOUND_REASON);
        expect(HookRuns.RunForTrigger).not.toHaveBeenCalled();
    });

    it('refuses as not found a staff user with no standing on the subject', async () => {
        state.actor = null;
        const out = await run();
        expect(out.Success).toBe(false);
        expect(out.ErrorMessage).toBe(NOT_FOUND_REASON);
        expect(HookRuns.RunForTrigger).not.toHaveBeenCalled();
    });
});
