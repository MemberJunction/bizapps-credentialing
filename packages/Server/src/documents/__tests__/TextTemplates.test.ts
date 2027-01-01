import { describe, expect, it } from 'vitest';
import { TextTemplates } from '../TextTemplates.js';

describe('TextTemplates', () => {
    const service = new TextTemplates();

    it('renders plain text with HTML auto-escaping off so ampersands stay verbatim', async () => {
        const output = await service.Render(
            'From {{OrganizationName}} to {{SubjectName}}: {{OutcomeWord}}',
            {
                OrganizationName: 'Board of Standards & Practice',
                SubjectName: 'Harbor & Co.',
                OutcomeWord: 'Accredited',
            },
        );
        expect(output).toBe('From Board of Standards & Practice to Harbor & Co.: Accredited');
        expect(output).not.toContain('&amp;');
    });

    it('lists referenced variable names with PlaceholdersOf', () => {
        const names = service.PlaceholdersOf(
            'Dear {{SubjectName}},\n{% if Conditions %}{{Conditions}}{% endif %}\n{{OrganizationName}}',
        );
        expect([...names].sort()).toEqual(['Conditions', 'OrganizationName', 'SubjectName']);
    });

    it('rejects a template with a syntax error', async () => {
        await expect(service.Render('Dear {{SubjectName', { SubjectName: 'Harbor' })).rejects.toThrow();
    });

    it('rejects a template that tries to include a missing or unsupported stored template', async () => {
        await expect(service.Render('{% include "Missing" %}', {})).rejects.toThrow(/Missing|Include is not supported/i);
    });
});
