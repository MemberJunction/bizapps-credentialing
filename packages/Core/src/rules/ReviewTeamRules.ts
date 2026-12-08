import { UUIDsEqual } from '@memberjunction/global';
import type {
    mjBizAppsCredentialingReviewAssignmentEntity,
    mjBizAppsCredentialingReviewTeamEntity,
} from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { RuleResult } from './RuleResult.js';

/** Kind of review team on an application, derived from the generated `ReviewTeam` entity. */
export type TeamKind = mjBizAppsCredentialingReviewTeamEntity['Kind'];

/** Lifecycle status of a review team, derived from the generated `ReviewTeam` entity. */
export type TeamStatus = mjBizAppsCredentialingReviewTeamEntity['Status'];

/** Role of a reviewer assignment within a team, derived from the generated `ReviewAssignment` entity. */
export type TeamRole = mjBizAppsCredentialingReviewAssignmentEntity['Role'];

/** Valid review team kinds. */
export const TEAM_KINDS: readonly TeamKind[] = ['Desk Review', 'Site Visit', 'Oral Board'];

/** Valid reviewer roles within a review team. */
export const TEAM_ROLES: readonly TeamRole[] = ['Chair', 'Member', 'Observer', 'Trainee'];

const TEAM_APPLICATION_STATUSES: ReadonlySet<ApplicationStatus> = new Set([
    'Submitted',
    'Screening',
    'In Review',
    'Info Requested',
    'Site Visit',
    'Team Report',
    'Response to Report',
]);

/**
 * Pure domain rules for review teams, team creation per stage plan, and single-chair role assignment.
 */
export class ReviewTeamRules {
    /**
     * Validates whether a review team of `Kind` can be created on the application.
     */
    public static CanCreate(input: {
        ApplicationStatus: ApplicationStatus;
        Kind: string;
        Name: string;
        SiteVisitEnabled: boolean;
        OralBoardEnabled?: boolean;
    }): RuleResult {
        if (input.Kind === 'Oral Board' && !input.OralBoardEnabled) {
            return {
                Allowed: false,
                Reason: 'Add a During Review assessment standard with a rubric to this version first.',
            };
        }
        if (!TEAM_KINDS.includes(input.Kind as TeamKind)) {
            return {
                Allowed: false,
                Reason: 'Choose Desk Review, Site Visit, or Oral Board.',
            };
        }
        if (!TEAM_APPLICATION_STATUSES.has(input.ApplicationStatus)) {
            return {
                Allowed: false,
                Reason: 'Review teams are created while an application is under review.',
            };
        }
        if (input.Kind === 'Site Visit' && !input.SiteVisitEnabled) {
            return {
                Allowed: false,
                Reason: 'Turn on the Site Visit stage for this version first.',
            };
        }
        if (input.Name.trim().length === 0) {
            return {
                Allowed: false,
                Reason: 'Give this team a name.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether `assignmentID` may be given `role` on `team`, enforcing one active chair per team
     * and refusing changes on a dissolved team.
     */
    public static CanSetRole(
        team: { Status: string },
        current: readonly { AssignmentID: string; Role: TeamRole; Status: string }[],
        assignmentID: string,
        role: TeamRole,
    ): RuleResult {
        if (team.Status === 'Dissolved') {
            return {
                Allowed: false,
                Reason: 'A dissolved team cannot change.',
            };
        }
        if (team.Status !== 'Active') {
            return {
                Allowed: false,
                Reason: 'Only an active team can change.',
            };
        }
        if (!TEAM_ROLES.includes(role)) {
            return {
                Allowed: false,
                Reason: 'Choose Chair, Member, Observer, or Trainee.',
            };
        }
        if (role === 'Chair') {
            const existingChair = current.some(
                (member) =>
                    member.Status !== 'Withdrawn' &&
                    member.Role === 'Chair' &&
                    !UUIDsEqual(member.AssignmentID, assignmentID),
            );
            if (existingChair) {
                return {
                    Allowed: false,
                    Reason: "This team already has a chair. Change the current chair's role first.",
                };
            }
        }
        return { Allowed: true };
    }

    /**
     * Validates whether a review team can be dissolved.
     */
    public static CanDissolve(team: { Status: string }): RuleResult {
        if (team.Status === 'Dissolved') {
            return {
                Allowed: false,
                Reason: 'This team is already dissolved.',
            };
        }
        if (team.Status === 'Complete') {
            return {
                Allowed: false,
                Reason: 'A completed team cannot be dissolved.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether a new or existing assignment can be placed onto `team`.
     */
    public static CanAssignToTeam(team: { Status: string }): RuleResult {
        if (team.Status === 'Dissolved') {
            return {
                Allowed: false,
                Reason: 'A dissolved team cannot change.',
            };
        }
        if (team.Status !== 'Active') {
            return {
                Allowed: false,
                Reason: 'Only an active team can change.',
            };
        }
        return { Allowed: true };
    }
}
