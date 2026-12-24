import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    DryRunBindingOperation,
    GetBindingsOperation,
    ReorderBindingsOperation,
    SaveBindingOperation,
    SetBindingStatusOperation,
    type BindingStandardView,
    type BindingView,
} from '@mj-biz-apps/credentialing-core';
import { AvailableStatusTransitions } from '../bindings-model';
import { BindingsPage } from '../bindings.page';

function createPage(): BindingsPage {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new BindingsPage());
}

function makeBinding(overrides: Partial<BindingView> = {}): BindingView {
    return {
        ResponseSourceID: 'B-1',
        Sentence: "1. Reads FirstName from People for the applicant's record and drafts an answer.",
        SourceType: 'Host Query',
        Mode: 'Prefill Only',
        Status: 'Proposed',
        Rank: 1,
        QueryID: 'Q-1',
        QueryName: 'People',
        ResultField: 'FirstName',
        PartyParameter: 'PartyID',
        DocumentRequirementID: null,
        DocumentRequirementName: null,
        LastDryRun: null,
        CanActivate: true,
        CannotActivateReason: null,
        ...overrides,
    };
}

function makeStandard(bindings: BindingView[] = [makeBinding()]): BindingStandardView {
    return {
        StandardID: 'STD-1',
        Code: '1.1',
        Statement: 'Applicant records first name.',
        IntakeMode: 'Prefill',
        Bindings: bindings,
    };
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('BindingsPage', () => {
    it('saves a new binding onto Proposed and closes the editor', async () => {
        const page = createPage();
        const std = makeStandard([]);
        page.Standards = [std];
        page.BindableQueries = [
            { QueryID: 'Q-1', Name: 'People', Description: null, Fields: ['FirstName'], Parameters: ['PartyID'] },
        ];
        const created = makeBinding({ ResponseSourceID: 'B-NEW' });
        vi.spyOn(SaveBindingOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: created,
        });

        page.OpenAddEditor(std);
        expect(page.Editor?.SourceType).toBe('Host Query');
        await page.SaveEditor();

        expect(page.Editor).toBeNull();
        expect(std.Bindings).toEqual([created]);
        expect(page.NoticeMessage).toContain('Proposed');
    });

    it('activates a Proposed binding and sets background prefill notice', async () => {
        const page = createPage();
        const b = makeBinding({ Status: 'Proposed' });
        const std = makeStandard([b]);
        page.Standards = [std];
        page.Versions = [{ ID: 'V-1', Label: '2026', Status: 'Active' }];
        page.CurrentVersionID = 'V-1';

        const active = makeBinding({ Status: 'Active' });
        vi.spyOn(SetBindingStatusOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: active,
        });

        const activate = AvailableStatusTransitions(b, 'Active')[0];
        await page.SetStatus(std, b, activate);

        expect(std.Bindings[0].Status).toBe('Active');
        expect(page.NoticeMessage).toContain('Draft applications');
    });

    it('reorders bindings using ReorderBindingsOperation', async () => {
        const page = createPage();
        const b1 = makeBinding({ ResponseSourceID: 'B-1', Rank: 1 });
        const b2 = makeBinding({ ResponseSourceID: 'B-2', Rank: 2 });
        const std = makeStandard([b1, b2]);
        page.Standards = [std];
        page.Versions = [{ ID: 'V-1', Label: '2026', Status: 'Active' }];
        page.CurrentVersionID = 'V-1';

        vi.spyOn(ReorderBindingsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { Bindings: [{ ...b2, Rank: 1 }, { ...b1, Rank: 2 }] },
        });

        await page.MoveBinding(std, 1, 'up');
        expect(std.Bindings.map((x) => x.ResponseSourceID)).toEqual(['B-2', 'B-1']);
    });

    it('runs DryRunBindingOperation and refreshes bindings', async () => {
        const page = createPage();
        const b = makeBinding();
        const std = makeStandard([b]);
        page.Standards = [std];
        page.CurrentVersionID = 'V-1';
        page.DryRunSubjects = [{ SubjectID: 'SUB-1', DisplayName: 'Ada Lovelace', ApplicationStatus: 'Draft' }];
        page.SelectedSubjectID = 'SUB-1';

        vi.spyOn(DryRunBindingOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { Outcome: 'Value Found', Value: 'Ada', Note: 'Returned FirstName = "Ada".' },
        });
        const withDryRun = makeBinding({
            LastDryRun: { At: '2026-11-18T12:00:00.000Z', Outcome: 'Value Found', Note: 'Returned FirstName = "Ada".' },
        });
        vi.spyOn(GetBindingsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { Standards: [makeStandard([withDryRun])] },
        });

        await page.RunDryRun(std, b);
        expect(page.LatestDryRunResult?.Value).toBe('Ada');
        expect(std.Bindings[0].LastDryRun?.Outcome).toBe('Value Found');
    });
});
