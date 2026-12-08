import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi, type MockInstance } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingStandardEntity } from '@mj-biz-apps/credentialing-entities';
import { LoadedEntity } from '../../../__tests__/support/TestDoubles';
import { StandardEditorComponent } from '../standard-editor.component';

function createEditor(): StandardEditorComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new StandardEditorComponent());
}

const ASSESSMENT_TIMINGS = ['Before Submission', 'During Review'];

/**
 * A real Standard entity holding the editor's fields, as an unsaved, dirty record would be (IsSaved spied false), with
 * its Save spied to succeed.
 */
function makeStandard(overrides: {
    ResponseType?: string;
    AssessmentTiming?: 'Before Submission' | 'During Review' | null;
    PassingScore?: number | null;
} = {}, valueLists: Record<string, string[]> = {}): { standard: mjBizAppsCredentialingStandardEntity; save: MockInstance<mjBizAppsCredentialingStandardEntity['Save']> } {
    const standard = LoadedEntity(
        mjBizAppsCredentialingStandardEntity,
        CredentialingEntity.Standard,
        {
            ID: 'S1111111-1111-1111-1111-111111111111',
            Code: 'A.1',
            Statement: 'Complete the practical exam.',
            ResponseType: overrides.ResponseType ?? 'Assessment',
            AssessmentTiming: overrides.AssessmentTiming ?? null,
            PassingScore: overrides.PassingScore ?? null,
            RubricID: null,
            SectionID: null,
            ProgramVersionID: null,
            Sequence: 0,
            IsNewForVersion: false,
        },
        { AssessmentTiming: ASSESSMENT_TIMINGS, ...valueLists },
    );
    vi.spyOn(standard, 'IsSaved', 'get').mockReturnValue(false);
    const save = vi.spyOn(standard, 'Save').mockResolvedValue(true);
    return { standard, save };
}

describe('StandardEditorComponent (Assessment fields)', () => {
    it('refuses saving an Assessment standard without AssessmentTiming', async () => {
        const editor = createEditor();
        editor.CanAuthor = true;
        const { standard, save } = makeStandard({ AssessmentTiming: null });
        editor.Standard = standard;

        await editor.Save();

        expect(save).not.toHaveBeenCalled();
        expect(editor.ErrorField).toBe('AssessmentTiming');
        expect(editor.ErrorMessage).toBe(
            'Choose when this assessment is completed (Before Submission or During Review).',
        );
    });

    it('refuses saving when PassingScore is outside 0 to 1', async () => {
        const editor = createEditor();
        editor.CanAuthor = true;
        const { standard, save } = makeStandard({ AssessmentTiming: 'Before Submission', PassingScore: 1.5 });
        editor.Standard = standard;

        await editor.Save();

        expect(save).not.toHaveBeenCalled();
        expect(editor.ErrorField).toBe('PassingScore');
        expect(editor.ErrorMessage).toBe('Passing score must be between 0 and 1.');
    });

    it('clears AssessmentTiming and PassingScore when switching away from Assessment', () => {
        const editor = createEditor();
        editor.CanAuthor = true;
        const { standard } = makeStandard({
            ResponseType: 'Narrative',
            AssessmentTiming: 'Before Submission',
            PassingScore: 0.75,
        });
        editor.Standard = standard;

        editor.OnResponseTypeChanged('Narrative');

        expect(standard.AssessmentTiming).toBeNull();
        expect(standard.PassingScore).toBeNull();
    });

    it('defaults new standards to Narrative rather than alphabetically-first Assessment', async () => {
        const editor = createEditor();
        const { standard } = makeStandard({ ResponseType: '' }, { ResponseType: ['Assessment', 'Attestation', 'Evidence', 'Narrative'] });
        vi.spyOn(standard, 'NewRecord').mockReturnValue(true);
        const provider = new EntitiesOnlyProvider([], new UserInfo(undefined, { ID: 'U-1' }));
        vi.spyOn(provider, 'GetEntityObject').mockResolvedValue(standard);
        editor.Provider = provider;
        editor.NewStandard = { SectionID: 'SEC-1', VersionID: 'VER-1', Sequence: 1 };

        await vi.waitFor(() => expect(editor.Standard).not.toBeNull());
        expect(editor.Standard?.ResponseType).toBe('Narrative');
    });
});
