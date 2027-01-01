import { RequiredTextRule } from './RuleResult.js';

/** Deterministic comparison outcome between a confirmed answer and live instance data. */
export type VerificationComparison =
    | 'Equal'
    | 'Different'
    | 'NeedsJudgement'
    | 'NothingToCompare';

const NUMERIC_PATTERN = /^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pure domain rules for deterministic verification of confirmed answers against host instance values.
 */
export class VerificationRules {
    /**
     * Compares a confirmed applicant answer against an instance-data value.
     */
    public static Compare(
        confirmed: string | null,
        instance: string | null
    ): VerificationComparison {
        if (RequiredTextRule.IsBlank(confirmed) || RequiredTextRule.IsBlank(instance)) {
            return 'NothingToCompare';
        }
        const a = VerificationRules.normalize(confirmed!);
        const b = VerificationRules.normalize(instance!);
        if (a.toLowerCase() === b.toLowerCase()) {
            return 'Equal';
        }

        const numA = VerificationRules.parseNumber(a);
        const numB = VerificationRules.parseNumber(b);
        if (numA != null && numB != null) {
            return numA === numB ? 'Equal' : 'Different';
        }

        if (ISO_DATE_PATTERN.test(a) && ISO_DATE_PATTERN.test(b)) {
            return a === b ? 'Equal' : 'Different';
        }

        const boolA = VerificationRules.parseBoolean(a);
        const boolB = VerificationRules.parseBoolean(b);
        if (boolA != null && boolB != null) {
            return boolA === boolB ? 'Equal' : 'Different';
        }

        return 'NeedsJudgement';
    }

    private static normalize(value: string): string {
        return value.trim().replace(/\s+/g, ' ');
    }

    private static parseNumber(value: string): number | null {
        if (!NUMERIC_PATTERN.test(value)) {
            return null;
        }
        const parsed = Number(value.replace(/,/g, ''));
        return Number.isFinite(parsed) ? parsed : null;
    }

    private static parseBoolean(value: string): boolean | null {
        const lower = value.toLowerCase();
        if (lower === 'yes' || lower === 'true') {
            return true;
        }
        if (lower === 'no' || lower === 'false') {
            return false;
        }
        return null;
    }
}
