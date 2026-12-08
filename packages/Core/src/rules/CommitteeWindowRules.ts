import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import { PanelVoteRules, type PanelVoteStatus } from './PanelVoteRules.js';
import { NOT_FOUND_REASON, RequiredTextRule, type RuleResult } from './RuleResult.js';
import type { DecisionMode } from './StagePlanRules.js';

const DAY_MS = 86_400_000;

const UTC_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
});

/** Next automated or staff step for an application in the committee stage. */
export type CommitteeNextStep =
    | { Step: 'Wait'; WaitingOn: string }
    | { Step: 'Send To Executive' }
    | { Step: 'Ready To Record' };

/**
 * Pure domain rules governing the committee passive-approval window, objections, and advancement.
 */
export class CommitteeWindowRules {
    /**
     * Computes the exact UTC instant when the passive approval window closes (`enteredAt` + `windowDays` UTC days).
     */
    public static ClosesAt(enteredAt: Date, windowDays: number): Date {
        return new Date(enteredAt.getTime() + windowDays * DAY_MS);
    }

    /**
     * Validates whether a committee member may raise an objection on the application.
     */
    public static CanRaiseObjection(input: {
        ApplicationStatus: ApplicationStatus;
        IsCommitteeMember: boolean;
        Now: Date;
        ClosesAt: Date | null;
        Note: string | null;
    }): RuleResult {
        if (!input.IsCommitteeMember) {
            return { Allowed: false, Reason: NOT_FOUND_REASON };
        }
        if (
            input.ClosesAt != null &&
            input.Now.getTime() >= input.ClosesAt.getTime() &&
            (input.ApplicationStatus === 'Committee' || input.ApplicationStatus === 'Executive Sign-Off')
        ) {
            return { Allowed: false, Reason: "The committee's window has closed." };
        }
        if (input.ApplicationStatus !== 'Committee') {
            return {
                Allowed: false,
                Reason: 'Objections can be raised only while an application is before the committee.',
            };
        }
        if (RequiredTextRule.IsBlank(input.Note)) {
            return { Allowed: false, Reason: 'Explain the objection.' };
        }
        return { Allowed: true };
    }

    /**
     * Human-readable summary of the passive window and next step for the Committee Docket.
     */
    public static WindowSentence(input: {
        ApplicationStatus: ApplicationStatus;
        Now: Date;
        ClosesAt: Date | null;
        OpenObjections: number;
        DecisionStatus: string | null;
        DecisionHasOutcomeAndLetter: boolean;
        RequiresExecutiveApproval: boolean;
        DecisionMode?: DecisionMode;
        PanelVoteStatus?: PanelVoteStatus | null;
    }): string {
        if (input.ApplicationStatus === 'Executive Sign-Off') {
            return input.DecisionStatus === 'Draft'
                ? 'Decision returned to staff for revision.'
                : 'Awaiting executive sign-off.';
        }
        if (input.ApplicationStatus !== 'Committee') {
            return '';
        }
        if (input.OpenObjections > 0) {
            return 'An objection is open. This application will not advance until it is resolved.';
        }
        if (input.DecisionMode === 'Panel Vote') {
            const windowClosed = input.ClosesAt != null && input.Now.getTime() >= input.ClosesAt.getTime();
            const decisionDrafted = input.DecisionStatus === 'Draft' && input.DecisionHasOutcomeAndLetter;
            return PanelVoteRules.WindowSentence(
                input.PanelVoteStatus,
                windowClosed,
                decisionDrafted,
                input.RequiresExecutiveApproval,
            );
        }
        if (input.ClosesAt == null) {
            return 'No action is needed. This application is before the committee.';
        }
        if (input.Now.getTime() < input.ClosesAt.getTime()) {
            return `No action is needed. This application advances when the window closes on ${UTC_DATE_FORMATTER.format(input.ClosesAt)} (UTC).`;
        }
        if (input.DecisionStatus === 'Draft' && input.DecisionHasOutcomeAndLetter) {
            return input.RequiresExecutiveApproval
                ? 'The window has closed. Advancing to executive sign-off.'
                : 'The window has closed. Ready for staff to record the decision.';
        }
        return 'The window has closed. Waiting for staff to draft the decision.';
    }

    /**
     * Determines what the committee window step should do for an application.
     */
    public static Next(input: {
        ApplicationStatus: ApplicationStatus;
        Now: Date;
        ClosesAt: Date | null;
        OpenObjections: number;
        DecisionStatus: string | null;
        DecisionHasOutcomeAndLetter: boolean;
        RequiresExecutiveApproval: boolean;
        DecisionMode?: DecisionMode;
        PanelVoteStatus?: PanelVoteStatus | null;
    }): CommitteeNextStep {
        if (input.ApplicationStatus !== 'Committee') {
            return { Step: 'Wait', WaitingOn: 'not before the committee' };
        }
        if (input.ClosesAt == null || input.Now.getTime() < input.ClosesAt.getTime()) {
            return { Step: 'Wait', WaitingOn: 'the window is still open' };
        }
        if (input.OpenObjections > 0) {
            return { Step: 'Wait', WaitingOn: 'an objection is open' };
        }
        const decisionDrafted = input.DecisionStatus === 'Draft' && input.DecisionHasOutcomeAndLetter;
        if (input.DecisionMode === 'Panel Vote') {
            const vote = input.PanelVoteStatus != null ? { Status: input.PanelVoteStatus } : null;
            const check = PanelVoteRules.CanAdvance(vote, decisionDrafted);
            if (!check.Allowed) {
                if (vote == null) {
                    return { Step: 'Wait', WaitingOn: 'the panel vote has not opened yet' };
                }
                if (vote.Status === 'Open') {
                    return { Step: 'Wait', WaitingOn: 'the panel vote is still open' };
                }
                if (vote.Status !== 'Passed') {
                    return { Step: 'Wait', WaitingOn: 'the panel did not pass this application' };
                }
                return { Step: 'Wait', WaitingOn: 'no decision has been drafted' };
            }
            return input.RequiresExecutiveApproval
                ? { Step: 'Send To Executive' }
                : { Step: 'Ready To Record' };
        }
        if (!decisionDrafted) {
            return { Step: 'Wait', WaitingOn: 'no decision has been drafted' };
        }
        return input.RequiresExecutiveApproval
            ? { Step: 'Send To Executive' }
            : { Step: 'Ready To Record' };
    }
}
