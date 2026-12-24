import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EntityInfo, UserInfo } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';

const COMMON_ORG_ID = 'D0000000-0000-0000-0000-00000000000D';
const STAFF_ID = 'E0000000-0000-0000-0000-00000000000E';

/** The fields of a user the mocked reads and Committees' rule record. */
interface CallingUser { ID: string }

const STAFF = new UserInfo(null, { ID: STAFF_ID, Email: 'staff@example.test', UserRoles: [{ Role: 'Credentialing Staff' }] });
const NOT_STAFF = new UserInfo(null, { ID: STAFF_ID, Email: 'admin@example.test', UserRoles: [{ Role: 'Credentialing Admin' }] });
const SYSTEM = new UserInfo(null, { ID: 'system-1', Email: 'system@example.test', UserRoles: [] });

interface ViewParams { EntityName: string; ExtraFilter: string; Fields?: string[]; MaxRows?: number }

const state = {
    /** Whether the membership read finds an accrediting organization. */
    staffMember: false,
    /** What Committees' own rule answers. */
    baseAllows: false,
    readFails: false,
};
const reads: Array<{ Params: ViewParams; As: string }> = [];
const baseCalls: string[] = [];
const baseSeatCalls: string[] = [];
/** Hoisted: the real @memberjunction/core registers its own classes through the mocked RegisterClass as it loads. */
const registrations = vi.hoisted((): Array<{ Base: string; Key: string; Priority: number }> => []);

vi.mock('@memberjunction/global', async (importOriginal) => ({
    // The real module under the overrides below, which the real @memberjunction/core classes this test uses import.
    ...(await importOriginal<typeof import('@memberjunction/global')>()),
    BaseSingleton: (() => {
        const instances = new Map<object, object>();
        return class BaseSingletonMock {
            protected static getInstance<T extends object>(this: new () => T): T {
                let existing = instances.get(this);
                if (existing == null) {
                    existing = new this();
                    instances.set(this, existing);
                }
                return existing as T;
            }
        };
    })(),
    RegisterClass: (base: { name: string }, key: string, priority: number) => () => {
        registrations.push({ Base: base.name, Key: key, Priority: priority });
    },
    UUIDsEqual: (a: string | null | undefined, b: string | null | undefined) => a != null && b != null && a.toLowerCase() === b.toLowerCase(),
    IsValidUUID: (v: string | null | undefined) =>
        v != null && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
}));

vi.mock('@memberjunction/core', async (importOriginal) => ({
    // The real metadata classes (UserInfo, EntityInfo, ProviderBase), so the test's users and provider need no cast.
    ...(await importOriginal<typeof import('@memberjunction/core')>()),
    // The credentialing-core contracts extend it; nothing here runs an operation.
    BaseRemotableOperation: class {},
    DatabaseProviderBase: class {},
    RemoteOperationError: class extends Error {},
    RunInEntityTransaction: async <T>(_p: object, work: () => Promise<T>): Promise<T> => work(),
    RunView: {
        FromMetadataProvider: () => ({
            async RunView(params: ViewParams, user: CallingUser) {
                reads.push({ Params: params, As: user.ID });
                if (state.readFails) {
                    return { Success: false, Results: [], ErrorMessage: 'the database went away' };
                }
                return { Success: true, Results: state.staffMember ? [{ ID: 'A0000000-0000-0000-0000-00000000000A' }] : [] };
            },
        }),
    },
}));

vi.mock('@memberjunction/generic-database-provider', () => ({
    UserCache: { Instance: { GetSystemUser: () => SYSTEM } },
}));

/** BizApps Committees' default rule: records each call and answers {@link state.baseAllows}. */
vi.mock('@mj-biz-apps/committees-core-entities-server/operations', () => ({
    COMMITTEE_ORGANIZATION_ACCESS_KEY: 'Default',
    CommitteeOrganizationAccess: class CommitteeOrganizationAccess {
        async CanActForOrganization(organizationID: string, user: CallingUser): Promise<boolean> {
            baseCalls.push(`${organizationID} ${user.ID}`);
            return state.baseAllows;
        }
        async MaySeatPerson(personID: string, committee: { ID: string; OrganizationID: string | null }, user: CallingUser): Promise<boolean> {
            baseSeatCalls.push(`${personID} ${committee.ID} ${user.ID}`);
            return state.baseAllows;
        }
    },
}));

const { CredentialingCommitteeAccess } = await import('../committee/CredentialingCommitteeAccess.js');
const { CredentialingCommitteeCalls } = await import('../committee/CredentialingCommitteeCalls.js');

const provider = new EntitiesOnlyProvider([
    new EntityInfo({ Name: 'MJ_BizApps_Credentialing: Organization Memberships', SchemaName: '__mj_BizAppsCredentialing', BaseView: 'vwOrganizationMemberships' }),
]);

/** Committees' check of the caller, as Credentialing's own in-process call makes it (inside the mark), unless `direct`. */
function canAct(organizationID: string, user: UserInfo, direct = false): Promise<boolean> {
    const check = (): Promise<boolean> => new CredentialingCommitteeAccess().CanActForOrganization(organizationID, user, provider);
    return direct ? check() : CredentialingCommitteeCalls.Run(user, check);
}

const COMMITTEE = { ID: 'C0000000-0000-0000-0000-00000000000C', OrganizationID: COMMON_ORG_ID };
const OUTSIDER_PERSON = 'F0000000-0000-0000-0000-00000000000F';

function maySeat(user: UserInfo, direct = false, committee: { ID: string; OrganizationID: string | null } = COMMITTEE): Promise<boolean> {
    const check = (): Promise<boolean> => new CredentialingCommitteeAccess().MaySeatPerson(OUTSIDER_PERSON, committee, user, provider);
    return direct ? check() : CredentialingCommitteeCalls.Run(user, check);
}

beforeEach(() => {
    state.staffMember = false;
    state.baseAllows = false;
    state.readFails = false;
    reads.length = 0;
    baseCalls.length = 0;
    baseSeatCalls.length = 0;
});

describe('CredentialingCommitteeAccess', () => {
    it('registers above Committees\' default rule, under its key', () => {
        expect(registrations).toContainEqual({ Base: 'CommitteeOrganizationAccess', Key: 'Default', Priority: 10 });
    });

    it('admits staff who are members of the accrediting organization behind the Common organization, without asking Committees', async () => {
        state.staffMember = true;
        expect(await canAct(COMMON_ORG_ID, STAFF)).toBe(true);
        expect(baseCalls).toEqual([]);
    });

    it('reads the membership once, as the system user, keyed by the organization and the caller', async () => {
        state.staffMember = true;
        await canAct(COMMON_ORG_ID, STAFF);
        expect(reads).toEqual([
            {
                Params: {
                    EntityName: 'MJ_BizApps_Credentialing: Accrediting Organizations',
                    ExtraFilter:
                        `OrganizationID = '${COMMON_ORG_ID}' AND ID IN ` +
                        `(SELECT m.AccreditingOrganizationID FROM [__mj_BizAppsCredentialing].[vwOrganizationMemberships] m WHERE m.UserID = '${STAFF_ID}')`,
                    Fields: ['ID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
                As: SYSTEM.ID,
            },
        ]);
    });

    it("defers to Committees' rule for staff with no membership of that organization", async () => {
        expect(await canAct(COMMON_ORG_ID, STAFF)).toBe(false);
        expect(baseCalls).toEqual([`${COMMON_ORG_ID} ${STAFF_ID}`]);
        state.baseAllows = true;
        expect(await canAct(COMMON_ORG_ID, STAFF)).toBe(true);
    });

    it("defers to Committees' rule, without reading, for a user who does not hold Credentialing Staff", async () => {
        state.staffMember = true;
        expect(await canAct(COMMON_ORG_ID, NOT_STAFF)).toBe(false);
        expect(reads).toEqual([]);
        expect(baseCalls).toEqual([`${COMMON_ORG_ID} ${STAFF_ID}`]);
    });

    it('never sends an organization ID that is not a UUID to the database', async () => {
        state.staffMember = true;
        expect(await canAct("x' OR 1=1 --", STAFF)).toBe(false);
        expect(reads).toEqual([]);
    });

    it('fails rather than answering when the membership read fails', async () => {
        state.readFails = true;
        await expect(canAct(COMMON_ORG_ID, STAFF)).rejects.toThrow('the database went away');
    });

    it("gives staff calling a Committees operation directly (outside Credentialing's call) only Committees' rule, without reading", async () => {
        state.staffMember = true;
        expect(await canAct(COMMON_ORG_ID, STAFF, true)).toBe(false);
        expect(reads).toEqual([]);
        expect(baseCalls).toEqual([`${COMMON_ORG_ID} ${STAFF_ID}`]);
    });

    it("does not admit another user inside a call Credentialing made for someone else", async () => {
        state.staffMember = true;
        const other = new UserInfo(null, { ID: 'B0000000-0000-0000-0000-00000000000B', Email: 'staff@example.test', UserRoles: [{ Role: 'Credentialing Staff' }] });
        const result = await CredentialingCommitteeCalls.Run(STAFF, () =>
            new CredentialingCommitteeAccess().CanActForOrganization(COMMON_ORG_ID, other, provider),
        );
        expect(result).toBe(false);
        expect(baseCalls).toEqual([`${COMMON_ORG_ID} ${other.ID}`]);
    });

    describe('MaySeatPerson (an outside reviewer invited by email)', () => {
        it('lets staff of the organization seat a person with no Common relationship, inside Credentialing\'s call', async () => {
            state.staffMember = true;
            expect(await maySeat(STAFF)).toBe(true);
            expect(baseSeatCalls).toEqual([]);
        });

        it("defers to Committees' rule outside Credentialing's call", async () => {
            state.staffMember = true;
            expect(await maySeat(STAFF, true)).toBe(false);
            expect(baseSeatCalls).toEqual([`${OUTSIDER_PERSON} ${COMMITTEE.ID} ${STAFF_ID}`]);
            expect(reads).toEqual([]);
        });

        it("defers to Committees' rule for staff with no membership of the committee's organization, and for a non-staff user", async () => {
            expect(await maySeat(STAFF)).toBe(false);
            state.staffMember = true;
            expect(await maySeat(NOT_STAFF)).toBe(false);
            expect(baseSeatCalls).toHaveLength(2);
        });

        it("defers to Committees' rule for a committee with no organization", async () => {
            state.staffMember = true;
            state.baseAllows = true;
            expect(await maySeat(STAFF, false, { ID: COMMITTEE.ID, OrganizationID: null })).toBe(true);
            expect(baseSeatCalls).toHaveLength(1);
            expect(reads).toEqual([]);
        });
    });
});
