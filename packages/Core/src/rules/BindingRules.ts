import type { mjBizAppsCredentialingResponseSourceEntity } from '@mj-biz-apps/credentialing-entities';
import { RequiredTextRule, type RuleResult } from './RuleResult.js';

/** Response source status values derived from the generated ResponseSource entity. */
export type SourceStatus = mjBizAppsCredentialingResponseSourceEntity['Status'];

/** Response source type values derived from the generated ResponseSource entity. */
export type BindingSourceType = mjBizAppsCredentialingResponseSourceEntity['SourceType'];

/** Response source mode values derived from the generated ResponseSource entity. */
export type BindingSourceMode = mjBizAppsCredentialingResponseSourceEntity['Mode'];

/** Binding configuration evaluated for runnability before activation. */
export interface BindingDraft {
    SourceType: BindingSourceType;
    Mode: BindingSourceMode;
    QueryID?: string | null;
    ResultField?: string | null;
    PartyParameter?: string | null;
    DocumentRequirementID?: string | null;
}

/** Dry-run outcome values derived from the generated ResponseSource entity. */
export type DryRunOutcome = NonNullable<mjBizAppsCredentialingResponseSourceEntity['LastDryRunOutcome']>;

/** Name of the saved-query category exposing host queries for Credentialing bindings. */
export const BINDABLE_QUERY_CATEGORY = 'Credentialing Bindings';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Pure domain rules governing data binding status transitions, runnability checks, and party value validation.
 */
export class BindingRules {
    /**
     * Formats the plain-language sentence shown on the Data Bindings screen for one ranked binding (FR-7.5).
     */
    public static FormatSentence(i: {
        Rank: number;
        SourceType: BindingSourceType;
        Mode: BindingSourceMode;
        ResultField?: string | null;
        QueryName?: string | null;
        DocumentRequirementName?: string | null;
    }): string {
        const prefix = `${i.Rank}. `;
        if (i.SourceType === 'Prior Response') {
            return `${prefix}Carries forward the applicant's last confirmed answer.`;
        }
        const origin =
            i.SourceType === 'Host Query'
                ? `Reads ${i.ResultField?.trim() || 'field'} from ${i.QueryName?.trim() || 'query'} for the applicant's record`
                : `Reads the applicant's ${i.DocumentRequirementName?.trim() || 'required document'}`;
        switch (i.Mode) {
            case 'Prefill Only':
                return `${prefix}${origin} and drafts an answer.`;
            case 'Verify Only':
                return `${prefix}${origin} and checks the confirmed answer against it.`;
            case 'Both':
                return `${prefix}${origin}, drafts an answer, and checks the confirmed answer against it.`;
        }
    }
    /**
     * Validates a human-initiated status change on a data binding (`Proposed -> Active`, `Proposed/Active -> Retired`, `Retired -> Proposed`).
     */
    public static CanChangeStatus(
        from: SourceStatus,
        to: SourceStatus,
        by: 'Human'
    ): RuleResult {
        if (by !== 'Human') {
            return { Allowed: false, Reason: 'Only a person can change a binding status.' };
        }
        if (from === to) {
            return { Allowed: false, Reason: `This binding is already ${from}.` };
        }
        if (from === 'Retired' && to === 'Active') {
            return {
                Allowed: false,
                Reason: 'A retired binding must be reactivated to Proposed before it can be activated.',
            };
        }
        if (from === 'Active' && to === 'Proposed') {
            return {
                Allowed: false,
                Reason: 'An active binding cannot move back to Proposed; retire it instead.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates whether a binding definition is runnable before it can be activated.
     */
    public static IsRunnable(
        binding: BindingDraft,
        query: { Fields: readonly string[]; Parameters: readonly string[] } | null
    ): RuleResult {
        switch (binding.SourceType) {
            case 'Host Query':
                return BindingRules.isHostQueryRunnable(binding, query);
            case 'Prior Response':
                if (binding.Mode !== 'Prefill Only') {
                    return {
                        Allowed: false,
                        Reason: 'Prior responses can be used only for prefill, never for verification.',
                    };
                }
                return { Allowed: true };
            case 'Document Extraction':
                if (RequiredTextRule.IsBlank(binding.DocumentRequirementID)) {
                    return {
                        Allowed: false,
                        Reason: 'Choose a document requirement for this binding.',
                    };
                }
                return { Allowed: true };
        }
    }

    /**
     * Validates that a party identifier passed to a host query is a strict UUID.
     */
    public static ValidatePartyValue(value: string): RuleResult {
        if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
            return {
                Allowed: false,
                Reason: 'The subject party identifier must be a valid UUID.',
            };
        }
        return { Allowed: true };
    }

    private static isHostQueryRunnable(
        binding: BindingDraft,
        query: { Fields: readonly string[]; Parameters: readonly string[] } | null
    ): RuleResult {
        if (RequiredTextRule.IsBlank(binding.QueryID) || query == null) {
            return { Allowed: false, Reason: 'Choose a bindable query for this binding.' };
        }
        if (RequiredTextRule.IsBlank(binding.ResultField)) {
            return {
                Allowed: false,
                Reason: 'Choose the field this binding reads from the query.',
            };
        }
        if (!query.Fields.includes(binding.ResultField!)) {
            return {
                Allowed: false,
                Reason: 'This binding names a field the query does not return.',
            };
        }
        if (RequiredTextRule.IsBlank(binding.PartyParameter)) {
            return { Allowed: false, Reason: 'Choose the party parameter for the query.' };
        }
        if (!query.Parameters.includes(binding.PartyParameter!)) {
            return {
                Allowed: false,
                Reason: 'This binding names a parameter the query does not declare.',
            };
        }
        return { Allowed: true };
    }
}
