import { LogError } from '@memberjunction/core';
import { UUIDSet } from '@memberjunction/global';
import { RosterRules } from '@mj-biz-apps/credentialing-core';
import type {
    CollaborationSpaceHandle,
    CollaborationSyncData,
    CollaborationSyncUnit,
} from './CollaborationSyncData.js';
import { DatabaseCollaborationSyncData } from './DatabaseCollaborationSyncData.js';

export type {
    CollaborationSeatStatus,
    CollaborationSpaceHandle,
    CollaborationSyncData,
    CollaborationSyncUnit,
    ReconcileApplicationState,
} from './CollaborationSyncData.js';

/** Test seams for {@link CollaborationSync}. */
export interface CollaborationSyncSeams {
    /** Awaited after an initial unlocked read and before entering the application lock. */
    AfterInitialRead?: (applicationID: string) => Promise<void> | void;
    /** Awaited inside the application lock after reading the fresh roster and before writing seats. */
    AfterLockedRead?: (applicationID: string) => Promise<void> | void;
    /** Clock override for deterministic `ClosedAt` timestamps. */
    Now?: () => Date;
}

/** The name of an application's space: its subject and program, as a new application's save gives it. */
export function ApplicationSpaceName(subjectDisplayName: string, programName: string): string {
    return `${subjectDisplayName.trim()} — ${programName.trim()}`.slice(0, 200);
}

function teamSpaceKey(teamID: string): `team:${string}` {
    return `team:${teamID.trim()}`;
}

function normalizedSpaceKey(spaceKey: string): string {
    return spaceKey.trim().toLowerCase();
}

/** How many applications an organization walk reconciles between two checks of whether it was superseded. */
export const ORGANIZATION_SUPERSEDED_CHECK_EVERY = 25;

/** What an organization walk did. */
export interface OrganizationReconcileResult {
    /** Applications reconciled successfully. */
    Reconciled: number;
    /** Applications (of every status, history included) the organization had when the walk began. */
    Total: number;
    /** Whether the walk stopped early because a newer one covers the rest. */
    Superseded: boolean;
    /** Applications whose reconcile threw (each logged); the walk went on to the rest. */
    FailedApplicationIDs: string[];
}

/**
 * Reconciles the Collaboration spaces of a Credentialing application — its own `credential-application` space, the
 * derived `review-panel`, and its review teams' own spaces — and their `SyncSource = 'credentialing'` seats against
 * Credentialing's roster rules.
 *
 * Reads of an application follow seats, so the application space's seats (staff `member`, contacts
 * `client-member`) are reconciled for every application, Draft, closed, withdrawn and imported history included, and
 * whether or not the space is closed. The panel is created, and sealed seats written, only while the review is live
 * (past Draft, not closing, not historical); once the application closes, its sealed spaces are closed as they stand.
 */
export class CollaborationSyncWorker {
    public constructor(
        private readonly data: CollaborationSyncData,
        private readonly seams: CollaborationSyncSeams = {},
    ) {}

    /**
     * Reconciles one application's spaces and seats under `AuthoringLock.ForApplication`.
     */
    public async ReconcileApplication(applicationID: string): Promise<void> {
        if (this.seams.AfterInitialRead != null) {
            await this.data.ReadInitialState?.(applicationID);
            await this.seams.AfterInitialRead(applicationID);
        }

        await this.data.InApplicationUnit(applicationID, async (unit) => {
            const state = await unit.Read();
            await this.seams.AfterLockedRead?.(applicationID);

            if (state == null) {
                return;
            }

            const isClosing = state.ApplicationStatus === 'Closed' || state.ApplicationStatus === 'Withdrawn';
            const isLive = !state.IsHistorical && !isClosing && state.ApplicationStatus !== 'Draft';

            const desired = RosterRules.DesiredSeats({
                ApplicationStatus: state.ApplicationStatus,
                IsHistorical: state.IsHistorical,
                StaffUserIDs: state.StaffUserIDs,
                ContactUserIDs: state.ContactUserIDs,
                Reviewers: state.Reviewers,
                Teams: state.Teams,
                ConflictedUserIDs: state.ConflictedUserIDs,
            });
            const diff = RosterRules.Diff(desired, state.CurrentSeats);

            const handlesByKey = new Map<string, CollaborationSpaceHandle>();
            // The application's own space: it exists from the application's first save (its ID is the application's),
            // so a read without it is a broken record, never something the reconcile creates.
            const appHandle = state.Spaces.application;
            if (appHandle == null) {
                throw new Error(`The space of application ${state.ApplicationID} is missing: it is made by the application's own save, never by the roster reconcile.`);
            }
            handlesByKey.set('application', appHandle);
            if (state.Spaces['review-panel'] != null) {
                handlesByKey.set('review-panel', state.Spaces['review-panel']);
            }
            for (const [key, handle] of Object.entries(state.TeamSpaces)) {
                if (handle != null) {
                    handlesByKey.set(normalizedSpaceKey(key), handle);
                }
            }

            const teamStatusBySpaceKey = new Map<string, string>();
            for (const team of state.Teams) {
                teamStatusBySpaceKey.set(normalizedSpaceKey(teamSpaceKey(team.ID)), team.Status);
            }

            const ownerReady = new Set<string>();
            const ensureOwner = async (handle: CollaborationSpaceHandle): Promise<void> => {
                if (ownerReady.has(handle.SpaceID)) {
                    return;
                }
                if (handle.OwnerSeatStatus !== 'Active') {
                    await unit.EnsureSystemOwnerSeat(handle.SpaceID);
                    handle.OwnerSeatStatus = 'Active';
                }
                ownerReady.add(handle.SpaceID);
            };

            // The system user writes every seat as an owner of the space, closed or not (a closed Credentialing space
            // stays seat-writable, as reads follow seats).
            await ensureOwner(appHandle);

            if (isLive) {
                let panelHandle = handlesByKey.get('review-panel') ?? null;
                if (panelHandle == null) {
                    panelHandle = await unit.EnsureReviewPanel();
                    handlesByKey.set('review-panel', panelHandle);
                }
                if (panelHandle.ClosedAt == null) {
                    await ensureOwner(panelHandle);
                }

                for (const team of state.Teams) {
                    if (team.Status !== 'Active') {
                        continue;
                    }
                    // A team's space is its Review Team row, made by the team's own save.
                    const teamHandle = handlesByKey.get(normalizedSpaceKey(teamSpaceKey(team.ID))) ?? null;
                    if (teamHandle == null) {
                        throw new Error(`The space of review team ${team.ID} is missing: it is made by the team's own save, never by the roster reconcile.`);
                    }
                    if (teamHandle.ClosedAt == null) {
                        await ensureOwner(teamHandle);
                    }
                }
            }

            // Seats of the application space are written whatever its state; sealed seats while the review is live and
            // their space is open. The panel and team spaces also take, in any state, the seat of a staff member (staff
            // read the organization's teams through it) and the removal of a seat that belongs to no current staff member
            // and no reviewer of the application (staff who left the organization); a current staff member's or a
            // reviewer's seat on a sealed space no longer live is left as it is.
            const reviewerIDs = new UUIDSet(state.Reviewers.map((r) => r.UserID));
            const staffIDs = new UUIDSet(state.StaffUserIDs);
            const writable = (spaceKey: string, userID: string, change: 'add' | 'remove'): CollaborationSpaceHandle | null => {
                const normKey = normalizedSpaceKey(spaceKey);
                const handle = handlesByKey.get(normKey) ?? null;
                if (handle == null) {
                    return null;
                }
                if (normKey === 'application' || (isLive && handle.ClosedAt == null)) {
                    return handle;
                }
                if (normKey !== 'review-panel' && !normKey.startsWith('team:')) {
                    return null;
                }
                const staffChange = change === 'add' ? staffIDs.Has(userID) : !reviewerIDs.Has(userID) && !staffIDs.Has(userID);
                return staffChange ? handle : null;
            };

            for (const rem of diff.Remove) {
                const handle = writable(rem.SpaceKey, rem.UserID, 'remove');
                if (handle != null) {
                    await ensureOwner(handle);
                    await unit.RemoveSeat(handle.SpaceID, rem.UserID);
                }
            }

            for (const seat of diff.Add) {
                const handle = writable(seat.SpaceKey, seat.UserID, 'add');
                if (handle != null) {
                    await ensureOwner(handle);
                    await unit.AddSeat(handle.SpaceID, seat.UserID, seat.RoleCode);
                }
            }

            const closedAt = this.seams.Now?.() ?? new Date();
            for (const [normKey, handle] of handlesByKey.entries()) {
                if (handle.ClosedAt != null) {
                    continue;
                }
                const dissolvedTeam = normKey.startsWith('team:') && teamStatusBySpaceKey.get(normKey) === 'Dissolved';
                if (isClosing || dissolvedTeam) {
                    await ensureOwner(handle);
                    await unit.CloseSpace(handle.SpaceID, closedAt);
                    handle.ClosedAt = closedAt;
                }
            }
        });
    }

    /**
     * Reconciles every application of `accreditingOrganizationID` (every status, imported history included: reads
     * follow seats), and returns how many it reconciled.
     *
     * One application's failure does not stop the walk: it is logged, the walk goes on to the rest, and its ID is
     * returned in `FailedApplicationIDs`, so the step that runs the walk can report failure and be retried.
     *
     * An organization's walk can take minutes (one application at a time), and every membership save asks for
     * another. `superseded`, when given, is asked before the first application and after every
     * {@link ORGANIZATION_SUPERSEDED_CHECK_EVERY} of them; when it answers true a newer walk covers everything
     * this one would still do, so this one stops there instead of holding a dispatcher slot to repeat it.
     */
    public async ReconcileOrganization(accreditingOrganizationID: string, superseded?: () => Promise<boolean>): Promise<OrganizationReconcileResult> {
        const applicationIDs = await this.data.ListOrganizationApplications(accreditingOrganizationID);
        const failed: string[] = [];
        let reconciled = 0;
        for (const [index, applicationID] of applicationIDs.entries()) {
            if (superseded != null && index % ORGANIZATION_SUPERSEDED_CHECK_EVERY === 0 && (await superseded())) {
                return { Reconciled: reconciled, Total: applicationIDs.length, Superseded: true, FailedApplicationIDs: failed };
            }
            try {
                await this.ReconcileApplication(applicationID);
                reconciled++;
            } catch (err: unknown) {
                const message = err instanceof Error ? err.message : String(err);
                LogError(`Reconciling the Collaboration spaces of application ${applicationID} (organization ${accreditingOrganizationID}) failed: ${message}`);
                failed.push(applicationID);
            }
        }
        return { Reconciled: reconciled, Total: applicationIDs.length, Superseded: false, FailedApplicationIDs: failed };
    }

}

/** Server entry point for Collaboration roster reconciliation. */
export class CollaborationSync {
    public static readonly Seams: CollaborationSyncSeams = {};

    /** Reconciles one application's spaces and seats as the server's system user. */
    public static ReconcileApplication(applicationID: string): Promise<void> {
        return new CollaborationSyncWorker(
            new DatabaseCollaborationSyncData(),
            CollaborationSync.Seams,
        ).ReconcileApplication(applicationID);
    }

    /**
     * Reconciles every application of `accreditingOrganizationID`, stopping early when
     * `superseded` answers true (see {@link CollaborationSyncWorker.ReconcileOrganization}).
     */
    public static ReconcileOrganization(accreditingOrganizationID: string, superseded?: () => Promise<boolean>): Promise<OrganizationReconcileResult> {
        return new CollaborationSyncWorker(
            new DatabaseCollaborationSyncData(),
            CollaborationSync.Seams,
        ).ReconcileOrganization(accreditingOrganizationID, superseded);
    }
}
