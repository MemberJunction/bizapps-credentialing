import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CompleteStaffTaskOperation,
    EndHookRunOperation,
    OverrideCheckOperation,
    RunStageHooksOperation,
    type DetailCheckView,
    type DetailHookRunView,
    type DetailStaffTaskView,
} from '@mj-biz-apps/credentialing-core';
import { ChecksPanelComponent } from '../checks-panel.component';
import { ChecksPanelModel } from '../checks-panel.model';

function makeCheck(overrides: Partial<DetailCheckView> = {}): DetailCheckView {
    return {
        ID: 'CHK-1',
        Name: 'License Registry Check',
        StageCode: 'In Review',
        Result: 'Passed',
        Summary: 'Active license verified.',
        RecordedAt: '2026-11-19T12:00:00.000Z',
        OverriddenAt: null,
        OverrideReason: null,
        ...overrides,
    };
}

function makeRun(overrides: Partial<DetailHookRunView> = {}): DetailHookRunView {
    return {
        ID: 'RUN-1',
        HookName: 'License Registry Check',
        Status: 'Complete',
        StartedAt: '2026-11-19T11:59:00.000Z',
        FinishedAt: '2026-11-19T12:00:00.000Z',
        Note: null,
        ...overrides,
    };
}

function makeTask(overrides: Partial<DetailStaffTaskView> = {}): DetailStaffTaskView {
    return {
        ID: 'TSK-1',
        Name: 'Verify board charter',
        Instructions: 'Check attached minutes.',
        DueAt: '2026-11-25T00:00:00.000Z',
        Status: 'Open',
        ...overrides,
    };
}

function createComponent(): ChecksPanelComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new ChecksPanelComponent());
}

describe('ChecksPanelModel.Rows', () => {
    it('maps Passed, Needs Review, Failed, and Overridden checks to row states and CanOverride', () => {
        const rows = ChecksPanelModel.Rows(
            [
                makeCheck({ ID: 'c1', Name: 'Check A', Result: 'Passed', Summary: 'Verified.' }),
                makeCheck({ ID: 'c2', Name: 'Check B', Result: 'Needs Review', Summary: 'Manual review needed.' }),
                makeCheck({ ID: 'c3', Name: 'Check C', Result: 'Failed', Summary: 'Expired credential.' }),
                makeCheck({
                    ID: 'c4',
                    Name: 'Check D',
                    Result: 'Failed',
                    Summary: 'Expired credential.',
                    OverriddenAt: '2026-11-19T13:00:00.000Z',
                    OverrideReason: 'Renewal receipt uploaded.',
                }),
            ],
            [],
        );

        expect(rows).toEqual([
            { Label: 'Check A', State: 'ok', Detail: 'Verified.', CanOverride: false },
            { Label: 'Check B', State: 'warn', Detail: 'Manual review needed.', CanOverride: true },
            { Label: 'Check C', State: 'bad', Detail: 'Expired credential.', CanOverride: true },
            { Label: 'Check D', State: 'ok', Detail: 'Overridden: Renewal receipt uploaded.', CanOverride: false },
        ]);
    });

    it('maps Running hook runs to running state, deduplicates finished runs that have a check, and excludes Superseded runs', () => {
        const rows = ChecksPanelModel.Rows(
            [makeCheck({ ID: 'c1', Name: 'Gate Hook', Result: 'Passed', Summary: 'All good.' })],
            [
                makeRun({ ID: 'r1', HookName: 'Gate Hook', Status: 'Complete' }),
                makeRun({ ID: 'r2', HookName: 'Live Flow Agent', Status: 'Running', FinishedAt: null, Note: null }),
                makeRun({ ID: 'r3', HookName: 'Old Run', Status: 'Superseded', Note: 'Superseded by a later stage entry.' }),
                makeRun({ ID: 'r4', HookName: 'Notify Webhook', Status: 'Failed', Note: 'HTTP 503' }),
            ],
        );

        expect(rows).toEqual([
            { Label: 'Live Flow Agent', State: 'running', Detail: 'Running...', CanOverride: false },
            { Label: 'Gate Hook', State: 'ok', Detail: 'All good.', CanOverride: false },
            { Label: 'Notify Webhook', State: 'bad', Detail: 'HTTP 503', CanOverride: false },
        ]);
    });

    it('shows Running when a hook is re-running even if an older check of the same name exists', () => {
        const rows = ChecksPanelModel.Rows(
            [makeCheck({ ID: 'c1', Name: 'Gate Hook', Result: 'Needs Review', Summary: 'Old run.' })],
            [makeRun({ ID: 'r2', HookName: 'Gate Hook', Status: 'Running', FinishedAt: null })],
        );

        expect(rows).toEqual([
            { Label: 'Gate Hook', State: 'running', Detail: 'Running...', CanOverride: false },
        ]);
    });
});

describe('ChecksPanelComponent', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('overrides a non-passing check after requiring a reason and emits Changed', async () => {
        const overrideSpy = vi.spyOn(OverrideCheckOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { OverriddenAt: '2026-11-19T14:00:00.000Z' },
        });
        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        comp.Checks = [makeCheck({ ID: 'CHK-WARN', Name: 'Gate Hook', Result: 'Needs Review', Summary: 'Review.' })];
        const changed = vi.fn();
        comp.Changed.subscribe(changed);

        const entry = comp.Entries[0];
        comp.OpenOverride(entry);
        expect(comp.OverridingCheckID).toBe('CHK-WARN');

        await comp.SubmitOverride();
        expect(comp.ErrorMessage).toBe('Give the reason for overriding this check.');
        expect(overrideSpy).not.toHaveBeenCalled();

        comp.OverrideReason = '  Board waiver granted.  ';
        await comp.SubmitOverride();
        expect(overrideSpy).toHaveBeenCalledWith(
            { ApplicationCheckID: 'CHK-WARN', Reason: 'Board waiver granted.' },
            expect.any(Object),
        );
        expect(comp.OverridingCheckID).toBeNull();
        expect(changed).toHaveBeenCalledTimes(1);
    });

    it('offers EndHookRun on a Running run and requires a reason', async () => {
        const endSpy = vi.spyOn(EndHookRunOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { HookRunID: 'RUN-LIVE', Status: 'Failed' },
        });
        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        comp.HookRuns = [makeRun({ ID: 'RUN-LIVE', HookName: 'Stuck Flow', Status: 'Running', FinishedAt: null })];
        const changed = vi.fn();
        comp.Changed.subscribe(changed);

        const entry = comp.Entries[0];
        expect(entry.CanEndRun).toBe(true);
        comp.OpenEndRun(entry);
        expect(comp.EndingRunID).toBe('RUN-LIVE');

        await comp.SubmitEndRun();
        expect(comp.ErrorMessage).toBe('Provide a reason before ending the hook run.');
        expect(endSpy).not.toHaveBeenCalled();

        comp.EndRunReason = 'Timed out waiting for external API.';
        await comp.SubmitEndRun();
        expect(endSpy).toHaveBeenCalledWith(
            { HookRunID: 'RUN-LIVE', Reason: 'Timed out waiting for external API.' },
            expect.any(Object),
        );
        expect(comp.EndingRunID).toBeNull();
        expect(changed).toHaveBeenCalledTimes(1);
    });

    it('offers RunStageHooks when HasMissingGateRun is true and calls RunStageHooksOperation', async () => {
        const runSpy = vi.spyOn(RunStageHooksOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { HookRunsStarted: 1 },
        });
        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        comp.HasMissingGateRun = true;
        const changed = vi.fn();
        comp.Changed.subscribe(changed);

        await comp.RunMissingStageHooks();
        expect(runSpy).toHaveBeenCalledWith({ ApplicationID: 'APP-1' }, expect.any(Object));
        expect(changed).toHaveBeenCalledTimes(1);
    });

    it('completes or rejects open staff tasks via CompleteStaffTaskOperation', async () => {
        const completeSpy = vi.spyOn(CompleteStaffTaskOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { StaffTaskID: 'TSK-1', Status: 'Done', CompletedAt: '2026-11-19T14:00:00.000Z' },
        });
        const comp = createComponent();
        comp.ApplicationID = 'APP-1';
        comp.StaffTasks = [
            makeTask({ ID: 'TSK-1', Status: 'Open' }),
            makeTask({ ID: 'TSK-2', Status: 'Done' }),
        ];
        const changed = vi.fn();
        comp.Changed.subscribe(changed);

        expect(comp.OpenStaffTasks.map((t) => t.ID)).toEqual(['TSK-1']);
        comp.SetTaskNote('TSK-1', 'Verified charter on file.');
        await comp.CompleteTask(comp.OpenStaffTasks[0], 'Done');

        expect(completeSpy).toHaveBeenCalledWith(
            { StaffTaskID: 'TSK-1', Outcome: 'Done', Note: 'Verified charter on file.' },
            expect.any(Object),
        );
        expect(changed).toHaveBeenCalledTimes(1);
    });
});
