import { RunView, type IMetadataProvider } from '@memberjunction/core';
import { EscapeSQLString } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { DurableSteps } from '../hooks/HookTriggers.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { SPACE_MEMBERS_ENTITY } from './SpaceOwnerSeat.js';

const RECONCILE_STEP = 'Credentialing: Reconcile Team Spaces';

/** What {@link ApplicationSpaceSeats} reads and enqueues; the database implementation is {@link DatabaseUnseatedSpaces}. */
export interface UnseatedSpaces {
    /** The IDs of the applications whose space the system user holds no seat on. */
    ApplicationIDs(): Promise<string[]>;
    /** Enqueues the roster reconcile of one application. */
    EnqueueReconcile(applicationID: string): Promise<void>;
}

/** Reads and enqueues as the system user, each call on a background provider of its own. */
export class DatabaseUnseatedSpaces implements UnseatedSpaces {
    public ApplicationIDs(): Promise<string[]> {
        return CredentialingServices.InBackground(async (provider) => {
            const system = SystemUser.Get('Finding application spaces with no seats');
            const result = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `ID NOT IN (SELECT SpaceID FROM ${DatabaseUnseatedSpaces.seatsView(provider)} WHERE UserID = '${EscapeSQLString(system.ID)}')`,
                    Fields: ['ID'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                },
                system,
            );
            if (!result.Success) {
                throw new Error(`Finding application spaces with no seats failed: ${result.ErrorMessage ?? 'unknown error'}`);
            }
            return (result.Results ?? []).map((row) => row.ID);
        });
    }

    public async EnqueueReconcile(applicationID: string): Promise<void> {
        await CredentialingServices.InBackground((provider) => DurableSteps.Enqueue({ Provider: provider }, RECONCILE_STEP, { ApplicationID: applicationID }));
    }

    private static seatsView(provider: IMetadataProvider): string {
        const seats = provider.EntityByName(SPACE_MEMBERS_ENTITY);
        if (seats == null) {
            throw new Error(`Finding application spaces with no seats needs the entity ${SPACE_MEMBERS_ENTITY}, and this server's metadata does not hold it.`);
        }
        return `[${seats.SchemaName}].[${seats.BaseView}]`;
    }
}

/**
 * Seats the application spaces nobody is seated on.
 *
 * An application's seats are written by the roster reconcile, which its own save enqueues. An application that
 * existed before applications became Collaboration spaces got its Space row from the migration's backfill, with no
 * step, so nobody reads it until something else enqueues one. The reconcile's first write on a space is the system
 * user's owner seat, so an application space without that seat has never been reconciled: this enqueues the
 * reconcile for each. The step coalesces, so two servers starting together do the work once.
 */
export class ApplicationSpaceSeats {
    /** Enqueues the roster reconcile of every application space that has never been reconciled; returns how many. */
    public static async SeatUnseated(data: UnseatedSpaces = new DatabaseUnseatedSpaces()): Promise<number> {
        const applicationIDs = await data.ApplicationIDs();
        for (const applicationID of applicationIDs) {
            await data.EnqueueReconcile(applicationID);
        }
        return applicationIDs.length;
    }
}
