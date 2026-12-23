import type {
    mjBizAppsCredentialingPanelVoteEntity,
    mjBizAppsCredentialingProgramVersionEntity,
} from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import type { RuleResult } from './RuleResult.js';

/** Panel vote status values derived from the generated PanelVote entity. */
export type PanelVoteStatus = mjBizAppsCredentialingPanelVoteEntity['Status'];

/** Approval threshold values derived from the generated ProgramVersion entity. */
export type PanelVoteThreshold = mjBizAppsCredentialingProgramVersionEntity['PanelVoteThreshold'];

/** Terminal outcomes a panel vote provider may certify into core. */
export type PanelVoteResult = 'Passed' | 'Failed' | 'Tied' | 'Void';

/**
 * Pure domain rules governing the Panel Vote decision mode (layering plan Task 33).
 */
export class PanelVoteRules {
    /** Why `Panel Vote` cannot be chosen or activated when the server has no registered provider. */
    public static readonly NoProviderActivationReason =
        'Panel voting is not available on this server. Ask an administrator to check that BizApps Voting is installed and loaded.';

    /** Refusal when advancing before the panel vote row has been opened. */
    public static readonly NotOpenedReason = 'The panel vote has not opened yet.';

    /** Refusal when advancing while the panel vote is still open. */
    public static readonly StillOpenReason = 'The panel vote is still open.';

    /** Refusal and staff instruction when the panel did not pass the application. */
    public static readonly DidNotPassReason =
        'The panel did not pass this application. Record the decision by hand.';

    /** Staff notification when no conflict-free committee member can vote. */
    public static readonly EmptyRosterNotification =
        'No committee member can vote on this application. Record the decision by hand.';

    /** Refusal when the vote to close is not the application's latest one. */
    public static readonly NotCurrentReason = "This is not the application's current vote. Refresh the page and try again.";

    /** Refusal when staff who are a contact or relation of the applicant close the vote. */
    public static readonly ConflictedStaffReason =
        'You have a conflict of interest with this applicant. Another staff member must close the vote.';

    /** Refusal when closing the vote of an application that is no longer before the committee. */
    public static readonly LeftCommitteeReason =
        'This application is no longer before the committee, so its vote cannot be closed.';

    /** Whether staff may end voting on an open panel vote. */
    public static CanClose(input: { ApplicationStatus: ApplicationStatus; IsHistorical: boolean; HasConflict: boolean }): RuleResult {
        if (input.HasConflict) {
            return { Allowed: false, Reason: PanelVoteRules.ConflictedStaffReason };
        }
        if (input.IsHistorical || input.ApplicationStatus !== 'Committee') {
            return { Allowed: false, Reason: PanelVoteRules.LeftCommitteeReason };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether an application in `Panel Vote` mode may advance out of `Committee`
     * at window close.
     */
    public static CanAdvance(vote: { Status: string } | null, decisionDrafted: boolean): RuleResult {
        if (vote == null) {
            return { Allowed: false, Reason: PanelVoteRules.NotOpenedReason };
        }
        if (vote.Status === 'Open') {
            return { Allowed: false, Reason: PanelVoteRules.StillOpenReason };
        }
        if (vote.Status !== 'Passed') {
            return { Allowed: false, Reason: PanelVoteRules.DidNotPassReason };
        }
        if (!decisionDrafted) {
            return { Allowed: false, Reason: 'Waiting for staff to draft the decision.' };
        }
        return { Allowed: true };
    }

    /**
     * Human-readable status sentence for the Committee Docket when `DecisionMode` is `Panel Vote`.
     */
    public static WindowSentence(
        status: PanelVoteStatus | null | undefined,
        windowClosed: boolean,
        decisionDrafted: boolean,
        requiresExecutiveApproval: boolean,
    ): string {
        if (status == null) {
            return 'Panel vote not yet opened.';
        }
        if (status === 'Open') {
            return 'Panel vote open.';
        }
        if (status === 'Passed') {
            if (!windowClosed) {
                return 'Panel vote passed. Waiting for the committee window to close.';
            }
            if (!decisionDrafted) {
                return 'Panel vote passed. Waiting for staff to draft the decision.';
            }
            return requiresExecutiveApproval
                ? 'Panel vote passed. Advancing to executive sign-off.'
                : 'Panel vote passed. Ready for staff to record the decision.';
        }
        if (status === 'Void') {
            return 'Panel vote void. Record the decision by hand.';
        }
        return PanelVoteRules.DidNotPassReason;
    }
}
