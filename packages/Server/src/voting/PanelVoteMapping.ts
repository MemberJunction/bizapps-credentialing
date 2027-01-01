import type { PanelVoteResult, PanelVoteThreshold } from '@mj-biz-apps/credentialing-core';
import type { ContestResultSummary } from '@mj-biz-apps/voting-core-entities-server';
import type { VotingThresholdKind } from '@mj-biz-apps/voting-entities';

/** The Voting election type every credentialing panel vote is created as (`metadata/election-types`). */
export const CREDENTIALING_PANEL_ELECTION_TYPE = 'credentialing-panel';

/** The driver class named by the election type's `ServerDriverClass`. */
export const CREDENTIALING_PANEL_DRIVER_CLASS = 'CredentialingPanelServerDriver';

/** The `Election.Configuration` key holding the panel vote's idempotency key (the stage change ID). */
export const IDEMPOTENCY_KEY = 'IdempotencyKey';

/**
 * The Voting contest threshold for a Credentialing program version's panel threshold.
 * Every value of the generated `PanelVoteThreshold` union has an arm, so a new value fails to compile here.
 */
export function MapPanelThreshold(threshold: PanelVoteThreshold): VotingThresholdKind {
    switch (threshold) {
        case 'Majority':
            return 'Majority';
        case 'Two Thirds':
            return 'TwoThirds';
        case 'Unanimous':
            return 'Unanimous';
        default: {
            const unknown: never = threshold;
            throw new Error(`No Voting threshold matches the panel threshold "${String(unknown)}".`);
        }
    }
}

/**
 * The panel-vote result a certified Motion outcome records. `Decided` belongs to office contests, which a
 * credentialing panel election never has (its type allows only `Motion`), so it has no panel result: `null`.
 */
export function MapContestOutcome(outcome: ContestResultSummary['Outcome']): PanelVoteResult | null {
    switch (outcome) {
        case 'Passed':
            return 'Passed';
        case 'Failed':
            return 'Failed';
        case 'Tied':
            return 'Tied';
        case 'Void':
            return 'Void';
        case 'Decided':
            return null;
        default: {
            const unknown: never = outcome;
            throw new Error(`No panel vote result matches the contest outcome "${String(unknown)}".`);
        }
    }
}

/**
 * The election's name. Election rows (name included) are readable by every signed-in user once the roll is frozen
 * (BizApps Voting, known limitations: "Election configuration is readable by every signed-in user"), so the name
 * never carries the subject's name, which the vote title `PanelVotes` composes does: only a short reference to the application,
 * which the committee's docket resolves for the people allowed to see it.
 */
export function PanelElectionName(applicationID: string): string {
    return `Credentialing panel vote ${applicationID.slice(0, 8).toUpperCase()}`;
}

/**
 * The roll filter on `MJ_BizApps_Common: People`: exactly the roster's people. Only well-formed UUIDs are admitted;
 * anything else in the roster is refused, so the filter can never carry anything but quoted identifiers.
 */
export function RosterFilter(personIDs: readonly string[]): string {
    const uuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
    const bad = personIDs.filter((id) => !uuid.test(id));
    if (bad.length > 0) {
        throw new Error(`A panel roster holds only Person IDs; ${bad.length} entr${bad.length === 1 ? 'y is' : 'ies are'} not one.`);
    }
    const unique = Array.from(new Set(personIDs.map((id) => id.toUpperCase())));
    return `ID IN (${unique.map((id) => `'${id}'`).join(', ')})`;
}

/** Reads the idempotency key from an election's stored `Configuration` JSON; null when absent or unreadable. */
export function ReadIdempotencyKey(configuration: string | null): string | null {
    if (!configuration) {
        return null;
    }
    try {
        const parsed: Record<string, unknown> = JSON.parse(configuration);
        const key = parsed[IDEMPOTENCY_KEY];
        return typeof key === 'string' && key.trim() !== '' ? key.trim() : null;
    } catch {
        return null;
    }
}
