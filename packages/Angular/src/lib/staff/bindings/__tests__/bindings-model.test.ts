import { describe, expect, it } from 'vitest';
import type { BindableQueryView, BindingView } from '@mj-biz-apps/credentialing-core';
import {
    AvailableStatusTransitions,
    BuildEditorSentencePreview,
    CanMoveBinding,
    FieldOptionsForQuery,
    OutcomeBadgeTone,
    ParameterOptionsForQuery,
    StatusBadgeTone,
    SwapBindingOrder,
} from '../bindings-model';

function makeBinding(overrides: Partial<BindingView> = {}): BindingView {
    return {
        ResponseSourceID: 'B-1',
        Sentence: "1. Reads FirstName from People for the applicant's record and drafts an answer.",
        SourceType: 'Host Query',
        Mode: 'Prefill Only',
        Status: 'Proposed',
        Rank: 1,
        QueryID: 'Q-1',
        QueryName: 'People',
        ResultField: 'FirstName',
        PartyParameter: 'PartyID',
        DocumentRequirementID: null,
        DocumentRequirementName: null,
        LastDryRun: null,
        CanActivate: true,
        CannotActivateReason: null,
        ...overrides,
    };
}

describe('bindings-model', () => {
    it('maps status and dry-run outcomes to visual tones', () => {
        expect(StatusBadgeTone('Active')).toBe('success');
        expect(StatusBadgeTone('Retired')).toBe('muted');
        expect(StatusBadgeTone('Proposed')).toBe('neutral');

        expect(OutcomeBadgeTone('Value Found')).toBe('success');
        expect(OutcomeBadgeTone('Nothing Found')).toBe('neutral');
        expect(OutcomeBadgeTone('Failed')).toBe('error');
    });

    it('reorders bindings deterministically within bounds', () => {
        const list = [
            makeBinding({ ResponseSourceID: 'B-1', Rank: 1 }),
            makeBinding({ ResponseSourceID: 'B-2', Rank: 2 }),
            makeBinding({ ResponseSourceID: 'B-3', Rank: 3 }),
        ];
        expect(CanMoveBinding(list, 0, 'up')).toBe(false);
        expect(CanMoveBinding(list, 2, 'down')).toBe(false);
        expect(CanMoveBinding(list, 1, 'up')).toBe(true);
        expect(SwapBindingOrder(list, 1, 'up')).toEqual(['B-2', 'B-1', 'B-3']);
        expect(SwapBindingOrder(list, 0, 'down')).toEqual(['B-2', 'B-1', 'B-3']);
    });

    it('includes renamed or missing current field/parameter so broken bindings remain inspectable', () => {
        const query: BindableQueryView = {
            QueryID: 'Q-1',
            Name: 'People',
            Description: null,
            Fields: ['GivenName', 'Email'],
            Parameters: ['PersonID'],
        };
        const fields = FieldOptionsForQuery(query, 'FirstName');
        expect(fields[0]).toEqual({ Value: 'FirstName', Label: 'FirstName (missing from query)', Missing: true });
        expect(fields.slice(1).map((f) => f.Value)).toEqual(['GivenName', 'Email']);

        const params = ParameterOptionsForQuery(query, 'PersonID');
        expect(params).toEqual([{ Value: 'PersonID', Label: 'PersonID', Missing: false }]);
    });

    it('enforces valid human status transitions and blocks activation when unrunnable or version is Retired', () => {
        const unrunnable = makeBinding({
            Status: 'Proposed',
            CanActivate: false,
            CannotActivateReason: 'This binding names a field the query does not return.',
        });
        const actions = AvailableStatusTransitions(unrunnable, 'Active');
        expect(actions.map((a) => a.To)).toEqual(['Active', 'Retired']);
        expect(actions[0].Disabled).toBe(true);
        expect(actions[0].DisabledReason).toContain('does not return');

        const retired = makeBinding({ Status: 'Retired' });
        expect(AvailableStatusTransitions(retired, 'Draft').map((a) => a.To)).toEqual(['Proposed']);
        expect(AvailableStatusTransitions(retired, 'Retired')).toEqual([]);
    });

    it('renders live preview sentences matching BindingRules.FormatSentence', () => {
        expect(
            BuildEditorSentencePreview({
                Rank: 2,
                SourceType: 'Prior Response',
                Mode: 'Verify Only',
                ResultField: null,
                QueryName: null,
            }),
        ).toBe("2. Carries forward the applicant's last confirmed answer.");
    });
});
