import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RunView, UserInfo, type EntityInfo, type IMetadataProvider, type RunViewParams, type RunViewResult } from '@memberjunction/core';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';

const ME = '0d000000-0000-4000-8000-00000000000d';
const OTHER_USER = '0d000000-0000-4000-8000-0000000000dd';
const MY_PERSON = '0c000000-0000-4000-8000-00000000000c';
const OTHER_PERSON = '0c000000-0000-4000-8000-0000000000cc';
const COMMON_ORG_ENTITY_ID = '0e000000-0000-4000-8000-00000000000e';
const ORG = 'a0000000-0000-4000-8000-000000000001';
const ORG_PARENT = 'a0000000-0000-4000-8000-000000000002';
const ORG_CHILD = 'a0000000-0000-4000-8000-000000000003';
const UNRELATED_ORG = 'a0000000-0000-4000-8000-000000000009';
const SUBJECT_ORG = 'b0000000-0000-4000-8000-000000000001';
const SUBJECT_UNRELATED = 'b0000000-0000-4000-8000-000000000002';
const SUBJECT_PERSON = 'b0000000-0000-4000-8000-000000000003';
const APP_ORG = 'c0000000-0000-4000-8000-000000000001';
const APP_UNRELATED = 'c0000000-0000-4000-8000-000000000002';
const VERSION = 'd0000000-0000-4000-8000-000000000001';
const COMMON_ORGANIZATIONS = 'MJ_BizApps_Common: Organizations';
const COMMON_RELATIONSHIPS = 'MJ_BizApps_Common: Relationships';

interface RelationshipRow {
    FromPersonID: string;
    ToOrganizationID: string;
    RelationshipType: string;
    Status: string;
}

const state = {
    relationships: [] as RelationshipRow[],
    /** Rows the application and assignment reads answer with. */
    applications: [] as Array<{ ID: string; SubjectID: string; ProgramVersionID: string; Status: string; CommitteeWindowClosesAt: null; IsRenewal: boolean }>,
    assignmentSubjects: [] as string[],
};
const reads: RunViewParams[] = [];

vi.mock('@memberjunction/generic-database-provider', () => ({
    UserCache: { Instance: { GetSystemUser: () => ({ ID: 'system', UserRoles: [] }) } },
}));
/** The operations reach the SQL Server provider only for transactions, which these read-only lists never open. */
vi.mock('@memberjunction/sqlserver-dataprovider', () => ({ SQLServerDataProvider: class {} }));
vi.mock('../guards/PersonUserLink.js', () => ({
    PersonUserLink: {
        PersonIDForUser: async (): Promise<string | null> => null,
        UserIDsForPeople: async (personIDs: readonly string[]): Promise<Map<string, string>> => {
            const known = new Map<string, string>([[MY_PERSON, ME], [OTHER_PERSON, OTHER_USER]]);
            return new Map(personIDs.filter((id) => known.has(id.toLowerCase())).map((id) => [id.toLowerCase(), known.get(id.toLowerCase()) ?? '']));
        },
    },
}));

const { ReviewAccess } = await import('../guards/ReviewAccess.js');
const { GetDocketServerOperation } = await import('../operations/GetDocketServerOperation.js');
const { GetMyAssignmentsServerOperation } = await import('../operations/GetMyAssignmentsServerOperation.js');

const subjects = [
    { ID: SUBJECT_ORG, SubjectType: 'Organization', PartyEntityID: COMMON_ORG_ENTITY_ID, PartyRecordID: ORG, DisplayName: 'Harbor Clinic', AccreditingOrganizationID: UNRELATED_ORG },
    { ID: SUBJECT_UNRELATED, SubjectType: 'Organization', PartyEntityID: COMMON_ORG_ENTITY_ID, PartyRecordID: UNRELATED_ORG, DisplayName: 'Lakeside', AccreditingOrganizationID: UNRELATED_ORG },
    { ID: SUBJECT_PERSON, SubjectType: 'Person', PartyEntityID: null, PartyRecordID: null, DisplayName: 'A Person', AccreditingOrganizationID: UNRELATED_ORG },
];
const organizations = [
    { ID: ORG, ParentID: ORG_PARENT },
    { ID: ORG_PARENT, ParentID: null },
    { ID: ORG_CHILD, ParentID: ORG },
    { ID: UNRELATED_ORG, ParentID: null },
];

function filterOf(p: RunViewParams): string {
    return typeof p.ExtraFilter === 'string' ? p.ExtraFilter.toLowerCase() : '';
}

/** Rows whose `key` value is named in the filter, the way an `IN (...)` list selects them. */
function named<T extends object>(rows: readonly T[], filter: string, ...keys: Array<keyof T>): T[] {
    return rows.filter((row) => keys.some((key) => {
        const value = row[key];
        return typeof value === 'string' && filter.includes(value.toLowerCase());
    }));
}

function answer(p: RunViewParams): object[] {
    reads.push(p);
    const filter = filterOf(p);
    switch (p.EntityName) {
        case CredentialingEntity.Subject:
            return named(subjects, filter, 'ID');
        case COMMON_ORGANIZATIONS:
            return named(organizations, filter, 'ID', 'ParentID');
        case COMMON_RELATIONSHIPS:
            return named(state.relationships, filter, 'ToOrganizationID');
        case CredentialingEntity.OrganizationSignatory:
            return [{ AccreditingOrganizationID: UNRELATED_ORG }];
        case CredentialingEntity.ProgramVersion:
            return [{ ID: VERSION, Program: 'Facility Accreditation', Label: '2026' }];
        case CredentialingEntity.Application:
            return state.applications;
        case CredentialingEntity.ReviewAssignment:
            return (p.Fields ?? []).length === 1 ? state.assignmentSubjects.map((SubjectID) => ({ SubjectID })) : [];
        default:
            return [];
    }
}

function result(p: RunViewParams): RunViewResult<object> {
    return { Success: true, Results: answer(p) } as Partial<RunViewResult<object>> as RunViewResult<object>;
}

const entityInfo = (id: string): EntityInfo => ({ ID: id, SchemaName: 's', BaseView: 'v' }) as Partial<EntityInfo> as EntityInfo;
const provider = {
    EntityByName: (name: string) => (name === COMMON_ORGANIZATIONS ? entityInfo(COMMON_ORG_ENTITY_ID) : entityInfo('0e000000-0000-4000-8000-0000000000ee')),
} as Partial<IMetadataProvider> as IMetadataProvider;
const me = new UserInfo(null, { ID: ME, UserRoles: [{ Role: 'Credentialing Reviewer' }] });

function relationship(personID: string, organizationID: string, type: string = 'Board Member', status: string = 'Active'): RelationshipRow {
    return { FromPersonID: personID, ToOrganizationID: organizationID, RelationshipType: type, Status: status };
}

beforeEach(() => {
    state.relationships = [];
    state.applications = [];
    state.assignmentSubjects = [];
    reads.length = 0;
    vi.restoreAllMocks();
    const fake = {
        RunView: async (p: RunViewParams) => result(p),
        RunViews: async (params: RunViewParams[]) => params.map((p) => result(p)),
    } as Partial<RunView> as RunView;
    vi.spyOn(RunView, 'FromMetadataProvider').mockReturnValue(fake);
});

async function conflicts(...subjectIDs: string[]): Promise<string[]> {
    return [...(await ReviewAccess.RelationshipConflictedSubjectIDs(me, subjectIDs, provider))].sort();
}

describe('ReviewAccess.RelationshipConflictedSubjectIDs', () => {
    it('names an organization subject the user is a board member, employee or consultant of', async () => {
        for (const type of ['Board Member', 'Employee', 'Consultant']) {
            state.relationships = [relationship(MY_PERSON, ORG, type)];
            expect(await conflicts(SUBJECT_ORG, SUBJECT_UNRELATED, SUBJECT_PERSON)).toEqual([SUBJECT_ORG]);
        }
    });

    it('counts a relationship to the organization\'s parent and to one of its children', async () => {
        state.relationships = [relationship(MY_PERSON, ORG_PARENT)];
        expect(await conflicts(SUBJECT_ORG, SUBJECT_UNRELATED)).toEqual([SUBJECT_ORG]);

        state.relationships = [relationship(MY_PERSON, ORG_CHILD)];
        expect(await conflicts(SUBJECT_ORG, SUBJECT_UNRELATED)).toEqual([SUBJECT_ORG]);
    });

    it('ignores another person\'s relationship, an ended one and a type that is not a conflict', async () => {
        state.relationships = [relationship(OTHER_PERSON, ORG), relationship(MY_PERSON, ORG, 'Board Member', 'Ended'), relationship(MY_PERSON, ORG, 'Member')];
        expect(await conflicts(SUBJECT_ORG, SUBJECT_UNRELATED)).toEqual([]);
    });

    it('reads nothing about organizations for person subjects, and nothing at all for an empty list', async () => {
        expect(await conflicts(SUBJECT_PERSON)).toEqual([]);
        expect(reads.map((p) => p.EntityName)).toEqual([CredentialingEntity.Subject]);

        reads.length = 0;
        expect(await conflicts()).toEqual([]);
        expect(reads).toHaveLength(0);
    });

    it('agrees with the single-subject rule ConflictedUserIDs applies', async () => {
        state.relationships = [relationship(MY_PERSON, ORG_PARENT), relationship(OTHER_PERSON, ORG_CHILD)];
        const users = await ReviewAccess.ConflictedUserIDs(SUBJECT_ORG, provider);
        expect([...users].sort()).toEqual([ME, OTHER_USER].sort());
    });
});

describe('the lists that use it', () => {
    const context = { provider, user: me, emitProgress: (): void => undefined };

    it('the docket leaves out an application whose subject the signatory has a relationship conflict with', async () => {
        const row = { ProgramVersionID: VERSION, Status: 'Committee', CommitteeWindowClosesAt: null, IsRenewal: false };
        state.applications = [{ ID: APP_ORG, SubjectID: SUBJECT_ORG, ...row }, { ID: APP_UNRELATED, SubjectID: SUBJECT_UNRELATED, ...row }];
        state.relationships = [relationship(MY_PERSON, ORG)];
        const spy = vi.spyOn(ReviewAccess, 'RelationshipConflictedSubjectIDs');
        const out = await new GetDocketServerOperation().ExecuteServer({}, context);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(out.Success, out.ErrorMessage).toBe(true);
        expect((out.Output?.Applications ?? []).map((a) => a.ApplicationID)).toEqual([APP_UNRELATED]);
    });

    it('my assignments excludes the conflicted subject from every read it makes', async () => {
        state.assignmentSubjects = [SUBJECT_ORG, SUBJECT_UNRELATED];
        state.relationships = [relationship(MY_PERSON, ORG)];
        const out = await new GetMyAssignmentsServerOperation().ExecuteServer({}, context);
        expect(out.Success, out.ErrorMessage).toBe(true);
        const listRead = reads.find((p) => p.EntityName === CredentialingEntity.ReviewAssignment && (p.Fields ?? []).length > 1);
        expect(filterOf(listRead ?? {})).toContain(`and subjectid not in ('${SUBJECT_ORG}')`);
    });

    it('my assignments adds no exclusion when the reviewer has no relationship conflict', async () => {
        state.assignmentSubjects = [SUBJECT_ORG];
        const out = await new GetMyAssignmentsServerOperation().ExecuteServer({}, context);
        expect(out.Success, out.ErrorMessage).toBe(true);
        const listRead = reads.find((p) => p.EntityName === CredentialingEntity.ReviewAssignment && (p.Fields ?? []).length > 1);
        expect(filterOf(listRead ?? {})).not.toContain(`not in ('${SUBJECT_ORG}')`);
    });
});
