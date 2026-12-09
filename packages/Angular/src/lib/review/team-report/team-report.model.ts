import type { TeamReportStatus } from '@mj-biz-apps/credentialing-core';

const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
});

/**
 * Pure UI helpers for the chair's team report editor and finding selector.
 */
export class TeamReportModel {
    /** Toggles `observationID` in the ordered list of selected finding IDs. */
    public static ToggleFinding(selected: readonly string[], observationID: string): string[] {
        const key = observationID.trim().toLowerCase();
        if (selected.some((id) => id.trim().toLowerCase() === key)) {
            return selected.filter((id) => id.trim().toLowerCase() !== key);
        }
        return [...selected, observationID];
    }

    /** True when `observationID` is currently selected for inclusion in the report. */
    public static IsSelected(selected: readonly string[], observationID: string): boolean {
        const key = observationID.trim().toLowerCase();
        return selected.some((id) => id.trim().toLowerCase() === key);
    }

    /** Validates the report body before saving a draft. */
    public static ValidateBody(body: string): string | null {
        if (body.trim().length === 0) {
            return 'Write the team report before saving.';
        }
        return null;
    }

    /** Human-readable status pill label. */
    public static StatusLabel(status: TeamReportStatus | null): string {
        return status ?? 'Not started';
    }

    /** Formats an ISO timestamp for display. */
    public static FormatDate(iso: string | null | undefined): string | null {
        if (iso == null || iso.trim().length === 0) {
            return null;
        }
        const parsed = new Date(iso);
        if (Number.isNaN(parsed.getTime())) {
            return iso;
        }
        return DATE_TIME_FORMAT.format(parsed);
    }
}
