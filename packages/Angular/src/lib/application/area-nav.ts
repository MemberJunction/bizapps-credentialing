/**
 * Which areas of Credentialing a user sees, and which item opens first — decided from the user's
 * roles and what those roles let them read (their {@link Standing}). Pure: no Angular, no data access,
 * so every combination of roles is unit-tested.
 */
import { CREDENTIALING_ADMIN_ROLE, CREDENTIALING_STAFF_ROLE } from '@mj-biz-apps/credentialing-core';

/** The five Credentialing roles, by the names their `MJ: Roles` rows carry. */
export const CredentialingRole = {
    Staff: CREDENTIALING_STAFF_ROLE,
    Admin: CREDENTIALING_ADMIN_ROLE,
    Reviewer: 'Credentialing Reviewer',
    Committee: 'Credentialing Committee',
    Applicant: 'Credentialing Applicant',
} as const;

/** An area of the application: who it serves, not what it shows. */
export type CredentialingArea = 'Applicant' | 'Review' | 'Staff';

/** An accrediting organization the signed-in staff member belongs to. */
export interface StaffOrganization {
    ID: string;
    Name: string;
}

/** What navigation needs to know about the signed-in user. */
export interface Standing {
    /** The user's role names, as on the user object. */
    RoleNames: readonly string[];
    /** The accrediting organizations the user is a staff member of; empty unless the user holds Credentialing Staff. */
    StaffOrganizations: readonly StaffOrganization[];
    /** How many accrediting organizations exist; null unless the user holds Credentialing Admin. */
    OrganizationCount: number | null;
    /** How many subjects the user holds a contact row on; 0 unless the user holds Credentialing Applicant. */
    SubjectCount: number;
}

/** One navigation item of the application. */
export interface AreaNavItem {
    Area: CredentialingArea;
    Label: string;
    Icon: string;
    /** The `BaseResourceComponent` registration the item opens. */
    DriverClass: string;
    IsDefault: boolean;
}

/** What the Staff area shows: its normal screens, the first-run setup, or why there is nothing to show. */
export type StaffState = 'Ready' | 'FirstRunSetup' | 'NoMembership';

/** The registration names of the application's resource components. */
export const CredentialingResource = {
    ProgramStudio: 'CredentialingProgramStudioResource',
    Pipeline: 'CredentialingPipelineResource',
    DataBindings: 'CredentialingDataBindingsResource',
    Decisions: 'CredentialingDecisionsResource',
    People: 'CredentialingPeopleResource',
    Trust: 'CredentialingTrustResource',
    Dashboard: 'CredentialingDashboardResource',
    TeamSpaces: 'CredentialingTeamSpacesResource',
    OrganizationSetup: 'CredentialingOrganizationSetupResource',
    ReviewHome: 'CredentialingReviewHomeResource',
    ReviewDocket: 'CredentialingReviewDocketResource',
    ReviewWorkspace: 'CredentialingReviewWorkspaceResource',
    ApplicantHome: 'CredentialingApplicantHomeResource',
    ApplicantStandards: 'CredentialingApplicantStandardsResource',
    ApplicantDocuments: 'CredentialingApplicantDocumentsResource',
    ApplicantCredentials: 'CredentialingApplicantCredentialsResource',
} as const;

export const CREDENTIALING_APP_NAME = 'Credentialing';
export const CREDENTIALING_TEAM_SPACES_NAV_ITEM = 'Team spaces';

/** Navigation intent targeting Credentialing's `Team spaces` resource (which hosts Collaboration's section) for a specific space. */
export interface CollaborationSpaceNavigationIntent {
    AppName: string;
    NavItemLabel: string;
    DriverClass: string;
    QueryParams: { view: 'space'; space: string };
}

/** Navigation intent returning from a Collaboration space back into Credentialing for an application. */
export interface CredentialingApplicationIntent {
    AppName: string;
    NavItemLabel: 'Pipeline' | 'Workspace';
    DriverClass: string;
    QueryParams: { applicationId: string };
}

/** An item before the default is chosen, with its rank as a default (lower wins). */
interface RankedItem {
    Item: Omit<AreaNavItem, 'IsDefault'>;
    DefaultRank: number;
}

const PROGRAM_STUDIO: RankedItem['Item'] = { Area: 'Staff', Label: 'Program Studio', Icon: 'fa-solid fa-diagram-project', DriverClass: CredentialingResource.ProgramStudio };
const PIPELINE: RankedItem['Item'] = { Area: 'Staff', Label: 'Pipeline', Icon: 'fa-solid fa-inbox', DriverClass: CredentialingResource.Pipeline };
const DATA_BINDINGS: RankedItem['Item'] = { Area: 'Staff', Label: 'Data Bindings', Icon: 'fa-solid fa-link', DriverClass: CredentialingResource.DataBindings };
const DECISIONS: RankedItem['Item'] = { Area: 'Staff', Label: 'Decisions', Icon: 'fa-solid fa-stamp', DriverClass: CredentialingResource.Decisions };
const PEOPLE: RankedItem['Item'] = { Area: 'Staff', Label: 'People', Icon: 'fa-solid fa-users', DriverClass: CredentialingResource.People };
const TRUST: RankedItem['Item'] = { Area: 'Staff', Label: 'Trust', Icon: 'fa-solid fa-shield-halved', DriverClass: CredentialingResource.Trust };
const DASHBOARD: RankedItem['Item'] = { Area: 'Staff', Label: 'Dashboard', Icon: 'fa-solid fa-chart-column', DriverClass: CredentialingResource.Dashboard };
const STAFF_TEAM_SPACES: RankedItem['Item'] = { Area: 'Staff', Label: CREDENTIALING_TEAM_SPACES_NAV_ITEM, Icon: 'fa-solid fa-people-group', DriverClass: CredentialingResource.TeamSpaces };
const SET_UP_ORGANIZATION: RankedItem['Item'] = { Area: 'Staff', Label: 'Set up organization', Icon: 'fa-solid fa-building-circle-check', DriverClass: CredentialingResource.OrganizationSetup };
const NEW_ORGANIZATION: RankedItem['Item'] = { Area: 'Staff', Label: 'New organization', Icon: 'fa-solid fa-building-circle-arrow-right', DriverClass: CredentialingResource.OrganizationSetup };
const ASSIGNMENTS: RankedItem['Item'] = { Area: 'Review', Label: 'Assignments', Icon: 'fa-solid fa-clipboard-check', DriverClass: CredentialingResource.ReviewHome };
const COMMITTEE_DOCKET: RankedItem['Item'] = { Area: 'Review', Label: 'Committee Docket', Icon: 'fa-solid fa-gavel', DriverClass: CredentialingResource.ReviewDocket };
const WORKSPACE: RankedItem['Item'] = { Area: 'Review', Label: 'Workspace', Icon: 'fa-solid fa-magnifying-glass-chart', DriverClass: CredentialingResource.ReviewWorkspace };
const REVIEW_TEAM_SPACES: RankedItem['Item'] = { Area: 'Review', Label: CREDENTIALING_TEAM_SPACES_NAV_ITEM, Icon: 'fa-solid fa-people-group', DriverClass: CredentialingResource.TeamSpaces };
const MY_APPLICATIONS: RankedItem['Item'] = { Area: 'Applicant', Label: 'My Applications', Icon: 'fa-solid fa-file-signature', DriverClass: CredentialingResource.ApplicantHome };
const STANDARDS: RankedItem['Item'] = { Area: 'Applicant', Label: 'Standards', Icon: 'fa-solid fa-list-check', DriverClass: CredentialingResource.ApplicantStandards };
const DOCUMENTS: RankedItem['Item'] = { Area: 'Applicant', Label: 'Documents', Icon: 'fa-solid fa-folder-open', DriverClass: CredentialingResource.ApplicantDocuments };
const MY_CREDENTIALS: RankedItem['Item'] = { Area: 'Applicant', Label: 'My Credentials', Icon: 'fa-solid fa-award', DriverClass: CredentialingResource.ApplicantCredentials };
/** An applicant's application spaces (Shared band), which My Applications links into. */
const APPLICANT_TEAM_SPACES: RankedItem['Item'] = { Area: 'Applicant', Label: CREDENTIALING_TEAM_SPACES_NAV_ITEM, Icon: 'fa-solid fa-people-group', DriverClass: CredentialingResource.TeamSpaces };

/** Default ranks: first-run setup is the one thing an admin must do; Program Studio stays Staff's default above Pipeline, Data Bindings and People; My Applications leads the Applicant area; New organization opens first only when alone. */
const RANK = { SetUpOrganization: 0, ProgramStudio: 1, Pipeline: 2, DataBindings: 3, Decisions: 4, People: 5, Trust: 6, Dashboard: 7, TeamSpaces: 8, Assignments: 9, CommitteeDocket: 10, Workspace: 11, ReviewTeamSpaces: 12, MyApplications: 13, Standards: 14, Documents: 15, MyCredentials: 16, ApplicantTeamSpaces: 17, NewOrganization: 18 } as const;

export class AreaNav {
    /** The areas the user sees, in navigation order, each once. */
    public static AreasFor(standing: Standing): CredentialingArea[] {
        const areas: CredentialingArea[] = [];
        for (const item of AreaNav.ItemsFor(standing)) {
            if (!areas.includes(item.Area)) {
                areas.push(item.Area);
            }
        }
        return areas;
    }

    /** The navigation items, in order, with exactly one default when there is any item. */
    public static ItemsFor(standing: Standing): AreaNavItem[] {
        const ranked = [...AreaNav.staffItems(standing), ...AreaNav.reviewItems(standing), ...AreaNav.applicantItems(standing)];
        if (ranked.length === 0) {
            return [];
        }
        const best = Math.min(...ranked.map((r) => r.DefaultRank));
        const defaultIndex = ranked.findIndex((r) => r.DefaultRank === best);
        return ranked.map((r, i) => ({ ...r.Item, IsDefault: i === defaultIndex }));
    }

    /**
     * Whether a resource may open for this user: true exactly when the user's own navigation holds
     * an item driven by it. The Application record lists every item (so Explorer can resolve any deep
     * link); this is what keeps a resource from showing an area the user's roles do not serve.
     */
    public static CanOpen(standing: Standing, driverClass: string): boolean {
        const wanted = driverClass.trim().toLowerCase();
        if (wanted === CredentialingResource.ReviewWorkspace.toLowerCase() && AreaNav.holds(standing, CredentialingRole.Staff)) {
            return true;
        }
        return AreaNav.ItemsFor(standing).some((item) => item.DriverClass.toLowerCase() === wanted);
    }

    /**
     * The nav item label an open tab of `driverClass` should carry after the standing changed, or null
     * when it already carries it (or the area is gone, or the tab has no nav item name). Organization
     * setup's item is `Set up organization` while there is no organization and `New organization`
     * after, both driven by the same resource: the tab that created the first organization must
     * become the `New organization` item.
     */
    public static RetargetTab(currentNavItemName: string | null, driverClass: string, standing: Standing): string | null {
        if (!currentNavItemName) {
            return null;
        }
        const wanted = driverClass.trim().toLowerCase();
        const item = AreaNav.ItemsFor(standing).find((i) => i.DriverClass.toLowerCase() === wanted);
        if (!item || item.Label === currentNavItemName) {
            return null;
        }
        return item.Label;
    }

    /** What the Staff area shows for this user. */
    public static StaffState(standing: Standing): StaffState {
        if (AreaNav.holds(standing, CredentialingRole.Admin) && standing.OrganizationCount === 0) {
            return 'FirstRunSetup';
        }
        if (AreaNav.holds(standing, CredentialingRole.Staff) && standing.StaffOrganizations.length === 0) {
            return 'NoMembership';
        }
        return 'Ready';
    }

    /** Navigation intent to open a team space inside Credentialing's `Team spaces` resource (`view=space&space=<id>`). */
    public static TeamSpaceNavigationIntent(spaceID: string): CollaborationSpaceNavigationIntent | null {
        const id = spaceID.trim();
        if (!id) {
            return null;
        }
        return {
            AppName: CREDENTIALING_APP_NAME,
            NavItemLabel: CREDENTIALING_TEAM_SPACES_NAV_ITEM,
            DriverClass: CredentialingResource.TeamSpaces,
            QueryParams: { view: 'space', space: id },
        };
    }

    /** Navigation intent to return from a Collaboration team space to Credentialing for `applicationID`. */
    public static CredentialingApplicationIntent(
        audience: 'Staff' | 'Reviewer',
        applicationID: string,
    ): CredentialingApplicationIntent | null {
        const id = applicationID.trim();
        if (!id) {
            return null;
        }
        if (audience === 'Staff') {
            return {
                AppName: CREDENTIALING_APP_NAME,
                NavItemLabel: 'Pipeline',
                DriverClass: CredentialingResource.Pipeline,
                QueryParams: { applicationId: id },
            };
        }
        return {
            AppName: CREDENTIALING_APP_NAME,
            NavItemLabel: 'Workspace',
            DriverClass: CredentialingResource.ReviewWorkspace,
            QueryParams: { applicationId: id },
        };
    }

    private static staffItems(standing: Standing): RankedItem[] {
        const items: RankedItem[] = [];
        if (AreaNav.holds(standing, CredentialingRole.Staff)) {
            items.push({ Item: PROGRAM_STUDIO, DefaultRank: RANK.ProgramStudio });
            items.push({ Item: PIPELINE, DefaultRank: RANK.Pipeline });
            items.push({ Item: DATA_BINDINGS, DefaultRank: RANK.DataBindings });
            items.push({ Item: DECISIONS, DefaultRank: RANK.Decisions });
            items.push({ Item: PEOPLE, DefaultRank: RANK.People });
            items.push({ Item: TRUST, DefaultRank: RANK.Trust });
            items.push({ Item: DASHBOARD, DefaultRank: RANK.Dashboard });
            items.push({ Item: STAFF_TEAM_SPACES, DefaultRank: RANK.TeamSpaces });
        }
        if (AreaNav.holds(standing, CredentialingRole.Admin)) {
            items.push(
                standing.OrganizationCount === 0
                    ? { Item: SET_UP_ORGANIZATION, DefaultRank: RANK.SetUpOrganization }
                    : { Item: NEW_ORGANIZATION, DefaultRank: RANK.NewOrganization },
            );
        }
        return items;
    }

    private static reviewItems(standing: Standing): RankedItem[] {
        const isReviewer = AreaNav.holds(standing, CredentialingRole.Reviewer);
        const isCommittee = AreaNav.holds(standing, CredentialingRole.Committee);
        const items: RankedItem[] = [];
        if (isReviewer) {
            items.push({ Item: ASSIGNMENTS, DefaultRank: RANK.Assignments });
        }
        if (isCommittee) {
            items.push({ Item: COMMITTEE_DOCKET, DefaultRank: RANK.CommitteeDocket });
        }
        if (isReviewer || isCommittee) {
            items.push({ Item: WORKSPACE, DefaultRank: RANK.Workspace });
        }
        if (isReviewer && !AreaNav.holds(standing, CredentialingRole.Staff)) {
            items.push({ Item: REVIEW_TEAM_SPACES, DefaultRank: RANK.ReviewTeamSpaces });
        }
        return items;
    }

    private static applicantItems(standing: Standing): RankedItem[] {
        if (!AreaNav.holds(standing, CredentialingRole.Applicant)) {
            return [];
        }
        const items: RankedItem[] = [{ Item: MY_APPLICATIONS, DefaultRank: RANK.MyApplications }];
        if (standing.SubjectCount > 0) {
            items.push({ Item: STANDARDS, DefaultRank: RANK.Standards });
            items.push({ Item: DOCUMENTS, DefaultRank: RANK.Documents });
            items.push({ Item: MY_CREDENTIALS, DefaultRank: RANK.MyCredentials });
            // Staff and reviewers already have Team spaces; it is listed once.
            if (!AreaNav.holds(standing, CredentialingRole.Staff) && !AreaNav.holds(standing, CredentialingRole.Reviewer)) {
                items.push({ Item: APPLICANT_TEAM_SPACES, DefaultRank: RANK.ApplicantTeamSpaces });
            }
        }
        return items;
    }

    private static holds(standing: Standing, role: string): boolean {
        const wanted = role.trim().toLowerCase();
        return standing.RoleNames.some((r) => r.trim().toLowerCase() === wanted);
    }
}
