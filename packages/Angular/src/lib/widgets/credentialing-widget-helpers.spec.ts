import { describe, expect, it } from 'vitest';
import {
    BuildQuotedInFilter,
    ParseCredentialingWidgetSettings,
} from './credentialing-widget-helpers';
import {
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
    MAX_CREDENTIALING_WIDGET_ITEMS,
} from './credentialing-widget-types';

describe('Credentialing widget helpers', () => {
    it('parses defaults when both userSettings and panelProps are missing', () => {
        expect(ParseCredentialingWidgetSettings(undefined, null)).toEqual({
            programId: null,
            includeHistorical: false,
            maxItems: DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
        });
    });

    it('prefers userSettings over panelProps and trims programId values', () => {
        const parsed = ParseCredentialingWidgetSettings(
            {
                programId: '  prog-user-1  ',
                includeHistorical: true,
                maxItems: 12.9,
            },
            {
                programId: 'prog-panel-1',
                includeHistorical: false,
                maxItems: 4,
            },
        );

        expect(parsed).toEqual({
            programId: 'prog-user-1',
            includeHistorical: true,
            maxItems: 12,
        });
    });

    it('clamps maxItems to MAX_CREDENTIALING_WIDGET_ITEMS and rejects non-positive/NaN values', () => {
        expect(ParseCredentialingWidgetSettings({ maxItems: 999 }, undefined).maxItems).toBe(
            MAX_CREDENTIALING_WIDGET_ITEMS,
        );
        expect(ParseCredentialingWidgetSettings({ maxItems: 0 }, undefined).maxItems).toBe(
            DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
        );
        expect(ParseCredentialingWidgetSettings({ maxItems: Number.NaN }, undefined).maxItems).toBe(
            DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
        );
    });

    it('falls back to panelProps keys including PascalCase variants', () => {
        const parsed = ParseCredentialingWidgetSettings(
            { programId: '   ' },
            { ProgramID: 'prog-pascal-2', MaxItems: 5 },
        );

        expect(parsed).toEqual({
            programId: 'prog-pascal-2',
            includeHistorical: false,
            maxItems: 5,
        });
    });

    it('builds safe deduplicated SQL IN clauses and returns 1 = 0 for empty lists', () => {
        expect(BuildQuotedInFilter('Status', [])).toBe('1 = 0');
        expect(BuildQuotedInFilter('Status', ['   ', ''])).toBe('1 = 0');
        expect(
            BuildQuotedInFilter('Status', ['Submitted', 'In Review', 'Submitted', "O'Brien"]),
        ).toBe("Status IN ('Submitted', 'In Review', 'O''Brien')");
    });
});
