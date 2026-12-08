import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { CredentialStatus } from './CredentialRules.js';
import type { CycleStatus } from './CycleRules.js';
import type { VersionStatus } from './VersionLifecycleRules.js';

/** The reason on the status change the renewal sweep records when a credential passes its expiry date. */
export const RENEWAL_EXPIRY_REASON = 'Reached its expiry date.';

/** What the Pipeline shows for an open cycle whose program has no Active version to renew on. */
export const NO_ACTIVE_VERSION_REASON = 'No active version to renew on.';

/** How many days ahead the Pipeline's `Renewals` filter lists an Active credential's expiry. */
export const RENEWAL_EXPIRING_WITHIN_DAYS = 90;

/** Where a credential stands in the Pipeline's `Renewals` filter. */
export type RenewalPipelineState = 'Expiring' | 'Window open, no application' | 'Renewal in progress' | 'Expired, renewal open';

/** What {@link RenewalRules.PipelineState} reads of one credential. */
export interface RenewalPipelineInput {
    CredentialStatus: CredentialStatus;
    ExpiresOn: Date;
    Today: Date;
    /** The credential's non-closed cycle's status, or null when every cycle is closed. */
    CycleStatus: CycleStatus | null;
    /** The status of the live (not ended) renewal application of that cycle, or null when there is none. */
    RenewalApplicationStatus: ApplicationStatus | null;
    /** Whether the credential's program has an Active version a renewal could be created on. */
    HasActiveVersion: boolean;
}

/** A version as {@link RenewalRules.CurrentActiveVersion} compares it. */
export interface RenewalVersionChoice {
    ID: string;
    Status: VersionStatus;
    ActivatedAt: Date | null;
}

const DAY_MS = 86_400_000;

/** Application statuses after which a renewal is over (its cycle closes). */
const ENDED_APPLICATION_STATUSES: ReadonlySet<ApplicationStatus> = new Set<ApplicationStatus>(['Decided', 'Withdrawn', 'Closed']);

/**
 * Pure rules of renewal (FR-13, review plan Task 15): which credentials the sweep acts on, when a
 * credential has passed its expiry, which version a renewal is created on, the applicant's banner and
 * the Pipeline's `Renewals` filter.
 */
export class RenewalRules {
    /**
     * The applicant's banner on a renewal application (FR-13.3); `label` is the label of the application
     * the answers came from. On a version without `AutoCarryForwardOnRenewal` nothing was carried, and
     * the banner says so instead.
     */
    public static Banner(label: string, carriedForward: boolean = true): string {
        const trimmed = label.trim();
        return carriedForward
            ? `This is a renewal. Answers were carried forward from your ${trimmed} application. Review each one before you confirm it.`
            : `This is a renewal of your ${trimmed} credential. No answers were carried forward; answer each standard.`;
    }

    /** Whether the sweep opens cycles, creates renewals and carries answers for a credential of `status`: only Active and Expired. */
    public static IsRenewable(status: CredentialStatus): boolean {
        return status === 'Active' || status === 'Expired';
    }

    /** Whether a renewal application of `status` is over (Decided, Withdrawn or Closed). */
    public static IsEnded(status: ApplicationStatus): boolean {
        return ENDED_APPLICATION_STATUSES.has(status);
    }

    /** Whether a credential expiring on `expiresOn` has passed its expiry on `today`: its UTC expiry day is before today's. */
    public static IsPastExpiry(expiresOn: Date, today: Date): boolean {
        return RenewalRules.utcDay(expiresOn) < RenewalRules.utcDay(today);
    }

    /** The program's current Active version — the most recently activated — or null when none is Active. */
    public static CurrentActiveVersion<T extends RenewalVersionChoice>(versions: readonly T[]): T | null {
        let best: T | null = null;
        for (const version of versions) {
            if (version.Status !== 'Active') {
                continue;
            }
            if (best == null || RenewalRules.activatedMs(version) > RenewalRules.activatedMs(best)) {
                best = version;
            }
        }
        return best;
    }

    /** Where a credential stands in the Pipeline's `Renewals` filter, or null when the filter does not list it. */
    public static PipelineState(input: RenewalPipelineInput): { State: RenewalPipelineState; Note: string | null } | null {
        if (!RenewalRules.IsRenewable(input.CredentialStatus)) {
            return null;
        }
        const live = input.RenewalApplicationStatus != null && !RenewalRules.IsEnded(input.RenewalApplicationStatus);
        if (live) {
            return { State: input.CredentialStatus === 'Expired' ? 'Expired, renewal open' : 'Renewal in progress', Note: null };
        }
        if (input.CycleStatus === 'Open') {
            return { State: 'Window open, no application', Note: input.HasActiveVersion ? null : NO_ACTIVE_VERSION_REASON };
        }
        if (input.CredentialStatus === 'Active') {
            const daysLeft = (RenewalRules.utcDay(input.ExpiresOn) - RenewalRules.utcDay(input.Today)) / DAY_MS;
            if (daysLeft >= 0 && daysLeft <= RENEWAL_EXPIRING_WITHIN_DAYS) {
                return { State: 'Expiring', Note: null };
            }
        }
        return null;
    }

    private static activatedMs(version: RenewalVersionChoice): number {
        return version.ActivatedAt != null ? version.ActivatedAt.getTime() : Number.NEGATIVE_INFINITY;
    }

    private static utcDay(date: Date): number {
        return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    }
}
