import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    DeleteHookOperation,
    ListHookTargetsOperation,
    SaveHookOperation,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingProgramVersionEntity } from '@mj-biz-apps/credentialing-entities';
import { HooksComponent } from '../hooks.component';

function createComponent(): HooksComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new HooksComponent());
}

describe('HooksComponent', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('offers no Draft or terminal stage in StageOptions', () => {
        const comp = createComponent();
        expect(comp.StageOptions).not.toContain('Draft');
        expect(comp.StageOptions).not.toContain('Info Requested');
        expect(comp.StageOptions).not.toContain('Decided');
        expect(comp.StageOptions).not.toContain('Closed');
        expect(comp.StageOptions).not.toContain('Withdrawn');
        expect(comp.StageOptions).toContain('In Review');
        expect(comp.StageOptions).toContain('Committee');
    });

    it('loads active Actions and Agents on Draft and refuses Gate without stage or time limit', async () => {
        const listSpy = vi.spyOn(ListHookTargetsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: {
                Actions: [{ ID: 'ACT-1', Name: 'Run Check', Description: 'External check' }],
                Agents: [{ ID: 'AGT-1', Name: 'Flow Checker', Description: 'Flow agent', IsFlow: true }],
            },
        });
        const saveSpy = vi.spyOn(SaveHookOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { HookID: 'HK-1' },
        });

        const comp = createComponent();
        comp.Version = { ID: 'VER-1', Status: 'Draft' } as mjBizAppsCredentialingProgramVersionEntity;
        await vi.waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));

        expect(comp.CanEdit).toBe(true);
        comp.OpenNewHook();
        comp.Form.Name = 'License Gate';
        comp.Form.HookPoint = 'Gate';
        comp.Form.StageCode = null;
        comp.Form.TargetKind = 'Agent';
        comp.Form.TargetID = 'AGT-1';
        comp.Form.TimeoutHours = null;

        await comp.SaveHook();
        expect(comp.ErrorMessage).toBe('Choose the stage this check guards.');
        expect(saveSpy).not.toHaveBeenCalled();

        comp.Form.StageCode = 'In Review';
        await comp.SaveHook();
        expect(comp.ErrorMessage).toBe('Give this check a time limit so the stage can never be stuck.');
        expect(saveSpy).not.toHaveBeenCalled();

        comp.Form.TimeoutHours = 24;
        const changed = vi.fn();
        comp.Changed.subscribe(changed);
        await comp.SaveHook();

        expect(saveSpy).toHaveBeenCalledWith(
            {
                ProgramVersionID: 'VER-1',
                HookID: null,
                Name: 'License Gate',
                StageCode: 'In Review',
                HookPoint: 'Gate',
                TargetKind: 'Agent',
                TargetID: 'AGT-1',
                IsBlocking: true,
                TimeoutHours: 24,
                OnFailure: 'Hold',
                Sequence: 1,
            },
            expect.any(Object),
        );
        expect(changed).toHaveBeenCalledWith('VER-1');
    });

    it('deletes a hook on Draft and prevents editing on Active versions', async () => {
        vi.spyOn(ListHookTargetsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { Actions: [], Agents: [] },
        });
        const deleteSpy = vi.spyOn(DeleteHookOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { HookID: 'HK-1' },
        });

        const comp = createComponent();
        comp.Version = { ID: 'VER-1', Status: 'Draft' } as mjBizAppsCredentialingProgramVersionEntity;
        comp.Hooks = [
            {
                ID: 'HK-1',
                ProgramVersionID: 'VER-1',
                Name: 'License Gate',
                StageCode: 'In Review',
                HookPoint: 'Gate',
                TargetKind: 'Agent',
                ActionID: null,
                AgentID: 'AGT-1',
                Action: null,
                Agent: 'Flow Checker',
                IsBlocking: true,
                TimeoutHours: 24,
                OnFailure: 'Hold',
                Sequence: 1,
            },
        ];

        const changed = vi.fn();
        comp.Changed.subscribe(changed);
        await comp.DeleteHook(comp.VersionHooks[0]);
        expect(deleteSpy).toHaveBeenCalledWith({ HookID: 'HK-1' }, expect.any(Object));
        expect(changed).toHaveBeenCalledWith('VER-1');

        comp.Version = { ID: 'VER-1', Status: 'Active' } as mjBizAppsCredentialingProgramVersionEntity;
        expect(comp.CanEdit).toBe(false);
    });
});
