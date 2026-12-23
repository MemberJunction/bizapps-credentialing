import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { RunView, UserInfo, type IMetadataProvider, type RunViewParams, type RunViewResult } from '@memberjunction/core';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';

vi.mock('@memberjunction/generic-database-provider', () => ({
    UserCache: { Instance: { GetSystemUser: () => new UserInfo(null, { ID: 'system', UserRoles: [] }) } },
}));
/** The sweep reaches the SQL Server provider only through code these tests replace. */
vi.mock('@memberjunction/sqlserver-dataprovider', () => ({ SQLServerDataProvider: class {} }));

const { HookRuns } = await import('../hooks/HookRuns.js');
const { HookGraphs } = await import('../hooks/HookGraphs.js');
const { CredentialingServices } = await import('../services/CredentialingServices.js');

const NOW = new Date('2026-01-10T12:00:00Z');
const LIMITED_HOOK = 'A0000000-0000-4000-8000-000000000001';
const OPEN_HOOK = 'a0000000-0000-4000-8000-000000000002';
const provider = {} as Partial<IMetadataProvider> as IMetadataProvider;

interface RunRow {
    ID: string;
    ProgramVersionHookID: string;
    ApplicationID: string | null;
    SubjectID: string;
    Status: string;
    ParentTaskID: string | null;
    StartedAt: string;
}

const state = { runs: [] as RunRow[], failing: '' };
let finish: MockInstance<typeof HookRuns.Finish>;
let cancel: MockInstance<typeof HookGraphs.Cancel>;

function runRow(suffix: string, overrides: Partial<RunRow> = {}): RunRow {
    return {
        ID: `d0000000-0000-4000-8000-00000000000${suffix}`,
        ProgramVersionHookID: LIMITED_HOOK.toLowerCase(),
        ApplicationID: null,
        SubjectID: 'b0000000-0000-4000-8000-000000000001',
        Status: 'Running',
        ParentTaskID: `f0000000-0000-4000-8000-00000000000${suffix}`,
        StartedAt: '2026-01-10T09:00:00Z',
        ...overrides,
    };
}

/** Answers the reads the sweep makes: the running runs or one run by ID, and the hooks named by ID. */
function answer(params: RunViewParams): RunViewResult {
    const filter = String(params.ExtraFilter);
    if (params.EntityName === state.failing) {
        return { Success: false, Results: [], ErrorMessage: 'the read failed' } as Partial<RunViewResult> as RunViewResult;
    }
    const hooks = [
        { ID: LIMITED_HOOK, Name: 'Sanctions screen', HookPoint: 'Gate', StageCode: 'In Review', OnFailure: 'Hold', TimeoutHours: 2 },
        { ID: OPEN_HOOK, Name: 'Welcome note', HookPoint: 'On Enter', StageCode: 'In Review', OnFailure: 'Hold', TimeoutHours: null },
    ];
    const rows =
        params.EntityName === CredentialingEntity.HookRun
            ? state.runs.filter((r) => (filter.startsWith('ID =') ? filter.includes(r.ID) : r.Status === 'Running'))
            : hooks.filter((h) => filter.toLowerCase().includes(h.ID.toLowerCase()) && (h.TimeoutHours != null || !filter.includes('TimeoutHours IS NOT NULL')));
    return { Success: true, Results: rows } as Partial<RunViewResult> as RunViewResult;
}

beforeEach(() => {
    state.runs = [];
    state.failing = '';
    vi.spyOn(RunView, 'FromMetadataProvider').mockReturnValue({ RunView: async (params: RunViewParams) => answer(params) } as Partial<RunView> as RunView);
    finish = vi.spyOn(HookRuns, 'Finish').mockResolvedValue({ AlreadyTerminal: false });
    cancel = vi.spyOn(HookGraphs, 'Cancel').mockResolvedValue();
});
afterEach(() => vi.restoreAllMocks());

describe('HookRuns.EndOverdue', () => {
    it('fails an overdue run with the time limit as its reason and cancels its graph', async () => {
        const overdue = runRow('1');
        state.runs = [overdue];
        expect(await HookRuns.EndOverdue(provider, NOW)).toBe(1);
        expect(finish).toHaveBeenCalledTimes(1);
        expect(finish.mock.calls[0][0]).toMatchObject({ HookRunID: overdue.ID, Outcome: 'Failed' });
        expect(finish.mock.calls[0][0].Error).toContain('time limit of 2 hours');
        expect(cancel.mock.calls.map((c) => c[0])).toEqual([overdue.ParentTaskID]);
    });

    it('leaves a run inside its limit, and a run whose hook has none', async () => {
        state.runs = [runRow('1', { StartedAt: '2026-01-10T10:00:01Z' }), runRow('2', { ProgramVersionHookID: OPEN_HOOK })];
        expect(await HookRuns.EndOverdue(provider, NOW)).toBe(0);
        expect(finish).not.toHaveBeenCalled();
    });

    it('does not cancel or count a run that finished first', async () => {
        state.runs = [runRow('1')];
        finish.mockResolvedValue({ AlreadyTerminal: true });
        expect(await HookRuns.EndOverdue(provider, NOW)).toBe(0);
        expect(cancel).not.toHaveBeenCalled();
    });

    it('ends the other runs when one cannot be ended', async () => {
        state.runs = [runRow('1'), runRow('2')];
        finish.mockRejectedValueOnce(new Error('lock timeout'));
        expect(await HookRuns.EndOverdue(provider, NOW)).toBe(1);
        expect(finish).toHaveBeenCalledTimes(2);
    });

    it('ends a run that was never linked to a graph', async () => {
        state.runs = [runRow('1', { ParentTaskID: null })];
        expect(await HookRuns.EndOverdue(provider, NOW)).toBe(1);
        expect(cancel).not.toHaveBeenCalled();
    });

    it.each([CredentialingEntity.HookRun, CredentialingEntity.ProgramVersionHook])('throws when reading %s fails, and ends nothing', async (entity) => {
        state.runs = [runRow('1')];
        state.failing = entity;
        await expect(HookRuns.EndOverdue(provider, NOW)).rejects.toThrow('the read failed');
        expect(finish).not.toHaveBeenCalled();
    });
});

describe('HookRuns.EndIfOverdue', () => {
    it('ignores a run that is unknown or already ended', async () => {
        state.runs = [runRow('1', { Status: 'Complete' })];
        expect(await HookRuns.EndIfOverdue(state.runs[0].ID, provider, NOW)).toBe(false);
        expect(await HookRuns.EndIfOverdue('d0000000-0000-4000-8000-0000000000ff', provider, NOW)).toBe(false);
        expect(finish).not.toHaveBeenCalled();
    });
});

it('runs as a step of the server sweep', async () => {
    const { LoadBizAppsCredentialingEntitiesServer } = await import('../index.js');
    LoadBizAppsCredentialingEntitiesServer();
    expect(CredentialingServices.SweepSteps.map((s) => s.Name)).toContain('HookRuns.EndOverdue');
});
