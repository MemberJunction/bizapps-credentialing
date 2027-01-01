import { describe, expect, it } from 'vitest';
import type { PanelVoteThreshold } from '@mj-biz-apps/credentialing-core';
import type { ContestResultSummary } from '@mj-biz-apps/voting-core-entities-server';
import type { VotingThresholdKind } from '@mj-biz-apps/voting-entities';
import {
    MapContestOutcome,
    MapPanelThreshold,
    PanelElectionName,
    ReadIdempotencyKey,
    RosterFilter,
} from '../PanelVoteMapping.js';

describe('MapPanelThreshold', () => {
    const cases: Array<[PanelVoteThreshold, VotingThresholdKind]> = [
        ['Majority', 'Majority'],
        ['Two Thirds', 'TwoThirds'],
        ['Unanimous', 'Unanimous'],
    ];
    it.each(cases)('maps the panel threshold %s to the Voting threshold %s', (panel, voting) => {
        expect(MapPanelThreshold(panel)).toBe(voting);
    });
});

describe('MapContestOutcome', () => {
    it.each([
        ['Passed', 'Passed'],
        ['Failed', 'Failed'],
        ['Tied', 'Tied'],
        ['Void', 'Void'],
    ] as const)('records a certified %s motion as %s', (outcome, result) => {
        expect(MapContestOutcome(outcome)).toBe(result);
    });

    it('has no panel result for an office contest decision', () => {
        const decided: ContestResultSummary['Outcome'] = 'Decided';
        expect(MapContestOutcome(decided)).toBeNull();
    });
});

describe('RosterFilter', () => {
    const a = '2f1b8c3e-1111-4a5b-9c7d-000000000001';
    const b = '2F1B8C3E-2222-4A5B-9C7D-000000000002';

    it('admits exactly the roster, de-duplicated case-insensitively', () => {
        expect(RosterFilter([a, b, a.toUpperCase()])).toBe(`ID IN ('${a.toUpperCase()}', '${b}')`);
    });

    it('refuses anything that is not a Person ID', () => {
        expect(() => RosterFilter([a, "x') OR 1=1 --"])).toThrow('not one');
    });
});

describe('PanelElectionName', () => {
    it('names the election by a short application reference and never by the subject', () => {
        expect(PanelElectionName('abcdef12-0000-4000-8000-000000000000')).toBe('Credentialing panel vote ABCDEF12');
    });
});

describe('ReadIdempotencyKey', () => {
    it('reads the key from stored configuration', () => {
        expect(ReadIdempotencyKey('{"IdempotencyKey":"sc-1","Other":2}')).toBe('sc-1');
    });
    it.each([null, '', 'not json', 'null', '{"IdempotencyKey":""}', '{"IdempotencyKey":5}'])('returns null for %s', (raw) => {
        expect(ReadIdempotencyKey(raw)).toBeNull();
    });
});
