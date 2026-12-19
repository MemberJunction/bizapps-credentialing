/** Test seams for `AssignReviewerServerOperation` concurrency checks. */
export interface AssignOperationSeams {
    /** Called after initial read and before acquiring subject/application locks. */
    BeforeLock?: (applicationID: string, reviewerUserID: string) => Promise<void>;
    /** Called after acquiring locks and reading conflicts, right before inserting `ReviewAssignment`. */
    BeforeInsert?: (applicationID: string, reviewerUserID: string) => Promise<void>;
}

/** Static seam holder for deterministic assignment concurrency tests. */
export class AssignSeams {
    public static readonly Seams: AssignOperationSeams = {};
}
