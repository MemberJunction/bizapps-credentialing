const EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const REPLACEMENT = '[applicant]';

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Input identity strings of the source subject whose confirmed answer is being anonymized. */
export interface ComparableRedactionTarget {
    SubjectDisplayName: string;
    PartyNames: readonly (string | null | undefined)[];
    AdditionalEmails?: readonly (string | null | undefined)[];
}

/**
 * Deterministic redaction for comparable answers (FR-9.7, Decision 8): replaces the source
 * subject's display name, its party's names, and every email address with `[applicant]`.
 */
export class ComparableRedaction {
    /**
     * Returns `text` with all email addresses, `SubjectDisplayName`, and `PartyNames` replaced
     * deterministically with `[applicant]`.
     */
    public static Redact(text: string, target: ComparableRedactionTarget): string {
        if (!text) {
            return '';
        }

        let redacted = text.replace(EMAIL_REGEX, REPLACEMENT);

        for (const rawEmail of target.AdditionalEmails ?? []) {
            const email = rawEmail?.trim() ?? '';
            if (email.length > 0) {
                redacted = redacted.replace(new RegExp(escapeRegex(email), 'gi'), REPLACEMENT);
            }
        }

        const candidates = ComparableRedaction.collectCandidates(target);
        for (const candidate of candidates) {
            redacted = redacted.replace(new RegExp(escapeRegex(candidate), 'gi'), REPLACEMENT);
        }

        return redacted;
    }

    private static collectCandidates(target: ComparableRedactionTarget): string[] {
        const seen = new Set<string>();
        const result: string[] = [];

        const pushCandidate = (raw: string | null | undefined, minLength: number): void => {
            const trimmed = raw?.trim() ?? '';
            if (trimmed.length < minLength) return;
            const lower = trimmed.toLowerCase();
            if (seen.has(lower)) return;
            seen.add(lower);
            result.push(trimmed);
        };

        pushCandidate(target.SubjectDisplayName, 1);
        for (const name of target.PartyNames) {
            pushCandidate(name, 3);
        }

        result.sort((a, b) => b.length - a.length);
        return result;
    }
}
