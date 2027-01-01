import type { ApplicationKind } from './StagePlanRules.js';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { ConditionStatus } from './ConditionRules.js';
import type { CredentialStatus } from './CredentialRules.js';

/** Application kinds reserved for post-issuance follow-up reviews. */
export type FollowUpKind = Extract<ApplicationKind, 'Monitoring Report' | 'Interim Report' | 'Substantive Change'>;

const FOLLOW_UP_KINDS: ReadonlySet<string> = new Set<FollowUpKind>([
    'Monitoring Report',
    'Interim Report',
    'Substantive Change',
]);

/** Minimal standard shape required for scoping a follow-up application. */
export interface ScopeableStandard {
    ID: string;
    SectionID: string;
    LineageKey: string;
}

/** Input checked before starting a follow-up application. */
export interface StartFollowUpValidationInput {
    CredentialStatus: CredentialStatus | null;
    Kind: FollowUpKind;
    ConditionIDs: readonly string[];
    SectionIDs: readonly string[];
    Conditions: readonly {
        ID: string;
        MonitoringApplicationID: string | null;
        Status: ConditionStatus;
    }[];
}

/** Input checked before staff directly resolve a follow-up application in review. */
export interface ResolveFollowUpValidationInput {
    Kind: ApplicationKind;
    Status: ApplicationStatus;
    FollowUpRequiresCommittee: boolean;
    LinkedConditionIDs: readonly string[];
    Resolutions: readonly { ConditionID: string }[];
}

/**
 * Pure domain rules for Monitoring Report, Interim Report, and Substantive Change follow-up
 * applications.
 */
export class FollowUpRules {
    /** True when `kind` is one of the three post-issuance follow-up kinds. */
    public static IsFollowUpKind(kind: ApplicationKind): kind is FollowUpKind {
        return FOLLOW_UP_KINDS.has(kind);
    }

    /**
     * Computes the scoped standard IDs on the target Active version for a follow-up application.
     *
     * - `Monitoring Report` matches standards whose `LineageKey` belongs to the selected
     *   conditions' lineages.
     * - `Interim Report` and `Substantive Change` match standards in the chosen sections.
     */
    public static ScopeStandards(
        kind: FollowUpKind,
        conditionLineages: readonly string[],
        sectionIDs: readonly string[],
        standards: readonly ScopeableStandard[],
    ): string[] {
        const seen = new Set<string>();
        const result: string[] = [];
        if (kind === 'Monitoring Report') {
            const lineages = new Set(conditionLineages);
            for (const std of standards) {
                if (lineages.has(std.LineageKey) && !seen.has(std.ID)) {
                    seen.add(std.ID);
                    result.push(std.ID);
                }
            }
            return result;
        }
        const sections = new Set(sectionIDs);
        for (const std of standards) {
            if (sections.has(std.SectionID) && !seen.has(std.ID)) {
                seen.add(std.ID);
                result.push(std.ID);
            }
        }
        return result;
    }

    /** Validates inputs and condition state before creating a follow-up application. */
    public static ValidateStart(input: StartFollowUpValidationInput): string | null {
        if (input.CredentialStatus !== 'Active') {
            return 'This credential is not active.';
        }
        if (input.Kind === 'Monitoring Report') {
            if (input.ConditionIDs.length === 0) {
                return 'Choose at least one condition.';
            }
            const byId = new Map(input.Conditions.map((c) => [c.ID, c]));
            for (const id of input.ConditionIDs) {
                const cond = byId.get(id);
                if (cond == null) {
                    return 'One or more selected conditions were not found.';
                }
                if (cond.MonitoringApplicationID != null) {
                    return 'This condition already has a monitoring report in progress.';
                }
                if (cond.Status !== 'Open') {
                    return 'Only open conditions can be selected for a monitoring report.';
                }
            }
            return null;
        }
        if (input.SectionIDs.length === 0) {
            return 'Choose at least one section.';
        }
        return null;
    }

    /** Validates staff direct resolution of an `In Review` follow-up application. */
    public static ValidateResolve(input: ResolveFollowUpValidationInput): string | null {
        if (!FollowUpRules.IsFollowUpKind(input.Kind)) {
            return 'Only follow-up applications can be resolved directly.';
        }
        if (input.FollowUpRequiresCommittee) {
            return 'Follow-up applications on this program version require a committee decision.';
        }
        if (input.Status !== 'In Review') {
            return 'Only applications in review can be resolved directly.';
        }
        if (input.LinkedConditionIDs.length > 0) {
            const linked = new Set(input.LinkedConditionIDs);
            const resolved = new Set<string>();
            for (const res of input.Resolutions) {
                if (!linked.has(res.ConditionID)) {
                    return 'One or more conditions are not linked to this follow-up.';
                }
                if (resolved.has(res.ConditionID)) {
                    return 'Duplicate resolution for the same condition.';
                }
                resolved.add(res.ConditionID);
            }
            for (const id of input.LinkedConditionIDs) {
                if (!resolved.has(id)) {
                    return 'Resolve every linked condition before closing the follow-up.';
                }
            }
        }
        return null;
    }

    /** Formats the applicant workspace banner shown on a follow-up application. */
    public static Banner(kind: ApplicationKind, credentialNumber: string | null): string | null {
        if (credentialNumber == null || credentialNumber.trim().length === 0) {
            return null;
        }
        if (kind === 'Monitoring Report') {
            return `This is a monitoring report for the conditions of ${credentialNumber}.`;
        }
        if (kind === 'Interim Report') {
            return `This is an interim report for ${credentialNumber}.`;
        }
        if (kind === 'Substantive Change') {
            return `This is a substantive change report for ${credentialNumber}.`;
        }
        return null;
    }
}
