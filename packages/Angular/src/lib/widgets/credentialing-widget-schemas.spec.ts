import { describe, expect, it } from 'vitest';
import {
    CREDENTIALING_ACTIVE_PROGRAMS_SETTINGS_SCHEMA,
    CREDENTIALING_MISSING_DOCUMENTS_SETTINGS_SCHEMA,
    CREDENTIALING_MY_APPLICATIONS_SETTINGS_SCHEMA,
    CREDENTIALING_PENDING_REVIEWS_SETTINGS_SCHEMA,
    CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA,
} from './credentialing-widget-schemas';
import {
    CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
    MAX_CREDENTIALING_WIDGET_ITEMS,
} from './credentialing-widget-types';

describe('Credentialing widget schemas and surface constants', () => {
    it('defines all five supported host surfaces without duplicates', () => {
        expect(CREDENTIALING_WIDGET_SUPPORTED_SURFACES).toEqual([
            'home',
            'dashboard',
            'tray',
            'desktop-widget',
            'companion',
        ]);
        expect(new Set(CREDENTIALING_WIDGET_SUPPORTED_SURFACES).size).toBe(5);
    });

    it('configures Pipeline Summary settings schema with programId and includeHistorical', () => {
        expect(CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA.type).toBe('object');
        expect(CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA.additionalProperties).toBe(false);
        expect(Object.keys(CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA.properties ?? {})).toEqual([
            'programId',
            'includeHistorical',
        ]);
        expect(
            CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA.properties?.['includeHistorical']?.default,
        ).toBe(false);
    });

    it('configures Pending Reviews settings schema with bounded integer maxItems', () => {
        expect(CREDENTIALING_PENDING_REVIEWS_SETTINGS_SCHEMA.type).toBe('object');
        expect(CREDENTIALING_PENDING_REVIEWS_SETTINGS_SCHEMA.additionalProperties).toBe(false);
        const maxItemsProp = CREDENTIALING_PENDING_REVIEWS_SETTINGS_SCHEMA.properties?.['maxItems'];
        expect(maxItemsProp?.type).toBe('integer');
        expect(maxItemsProp?.minimum).toBe(1);
        expect(maxItemsProp?.maximum).toBe(MAX_CREDENTIALING_WIDGET_ITEMS);
        expect(maxItemsProp?.default).toBe(DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS);
    });

    it('configures My Applications settings schema with includeCompleted and bounded maxItems', () => {
        expect(CREDENTIALING_MY_APPLICATIONS_SETTINGS_SCHEMA.type).toBe('object');
        expect(CREDENTIALING_MY_APPLICATIONS_SETTINGS_SCHEMA.additionalProperties).toBe(false);
        expect(
            CREDENTIALING_MY_APPLICATIONS_SETTINGS_SCHEMA.properties?.['includeCompleted']?.default,
        ).toBe(false);
        const maxItemsProp = CREDENTIALING_MY_APPLICATIONS_SETTINGS_SCHEMA.properties?.['maxItems'];
        expect(maxItemsProp?.type).toBe('integer');
        expect(maxItemsProp?.minimum).toBe(1);
        expect(maxItemsProp?.maximum).toBe(MAX_CREDENTIALING_WIDGET_ITEMS);
        expect(maxItemsProp?.default).toBe(DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS);
    });

    it('configures Active Programs settings schema with includeRetired and bounded maxItems', () => {
        expect(CREDENTIALING_ACTIVE_PROGRAMS_SETTINGS_SCHEMA.type).toBe('object');
        expect(CREDENTIALING_ACTIVE_PROGRAMS_SETTINGS_SCHEMA.additionalProperties).toBe(false);
        expect(
            CREDENTIALING_ACTIVE_PROGRAMS_SETTINGS_SCHEMA.properties?.['includeRetired']?.default,
        ).toBe(false);
        const maxItemsProp = CREDENTIALING_ACTIVE_PROGRAMS_SETTINGS_SCHEMA.properties?.['maxItems'];
        expect(maxItemsProp?.type).toBe('integer');
        expect(maxItemsProp?.minimum).toBe(1);
        expect(maxItemsProp?.maximum).toBe(MAX_CREDENTIALING_WIDGET_ITEMS);
        expect(maxItemsProp?.default).toBe(DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS);
    });

    it('configures Missing Documents settings schema with programId and bounded maxItems', () => {
        expect(CREDENTIALING_MISSING_DOCUMENTS_SETTINGS_SCHEMA.type).toBe('object');
        expect(CREDENTIALING_MISSING_DOCUMENTS_SETTINGS_SCHEMA.additionalProperties).toBe(false);
        expect(Object.keys(CREDENTIALING_MISSING_DOCUMENTS_SETTINGS_SCHEMA.properties ?? {})).toEqual([
            'programId',
            'maxItems',
        ]);
        const maxItemsProp = CREDENTIALING_MISSING_DOCUMENTS_SETTINGS_SCHEMA.properties?.['maxItems'];
        expect(maxItemsProp?.type).toBe('integer');
        expect(maxItemsProp?.minimum).toBe(1);
        expect(maxItemsProp?.maximum).toBe(MAX_CREDENTIALING_WIDGET_ITEMS);
        expect(maxItemsProp?.default).toBe(DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS);
    });
});
