import type { mjBizAppsCredentialingDecisionEntity } from '@mj-biz-apps/credentialing-entities';
import type { ProgramType } from '../operations/CreateProgramOperation.js';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import { NOT_FOUND_REASON, RequiredTextRule, type RuleResult } from './RuleResult.js';

/** Decision workflow status values derived from the generated Decision entity. */
export type DecisionStatus = mjBizAppsCredentialingDecisionEntity['Status'];

/** Decision outcome values derived from the generated Decision entity. */
export type DecisionOutcome = NonNullable<mjBizAppsCredentialingDecisionEntity['Outcome']>;

/** Outcome result returned when leaving Draft on a decision. */
export type LeaveDraftResult =
    | { Allowed: true; Next: 'With Executive' | 'Record' }
    | { Allowed: false; Reason: string };

const UTC_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
});

const APPROVED_WORD_BY_PROGRAM_TYPE: Readonly<Record<ProgramType, string>> = {
    Certification: 'Certified',
    Recognition: 'Recognized',
    Accreditation: 'Accredited',
    License: 'Licensed',
};

/**
 * Pure domain rules governing decision editing, advancement out of Draft, executive sign-off, and vocabulary.
 */
export class DecisionRules {
    /**
     * Validates whether a decision's content may be edited. Only Draft decisions are editable.
     */
    public static CanEdit(decision: { Status: DecisionStatus }): RuleResult {
        if (decision.Status === 'Signed') {
            return { Allowed: false, Reason: 'A signed decision cannot be edited.' };
        }
        if (decision.Status === 'With Executive') {
            return {
                Allowed: false,
                Reason: 'This decision is with the executive for signature. Return it to Draft to edit.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether a Draft decision may advance to executive sign-off or recording.
     */
    public static CanLeaveDraft(input: {
        ApplicationStatus: ApplicationStatus;
        Outcome: string | null;
        LetterText: string | null;
        EffectiveDate: Date | null;
        RequiresExecutiveApproval: boolean;
        OpenObjections: number;
        WindowClosed: boolean;
        WindowClosesAt?: Date | null;
        RequiresConditions?: boolean;
        ConditionCount?: number;
    }): LeaveDraftResult {
        if (
            input.ApplicationStatus !== 'Committee' &&
            input.ApplicationStatus !== 'Executive Sign-Off'
        ) {
            return {
                Allowed: false,
                Reason: 'A decision can be issued once the application is before the committee.',
            };
        }
        if (RequiredTextRule.IsBlank(input.Outcome)) {
            return { Allowed: false, Reason: 'Choose an outcome for this decision.' };
        }
        if (input.RequiresConditions && (input.ConditionCount ?? 0) === 0) {
            return { Allowed: false, Reason: 'This outcome needs at least one condition.' };
        }
        if (RequiredTextRule.IsBlank(input.LetterText)) {
            return { Allowed: false, Reason: 'Compose or enter the decision letter.' };
        }
        if (input.Outcome === 'Approved' && input.EffectiveDate == null) {
            return { Allowed: false, Reason: 'Choose an effective date for this decision.' };
        }
        if (input.OpenObjections > 0) {
            return {
                Allowed: false,
                Reason: 'Resolve all open committee objections before advancing this decision.',
            };
        }
        if (!input.WindowClosed) {
            const reason =
                input.WindowClosesAt != null
                    ? `The committee's window closes on ${UTC_DATE_FORMATTER.format(input.WindowClosesAt)} (UTC).`
                    : "The committee's window is still open.";
            return { Allowed: false, Reason: reason };
        }
        return {
            Allowed: true,
            Next: input.RequiresExecutiveApproval ? 'With Executive' : 'Record',
        };
    }

    /**
     * Validates whether an executive signatory may sign and issue the decision.
     */
    public static CanSign(input: {
        DecisionStatus: DecisionStatus;
        ApplicationStatus: ApplicationStatus;
        IsActiveSignatory: boolean;
    }): RuleResult {
        if (!input.IsActiveSignatory) {
            return { Allowed: false, Reason: NOT_FOUND_REASON };
        }
        if (input.DecisionStatus === 'Signed') {
            return { Allowed: false, Reason: 'This decision has already been signed.' };
        }
        if (input.DecisionStatus !== 'With Executive') {
            return {
                Allowed: false,
                Reason: 'Only a decision awaiting executive sign-off can be signed.',
            };
        }
        if (input.ApplicationStatus !== 'Executive Sign-Off') {
            return {
                Allowed: false,
                Reason: 'This application is not awaiting executive sign-off.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether staff or the signatory may return a decision from executive sign-off back to Draft.
     */
    public static CanReturn(input: {
        DecisionStatus: DecisionStatus;
        By: 'Staff' | 'Signatory';
    }): RuleResult {
        if (input.DecisionStatus === 'Signed') {
            return { Allowed: false, Reason: 'A signed decision cannot be returned.' };
        }
        if (input.DecisionStatus !== 'With Executive') {
            return {
                Allowed: false,
                Reason: 'Only a decision with the executive can be returned to Draft.',
            };
        }
        return { Allowed: true };
    }

    /**
     * The letter's decision sentence for an outcome (review plan Task 14). The outcome word is an
     * adjective or participle (`Recognized`, `Deferred`), so it is used only where one belongs
     * (`you are Recognized`, `has been deferred`), never in a noun position.
     */
    public static DecisionSentence(input: {
        Outcome: DecisionOutcome;
        ProgramType: ProgramType;
        ProgramName: string;
        EffectiveDate: string | null;
        OutcomeLabel?: string | null;
    }): string {
        const program = input.ProgramName.trim();
        const effective = input.EffectiveDate != null && input.EffectiveDate.trim().length > 0 ? `, effective ${input.EffectiveDate.trim()}` : '';
        const word = DecisionRules.OutcomeWord(input.Outcome, input.ProgramType, input.OutcomeLabel);
        switch (input.Outcome) {
            case 'Approved':
                return `This letter confirms that your application for ${program} has been approved. You are ${word}${effective}.`;
            case 'Deferred':
                return `This letter confirms that the decision on your application for ${program} has been ${word.toLowerCase()}.`;
            case 'Denied':
                return `This letter confirms that your application for ${program} has been ${word.toLowerCase()}.`;
        }
    }

    /**
     * Translates a decision outcome into the program's vocabulary label, falling back to the program type's
     * default wording when no outcome label is supplied.
     */
    public static OutcomeWord(
        outcome: DecisionOutcome,
        programType: ProgramType,
        outcomeLabel?: string | null,
    ): string {
        const trimmed = outcomeLabel?.trim() ?? '';
        if (trimmed.length > 0) {
            return trimmed;
        }
        if (outcome === 'Approved') {
            return APPROVED_WORD_BY_PROGRAM_TYPE[programType];
        }
        return outcome;
    }
}
