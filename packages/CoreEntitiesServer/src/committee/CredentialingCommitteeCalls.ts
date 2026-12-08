import { AsyncLocalStorage } from 'node:async_hooks';
import type { UserInfo } from '@memberjunction/core';
import { BaseSingleton, UUIDsEqual } from '@memberjunction/global';

/** Who a Credentialing operation is calling a BizApps Committees operation for. */
interface CommitteeCallScope {
    UserID: string;
}

/** The process's call context, in a `BaseSingleton` so a second loaded copy of this module shares it. */
class CommitteeCallStore extends BaseSingleton<CommitteeCallStore> {
    public readonly Storage = new AsyncLocalStorage<CommitteeCallScope>();

    protected constructor() {
        super();
    }

    public static get Instance(): CommitteeCallStore {
        return super.getInstance<CommitteeCallStore>();
    }
}

/**
 * Marks the BizApps Committees operations a Credentialing operation calls in-process (`Credentialing.CreateCommittee`,
 * `Credentialing.SetCommitteeMember`), so `CredentialingCommitteeAccess` widens Committees' access rule for those
 * calls only. A Committees operation called any other way (its own remote operation, another app) runs outside the
 * mark and gets Committees' own rule. The mark lives in an `AsyncLocalStorage` context, which follows the awaited
 * call and nothing started outside it, and names the calling user, so it never admits anyone else.
 */
export class CredentialingCommitteeCalls {
    /** Runs `work` (the in-process Committees call) inside the mark for `user`. */
    public static Run<T>(user: UserInfo, work: () => Promise<T>): Promise<T> {
        return CommitteeCallStore.Instance.Storage.run({ UserID: user.ID }, work);
    }

    /** True inside {@link Run} for this same `user`. */
    public static IsInside(user: UserInfo | null | undefined): boolean {
        const scope = CommitteeCallStore.Instance.Storage.getStore();
        return scope != null && user?.ID != null && UUIDsEqual(scope.UserID, user.ID);
    }
}
