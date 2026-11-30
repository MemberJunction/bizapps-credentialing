import type { WidgetSettingsSchema } from '@memberjunction/interactive-component-types';
import {
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
    MAX_CREDENTIALING_WIDGET_ITEMS,
} from './credentialing-widget-types';

/** Shared settings schema for Credentialing Pipeline Summary widget. */
export const CREDENTIALING_PIPELINE_SUMMARY_SETTINGS_SCHEMA: WidgetSettingsSchema = {
    type: 'object',
    title: 'Pipeline Summary Settings',
    properties: {
        programId: {
            type: 'string',
            title: 'Program ID',
            description: 'Optional Program UUID filter (defaults to all accessible programs).',
        },
        includeHistorical: {
            type: 'boolean',
            title: 'Include historical applications',
            description: 'Include imported historical applications in pipeline counts.',
            default: false,
        },
    },
    additionalProperties: false,
};

/** Shared settings schema for Credentialing Pending Reviews widget. */
export const CREDENTIALING_PENDING_REVIEWS_SETTINGS_SCHEMA: WidgetSettingsSchema = {
    type: 'object',
    title: 'Pending Reviews Settings',
    properties: {
        programId: {
            type: 'string',
            title: 'Program ID',
            description: 'Optional Program UUID filter (defaults to all accessible programs).',
        },
        maxItems: {
            type: 'integer',
            title: 'Maximum rows',
            description: 'Maximum pending review rows displayed.',
            minimum: 1,
            maximum: MAX_CREDENTIALING_WIDGET_ITEMS,
            default: DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
        },
    },
    additionalProperties: false,
};
