import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { TeamKind } from './ReviewTeamRules.js';

/** Reviewer assignment status values used by roster reconciliation. */
export type RosterReviewerStatus = 'Assigned' | 'In Progress' | 'Complete' | 'Withdrawn';

/** Collaboration space keys managed for an application and its active sub-space teams. */
export type ApplicationSpaceKey = 'application' | 'review-panel' | `team:${string}`;

/** Sync source stamped on seats managed by Credentialing's roster reconciler. */
export const CREDENTIALING_SYNC_SOURCE = 'credentialing';

/** Review team summary used by roster reconciliation. */
export interface RosterTeam {
    ID: string;
    Kind: TeamKind;
    Status: string;
}

/** Pure inputs from Credentialing rows used to compute desired Collaboration seats. */
export interface RosterInput {
    ApplicationStatus: ApplicationStatus;
    /** An imported historical application: its application space is seated, but it never gets sealed seats. */
    IsHistorical?: boolean;
    StaffUserIDs: readonly string[];
    /** Users of the subject's contacts (`SubjectContact.UserID`, contacts without a user left out). */
    ContactUserIDs: readonly string[];
    Reviewers: readonly { UserID: string; Status: RosterReviewerStatus; ReviewTeamID: string | null }[];
    Teams: readonly RosterTeam[];
    ConflictedUserIDs: ReadonlySet<string>;
}

/** The seat roles the roster writes: `member` (Team band) for staff and reviewers, `client-member` (Shared band) for contacts. */
export type RosterSeatRole = 'member' | 'client-member';

/** A single desired seat in one of an application's Collaboration spaces. */
export interface DesiredSeat {
    SpaceKey: ApplicationSpaceKey;
    UserID: string;
    RoleCode: RosterSeatRole;
}

/** Current seat snapshot read from Collaboration `SpaceMember`; `RoleCode` is the seat role's code. */
export interface CurrentSeat {
    SpaceKey: string;
    UserID: string;
    RoleCode: RosterSeatRole | string;
    Status: 'Active' | 'Invited' | 'Removed';
    SyncSource: string | null;
}

/** Seats to create, reinstate or re-role (`Add`) and seats to mark `Removed` (`Remove`). */
export interface RosterDiff {
    Add: DesiredSeat[];
    Remove: { SpaceKey: string; UserID: string }[];
}

function normalizedId(id: string): string {
    return id.trim().toLowerCase();
}

function seatKey(spaceKey: string, userID: string): string {
    return `${normalizedId(spaceKey)}::${normalizedId(userID)}`;
}

function hasSubSpace(team: RosterTeam): boolean {
    return team.Status === 'Active';
}

/** Whether an application's review is under way: past Draft, not Closed or Withdrawn, and not imported history. */
function isLiveReview(input: RosterInput): boolean {
    return (
        input.IsHistorical !== true &&
        input.ApplicationStatus !== 'Draft' &&
        input.ApplicationStatus !== 'Closed' &&
        input.ApplicationStatus !== 'Withdrawn'
    );
}

function normalizedSet(ids: Iterable<string>): Set<string> {
    const set = new Set<string>();
    for (const id of ids) {
        const key = normalizedId(id);
        if (key.length > 0) {
            set.add(key);
        }
    }
    return set;
}

/**
 * Pure desired-state roster rules for Collaboration spaces of a Credentialing application.
 */
export class RosterRules {
    /**
     * Computes the desired seats of an application's spaces.
     *
     * Reads of an application follow seats, so its `application` space is seated for every application — Draft,
     * closed, withdrawn and imported history included: a `member` seat for each staff user of the accrediting
     * organization and a `client-member` seat for each of the subject's contacts who is not also staff (a user who is
     * both keeps the staff seat).
     *
     * Staff also hold a seat on every team space (`team:<id>`) of the application, whatever the team's or the
     * application's status: Review Teams are read through their spaces, so a dissolved team, or a team of a closed
     * application, stays readable to its organization's staff.
     *
     * The other sealed seats exist only while the review is live (past Draft, not Closed or Withdrawn, not historical):
     * staff in the panel, each non-withdrawn reviewer in its active team's space or else the panel. Conflicted users and
     * the subject's contacts never get a sealed seat.
     */
    public static DesiredSeats(input: RosterInput): DesiredSeat[] {
        const conflicted = normalizedSet(input.ConflictedUserIDs);
        const contacts = normalizedSet(input.ContactUserIDs);
        const live = isLiveReview(input);

        const subSpaceTeamByID = new Map<string, RosterTeam>();
        const activeSubSpaceTeams: RosterTeam[] = [];
        for (const team of input.Teams) {
            if (!hasSubSpace(team)) {
                continue;
            }
            const trimmedID = team.ID.trim();
            if (trimmedID.length === 0) {
                continue;
            }
            const key = trimmedID.toLowerCase();
            if (!subSpaceTeamByID.has(key)) {
                const normalizedTeam: RosterTeam = { ...team, ID: trimmedID };
                subSpaceTeamByID.set(key, normalizedTeam);
                activeSubSpaceTeams.push(normalizedTeam);
            }
        }

        const seats: DesiredSeat[] = [];
        const seen = new Set<string>();
        const pushSeat = (spaceKey: ApplicationSpaceKey, rawUserID: string, roleCode: RosterSeatRole): void => {
            const trimmed = rawUserID.trim();
            if (trimmed.length === 0) {
                return;
            }
            const lower = trimmed.toLowerCase();
            if (spaceKey !== 'application' && (conflicted.has(lower) || contacts.has(lower))) {
                return;
            }
            const key = seatKey(spaceKey, trimmed);
            if (seen.has(key)) {
                return;
            }
            seen.add(key);
            seats.push({ SpaceKey: spaceKey, UserID: trimmed, RoleCode: roleCode });
        };

        // Staff read the organization's review teams through their seats (a team's space is its Review Team row), so
        // they hold a seat on every team space of the application, dissolved teams and closed applications included.
        const everyTeamID: string[] = [];
        const seenTeamIDs = new Set<string>();
        for (const team of input.Teams) {
            const trimmedID = team.ID.trim();
            if (trimmedID.length > 0 && !seenTeamIDs.has(trimmedID.toLowerCase())) {
                seenTeamIDs.add(trimmedID.toLowerCase());
                everyTeamID.push(trimmedID);
            }
        }
        for (const staffUserID of input.StaffUserIDs) {
            pushSeat('application', staffUserID, 'member');
            if (live) {
                pushSeat('review-panel', staffUserID, 'member');
            }
            for (const teamID of everyTeamID) {
                pushSeat(`team:${teamID}`, staffUserID, 'member');
            }
        }

        for (const contactUserID of input.ContactUserIDs) {
            pushSeat('application', contactUserID, 'client-member');
        }

        if (!live) {
            return seats;
        }

        for (const reviewer of input.Reviewers) {
            if (reviewer.Status === 'Withdrawn') {
                continue;
            }
            const teamID = reviewer.ReviewTeamID?.trim().toLowerCase() ?? '';
            const subSpaceTeam = teamID.length > 0 ? subSpaceTeamByID.get(teamID) : undefined;
            if (subSpaceTeam != null) {
                pushSeat(`team:${subSpaceTeam.ID}`, reviewer.UserID, 'member');
            } else {
                pushSeat('review-panel', reviewer.UserID, 'member');
            }
        }

        return seats;
    }

    /**
     * Computes seats to create, reinstate or re-role (`Add`) and seats to mark `Removed` (`Remove`).
     * A desired seat is added when no Active seat holds it, or when the Active seat is Credentialing's
     * (`SyncSource = 'credentialing'`) with another role. Only Credentialing's seats are ever re-roled or removed;
     * a seat someone added by hand is left as it is.
     */
    public static Diff(desired: readonly DesiredSeat[], current: readonly CurrentSeat[]): RosterDiff {
        const desiredMap = new Map<string, DesiredSeat>();
        for (const seat of desired) {
            const key = seatKey(seat.SpaceKey, seat.UserID);
            if (!desiredMap.has(key)) {
                desiredMap.set(key, seat);
            }
        }

        const activeCurrentByKey = new Map<string, CurrentSeat>();
        const remove: { SpaceKey: string; UserID: string }[] = [];

        for (const seat of current) {
            const key = seatKey(seat.SpaceKey, seat.UserID);
            if (seat.Status === 'Active') {
                activeCurrentByKey.set(key, seat);
            }
            if (
                seat.Status !== 'Removed' &&
                seat.SyncSource === CREDENTIALING_SYNC_SOURCE &&
                !desiredMap.has(key)
            ) {
                remove.push({ SpaceKey: seat.SpaceKey, UserID: seat.UserID });
            }
        }

        const add: DesiredSeat[] = [];
        for (const [key, seat] of desiredMap.entries()) {
            const active = activeCurrentByKey.get(key);
            if (active == null) {
                add.push(seat);
            } else if (active.SyncSource === CREDENTIALING_SYNC_SOURCE && normalizedId(active.RoleCode) !== seat.RoleCode) {
                add.push(seat);
            }
        }

        return { Add: add, Remove: remove };
    }
}
