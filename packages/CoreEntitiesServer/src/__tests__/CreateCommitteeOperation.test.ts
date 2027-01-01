import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import { MakeUser } from './support/TestDoubles.js';

const PROGRAM_ID = 'F0000000-0000-0000-0000-00000000000F';
const ORG_ID = 'A0000000-0000-0000-0000-00000000000A';
const COMMON_ORG_ID = 'D0000000-0000-0000-0000-00000000000D';
const TYPE_ID = 'B0000000-0000-0000-0000-00000000000B';
const NEW_COMMITTEE_ID = 'C0000000-0000-0000-0000-00000000000C';

const PROGRAMS = 'MJ_BizApps_Credentialing: Programs';
const ORGANIZATIONS = 'MJ_BizApps_Credentialing: Accrediting Organizations';

const STAFF = MakeUser('staff-1', 'staff@example.test', ['Credentialing Staff']);
const ADMIN = MakeUser('admin-1', 'admin@example.test', ['Credentialing Admin']);

const NOT_FOUND_SENTENCE = 'Record not found.';

/** What the fake database holds; reads see it whatever the user (the user is recorded, not applied). */
const db = {
    programReadable: true,
    organizationReadable: true,
};

/** The result BizApps Committees' `Committees.CreateCommittee` gives the next call. */
interface CommitteesResult { Success: boolean; ResultCode: string; ErrorMessage?: string; Output?: { CommitteeID: string; Name: string } }
let committeesResult: CommitteesResult;

/** Every step the operation took, in order: reads (with the user they ran as), the lock and the Committees call. */
const steps: string[] = [];

/** The inputs and acting users of every `Committees.CreateCommittee` call. */
const committeesCalls: Array<{ Input: object; As: string; Provider: object }> = [];

interface ViewParams { EntityName: string; ExtraFilter: string; Fields?: string[]; MaxRows?: number }
interface ViewResult { Success: boolean; Results: object[]; ErrorMessage?: string }

function viewResult(p: ViewParams, user: UserInfo): ViewResult {
    steps.push(`read ${p.EntityName} as ${user.ID}: ${p.ExtraFilter} [${(p.Fields ?? []).join(',')}] max ${p.MaxRows ?? 'none'}`);
    switch (p.EntityName) {
        case PROGRAMS:
            return { Success: true, Results: db.programReadable && p.ExtraFilter !== '1 = 0' ? [{ ID: PROGRAM_ID, AccreditingOrganizationID: ORG_ID }] : [] };
        case ORGANIZATIONS:
            return { Success: true, Results: db.organizationReadable ? [{ OrganizationID: COMMON_ORG_ID }] : [] };
        default:
            return { Success: false, Results: [], ErrorMessage: `unexpected entity ${p.EntityName}` };
    }
}

/** The provider base classes the `@memberjunction/core` mock exports; the SQL Server provider mock extends them. */
const fakeProviders = vi.hoisted(() => {
    class DatabaseProviderBase {}
    return { DatabaseProviderBase };
});

vi.mock('@memberjunction/global', async (importOriginal) => ({
    // The real module under the overrides below: the real UserInfo the core mock re-exports needs it.
    ...(await importOriginal<typeof import('@memberjunction/global')>()),
    // The outbox signal (imported by OperationSupport) is a BaseSingleton; one instance per class is all it needs here.
    BaseSingleton: (() => {
        const instances = new Map<object, object>();
        return class BaseSingletonMock {
            protected static getInstance<T extends object>(this: new () => T): T {
                const existing = instances.get(this);
                if (existing instanceof this) {
                    return existing;
                }
                const created = new this();
                instances.set(this, created);
                return created;
            }
        };
    })(),
    RegisterClass: () => () => {},
    EscapeSQLString: (v: string) => v.replace(/'/g, "''"),
    IsValidUUID: (v: string | null | undefined) =>
        v != null && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
    UUIDsEqual: (a: string | null | undefined, b: string | null | undefined) =>
        a != null && b != null && a.toLowerCase() === b.toLowerCase(),
}));

vi.mock('@memberjunction/core', async (importOriginal) => {
    // The real user classes, so the operation is handed a real UserInfo.
    const { UserInfo, UserRoleInfo, EntityInfo } = await importOriginal<typeof import('@memberjunction/core')>();
    class RemoteOperationError extends Error {
        constructor(public Code: string, message: string) { super(message); }
    }
    interface ExecuteOptions { provider: object; user: UserInfo }
    interface Result { Success: boolean; ResultCode: string; ErrorMessage?: string; Output?: object }
    /** Stands in for MJ's dispatch: Authorize, then the body; a RemoteOperationError becomes its code and message. */
    abstract class BaseRemotableOperation {
        protected abstract Authorize(input: object, user: UserInfo): Promise<boolean>;
        protected abstract InternalExecute(input: object, provider: object, user: UserInfo): Promise<object>;
        async Execute(input: object, options: ExecuteOptions): Promise<Result> {
            if (!(await this.Authorize(input, options.user))) {
                return { Success: false, ResultCode: 'FORBIDDEN', ErrorMessage: 'Not authorized' };
            }
            try {
                return { Success: true, ResultCode: 'SUCCESS', Output: await this.InternalExecute(input, options.provider, options.user) };
            } catch (err) {
                steps.push('roll back');
                const code = err instanceof RemoteOperationError ? err.Code : 'EXECUTION_ERROR';
                return { Success: false, ResultCode: code, ErrorMessage: err instanceof Error ? err.message : String(err) };
            }
        }
    }
    const runView = {
        async RunView(p: ViewParams, user: UserInfo) { return viewResult(p, user); },
        async RunViews(params: ViewParams[], user: UserInfo) { return params.map((p) => viewResult(p, user)); },
    };
    return {
        BaseRemotableOperation,
        DatabaseProviderBase: fakeProviders.DatabaseProviderBase,
        UserInfo,
        UserRoleInfo,
        EntityInfo,
        RemoteOperationError,
        LogError: vi.fn(),
        RunInEntityTransaction: async <T>(_provider: object, work: () => Promise<T>): Promise<T> => {
            steps.push('begin transaction');
            return work();
        },
        RunView: { FromMetadataProvider: () => runView },
    };
});

vi.mock('@memberjunction/sqlserver-dataprovider', async () => {
    class SQLServerDataProvider extends fakeProviders.DatabaseProviderBase {
        async ExecuteSQL(_query: string, params: { LockResource: string }, _options: object, user: UserInfo): Promise<Array<{ Result: number }>> {
            steps.push(`lock ${params.LockResource} as ${user.ID}`);
            return [{ Result: 0 }];
        }
    }
    return { SQLServerDataProvider };
});

/** BizApps Committees' operation contract: records the call and gives {@link committeesResult}. */
vi.mock('@mj-biz-apps/committees-core', () => ({
    COMMITTEES_OPERATION_REFUSED: 'REFUSED',
    CreateCommitteeOperation: class {
        async Execute(input: object, options: { provider: object; user: UserInfo }): Promise<CommitteesResult> {
            const { CredentialingCommitteeCalls } = await import('../committee/CredentialingCommitteeCalls.js');
            steps.push(`Committees.CreateCommittee as ${options.user.ID}${CredentialingCommitteeCalls.IsInside(options.user) ? ' inside Credentialing\'s call' : ''}`);
            committeesCalls.push({ Input: input, As: options.user.ID, Provider: options.provider });
            return committeesResult;
        }
    },
}));

const { SQLServerDataProvider } = await import('@memberjunction/sqlserver-dataprovider');
const { CreateCommitteeServerOperation } = await import('../operations/CreateCommitteeServerOperation.js');

type Input = { ProgramID: string; Name: string; CommitteeTypeID: string };
type Options = NonNullable<Parameters<InstanceType<typeof CreateCommitteeServerOperation>['Execute']>[1]>;

/** Runs the operation as `user` on a fresh fake provider. */
function run(input: Partial<Input>, user: UserInfo = STAFF) {
    const provider = new SQLServerDataProvider();
    const options: Options = { provider, user };
    return { provider, result: new CreateCommitteeServerOperation().Execute({ ProgramID: PROGRAM_ID, Name: 'Standards Committee', CommitteeTypeID: TYPE_ID, ...input }, options) };
}

const PROGRAM_STEP = `read ${PROGRAMS} as ${STAFF.ID}: ID = '${PROGRAM_ID}' [ID,AccreditingOrganizationID] max 1`;
const LOCK_STEP = `lock cred-accrediting-organization:${ORG_ID.toLowerCase()} as ${STAFF.ID}`;
const ORGANIZATION_STEP = `read ${ORGANIZATIONS} as ${STAFF.ID}: ID = '${ORG_ID}' [OrganizationID] max 1`;
// Inside the mark: CredentialingCommitteeAccess widens Committees' rule for this call only.
const COMMITTEES_STEP = `Committees.CreateCommittee as ${STAFF.ID} inside Credentialing's call`;

beforeEach(() => {
    db.programReadable = true;
    db.organizationReadable = true;
    committeesResult = { Success: true, ResultCode: 'SUCCESS', Output: { CommitteeID: NEW_COMMITTEE_ID, Name: 'Standards Committee' } };
    steps.length = 0;
    committeesCalls.length = 0;
});

describe('CreateCommitteeServerOperation', () => {
    it('reads the program as the caller, locks its organization, reads the owner as the caller, then has Committees create the committee as the caller', async () => {
        const result = await run({}).result;
        expect(result.Success).toBe(true);
        expect(result.Output).toEqual({ CommitteeID: NEW_COMMITTEE_ID, Name: 'Standards Committee' });
        expect(steps).toEqual(['begin transaction', PROGRAM_STEP, LOCK_STEP, ORGANIZATION_STEP, COMMITTEES_STEP]);
    });

    it('asks Committees for a private committee of the given type and name, owned by the Common organization behind the program, on the same provider', async () => {
        const { provider, result } = run({ Name: '  Standards    Review Committee ' });
        await result;
        expect(committeesCalls).toEqual([
            {
                Input: { OrganizationID: COMMON_ORG_ID, Name: '  Standards    Review Committee ', TypeID: TYPE_ID, IsPublic: false },
                As: STAFF.ID,
                Provider: provider,
            },
        ]);
    });

    it('returns the committee and the name as Committees stored it', async () => {
        committeesResult = { Success: true, ResultCode: 'SUCCESS', Output: { CommitteeID: NEW_COMMITTEE_ID, Name: 'Standards Review Committee' } };
        const result = await run({ Name: '  Standards    Review Committee ' }).result;
        expect(result.Output).toEqual({ CommitteeID: NEW_COMMITTEE_ID, Name: 'Standards Review Committee' });
    });

    it('refuses a caller without Credentialing Staff before anything is read or called', async () => {
        const result = await run({}, ADMIN).result;
        expect(result.Success).toBe(false);
        expect(result.ResultCode).toBe('FORBIDDEN');
        expect(steps).toEqual([]);
    });

    it('refuses a program the caller cannot read as not found, before any lock or Committees call', async () => {
        db.programReadable = false;
        const result = await run({}).result;
        expect(result).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_SENTENCE });
        expect(steps).toEqual(['begin transaction', PROGRAM_STEP, 'roll back']);
    });

    it('refuses a program ID that is not a UUID as not found, without sending it to the database', async () => {
        const result = await run({ ProgramID: "x' OR 1=1 --" }).result;
        expect(result).toMatchObject({ Success: false, ErrorMessage: NOT_FOUND_SENTENCE });
        expect(steps).toEqual(['begin transaction', `read ${PROGRAMS} as ${STAFF.ID}: 1 = 0 [ID,AccreditingOrganizationID] max 1`, 'roll back']);
    });

    it('refuses an organization the caller cannot read as not found, before any Committees call', async () => {
        db.organizationReadable = false;
        const result = await run({}).result;
        expect(result).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_SENTENCE });
        expect(steps).toEqual(['begin transaction', PROGRAM_STEP, LOCK_STEP, ORGANIZATION_STEP, 'roll back']);
        expect(committeesCalls).toEqual([]);
    });

    it("gives a Committees refusal (a duplicate name, a missing type) as this operation's refusal, with Committees' sentence", async () => {
        for (const sentence of ["Enter the committee's name.", 'Choose a committee type.', 'A committee named Standards Committee already exists for this organization.']) {
            steps.length = 0;
            committeesResult = { Success: false, ResultCode: 'REFUSED', ErrorMessage: sentence };
            const result = await run({}).result;
            expect(result).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: sentence });
            expect(steps).toEqual(['begin transaction', PROGRAM_STEP, LOCK_STEP, ORGANIZATION_STEP, COMMITTEES_STEP, 'roll back']);
        }
    });

    it('gives a Committees FORBIDDEN (the caller may not act for the organization) as FORBIDDEN, with its sentence', async () => {
        committeesResult = { Success: false, ResultCode: 'FORBIDDEN', ErrorMessage: 'You cannot create committees for this organization.' };
        const result = await run({}).result;
        expect(result).toMatchObject({ Success: false, ResultCode: 'FORBIDDEN', ErrorMessage: 'You cannot create committees for this organization.' });
    });

    it('fails as an execution error when Committees fails for any other reason, naming the code', async () => {
        committeesResult = { Success: false, ResultCode: 'UNKNOWN_OPERATION', ErrorMessage: "Remote operation 'Committees.CreateCommittee' is not registered" };
        const result = await run({}).result;
        expect(result.Success).toBe(false);
        expect(result.ResultCode).toBe('EXECUTION_ERROR');
        expect(result.ErrorMessage).toContain('UNKNOWN_OPERATION');
    });
});
