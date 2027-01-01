import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SaveProgramOutcomesOperation } from '@mj-biz-apps/credentialing-core';
import { ProgramOutcomesComponent } from '../outcomes.component';
import type { OutcomeRow } from '../studio-data';

function createOutcomesComponent(): ProgramOutcomesComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new ProgramOutcomesComponent());
}

const OUTCOMES: OutcomeRow[] = [
    { ID: 'OUT-1', Code: 'accredited', Label: 'Accredited', Disposition: 'Approved', Standing: 'Full', RequiresConditions: false, Sequence: 1, IsActive: true },
    { ID: 'OUT-2', Code: 'accredited-with-conditions', Label: 'Accredited with conditions', Disposition: 'Approved', Standing: 'Conditional', RequiresConditions: true, Sequence: 2, IsActive: true },
    { ID: 'OUT-3', Code: 'deferred', Label: 'Deferred', Disposition: 'Deferred', Standing: null, RequiresConditions: false, Sequence: 3, IsActive: true },
    { ID: 'OUT-4', Code: 'denied', Label: 'Denied', Disposition: 'Denied', Standing: null, RequiresConditions: false, Sequence: 4, IsActive: true },
];

describe('ProgramOutcomesComponent', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('initializes draft rows, lets staff add and reorder outcomes, and saves via SaveProgramOutcomesOperation', async () => {
        const saveSpy = vi.spyOn(SaveProgramOutcomesOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: {
                Outcomes: [
                    { OutcomeID: 'OUT-1', Code: 'accredited', Label: 'Full Accreditation', Disposition: 'Approved', Standing: 'Full', RequiresConditions: false, Sequence: 1, IsActive: true, InUse: false },
                    { OutcomeID: 'OUT-2', Code: 'accredited-with-conditions', Label: 'Accredited with conditions', Disposition: 'Approved', Standing: 'Conditional', RequiresConditions: true, Sequence: 2, IsActive: true, InUse: false },
                    { OutcomeID: 'OUT-3', Code: 'deferred', Label: 'Deferred', Disposition: 'Deferred', Standing: null, RequiresConditions: false, Sequence: 3, IsActive: true, InUse: false },
                    { OutcomeID: 'OUT-4', Code: 'denied', Label: 'Denied', Disposition: 'Denied', Standing: null, RequiresConditions: false, Sequence: 4, IsActive: true, InUse: false },
                    { OutcomeID: 'OUT-5', Code: 'provisional', Label: 'Provisional Accreditation', Disposition: 'Approved', Standing: 'Conditional', RequiresConditions: true, Sequence: 5, IsActive: true, InUse: false },
                ],
            },
        });

        const component = createOutcomesComponent();
        component.ProgramID = 'PROG-1';
        component.Outcomes = OUTCOMES;

        expect(component.Rows).toHaveLength(4);
        component.Rows[0].Label = 'Full Accreditation';

        component.AddOutcome();
        const added = component.Rows[component.Rows.length - 1];
        expect(added.OutcomeID).toBeNull();
        added.Code = 'provisional';
        added.Label = 'Provisional Accreditation';
        added.Disposition = 'Approved';
        added.Standing = 'Conditional';
        added.RequiresConditions = true;

        component.MoveRow(1, -1);
        expect(component.Rows[0].Code).toBe('accredited-with-conditions');
        component.MoveRow(0, 1);
        expect(component.Rows[0].Code).toBe('accredited');

        await component.Save();

        expect(saveSpy).toHaveBeenCalledTimes(1);
        expect(saveSpy).toHaveBeenCalledWith(
            {
                ProgramID: 'PROG-1',
                Outcomes: expect.arrayContaining([
                    expect.objectContaining({ OutcomeID: 'OUT-1', Label: 'Full Accreditation' }),
                    expect.objectContaining({ OutcomeID: null, Code: 'provisional', Standing: 'Conditional', RequiresConditions: true }),
                ]),
            },
            expect.anything(),
        );
        expect(component.Notice).toContain('Saved');
    });

    it('rejects saving when validation fails without calling the server', async () => {
        const saveSpy = vi.spyOn(SaveProgramOutcomesOperation.prototype, 'Execute');
        const component = createOutcomesComponent();
        component.ProgramID = 'PROG-1';
        component.Outcomes = OUTCOMES;
        component.Rows[0].Label = '   ';

        await component.Save();

        expect(saveSpy).not.toHaveBeenCalled();
        expect(component.ErrorMessage.length).toBeGreaterThan(0);
    });
});
