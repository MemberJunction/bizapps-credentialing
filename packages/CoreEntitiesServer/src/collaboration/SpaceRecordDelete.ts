import { AsyncLocalStorage } from 'node:async_hooks';
import { BaseSingleton, UUIDsEqual } from '@memberjunction/global';

/** The space whose record is being deleted. */
interface RecordDeleteScope {
    SpaceID: string;
}

/** The process's delete context, in a `BaseSingleton` so a second loaded copy of this module shares it. */
class RecordDeleteStore extends BaseSingleton<RecordDeleteStore> {
    public readonly Storage = new AsyncLocalStorage<RecordDeleteScope>();

    protected constructor() {
        super();
    }

    public static get Instance(): RecordDeleteStore {
        return super.getInstance<RecordDeleteStore>();
    }
}

/**
 * Marks the delete of an Application or Review Team, so `CredentialingSpaceServerDriver` can tell the Space leg of
 * that delete from a bare delete of the space (spec, "Write boundary"): the space of a record goes only with its
 * record. Collaboration hands the driver a freshly loaded space, which says nothing of where the delete started, so
 * the mark lives in an `AsyncLocalStorage` context that follows the awaited delete and nothing started outside it,
 * and names the one space it admits.
 */
export class SpaceRecordDelete {
    /** Runs `work` (the record's platform delete) inside the mark for the space `spaceID`. */
    public static Run<T>(spaceID: string, work: () => Promise<T>): Promise<T> {
        return RecordDeleteStore.Instance.Storage.run({ SpaceID: spaceID }, work);
    }

    /** True inside {@link Run} for this same space. */
    public static IsDeleting(spaceID: string | null | undefined): boolean {
        const scope = RecordDeleteStore.Instance.Storage.getStore();
        return scope != null && spaceID != null && UUIDsEqual(scope.SpaceID, spaceID);
    }
}
