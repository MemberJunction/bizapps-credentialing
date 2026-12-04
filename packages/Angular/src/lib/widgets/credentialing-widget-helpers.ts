import { EscapeSQLString } from '@memberjunction/global';
import type { JsonObject, JsonValue } from '@memberjunction/interactive-component-types';
import {
    type CredentialingWidgetSettings,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
    MAX_CREDENTIALING_WIDGET_ITEMS,
} from './credentialing-widget-types';

function readStringValue(value: JsonValue | string | null | undefined): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function readBooleanValue(value: JsonValue | boolean | null | undefined, fallback: boolean): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

function readPositiveInt(value: JsonValue | number | null | undefined, fallback: number): number {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 1) {
        return Math.min(MAX_CREDENTIALING_WIDGET_ITEMS, Math.floor(value));
    }
    return fallback;
}

/** Parses strongly typed widget settings from `WidgetHostProps.userSettings` and `Panel.config`. */
export function ParseCredentialingWidgetSettings(
    userSettings: Readonly<JsonObject> | null | undefined,
    panelProps: Readonly<JsonObject> | null | undefined,
): CredentialingWidgetSettings {
    const rawProgramId =
        readStringValue(userSettings?.['programId']) ??
        readStringValue(userSettings?.['ProgramID']) ??
        readStringValue(panelProps?.['programId']) ??
        readStringValue(panelProps?.['ProgramID']);

    const includeHistorical = readBooleanValue(
        userSettings?.['includeHistorical'] ?? panelProps?.['includeHistorical'],
        false,
    );

    const maxItems = readPositiveInt(
        userSettings?.['maxItems'] ??
            userSettings?.['MaxItems'] ??
            panelProps?.['maxItems'] ??
            panelProps?.['MaxItems'],
        DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
    );

    return {
        programId: rawProgramId,
        includeHistorical,
        maxItems,
    };
}

/** Builds a safe SQL `IN ('...')` filter list for GUIDs/IDs, escaping every value. */
export function BuildQuotedInFilter(columnName: string, ids: readonly string[]): string {
    const escaped = Array.from(
        new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0)),
    ).map((id) => `'${EscapeSQLString(id)}'`);
    if (escaped.length === 0) {
        return '1 = 0';
    }
    return `${columnName} IN (${escaped.join(', ')})`;
}
