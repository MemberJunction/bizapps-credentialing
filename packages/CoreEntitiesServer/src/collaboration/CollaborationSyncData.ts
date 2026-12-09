import type {
    ApplicationSpaceKey,
    ApplicationStatus,
    CurrentSeat,
    RosterReviewerStatus,
    RosterSeatRole,
    TeamKind,
    TeamStatus,
} from '@mj-biz-apps/credentialing-core';

/** Status of a Collaboration space seat for an owner/member. */
export type CollaborationSeatStatus = 'Active' | 'Invited' | 'Removed';

/**
 * An existing Collaboration space of an application: its own space (ID = the application's), the review panel (the
 * one anchored child), or a review team's own space (ID = the team's).
 */
export interface CollaborationSpaceHandle {
    SpaceID: string;
    SpaceKey: ApplicationSpaceKey;
    ClosedAt: Date | null;
    OwnerSeatStatus: CollaborationSeatStatus | null;
}

/** Everything needed to reconcile one application's Collaboration spaces and seats, read under lock. */
export interface ReconcileApplicationState {
    ApplicationID: string;
    ApplicationStatus: ApplicationStatus;
    IsHistorical: boolean;
    SubmittedAt: Date | null;
    SubjectID: string;
    SubjectDisplayName: string;
    ProgramName: string;
    AccreditingOrganizationID: string;
    StaffUserIDs: readonly string[];
    /** Users of the subject's contacts (`SubjectContact` rows with a `UserID`). */
    ContactUserIDs: readonly string[];
    Reviewers: readonly { UserID: string; Status: RosterReviewerStatus; ReviewTeamID: string | null }[];
    Teams: readonly { ID: string; Kind: TeamKind; Name: string; Status: TeamStatus }[];
    ConflictedUserIDs: ReadonlySet<string>;
    Spaces: {
        application: CollaborationSpaceHandle | null;
        'review-panel': CollaborationSpaceHandle | null;
    };
    TeamSpaces: Record<string, CollaborationSpaceHandle | null>;
    CurrentSeats: readonly CurrentSeat[];
}

/** Unit of work holding `AuthoringLock.ForApplication` inside a single `OperationWrite.Run`. */
export interface CollaborationSyncUnit {
    Read(): Promise<ReconcileApplicationState | null>;
    /**
     * The application's review panel, created when missing (its name comes from the application space's). The
     * application's and its teams' spaces are their records' own rows, made by the records' saves: `Read` returns them,
     * and nothing here creates them.
     */
    EnsureReviewPanel(): Promise<CollaborationSpaceHandle>;
    EnsureSystemOwnerSeat(spaceID: string): Promise<void>;
    /** Creates, reinstates or re-roles the `SyncSource = 'credentialing'` seat of `userID` on `spaceID`. */
    AddSeat(spaceID: string, userID: string, roleCode: RosterSeatRole): Promise<void>;
    RemoveSeat(spaceID: string, userID: string): Promise<void>;
    /** Closes the space: an application's or team's through its record (`ClosedAt` alone), the panel's directly. */
    CloseSpace(spaceID: string, closedAt: Date): Promise<void>;
}

/** Persistence adapter for {@link CollaborationSyncWorker}. */
export interface CollaborationSyncData {
    /** Optional unlocked initial read used before `AfterInitialRead` seam in concurrency tests. */
    ReadInitialState?(applicationID: string): Promise<ReconcileApplicationState | null>;
    /** Runs `work` inside one `OperationWrite.Run` holding `AuthoringLock.ForApplication`. */
    InApplicationUnit<T>(applicationID: string, work: (unit: CollaborationSyncUnit) => Promise<T>): Promise<T>;
    /**
     * Returns the IDs of every application of `accreditingOrganizationID` — Draft, Closed, Withdrawn and imported
     * history included: reads follow seats, so a staff change reaches every one of them.
     */
    ListOrganizationApplications(accreditingOrganizationID: string): Promise<string[]>;
}
