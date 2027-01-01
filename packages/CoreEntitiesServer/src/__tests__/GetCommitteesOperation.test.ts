import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import { DatabaseProviderStub } from '@memberjunction/unit-testing';
import { MakeUser } from './support/TestDoubles.js';

const COMMITTEE_ID = 'C0000000-0000-0000-0000-00000000000C';
const COMMON_ORG_ID = 'D0000000-0000-0000-0000-00000000000D';
const ORG_ID = 'A0000000-0000-0000-0000-00000000000A';

const COMMITTEES = 'Committees: Committees';
const NOT_FOUND_SENTENCE = 'Record not found.';

const STAFF = MakeUser('staff-1', 'staff@example.test', ['Credentialing Staff']);
const REVIEWER = MakeUser('reviewer-1', 'reviewer@example.test', ['Credentialing Reviewer']);
const SYSTEM = MakeUser('system-1', 'system@example.test');

interface ViewParams { EntityName: string; ExtraFilter: string; Fields?: string[]; OrderBy?: string; MaxRows?: number }

/** A committee as the view returns it: more columns than any caller is shown. */
interface StoredCommittee { ID: string; Name: string; Status: string; OrganizationID: string; MissionStatement: string }

const state = {
    /** Whether the caller reads the accrediting organization named (its row filter is their membership). */
    organizationReadable: true,
    committees: [] as StoredCommittee[],
};
const reads: Array<{ Params: ViewParams; As: string }> = [];
const organizationLoads: Array<{ ID: string; As: string }> = [];

vi.mock('@memberjunction/global', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@memberjunction/global')>()),
    RegisterClass: () => () => {},
    IsValidUUID: (v: string | null | undefined) =>
        v != null && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
}));

vi.mock('@memberjunction/core', async (importOriginal) => {
    const { UserInfo, UserRoleInfo, EntityInfo, ProviderBase, DatabaseProviderBase } = await importOriginal<typeof import('@memberjunction/core')>();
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
                const code = err instanceof RemoteOperationError ? err.Code : 'EXECUTION_ERROR';
                return { Success: false, ResultCode: code, ErrorMessage: err instanceof Error ? err.message : String(err) };
            }
        }
    }
    return { BaseRemotableOperation, DatabaseProviderBase, ProviderBase, UserInfo, UserRoleInfo, EntityInfo, RemoteOperationError, LogError: vi.fn() };
});

vi.mock('../guards/SystemUser.js', () => ({ SystemUser: { Get: () => SYSTEM } }));

vi.mock('../operations/InvitationSupport.js', async () => {
    const { RemoteOperationError } = await import('@memberjunction/core');
    return {
        InvitationSupport: {
            async Read(params: ViewParams[], _p: object, user: UserInfo) {
                return params.map((p) => {
                    reads.push({ Params: p, As: user.ID });
                    if (p.EntityName !== COMMITTEES) {
                        throw new Error(`unexpected entity ${p.EntityName}`);
                    }
                    return state.committees.filter((c) => p.ExtraFilter === `OrganizationID = '${c.OrganizationID}'` || p.ExtraFilter === `ID = '${c.ID}'`);
                });
            },
            async LoadStaffOrganization(id: string, _p: object, user: UserInfo) {
                organizationLoads.push({ ID: id, As: user.ID });
                if (!state.organizationReadable) {
                    throw new RemoteOperationError('REFUSED', NOT_FOUND_SENTENCE);
                }
                return { ID: ORG_ID, OrganizationID: COMMON_ORG_ID, Name: 'Accrediting Body' };
            },
        },
    };
});

const { GetCommitteesServerOperation } = await import('../operations/GetCommitteesServerOperation.js');
const { OrganizationCommittees } = await import('../committee/OrganizationCommittees.js');

type Options = NonNullable<Parameters<InstanceType<typeof GetCommitteesServerOperation>['Execute']>[1]>;

function run(user: UserInfo = STAFF) {
    const options: Options = { provider: new DatabaseProviderStub(), user };
    return new GetCommitteesServerOperation().Execute({ AccreditingOrganizationID: ORG_ID }, options);
}

beforeEach(() => {
    state.organizationReadable = true;
    state.committees = [{ ID: COMMITTEE_ID, Name: 'Appeals Panel', Status: 'Active', OrganizationID: COMMON_ORG_ID, MissionStatement: 'Hears appeals' }];
    reads.length = 0;
    organizationLoads.length = 0;
});

describe('GetCommitteesServerOperation', () => {
    it("decides the caller's standing from the accrediting organization they read, then reads its committees as the system user", async () => {
        const result = await run();
        expect(result.Success).toBe(true);
        expect(organizationLoads).toEqual([{ ID: ORG_ID, As: STAFF.ID }]);
        expect(reads).toEqual([
            {
                Params: { EntityName: COMMITTEES, ExtraFilter: `OrganizationID = '${COMMON_ORG_ID}'`, Fields: ['ID', 'Name', 'Status'], OrderBy: 'Name ASC', IgnoreMaxRows: true, ResultType: 'simple' },
                As: SYSTEM.ID,
            },
        ]);
    });

    it('returns ID, name and status only, whatever else the read holds', async () => {
        const result = await run();
        expect(result.Output).toEqual({ Committees: [{ ID: COMMITTEE_ID, Name: 'Appeals Panel', Status: 'Active' }] });
    });

    it('refuses an accrediting organization the caller does not read as not found, and reads no committee', async () => {
        state.organizationReadable = false;
        const result = await run();
        expect(result).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_SENTENCE });
        expect(reads).toEqual([]);
    });

    it('refuses a caller without Credentialing Staff before anything is read', async () => {
        const result = await run(REVIEWER);
        expect(result).toMatchObject({ Success: false, ResultCode: 'FORBIDDEN' });
        expect(organizationLoads).toEqual([]);
        expect(reads).toEqual([]);
    });

    it('gives an organization with no committees an empty list', async () => {
        state.committees = [];
        expect((await run()).Output).toEqual({ Committees: [] });
    });
});

describe('OrganizationCommittees', () => {
    const provider = new DatabaseProviderStub();

    it('reads no committee for an organization ID that is not a UUID', async () => {
        expect(await OrganizationCommittees.Of("x' OR 1=1 --", ['ID'], provider)).toEqual([]);
        expect(reads).toEqual([]);
    });

    it("reads one committee's owner as the system user", async () => {
        expect(await OrganizationCommittees.Owner(COMMITTEE_ID, provider)).toMatchObject({ ID: COMMITTEE_ID, OrganizationID: COMMON_ORG_ID });
        expect(reads).toEqual([
            { Params: { EntityName: COMMITTEES, ExtraFilter: `ID = '${COMMITTEE_ID}'`, Fields: ['ID', 'OrganizationID'], MaxRows: 1, ResultType: 'simple' }, As: SYSTEM.ID },
        ]);
    });

    it('answers null for a committee that does not exist, and for an ID that is not a UUID without reading', async () => {
        state.committees = [];
        expect(await OrganizationCommittees.Owner(COMMITTEE_ID, provider)).toBeNull();
        reads.length = 0;
        expect(await OrganizationCommittees.Owner("x' OR 1=1 --", provider)).toBeNull();
        expect(reads).toEqual([]);
    });
});
