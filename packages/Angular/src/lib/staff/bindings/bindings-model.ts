import {
    BindingRules,
    type BindableQueryView,
    type BindingSourceMode,
    type BindingView,
    type DryRunOutcome,
    type SourceStatus,
    type VersionStatus,
} from '@mj-biz-apps/credentialing-core';

export interface BindingSelectOption {
    Value: string;
    Label: string;
    Missing: boolean;
}

export interface StatusActionSpec {
    To: SourceStatus;
    Label: string;
    Disabled: boolean;
    DisabledReason: string | null;
    Tone: 'primary' | 'secondary' | 'danger';
}

export type StatusTone = 'neutral' | 'success' | 'warning' | 'muted';
export type OutcomeTone = 'success' | 'neutral' | 'error';

export const RETIRED_VERSION_BINDINGS_NOTE =
    'This version is retired and read-only. Create or open a Draft or Active version to change data bindings.';

export const PRIOR_RESPONSE_MODE_NOTE =
    'Prior responses can be used only to draft an answer, never to verify a confirmed answer.';

export function StatusBadgeTone(status: SourceStatus): StatusTone {
    switch (status) {
        case 'Active':
            return 'success';
        case 'Retired':
            return 'muted';
        default:
            return 'neutral';
    }
}

export function OutcomeBadgeTone(outcome: DryRunOutcome): OutcomeTone {
    switch (outcome) {
        case 'Value Found':
            return 'success';
        case 'Failed':
            return 'error';
        default:
            return 'neutral';
    }
}

export function FormatDryRunTimestamp(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) {
        return iso;
    }
    return d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

export function CanMoveBinding(bindings: readonly BindingView[], index: number, direction: 'up' | 'down'): boolean {
    if (index < 0 || index >= bindings.length) {
        return false;
    }
    return direction === 'up' ? index > 0 : index < bindings.length - 1;
}

export function SwapBindingOrder(
    bindings: readonly BindingView[],
    index: number,
    direction: 'up' | 'down',
): string[] {
    if (!CanMoveBinding(bindings, index, direction)) {
        return bindings.map((b) => b.ResponseSourceID);
    }
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const ids = bindings.map((b) => b.ResponseSourceID);
    const swap = ids[index];
    ids[index] = ids[targetIndex];
    ids[targetIndex] = swap;
    return ids;
}

export function FieldOptionsForQuery(
    query: BindableQueryView | null,
    currentField: string | null,
): BindingSelectOption[] {
    const fields = query?.Fields ?? [];
    const out: BindingSelectOption[] = fields.map((f) => ({ Value: f, Label: f, Missing: false }));
    const trimmed = currentField?.trim() ?? '';
    if (trimmed.length > 0 && !fields.includes(trimmed)) {
        out.unshift({ Value: trimmed, Label: `${trimmed} (missing from query)`, Missing: true });
    }
    return out;
}

export function ParameterOptionsForQuery(
    query: BindableQueryView | null,
    currentParam: string | null,
): BindingSelectOption[] {
    const params = query?.Parameters ?? [];
    const out: BindingSelectOption[] = params.map((p) => ({ Value: p, Label: p, Missing: false }));
    const trimmed = currentParam?.trim() ?? '';
    if (trimmed.length > 0 && !params.includes(trimmed)) {
        out.unshift({ Value: trimmed, Label: `${trimmed} (missing from query)`, Missing: true });
    }
    return out;
}

export function AvailableStatusTransitions(
    binding: BindingView,
    versionStatus: VersionStatus | null,
): StatusActionSpec[] {
    if (versionStatus === 'Retired') {
        return [];
    }
    switch (binding.Status) {
        case 'Proposed':
            return [
                {
                    To: 'Active',
                    Label: 'Activate',
                    Disabled: !binding.CanActivate,
                    DisabledReason: binding.CannotActivateReason,
                    Tone: 'primary',
                },
                {
                    To: 'Retired',
                    Label: 'Retire',
                    Disabled: false,
                    DisabledReason: null,
                    Tone: 'danger',
                },
            ];
        case 'Active':
            return [
                {
                    To: 'Retired',
                    Label: 'Retire',
                    Disabled: false,
                    DisabledReason: null,
                    Tone: 'danger',
                },
            ];
        case 'Retired':
            return [
                {
                    To: 'Proposed',
                    Label: 'Reactivate to Proposed',
                    Disabled: false,
                    DisabledReason: null,
                    Tone: 'secondary',
                },
            ];
    }
}

export function BuildEditorSentencePreview(input: {
    Rank: number;
    SourceType: 'Host Query' | 'Prior Response';
    Mode: BindingSourceMode;
    ResultField: string | null;
    QueryName: string | null;
}): string {
    return BindingRules.FormatSentence({
        Rank: input.Rank,
        SourceType: input.SourceType,
        Mode: input.SourceType === 'Prior Response' ? 'Prefill Only' : input.Mode,
        ResultField: input.ResultField,
        QueryName: input.QueryName,
    });
}
