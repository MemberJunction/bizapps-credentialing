import { SQLServerDataProvider } from '@memberjunction/sqlserver-dataprovider';
import { SpaceRecordDelete } from '../../collaboration/SpaceRecordDelete.js';

/**
 * Doubles for an IS-A subtype of `MJ_BizApps_Collaboration: Spaces` (an Application or a Review Team) in tests
 * that mock `@memberjunction/core`, `@memberjunction/sqlserver-dataprovider` and `@mj-biz-apps/credentialing-entities`:
 * the generated class is replaced by {@link FakeSpaceRecordClass}, whose fields are typed properties over
 * {@link FakeField}s and whose `ISAParent` is a {@link FakeSpaceParent} that records the user it is saved as.
 */

/** The identity a test user carries. */
export interface FakeUser {
    ID: string;
    Email: string;
}

/** A field with a value and the value it was loaded with; dirty while they differ. */
export class FakeField {
    public NotLoaded = false;

    public constructor(
        public readonly Name: string,
        public Value: unknown,
        public OldValue: unknown,
    ) {}

    public get Dirty(): boolean {
        return this.Value !== this.OldValue;
    }
}

/** The Space leg of the record: it records each user it is given. */
export class FakeSpaceParent {
    public readonly UsersSet: string[] = [];
    /** What the space's own `GetAll` gives: its read-only `Status` is the name of its status row. */
    public readonly Values: Record<string, unknown> = { Status: 'Open' };

    public constructor(private user: FakeUser) {}

    public get ContextCurrentUser(): FakeUser {
        return this.user;
    }

    public set ContextCurrentUser(user: FakeUser) {
        this.user = user;
        this.UsersSet.push(user.ID);
    }
}

/** What one platform save or delete of the record saw. */
export interface FakeWrite {
    Kind: 'save' | 'delete';
    /** The user the Space leg ran as. */
    ParentUserID: string;
    /** The subtype's own user. */
    ChildUserID: string;
    /** The fields that were dirty, in field order. */
    Dirty: string[];
    /** Whether the write ran inside `SpaceRecordDelete`'s mark for this record's space. */
    InRecordDelete: boolean;
    /** Every field's value at the write. */
    Values: Record<string, unknown>;
}

/** The shared log of a test: platform writes and the steps the code under test takes around them. */
export const FakeLog: { Steps: string[] } = { Steps: [] };

/** One provider every record uses: an instance of the mocked SQL Server provider, so it is a `ProviderBase`. */
export const FAKE_PROVIDER = new SQLServerDataProvider();

/** The base of a faked generated entity class. */
export class FakeSpaceRecord {
    public IsSaved = false;
    public ContextCurrentUser: FakeUser;
    public LatestResult: { CompleteMessage: string } | null = null;
    public readonly ProviderToUse = FAKE_PROVIDER;
    public readonly ISAParent: FakeSpaceParent;
    public readonly Fields: FakeField[];
    public readonly Writes: FakeWrite[] = [];
    /** What the platform save returns. */
    public SaveResult = true;
    /** Thrown by the platform save when set. */
    public SaveThrows: Error | null = null;

    public constructor(
        public readonly EntityInfo: { Name: string },
        defaults: Record<string, unknown>,
        caller: FakeUser,
    ) {
        this.ContextCurrentUser = caller;
        this.ISAParent = new FakeSpaceParent(caller);
        this.Fields = Object.entries(defaults).map(([name, value]) => new FakeField(name, value, null));
    }

    public get ActiveUser(): FakeUser {
        return this.ContextCurrentUser;
    }

    public GetFieldByName(name: string): FakeField | null {
        return this.Fields.find((f) => f.Name === name) ?? null;
    }

    public RegisterResultHistoryEntry(result: { CompleteMessage: string }): void {
        this.LatestResult = result;
    }

    /** Merges as `BaseEntity.GetAll` does: the space's values win for current values, the record's own for old ones. */
    public GetAll(oldValues: boolean = false, onlyDirtyFields: boolean = false): Record<string, unknown> {
        const own = Object.fromEntries(
            this.Fields.filter((f) => !f.NotLoaded && (!onlyDirtyFields || f.Dirty)).map((f) => [f.Name, oldValues ? f.OldValue : f.Value]),
        );
        return oldValues ? { ...this.ISAParent.Values, ...own } : { ...own, ...this.ISAParent.Values };
    }

    /** Marks the record as loaded with its current values. */
    public MarkLoaded(): void {
        this.IsSaved = true;
        for (const field of this.Fields) {
            field.OldValue = field.Value;
        }
    }

    public async Save(): Promise<boolean> {
        this.record('save');
        if (this.SaveThrows != null) {
            throw this.SaveThrows;
        }
        if (this.SaveResult) {
            this.MarkLoaded();
        }
        return this.SaveResult;
    }

    public async Delete(): Promise<boolean> {
        this.record('delete');
        return true;
    }

    private idValue(): string | null {
        const id = this.GetFieldByName('ID')?.Value;
        return typeof id === 'string' ? id : null;
    }

    private record(kind: 'save' | 'delete'): void {
        FakeLog.Steps.push(`platform ${kind}`);
        this.Writes.push({
            Kind: kind,
            ParentUserID: this.ISAParent.ContextCurrentUser.ID,
            ChildUserID: this.ContextCurrentUser.ID,
            Dirty: this.Fields.filter((f) => f.Dirty).map((f) => f.Name),
            InRecordDelete: SpaceRecordDelete.IsDeleting(this.idValue()),
            Values: Object.fromEntries(this.Fields.map((f) => [f.Name, f.Value])),
        });
    }
}

/**
 * A faked generated class for `entityName`: every key of `defaults` becomes a typed-property-style accessor over
 * its {@link FakeField}, and every instance starts as a new record with those values, saved by `caller`.
 */
export function FakeSpaceRecordClass(entityName: string, defaults: Record<string, unknown>, caller: FakeUser): new () => FakeSpaceRecord {
    class FakeRecord extends FakeSpaceRecord {
        public constructor() {
            super({ Name: entityName }, defaults, caller);
        }
    }
    for (const name of Object.keys(defaults)) {
        Object.defineProperty(FakeRecord.prototype, name, {
            configurable: true,
            get(this: FakeSpaceRecord): unknown {
                return this.GetFieldByName(name)?.Value ?? null;
            },
            set(this: FakeSpaceRecord, value: unknown): void {
                const field = this.GetFieldByName(name);
                if (field != null) {
                    field.Value = value;
                }
            },
        });
    }
    return FakeRecord;
}
