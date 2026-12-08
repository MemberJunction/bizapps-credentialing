import type { ProgramType } from '../operations/CreateProgramOperation.js';
import type { Standing } from './CredentialRules.js';
import { DecisionRules, type DecisionOutcome } from './DecisionRules.js';
import { RequiredTextRule, type RuleResult } from './RuleResult.js';

/** One default outcome entry seeded for a newly created program. */
export interface DefaultOutcomeSpec {
    Code: string;
    Label: string;
    Disposition: DecisionOutcome;
    Standing: Standing | null;
    RequiresConditions: boolean;
}

/** Input shape for validating a program's outcome vocabulary before save. */
export interface OutcomeValidationItem {
    Code: string;
    Label: string;
    Disposition: DecisionOutcome;
    Standing: Standing | null;
    RequiresConditions: boolean;
    IsActive: boolean;
}

const VALID_DISPOSITIONS: ReadonlySet<string> = new Set<DecisionOutcome>(['Approved', 'Deferred', 'Denied']);
const VALID_STANDINGS: ReadonlySet<string> = new Set<Standing>(['Full', 'Conditional', 'Probation']);

/**
 * Pure domain rules governing credentialing program records and their outcome vocabularies.
 */
export class ProgramRules {
    public static readonly ImmutableFields: readonly string[] = ['AccreditingOrganizationID'];

    /** The text fields a program must hold; changing any of them runs {@link CheckRequiredText}. */
    public static readonly RequiredTextFields: readonly string[] = ['Name', 'CredentialPrefix', 'SubjectNoun'];

    /**
     * Validates that a program's name, credential prefix and subject noun each hold text once trimmed.
     */
    public static CheckRequiredText(input: {
        Name: string | null | undefined;
        CredentialPrefix: string | null | undefined;
        SubjectNoun: string | null | undefined;
    }): RuleResult {
        return RequiredTextRule.FirstBlank([
            { Value: input.Name, Reason: "Enter the program's name." },
            { Value: input.CredentialPrefix, Reason: 'Enter the credential prefix.' },
            { Value: input.SubjectNoun, Reason: 'Enter the subject noun.' },
        ]);
    }

    /**
     * Validates whether the given changed fields may be modified on a new or existing program.
     */
    public static CanChangeFields(isNew: boolean, changedFields: readonly string[]): RuleResult {
        if (isNew) {
            return { Allowed: true };
        }

        const ownershipChanged = changedFields.some((field) =>
            ProgramRules.ImmutableFields.includes(field)
        );

        if (ownershipChanged) {
            return {
                Allowed: false,
                Reason: 'A program cannot be moved to another organization.',
            };
        }

        return { Allowed: true };
    }

    /**
     * Returns the default outcome vocabulary entries seeded for a newly created program of `programType`.
     */
    public static DefaultOutcomes(programType: ProgramType): DefaultOutcomeSpec[] {
        if (programType === 'Accreditation') {
            return [
                {
                    Code: 'accredited',
                    Label: 'Accredited',
                    Disposition: 'Approved',
                    Standing: 'Full',
                    RequiresConditions: false,
                },
                {
                    Code: 'accredited-with-conditions',
                    Label: 'Accredited with conditions',
                    Disposition: 'Approved',
                    Standing: 'Conditional',
                    RequiresConditions: true,
                },
                {
                    Code: 'probation',
                    Label: 'Accredited on probation',
                    Disposition: 'Approved',
                    Standing: 'Probation',
                    RequiresConditions: true,
                },
                {
                    Code: 'deferred',
                    Label: 'Deferred',
                    Disposition: 'Deferred',
                    Standing: null,
                    RequiresConditions: false,
                },
                {
                    Code: 'denied',
                    Label: 'Denied',
                    Disposition: 'Denied',
                    Standing: null,
                    RequiresConditions: false,
                },
            ];
        }
        return [
            {
                Code: 'approved',
                Label: DecisionRules.OutcomeWord('Approved', programType),
                Disposition: 'Approved',
                Standing: null,
                RequiresConditions: false,
            },
            {
                Code: 'deferred',
                Label: DecisionRules.OutcomeWord('Deferred', programType),
                Disposition: 'Deferred',
                Standing: null,
                RequiresConditions: false,
            },
            {
                Code: 'denied',
                Label: DecisionRules.OutcomeWord('Denied', programType),
                Disposition: 'Denied',
                Standing: null,
                RequiresConditions: false,
            },
        ];
    }

    /**
     * Returns the plain default `ProgramOutcome.Code` corresponding to `disposition` and `programType`.
     */
    public static DefaultOutcomeCode(disposition: DecisionOutcome, programType: ProgramType): string {
        switch (disposition) {
            case 'Approved':
                return programType === 'Accreditation' ? 'accredited' : 'approved';
            case 'Deferred':
                return 'deferred';
            case 'Denied':
                return 'denied';
        }
    }

    /**
     * Validates a program's full outcome vocabulary list before saving.
     */
    public static ValidateOutcomes(outcomes: readonly OutcomeValidationItem[]): RuleResult {
        if (outcomes.length === 0 || !outcomes.some((o) => o.IsActive)) {
            return { Allowed: false, Reason: 'Keep at least one active outcome for this program.' };
        }
        const seenCodes = new Set<string>();
        for (const item of outcomes) {
            const code = (item.Code ?? '').trim();
            const label = (item.Label ?? '').trim();
            if (code.length === 0) {
                return { Allowed: false, Reason: 'Enter a code for every outcome.' };
            }
            if (code.length > 50) {
                return { Allowed: false, Reason: `Outcome code ${code} must be 50 characters or fewer.` };
            }
            if (label.length === 0) {
                return { Allowed: false, Reason: 'Enter a label for every outcome.' };
            }
            if (label.length > 100) {
                return { Allowed: false, Reason: `Outcome label ${label} must be 100 characters or fewer.` };
            }
            if (!VALID_DISPOSITIONS.has(item.Disposition)) {
                return { Allowed: false, Reason: 'Choose Approved, Deferred or Denied for every outcome.' };
            }
            if (item.Standing != null && !VALID_STANDINGS.has(item.Standing)) {
                return { Allowed: false, Reason: 'Choose Full, Conditional or Probation for standing.' };
            }
            if (item.Standing != null && item.Disposition !== 'Approved') {
                return { Allowed: false, Reason: 'Only an Approved outcome can set a credential standing.' };
            }
            const normalized = code.toLowerCase();
            if (seenCodes.has(normalized)) {
                return { Allowed: false, Reason: `Outcome code ${code} is already used in this program.` };
            }
            seenCodes.add(normalized);
        }
        return { Allowed: true };
    }
}
