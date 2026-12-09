import type { mjBizAppsCredentialingStandardResponseEntity } from '@mj-biz-apps/credentialing-entities';
import type { IntakeMode, ResponseAuthorType, ResponseState } from './ResponseRules.js';
import { RequiredTextRule } from './RuleResult.js';

/** Source type values derived from the generated StandardResponse entity. */
type ResponseSourceKind = NonNullable<mjBizAppsCredentialingStandardResponseEntity['SourceType']>;

/** Citation fields produced when prefilling or locating from a document extraction. */
export interface CitationDraft {
    EvidenceDocumentID: string;
    ExtractionID: string | null;
    SourceLabel: string;
    PageReference: string | null;
    Excerpt: string;
    StartOffset: number;
    EndOffset: number;
}

/** Evaluated source candidate competing to populate or locate a standard response. */
export interface SourceCandidate {
    SourceID: string;
    SourceType: ResponseSourceKind;
    Rank: number;
    Sequence: number;
    Value: string | null;
    Label: string;
    Reference: string;
    Citation: CitationDraft | null;
    /**
     * A carried answer of a renewal that must be reviewed afresh: its standard's statement changed since
     * the answer was confirmed, or a document it cited has since been superseded (FR-13.2). A drafted
     * answer is written with `IsStale` set to this; an unchanged one is marked stale when it is set and
     * never unmarked.
     */
    MarkStale?: boolean;
}

/**
 * The `SourceID` of a renewal's implicit carry-forward source: the prior-answer evaluator applied to
 * every standard of a renewal on a version with `AutoCarryForwardOnRenewal`, ranked after every
 * explicit Active source. No binding row exists for it (review plan Task 15).
 */
export const CARRY_FORWARD_SOURCE_ID = 'renewal-carry-forward';

/** Response state fields read by {@link PrefillResolution.Apply}. */
export type PrefillResponseState = ResponseState & {
    SourceType?: ResponseSourceKind | null;
    SourceReference: string | null;
    SourceRawValue?: string | null;
};

/** Outcome of applying a picked source candidate to a standard response. */
export type PrefillOutcome =
    | { Kind: 'Unchanged' }
    | {
          Kind: 'Prefilled';
          Status: 'Prefilled';
          AuthorType: ResponseAuthorType;
          ResponseText: string;
          SourceType: ResponseSourceKind;
          SourceLabel: string;
          SourceReference: string;
          SourceRawValue: string;
          Citation: CitationDraft | null;
      }
    | {
          Kind: 'Located';
          Status: 'Located';
          AuthorType: ResponseAuthorType;
          SourceType: ResponseSourceKind;
          SourceLabel: string;
          SourceReference: string;
          SourceRawValue: string;
          Citation: CitationDraft | null;
      }
    | { Kind: 'MarkedStale' }
    | { Kind: 'Cleared' };

/**
 * Pure domain rules for deterministic source ranking and non-destructive prefill application.
 */
export class PrefillResolution {
    /**
     * Picks the candidate with the lowest Rank that holds a non-empty Value, breaking ties by Sequence.
     */
    public static Pick(candidates: readonly SourceCandidate[]): SourceCandidate | null {
        let best: SourceCandidate | null = null;
        for (const candidate of candidates) {
            if (RequiredTextRule.IsBlank(candidate.Value)) {
                continue;
            }
            if (
                best == null ||
                candidate.Rank < best.Rank ||
                (candidate.Rank === best.Rank && candidate.Sequence < best.Sequence)
            ) {
                best = candidate;
            }
        }
        return best;
    }

    /**
     * Picks the candidate for a standard of `intakeMode` and the intake mode to apply it with. A
     * renewal's carried answer ({@link CARRY_FORWARD_SOURCE_ID}) arrives as a prefill whatever the
     * standard's intake mode, and it is the only source a Manual standard takes; with no carried
     * candidate this is {@link Pick} and the standard's own intake mode.
     */
    public static PickForIntake(
        candidates: readonly SourceCandidate[],
        intakeMode: IntakeMode
    ): { Picked: SourceCandidate | null; IntakeMode: IntakeMode } {
        if (intakeMode === 'Manual') {
            const carried = PrefillResolution.Pick(candidates.filter((c) => PrefillResolution.IsCarried(c)));
            return carried != null ? { Picked: carried, IntakeMode: 'Prefill' } : { Picked: null, IntakeMode: 'Manual' };
        }
        const picked = PrefillResolution.Pick(candidates);
        return { Picked: picked, IntakeMode: picked != null && PrefillResolution.IsCarried(picked) ? 'Prefill' : intakeMode };
    }

    /** Whether `candidate` is a renewal's implicit carry-forward candidate. */
    public static IsCarried(candidate: SourceCandidate): boolean {
        return candidate.SourceID === CARRY_FORWARD_SOURCE_ID;
    }

    /**
     * Applies a picked candidate (or absence of one) to the current response without overwriting human work.
     */
    public static Apply(
        response: PrefillResponseState,
        intakeMode: IntakeMode,
        picked: SourceCandidate | null
    ): PrefillOutcome {
        if (intakeMode === 'Manual') {
            return { Kind: 'Unchanged' };
        }
        if (response.Status === 'Confirmed') {
            return PrefillResolution.applyToConfirmed(response, picked);
        }
        if (response.Status === 'Drafted' && response.AuthorType === 'Human') {
            return { Kind: 'Unchanged' };
        }
        if (picked == null || RequiredTextRule.IsBlank(picked.Value)) {
            return response.Status === 'Prefilled' || response.Status === 'Located'
                ? { Kind: 'Cleared' }
                : { Kind: 'Unchanged' };
        }
        return PrefillResolution.applyCandidate(response, intakeMode, picked);
    }

    private static applyToConfirmed(
        response: PrefillResponseState,
        picked: SourceCandidate | null
    ): PrefillOutcome {
        if (picked == null || RequiredTextRule.IsBlank(picked.Value)) {
            return { Kind: 'Unchanged' };
        }
        const previousRaw = response.SourceRawValue ?? null;
        return picked.Value === previousRaw ? { Kind: 'Unchanged' } : { Kind: 'MarkedStale' };
    }

    private static applyCandidate(
        response: PrefillResponseState,
        intakeMode: 'Locate' | 'Prefill',
        picked: SourceCandidate
    ): PrefillOutcome {
        const value = picked.Value!;
        if (intakeMode === 'Locate') {
            if (
                response.Status === 'Located' &&
                (response.SourceType === undefined || response.SourceType === picked.SourceType) &&
                response.SourceReference === picked.Reference &&
                (response.SourceRawValue ?? null) === value
            ) {
                return { Kind: 'Unchanged' };
            }
            return {
                Kind: 'Located',
                Status: 'Located',
                AuthorType: 'Agent',
                SourceType: picked.SourceType,
                SourceLabel: picked.Label,
                SourceReference: picked.Reference,
                SourceRawValue: value,
                Citation: picked.Citation,
            };
        }

        if (
            response.Status === 'Prefilled' &&
            (response.SourceType === undefined || response.SourceType === picked.SourceType) &&
            response.SourceReference === picked.Reference &&
            (response.SourceRawValue ?? null) === value &&
            response.ResponseText === value
        ) {
            return { Kind: 'Unchanged' };
        }
        return {
            Kind: 'Prefilled',
            Status: 'Prefilled',
            AuthorType: 'Agent',
            ResponseText: value,
            SourceType: picked.SourceType,
            SourceLabel: picked.Label,
            SourceReference: picked.Reference,
            SourceRawValue: value,
            Citation: picked.Citation,
        };
    }
}
