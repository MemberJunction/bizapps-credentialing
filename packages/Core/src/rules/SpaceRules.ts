import { UUIDsEqual } from '@memberjunction/global';
import type { TeamKind } from './ReviewTeamRules.js';
import type { RuleResult } from './RuleResult.js';

/** Space type codes shipped by Credentialing in BizApps Collaboration. */
export const CREDENTIALING_SPACE_TYPES = {
    Application: 'credential-application',
    ReviewPanel: 'review-panel',
    DeskReviewTeam: 'desk-review-team',
    SiteVisitTeam: 'site-visit-team',
    OralBoard: 'oral-board',
} as const;

/** Union of the five Credentialing space type codes. */
export type CredentialingSpaceTypeCode =
    (typeof CREDENTIALING_SPACE_TYPES)[keyof typeof CREDENTIALING_SPACE_TYPES];

/** Display kind of a Credentialing team space returned by `Credentialing.GetTeamSpaces`. */
export type TeamSpaceKind =
    | 'Application'
    | 'Review panel'
    | 'Desk review team'
    | 'Site visit team'
    | 'Oral board';

const KIND_BY_CODE: Readonly<Record<string, TeamSpaceKind>> = {
    [CREDENTIALING_SPACE_TYPES.Application]: 'Application',
    [CREDENTIALING_SPACE_TYPES.ReviewPanel]: 'Review panel',
    [CREDENTIALING_SPACE_TYPES.DeskReviewTeam]: 'Desk review team',
    [CREDENTIALING_SPACE_TYPES.SiteVisitTeam]: 'Site visit team',
    [CREDENTIALING_SPACE_TYPES.OralBoard]: 'Oral board',
};

const KIND_ORDER: Readonly<Record<TeamSpaceKind, number>> = {
    Application: 0,
    'Review panel': 1,
    'Desk review team': 2,
    'Site visit team': 3,
    'Oral board': 4,
};

const SEALED_TYPES: ReadonlySet<string> = new Set<string>([
    CREDENTIALING_SPACE_TYPES.ReviewPanel,
    CREDENTIALING_SPACE_TYPES.DeskReviewTeam,
    CREDENTIALING_SPACE_TYPES.SiteVisitTeam,
    CREDENTIALING_SPACE_TYPES.OralBoard,
]);

const ALL_TYPES: ReadonlySet<string> = new Set<string>([
    CREDENTIALING_SPACE_TYPES.Application,
    CREDENTIALING_SPACE_TYPES.ReviewPanel,
    CREDENTIALING_SPACE_TYPES.DeskReviewTeam,
    CREDENTIALING_SPACE_TYPES.SiteVisitTeam,
    CREDENTIALING_SPACE_TYPES.OralBoard,
]);

const CREDENTIALING_ENTITY_PREFIX = 'mj_bizapps_credentialing:';
const SUBJECT_CONTACT_SEAT_REASON =
    "The applicant's contacts sit only in the application space's shared band.";

/**
 * Pure domain rules enforced by {@link CredentialingSpaceServerDriver} for Credentialing spaces.
 */
export class SpaceRules {
    /** Only the server's system user may create a Credentialing space. */
    public static CanCreateSpace(actingUserID: string, systemUserID: string): RuleResult {
        if (UUIDsEqual(actingUserID, systemUserID)) {
            return { Allowed: true };
        }
        return {
            Allowed: false,
            Reason: 'Credentialing creates these spaces when an application is submitted.',
        };
    }

    /** Only the server's system user may change seats in a Credentialing space. */
    public static CanChangeSeat(actingUserID: string, systemUserID: string): RuleResult {
        if (UUIDsEqual(actingUserID, systemUserID)) {
            return { Allowed: true };
        }
        return {
            Allowed: false,
            Reason: "Seats in credentialing spaces follow the application's assignments. Change the assignment in Credentialing.",
        };
    }

    /** Credentialing records stay in Credentialing rather than being added as Collaboration space items. */
    public static CanAddItem(entityName: string): RuleResult {
        const normalized = entityName.trim().toLowerCase();
        if (normalized.startsWith(CREDENTIALING_ENTITY_PREFIX)) {
            return {
                Allowed: false,
                Reason: 'Evidence stays in the application. Link to it from Credentialing instead.',
            };
        }
        return { Allowed: true };
    }

    /** True for the four sealed sub-space types under an application space. */
    public static IsSealedType(code: string | null | undefined): boolean {
        return code != null && SEALED_TYPES.has(code.trim().toLowerCase());
    }

    /** True for any of the five Credentialing space types. */
    public static IsCredentialingSpaceType(code: string | null | undefined): boolean {
        return code != null && ALL_TYPES.has(code.trim().toLowerCase());
    }

    /** Maps a Credentialing review team kind to its Collaboration space type code. */
    public static TypeCodeForTeamKind(kind: TeamKind): CredentialingSpaceTypeCode {
        switch (kind) {
            case 'Desk Review':
                return CREDENTIALING_SPACE_TYPES.DeskReviewTeam;
            case 'Site Visit':
                return CREDENTIALING_SPACE_TYPES.SiteVisitTeam;
            case 'Oral Board':
                return CREDENTIALING_SPACE_TYPES.OralBoard;
            default: {
                const exhaustive: never = kind;
                throw new Error(`Unknown review team kind: ${String(exhaustive)}`);
            }
        }
    }

    /** Subject contacts may hold only `client-member` in the application space's shared band. */
    public static CanSeatSubjectContact(typeCode: string, roleCode: string): RuleResult {
        if (
            typeCode.trim().toLowerCase() === CREDENTIALING_SPACE_TYPES.Application &&
            roleCode.trim().toLowerCase() === 'client-member'
        ) {
            return { Allowed: true };
        }
        return {
            Allowed: false,
            Reason: SUBJECT_CONTACT_SEAT_REASON,
        };
    }

    /** Maps a Credentialing space type code to its `TeamSpaceKind` label, or null if unknown. */
    public static TeamSpaceKindForCode(code: string | null | undefined): TeamSpaceKind | null {
        if (code == null) {
            return null;
        }
        return KIND_BY_CODE[code.trim().toLowerCase()] ?? null;
    }

    /** Deterministic display order for team space kinds (`Application` first). */
    public static TeamSpaceKindOrder(kind: TeamSpaceKind): number {
        return KIND_ORDER[kind];
    }
}
