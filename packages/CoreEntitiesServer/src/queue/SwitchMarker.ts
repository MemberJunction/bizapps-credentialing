import { RunView } from '@memberjunction/core';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { CredentialingServices } from '../services/CredentialingServices.js';

/** A `SweepRun` switch marker: the row whose `StartedAt` is when a sweep's work moved to the work queue. */
export interface SwitchMarker {
    StepName: string;
    Slot: 'SwitchedAt';
}

/** The marker of the AI review-run queue (`V202612101000__v0.9.x__Review_Run_Queue_Switch.sql`). */
export const REVIEW_RUN_QUEUE_SWITCH: SwitchMarker = { StepName: 'ReviewRunQueue.Sweep', Slot: 'SwitchedAt' };
/** The marker of the reading queue (`V202612101100__v0.9.x__Reading_Queue_Switch.sql`). */
export const READING_QUEUE_SWITCH: SwitchMarker = { StepName: 'ReadingQueue.Sweep', Slot: 'SwitchedAt' };

/**
 * Reads switch markers once per process: a marker is written by its migration and never changes, so a found
 * time is kept. A marker not found yet (the migration has not run) is read again next time.
 */
export class SwitchMarkers {
    private static readonly found = new Map<string, Date>();

    /** The marker's time, or null when its migration has not been applied (every row is then the sweep's). */
    public static async Read(marker: SwitchMarker): Promise<Date | null> {
        const known = SwitchMarkers.found.get(marker.StepName);
        if (known != null) {
            return known;
        }
        const time = await CredentialingServices.InBackground(async (provider) => {
            const result = await RunView.FromMetadataProvider(provider).RunView<{ StartedAt: Date | string }>(
                {
                    EntityName: CredentialingEntity.SweepRun,
                    ExtraFilter: `StepName = N'${marker.StepName}' AND Slot = N'${marker.Slot}'`,
                    Fields: ['StartedAt'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
                SystemUser.Get('Reading a work-queue switch marker'),
            );
            if (!result.Success) {
                throw new Error(`Reading the ${marker.StepName} switch marker failed: ${result.ErrorMessage ?? 'unknown error'}`);
            }
            const row = result.Results[0];
            return row == null ? null : new Date(row.StartedAt);
        });
        if (time != null) {
            SwitchMarkers.found.set(marker.StepName, time);
        }
        return time;
    }
}
