import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import { DatabaseProviderStub } from '@memberjunction/unit-testing';
import { MakeUser } from './support/TestDoubles.js';

const COMMITTEE_ID = 'C0000000-0000-0000-0000-00000000000C';
const COMMON_ORG_ID = 'D0000000-0000-0000-0000-00000000000D';
const ORG_ID = 'A0000000-0000-0000-0000-00000000000A';
const OTHER_ORG_ID = 'A1000000-0000-0000-0000-00000000000A';
const OTHER_COMMON_ORG_ID = 'D1000000-0000-0000-0000-00000000000D';
const PERSON_ID = 'B0000000-0000-0000-0000-00000000000B';
const MEMBER_USER_ID = 'E0000000-0000-0000-0000-00000000000E';

const COMMITTEES = 'Committees: Committees';
const ORGANIZATIONS = 'MJ_BizApps_Credentialing: Accrediting Organizations';
const NOT_FOUND_SENTENCE = 'Record not found.';

const STAFF = MakeUser('staff-1', 'staff@example.test', ['Credentialing Staff']);
const REVIEWER = MakeUser('reviewer-1', 'reviewer@example.test', ['Credentialing Reviewer']);
const SYSTEM = MakeUser('system-1', 'system@example.test');

interface ViewParams { EntityName: string; ExtraFilter: string; Fields?: string[]; MaxRows?: number }

/** The result BizApps Committees' `Committees.SetCommitteeMember` gives the next call. */
interface CommitteesResult { Success: boolean; ResultCode: string; ErrorMessage?: string; Output?: object }

const INITIAL_COMMITTEES_RESULT: CommitteesResult = { Success: true, ResultCode: 'SUCCESS' };

/** What the caller reads of an accrediting organization. */
interface OrganizationKey { ID: string; OrganizationID: string }

/** The accrediting organization the staff member belongs to: the one whose Common organization owns the committee. */
const STAFF_ORGANIZATIONS: OrganizationKey[] = [{ ID: ORG_ID, OrganizationID: COMMON_ORG_ID }];

const state: {
    committeeExists: boolean;
    organizations: OrganizationKey[];
    memberExists: boolean;
    memberHasPerson: boolean;
    memberIsInternal: boolean;
    committeesResult: CommitteesResult;
} = {
    committeeExists: true,
    organizations: STAFF_ORGANIZATIONS,
    memberExists: true,
    memberHasPerson: true,
    memberIsInternal: false,
    committeesResult: INITIAL_COMMITTEES_RESULT,
};

/** Every step, in order: reads (with their user), locks, user/person work, the Committees call, rollback. */
const steps: string[] = [];
const committeesCalls: Array<{ Input: object; As: string }> = [];

vi.mock('@memberjunction/global', async (importOriginal) => ({
    // The real module under the overrides below: the real core classes the core mock re-exports need it.
    ...(await importOriginal<typeof import('@memberjunction/global')>()),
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
    UUIDsEqual: (a: string | null | undefined, b: string | null | undefined) => a != null && b != null && a.toLowerCase() === b.toLowerCase(),
    IsValidUUID: (v: string | null | undefined) =>
        v != null && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
}));

vi.mock('@memberjunction/core', async (importOriginal) => {
    // The real user and provider classes: each run hands the operation a real UserInfo and a DatabaseProviderStub.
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
                steps.push('roll back');
                const code = err instanceof RemoteOperationError ? err.Code : 'EXECUTION_ERROR';
                return { Success: false, ResultCode: code, ErrorMessage: err instanceof Error ? err.message : String(err) };
            }
        }
    }
    return {
        BaseRemotableOperation,
        DatabaseProviderBase,
        ProviderBase,
        UserInfo,
        UserRoleInfo,
        EntityInfo,
        RemoteOperationError,
        LogError: vi.fn(),
        RunInEntityTransaction: async <T>(_provider: object, work: () => Promise<T>): Promise<T> => {
            steps.push('begin transaction');
            return work();
        },
    };
});

vi.mock('../guards/AuthoringLock.js', () => ({
    AuthoringLock: {
        ForUserEmail: async (email: string, _p: object, user: UserInfo) => { steps.push(`lock email ${email} as ${user.ID}`); },
        ForOrganization: async (id: string, _p: object, user: UserInfo) => { steps.push(`lock organization ${id} as ${user.ID}`); },
    },
}));

vi.mock('../guards/SystemUser.js', () => ({ SystemUser: { Get: () => SYSTEM } }));

vi.mock('../guards/PersonUserLink.js', () => ({
    PersonUserLink: {
        PersonIDForUser: async (userID: string, _p: object, user: UserInfo) => {
            steps.push(`person of ${userID} as ${user.ID}`);
            return state.memberHasPerson ? PERSON_ID : null;
        },
    },
}));

vi.mock('../operations/InvitationSupport.js', () => ({
    InvitationSupport: {
        async Read(params: ViewParams[], _p: object, user: UserInfo) {
            return params.map((p) => {
                steps.push(`read ${p.EntityName} as ${user.ID}: ${p.ExtraFilter}`);
                if (p.EntityName === COMMITTEES) {
                    return state.committeeExists ? [{ ID: COMMITTEE_ID, OrganizationID: COMMON_ORG_ID }] : [];
                }
                if (p.EntityName === ORGANIZATIONS) {
                    return state.organizations;
                }
                throw new Error(`unexpected entity ${p.EntityName}`);
            });
        },
        async FindUserByEmail(email: string, _p: object, user: UserInfo) {
            steps.push(`find user ${email} as ${user.ID}`);
            return state.memberExists ? { ID: MEMBER_USER_ID } : null;
        },
        async EnsureUserAndPerson(input: { Email: string }, _p: object, user: UserInfo) {
            steps.push(`ensure user and person ${input.Email} as ${user.ID}`);
            return { UserID: MEMBER_USER_ID, PersonID: PERSON_ID, IsInternal: state.memberIsInternal };
        },
        async EnsureRoleAndAppGrants(userID: string, role: string, _p: object, user: UserInfo) {
            steps.push(`grant ${role} to ${userID} as ${user.ID}`);
        },
        async RefreshUserCache() {
            steps.push('refresh user cache');
        },
        async IssueRoleLinkAfterCommit(email: string, role: string) {
            steps.push(`issue ${role} link to ${email}`);
            return { EmailSent: true, InvitationUrl: 'https://example.test/link', ExpiresAt: '2026-12-01T00:00:00.000Z', InvitationNote: null };
        },
    },
}));

/** BizApps Committees' operation contract: records the call and gives {@link state.committeesResult}. */
vi.mock('@mj-biz-apps/committees-core', () => ({
    COMMITTEES_OPERATION_REFUSED: 'REFUSED',
    SetCommitteeMemberOperation: class {
        async Execute(input: { Active: boolean }, options: { user: UserInfo }): Promise<CommitteesResult> {
            const { CredentialingCommitteeCalls } = await import('../committee/CredentialingCommitteeCalls.js');
            const inside = CredentialingCommitteeCalls.IsInside(options.user) ? ' inside Credentialing\'s call' : '';
            steps.push(`Committees.SetCommitteeMember ${input.Active ? 'active' : 'ended'} as ${options.user.ID}${inside}`);
            committeesCalls.push({ Input: input, As: options.user.ID });
            return state.committeesResult;
        }
    },
}));

const { SetCommitteeMemberServerOperation } = await import('../operations/SetCommitteeMemberServerOperation.js');

type Input = { CommitteeID: string; Email: string; FirstName: string; LastName: string; Active: boolean };
type Options = NonNullable<Parameters<InstanceType<typeof SetCommitteeMemberServerOperation>['Execute']>[1]>;

function run(input: Partial<Input>, user: UserInfo = STAFF) {
    const options: Options = { provider: new DatabaseProviderStub(), user };
    return new SetCommitteeMemberServerOperation().Execute(
        { CommitteeID: COMMITTEE_ID, Email: ' Casey@Example.test ', FirstName: 'Casey', LastName: 'Member', Active: true, ...input },
        options,
    );
}

const COMMITTEE_READ = `read ${COMMITTEES} as ${SYSTEM.ID}: ID = '${COMMITTEE_ID}'`;
const ORGANIZATION_READ = `read ${ORGANIZATIONS} as ${STAFF.ID}: `;
const LOCKS = [`lock email casey@example.test as ${STAFF.ID}`, `lock organization ${ORG_ID} as ${STAFF.ID}`];

beforeEach(() => {
    state.committeeExists = true;
    state.organizations = STAFF_ORGANIZATIONS;
    state.memberExists = true;
    state.memberHasPerson = true;
    state.memberIsInternal = false;
    state.committeesResult = { Success: true, ResultCode: 'SUCCESS', Output: { TermID: 'T', TermCreated: true, MembershipID: 'M', MembershipCreated: true, EndedCount: 0 } };
    steps.length = 0;
    committeesCalls.length = 0;
});

describe('SetCommitteeMemberServerOperation', () => {
    it("reads the caller's accrediting organizations as the caller and then the committee's owner as the system user, creates the person as the system user, then has Committees add the membership as the caller", async () => {
        const result = await run({});
        expect(result.Success).toBe(true);
        expect(steps).toEqual([
            ORGANIZATION_READ,
            COMMITTEE_READ,
            'begin transaction',
            ...LOCKS,
            ORGANIZATION_READ,
            COMMITTEE_READ,
            `ensure user and person casey@example.test as ${SYSTEM.ID}`,
            `grant Credentialing Committee to ${MEMBER_USER_ID} as ${SYSTEM.ID}`,
            `Committees.SetCommitteeMember active as ${STAFF.ID} inside Credentialing's call`,
            'refresh user cache',
            'issue Credentialing Committee link to casey@example.test',
        ]);
        expect(committeesCalls).toEqual([{ Input: { CommitteeID: COMMITTEE_ID, PersonID: PERSON_ID, Active: true }, As: STAFF.ID }]);
    });

    it('returns the PeopleInvitationOutput the People screen reads: the link for an external member', async () => {
        const result = await run({});
        expect(result.Output).toEqual({
            UserID: MEMBER_USER_ID,
            EmailSent: true,
            InvitationUrl: 'https://example.test/link',
            ExpiresAt: '2026-12-01T00:00:00.000Z',
            InvitationNote: null,
        });
    });

    it('issues no link for an internal member and says to use their usual account', async () => {
        state.memberIsInternal = true;
        const result = await run({});
        expect(result.Output).toMatchObject({ UserID: MEMBER_USER_ID, EmailSent: false, InvitationUrl: null, ExpiresAt: null });
        expect(steps.some((s) => s.startsWith('issue '))).toBe(false);
    });

    it('ends the membership through Committees for the person of the email, issuing nothing', async () => {
        state.committeesResult = { Success: true, ResultCode: 'SUCCESS', Output: { TermID: null, TermCreated: false, MembershipID: null, MembershipCreated: false, EndedCount: 1 } };
        const result = await run({ Active: false, FirstName: '', LastName: '' });
        expect(result.Output).toEqual({ UserID: MEMBER_USER_ID, EmailSent: false, InvitationUrl: null, ExpiresAt: null, InvitationNote: null });
        expect(committeesCalls).toEqual([{ Input: { CommitteeID: COMMITTEE_ID, PersonID: PERSON_ID, Active: false }, As: STAFF.ID }]);
        expect(steps).not.toContain('refresh user cache');
    });

    it('succeeds, changing nothing, when the person has no Active membership to end', async () => {
        state.committeesResult = { Success: true, ResultCode: 'SUCCESS', Output: { TermID: null, TermCreated: false, MembershipID: null, MembershipCreated: false, EndedCount: 0 } };
        expect((await run({ Active: false })).Success).toBe(true);
    });

    it('refuses ending the membership of an email with no user, or a user with no person, as not found, before calling Committees', async () => {
        state.memberExists = false;
        expect(await run({ Active: false })).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_SENTENCE });
        state.memberExists = true;
        state.memberHasPerson = false;
        expect(await run({ Active: false })).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_SENTENCE });
        expect(committeesCalls).toEqual([]);
    });

    it('refuses a committee that does not exist as not found, before any lock or write', async () => {
        state.committeeExists = false;
        const result = await run({});
        expect(result).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_SENTENCE });
        expect(steps).toEqual([ORGANIZATION_READ, COMMITTEE_READ, 'roll back']);
    });

    it("refuses a committee of an organization the caller is not staff of exactly as one that does not exist, with the same reads, before any lock or write", async () => {
        state.organizations = [{ ID: OTHER_ORG_ID, OrganizationID: OTHER_COMMON_ORG_ID }];
        const result = await run({});
        expect(result).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_SENTENCE });
        expect(steps).toEqual([ORGANIZATION_READ, COMMITTEE_READ, 'roll back']);
    });

    it('refuses a caller who reads no accrediting organization as not found, without reading the committee', async () => {
        state.organizations = [];
        const result = await run({});
        expect(result).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_SENTENCE });
        expect(steps).toEqual([ORGANIZATION_READ, 'roll back']);
    });

    it('refuses a committee ID that is not a UUID as not found, without reading', async () => {
        const result = await run({ CommitteeID: "x' OR 1=1 --" });
        expect(result).toMatchObject({ Success: false, ErrorMessage: NOT_FOUND_SENTENCE });
        expect(steps).toEqual(['roll back']);
    });

    it('refuses a caller without Credentialing Staff before anything is read', async () => {
        const result = await run({}, REVIEWER);
        expect(result).toMatchObject({ Success: false, ResultCode: 'FORBIDDEN' });
        expect(steps).toEqual([]);
    });

    it("gives a Committees refusal as this operation's refusal, rolling back the person it created", async () => {
        state.committeesResult = { Success: false, ResultCode: 'REFUSED', ErrorMessage: 'This committee is dissolved; its members cannot change.' };
        const result = await run({});
        expect(result).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: 'This committee is dissolved; its members cannot change.' });
        expect(steps.at(-1)).toBe('roll back');
        expect(steps.some((s) => s.startsWith('issue '))).toBe(false);
    });

    it('gives a Committees FORBIDDEN as FORBIDDEN', async () => {
        state.committeesResult = { Success: false, ResultCode: 'FORBIDDEN', ErrorMessage: 'Not authorized' };
        expect(await run({})).toMatchObject({ Success: false, ResultCode: 'FORBIDDEN', ErrorMessage: 'Not authorized' });
    });
});
