/** Test seams for Task 7 Section Workspace concurrency checks. */
export interface WorkspaceOperationSeams {
    /** Called inside `ReactToObservation` after initial read and before acquiring subject/application locks. */
    BeforeReactLock?: (observationID: string, reviewerUserID: string) => Promise<void>;
}

/** Static seam holder for deterministic workspace concurrency tests. */
export class WorkspaceSeams {
    public static readonly Seams: WorkspaceOperationSeams = {};
}
