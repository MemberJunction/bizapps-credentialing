import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    GetOrganizationTemplatesOperation,
    SaveOrganizationTemplateOperation,
    type OrganizationTemplateView,
} from '@mj-biz-apps/credentialing-core';
import { TemplatesPanelComponent } from '../templates-panel.component';

function createPanel(): TemplatesPanelComponent {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new TemplatesPanelComponent());
}

const DEFAULT_LETTER: OrganizationTemplateView = {
    Kind: 'Decision Letter',
    Body: 'Dear {{SubjectName}}',
    DefaultBody: 'Dear {{SubjectName}}',
    IsCustom: false,
    AllowedPlaceholders: ['OrganizationName', 'SubjectName'],
    UpdatedAt: null,
};

describe('TemplatesPanelComponent', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('loads organization templates, saves updates, and surfaces validation refusal messages', async () => {
        vi.spyOn(GetOrganizationTemplatesOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { Templates: [DEFAULT_LETTER] },
        });
        const saveSpy = vi
            .spyOn(SaveOrganizationTemplateOperation.prototype, 'Execute')
            .mockResolvedValueOnce({
                Success: false,
                ResultCode: 'REFUSED',
                ErrorMessage: 'This template uses ReviewerSecret, which is not available.',
            })
            .mockResolvedValueOnce({
                Success: true,
                Output: {
                    ...DEFAULT_LETTER,
                    Body: 'Custom: {{OrganizationName}} -> {{SubjectName}}',
                    IsCustom: true,
                    UpdatedAt: '2026-11-18T12:00:00.000Z',
                },
            });

        const panel = createPanel();
        panel.OrganizationID = 'ORG-A';
        await vi.waitFor(() => expect(panel.Loading).toBe(false));
        expect(panel.Templates).toHaveLength(1);
        expect(panel.Templates[0].DraftBody).toBe('Dear {{SubjectName}}');

        panel.Templates[0].DraftBody = 'Hello {{ReviewerSecret}}';
        await panel.SaveTemplate(panel.Templates[0]);
        expect(panel.ErrorMessage).toContain('ReviewerSecret');

        panel.Templates[0].DraftBody = 'Custom: {{OrganizationName}} -> {{SubjectName}}';
        await panel.SaveTemplate(panel.Templates[0]);
        expect(saveSpy).toHaveBeenCalledTimes(2);
        expect(panel.Templates[0].IsCustom).toBe(true);
        expect(panel.NoticeMessage).toContain('saved');
    });
});
