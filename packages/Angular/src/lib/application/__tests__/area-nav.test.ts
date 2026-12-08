import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AreaNav, AreaNavItem, CredentialingResource, CredentialingRole, Standing } from '../area-nav';

const ORG_A = { ID: 'A1111111-1111-1111-1111-111111111111', Name: 'Organization A' };

function standing(
    roleNames: string[],
    staffOrganizations: { ID: string; Name: string }[] = [],
    organizationCount: number | null = null,
    subjectCount: number = 0,
): Standing {
    return { RoleNames: roleNames, StaffOrganizations: staffOrganizations, OrganizationCount: organizationCount, SubjectCount: subjectCount };
}

function labels(items: AreaNavItem[]): string[] {
    return items.map((i) => i.Label);
}

function defaults(items: AreaNavItem[]): AreaNavItem[] {
    return items.filter((i) => i.IsDefault);
}

describe('AreaNav', () => {
    it('staff with a membership get Program Studio (default), Pipeline, Data Bindings, Decisions, People, Trust, Dashboard, and Team spaces, state Ready', () => {
        const s = standing([CredentialingRole.Staff], [ORG_A]);
        const items = AreaNav.ItemsFor(s);
        expect(items).toEqual([
            { Area: 'Staff', Label: 'Program Studio', Icon: expect.any(String), DriverClass: 'CredentialingProgramStudioResource', IsDefault: true },
            { Area: 'Staff', Label: 'Pipeline', Icon: expect.any(String), DriverClass: 'CredentialingPipelineResource', IsDefault: false },
            { Area: 'Staff', Label: 'Data Bindings', Icon: expect.any(String), DriverClass: 'CredentialingDataBindingsResource', IsDefault: false },
            { Area: 'Staff', Label: 'Decisions', Icon: expect.any(String), DriverClass: 'CredentialingDecisionsResource', IsDefault: false },
            { Area: 'Staff', Label: 'People', Icon: expect.any(String), DriverClass: 'CredentialingPeopleResource', IsDefault: false },
            { Area: 'Staff', Label: 'Trust', Icon: expect.any(String), DriverClass: 'CredentialingTrustResource', IsDefault: false },
            { Area: 'Staff', Label: 'Dashboard', Icon: expect.any(String), DriverClass: 'CredentialingDashboardResource', IsDefault: false },
            { Area: 'Staff', Label: 'Team spaces', Icon: expect.any(String), DriverClass: 'CredentialingTeamSpacesResource', IsDefault: false },
        ]);
        expect(AreaNav.StaffState(s)).toBe('Ready');
        expect(AreaNav.AreasFor(s)).toEqual(['Staff']);
    });

    it('an admin on a database with no organization gets Set up organization as the default, state FirstRunSetup', () => {
        const s = standing([CredentialingRole.Admin], [], 0);
        const items = AreaNav.ItemsFor(s);
        expect(items).toEqual([
            { Area: 'Staff', Label: 'Set up organization', Icon: expect.any(String), DriverClass: 'CredentialingOrganizationSetupResource', IsDefault: true },
        ]);
        expect(AreaNav.StaffState(s)).toBe('FirstRunSetup');
    });

    it('an admin with one organization gets New organization, default because it is the only item', () => {
        const s = standing([CredentialingRole.Admin], [], 1);
        const items = AreaNav.ItemsFor(s);
        expect(items).toEqual([
            { Area: 'Staff', Label: 'New organization', Icon: expect.any(String), DriverClass: 'CredentialingOrganizationSetupResource', IsDefault: true },
        ]);
        expect(AreaNav.StaffState(s)).toBe('Ready');
    });

    it('New organization is not the default when the admin has another item', () => {
        const s = standing([CredentialingRole.Admin, CredentialingRole.Staff], [ORG_A], 3);
        const items = AreaNav.ItemsFor(s);
        expect(labels(items)).toEqual(['Program Studio', 'Pipeline', 'Data Bindings', 'Decisions', 'People', 'Trust', 'Dashboard', 'Team spaces', 'New organization']);
        expect(labels(defaults(items))).toEqual(['Program Studio']);
    });

    it('staff with no membership still get Program Studio (default), Pipeline, Data Bindings, Decisions, People, Trust, Dashboard, and Team spaces, state NoMembership', () => {
        const s = standing([CredentialingRole.Staff], []);
        expect(labels(AreaNav.ItemsFor(s))).toEqual(['Program Studio', 'Pipeline', 'Data Bindings', 'Decisions', 'People', 'Trust', 'Dashboard', 'Team spaces']);
        expect(AreaNav.StaffState(s)).toBe('NoMembership');
    });

    it('Reviewer gets Assignments (default), Workspace, and Team spaces', () => {
        const s = standing([CredentialingRole.Reviewer]);
        expect(AreaNav.ItemsFor(s)).toEqual([
            { Area: 'Review', Label: 'Assignments', Icon: expect.any(String), DriverClass: 'CredentialingReviewHomeResource', IsDefault: true },
            { Area: 'Review', Label: 'Workspace', Icon: expect.any(String), DriverClass: 'CredentialingReviewWorkspaceResource', IsDefault: false },
            { Area: 'Review', Label: 'Team spaces', Icon: expect.any(String), DriverClass: 'CredentialingTeamSpacesResource', IsDefault: false },
        ]);
        expect(AreaNav.AreasFor(s)).toEqual(['Review']);
    });

    it('Committee gets Committee Docket (default) and Workspace', () => {
        const s = standing([CredentialingRole.Committee]);
        expect(AreaNav.ItemsFor(s)).toEqual([
            { Area: 'Review', Label: 'Committee Docket', Icon: expect.any(String), DriverClass: 'CredentialingReviewDocketResource', IsDefault: true },
            { Area: 'Review', Label: 'Workspace', Icon: expect.any(String), DriverClass: 'CredentialingReviewWorkspaceResource', IsDefault: false },
        ]);
        expect(AreaNav.AreasFor(s)).toEqual(['Review']);
    });

    it('a reviewer who is also on a committee gets Assignments (default), Committee Docket, Workspace, and Team spaces', () => {
        expect(labels(AreaNav.ItemsFor(standing([CredentialingRole.Reviewer, CredentialingRole.Committee])))).toEqual([
            'Assignments',
            'Committee Docket',
            'Workspace',
            'Team spaces',
        ]);
    });

    it('a user holding both Staff and Reviewer gets Team spaces once (not duplicated)', () => {
        const s = standing([CredentialingRole.Staff, CredentialingRole.Reviewer], [ORG_A]);
        const teamSpaceItems = AreaNav.ItemsFor(s).filter((i) => i.Label === 'Team spaces');
        expect(teamSpaceItems).toHaveLength(1);
        expect(teamSpaceItems[0].DriverClass).toBe('CredentialingTeamSpacesResource');
    });

    it('an applicant with no subject gets only My Applications', () => {
        const s = standing([CredentialingRole.Applicant], [], null, 0);
        expect(AreaNav.ItemsFor(s)).toEqual([
            { Area: 'Applicant', Label: 'My Applications', Icon: expect.any(String), DriverClass: 'CredentialingApplicantHomeResource', IsDefault: true },
        ]);
        expect(AreaNav.AreasFor(s)).toEqual(['Applicant']);
    });

    it.each([1, 2])('an applicant with %i subject(s) gets My Applications (default), Standards, Documents, My Credentials and Team spaces (their application spaces)', (subjectCount) => {
        const s = standing([CredentialingRole.Applicant], [], null, subjectCount);
        expect(AreaNav.ItemsFor(s)).toEqual([
            { Area: 'Applicant', Label: 'My Applications', Icon: expect.any(String), DriverClass: 'CredentialingApplicantHomeResource', IsDefault: true },
            { Area: 'Applicant', Label: 'Standards', Icon: expect.any(String), DriverClass: 'CredentialingApplicantStandardsResource', IsDefault: false },
            { Area: 'Applicant', Label: 'Documents', Icon: expect.any(String), DriverClass: 'CredentialingApplicantDocumentsResource', IsDefault: false },
            { Area: 'Applicant', Label: 'My Credentials', Icon: expect.any(String), DriverClass: 'CredentialingApplicantCredentialsResource', IsDefault: false },
            { Area: 'Applicant', Label: 'Team spaces', Icon: expect.any(String), DriverClass: 'CredentialingTeamSpacesResource', IsDefault: false },
        ]);
        expect(AreaNav.AreasFor(s)).toEqual(['Applicant']);
    });

    it('an applicant who is also staff or a reviewer gets Team spaces once', () => {
        for (const role of [CredentialingRole.Staff, CredentialingRole.Reviewer]) {
            const s = standing([role, CredentialingRole.Applicant], [ORG_A], null, 1);
            expect(AreaNav.ItemsFor(s).filter((i) => i.Label === 'Team spaces')).toHaveLength(1);
        }
    });

    it('a user holding none of the five roles gets no items', () => {
        const s = standing(['UI', 'Developer']);
        expect(AreaNav.ItemsFor(s)).toEqual([]);
        expect(AreaNav.AreasFor(s)).toEqual([]);
    });

    it('a user holding Staff and Applicant gets both areas with exactly one default item', () => {
        const s = standing([CredentialingRole.Applicant, CredentialingRole.Staff], [ORG_A]);
        const items = AreaNav.ItemsFor(s);
        expect(AreaNav.AreasFor(s)).toEqual(['Staff', 'Applicant']);
        expect(defaults(items)).toHaveLength(1);
        expect(defaults(items)[0].Label).toBe('Program Studio');
    });

    it('first-run setup outranks Program Studio as the default for an admin who is also staff', () => {
        const s = standing([CredentialingRole.Staff, CredentialingRole.Admin], [], 0);
        const items = AreaNav.ItemsFor(s);
        expect(labels(items)).toEqual(['Program Studio', 'Pipeline', 'Data Bindings', 'Decisions', 'People', 'Trust', 'Dashboard', 'Team spaces', 'Set up organization']);
        expect(labels(defaults(items))).toEqual(['Set up organization']);
        expect(AreaNav.StaffState(s)).toBe('FirstRunSetup');
    });

    it('every combination of the five roles yields exactly one default item, or none when there are no items', () => {
        const roles = Object.values(CredentialingRole);
        for (let mask = 0; mask < 1 << roles.length; mask++) {
            const held = roles.filter((_r, i) => (mask & (1 << i)) !== 0);
            for (const count of [0, 2]) {
                const items = AreaNav.ItemsFor(standing(held, [ORG_A], held.includes(CredentialingRole.Admin) ? count : null));
                expect(defaults(items)).toHaveLength(items.length === 0 ? 0 : 1);
            }
        }
    });
});

describe('AreaNav.CanOpen', () => {
    const R = CredentialingResource;
    const allResources = [R.ProgramStudio, R.Pipeline, R.DataBindings, R.Decisions, R.People, R.Trust, R.Dashboard, R.TeamSpaces, R.OrganizationSetup, R.ReviewHome, R.ReviewDocket, R.ReviewWorkspace, R.ApplicantHome, R.ApplicantStandards, R.ApplicantDocuments, R.ApplicantCredentials];

    /** Which resources each single role may open, with the standing that role loads. */
    const cases: { Name: string; Standing: Standing; Opens: string[] }[] = [
        { Name: 'Staff with a membership', Standing: standing([CredentialingRole.Staff], [ORG_A]), Opens: [R.ProgramStudio, R.Pipeline, R.DataBindings, R.Decisions, R.People, R.Trust, R.Dashboard, R.TeamSpaces, R.ReviewWorkspace] },
        { Name: 'Staff without a membership', Standing: standing([CredentialingRole.Staff], []), Opens: [R.ProgramStudio, R.Pipeline, R.DataBindings, R.Decisions, R.People, R.Trust, R.Dashboard, R.TeamSpaces, R.ReviewWorkspace] },
        { Name: 'Admin, first run', Standing: standing([CredentialingRole.Admin], [], 0), Opens: [R.OrganizationSetup] },
        { Name: 'Admin with organizations', Standing: standing([CredentialingRole.Admin], [], 5), Opens: [R.OrganizationSetup] },
        { Name: 'Reviewer', Standing: standing([CredentialingRole.Reviewer]), Opens: [R.ReviewHome, R.ReviewWorkspace, R.TeamSpaces] },
        { Name: 'Committee', Standing: standing([CredentialingRole.Committee]), Opens: [R.ReviewDocket, R.ReviewWorkspace] },
        { Name: 'Applicant with 0 subjects', Standing: standing([CredentialingRole.Applicant], [], null, 0), Opens: [R.ApplicantHome] },
        {
            Name: 'Applicant with 1 subject',
            Standing: standing([CredentialingRole.Applicant], [], null, 1),
            Opens: [R.TeamSpaces, R.ApplicantHome, R.ApplicantStandards, R.ApplicantDocuments, R.ApplicantCredentials],
        },
        {
            Name: 'Applicant with 2 subjects',
            Standing: standing([CredentialingRole.Applicant], [], null, 2),
            Opens: [R.TeamSpaces, R.ApplicantHome, R.ApplicantStandards, R.ApplicantDocuments, R.ApplicantCredentials],
        },
        { Name: 'no credentialing role', Standing: standing(['UI', 'Developer']), Opens: [] },
    ];

    for (const c of cases) {
        for (const resource of allResources) {
            const expected = c.Opens.includes(resource);
            it(`${c.Name} ${expected ? 'can' : 'cannot'} open ${resource}`, () => {
                expect(AreaNav.CanOpen(c.Standing, resource)).toBe(expected);
            });
        }
    }

    it('a user holding several roles can open each of their areas and nothing else', () => {
        const s = standing([CredentialingRole.Staff, CredentialingRole.Applicant], [ORG_A]);
        expect(allResources.filter((r) => AreaNav.CanOpen(s, r))).toEqual([R.ProgramStudio, R.Pipeline, R.DataBindings, R.Decisions, R.People, R.Trust, R.Dashboard, R.TeamSpaces, R.ReviewWorkspace, R.ApplicantHome]);
    });

    it('an unknown driver class is never openable', () => {
        expect(AreaNav.CanOpen(standing(Object.values(CredentialingRole), [ORG_A], 1), 'SomethingElse')).toBe(false);
    });

    it('matches the driver class without regard to case', () => {
        expect(AreaNav.CanOpen(standing([CredentialingRole.Applicant]), R.ApplicantHome.toLowerCase())).toBe(true);
    });
});

describe('AreaNav.RetargetTab', () => {
    const admin = CredentialingRole.Admin;

    it('a Set up organization tab becomes New organization once the first organization exists', () => {
        const after = standing([admin], [], 1);
        expect(AreaNav.RetargetTab('Set up organization', CredentialingResource.OrganizationSetup, after)).toBe('New organization');
    });

    it('a tab that already carries the current label needs no change', () => {
        expect(AreaNav.RetargetTab('New organization', CredentialingResource.OrganizationSetup, standing([admin], [], 1))).toBeNull();
        expect(AreaNav.RetargetTab('Set up organization', CredentialingResource.OrganizationSetup, standing([admin], [], 0))).toBeNull();
    });

    it('nothing changes when the standing no longer shows the area, or for a tab without a nav item name', () => {
        expect(AreaNav.RetargetTab('Set up organization', CredentialingResource.OrganizationSetup, standing([CredentialingRole.Staff], [ORG_A]))).toBeNull();
        expect(AreaNav.RetargetTab(null, CredentialingResource.OrganizationSetup, standing([admin], [], 1))).toBeNull();
    });

    it('matches the driver class without regard to case', () => {
        expect(AreaNav.RetargetTab('Set up organization', CredentialingResource.OrganizationSetup.toLowerCase(), standing([admin], [], 2))).toBe('New organization');
    });
});

describe('AreaNav.TeamSpaceNavigationIntent', () => {
    it('builds a Credentialing Team spaces navigation intent on the Credentialing Team spaces resource with view=space and space query params', () => {
        expect(AreaNav.TeamSpaceNavigationIntent('SPACE-123')).toEqual({
            AppName: 'Credentialing',
            NavItemLabel: 'Team spaces',
            DriverClass: 'CredentialingTeamSpacesResource',
            QueryParams: { view: 'space', space: 'SPACE-123' },
        });
    });

    it('returns null when the space ID is blank', () => {
        expect(AreaNav.TeamSpaceNavigationIntent('')).toBeNull();
        expect(AreaNav.TeamSpaceNavigationIntent('   ')).toBeNull();
    });

    it('builds Credentialing return navigation intents for Staff and Reviewer', () => {
        expect(AreaNav.CredentialingApplicationIntent('Staff', 'APP-1')).toEqual({
            AppName: 'Credentialing',
            NavItemLabel: 'Pipeline',
            DriverClass: 'CredentialingPipelineResource',
            QueryParams: { applicationId: 'APP-1' },
        });
        expect(AreaNav.CredentialingApplicationIntent('Reviewer', 'APP-1')).toEqual({
            AppName: 'Credentialing',
            NavItemLabel: 'Workspace',
            DriverClass: 'CredentialingReviewWorkspaceResource',
            QueryParams: { applicationId: 'APP-1' },
        });
        expect(AreaNav.CredentialingApplicationIntent('Staff', '  ')).toBeNull();
    });
});

describe("the Credentialing application's DefaultNavItems", () => {
    interface NavItemRecord { Label: string; ResourceType: string; DriverClass?: string }
    interface ApplicationRecord { fields: { Name: string; DefaultNavItems: NavItemRecord[] } }

    it("name only Credentialing's own resources, so no other app resolves the same component (MJ app-wiring AW4)", () => {
        const file = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../../metadata/applications/.credentialing-application.json');
        const records: ApplicationRecord[] = JSON.parse(readFileSync(file, 'utf8'));
        const app = records.find((r) => r.fields.Name === 'Credentialing');
        expect(app).toBeDefined();
        const custom = (app?.fields.DefaultNavItems ?? []).filter((i) => i.ResourceType === 'Custom');
        const ours = new Set<string>(Object.values(CredentialingResource));
        expect(custom.length).toBeGreaterThan(0);
        expect(custom.filter((i) => !ours.has(i.DriverClass ?? '')).map((i) => `${i.Label}: ${i.DriverClass ?? ''}`)).toEqual([]);
        expect(custom.find((i) => i.Label === 'Team spaces')?.DriverClass).toBe(CredentialingResource.TeamSpaces);
    });
});
