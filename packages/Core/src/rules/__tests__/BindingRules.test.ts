import { describe, it, expect } from 'vitest';
import { BindingRules, type SourceStatus } from '../BindingRules.js';

const sampleQuery = {
    Fields: ['MemberCount', 'LegalName'],
    Parameters: ['PartyID'],
};

describe('BindingRules', () => {
    describe('CanChangeStatus', () => {
        it.each<[SourceStatus, SourceStatus, boolean]>([
            ['Proposed', 'Active', true],
            ['Proposed', 'Retired', true],
            ['Active', 'Retired', true],
            ['Retired', 'Proposed', true],
            ['Retired', 'Active', false],
            ['Active', 'Proposed', false],
            ['Active', 'Active', false],
            ['Proposed', 'Proposed', false],
            ['Retired', 'Retired', false],
        ])('%s -> %s -> %s', (from, to, expected) => {
            expect(BindingRules.CanChangeStatus(from, to, 'Human').Allowed).toBe(expected);
        });
    });

    describe('IsRunnable', () => {
        it('allows a Host Query binding whose query, field, and parameter exist', () => {
            expect(
                BindingRules.IsRunnable(
                    {
                        SourceType: 'Host Query',
                        Mode: 'Both',
                        QueryID: '11111111-1111-4111-8111-111111111111',
                        ResultField: 'MemberCount',
                        PartyParameter: 'PartyID',
                    },
                    sampleQuery
                )
            ).toEqual({ Allowed: true });
        });

        it('refuses a Host Query binding whose field is absent with the exact sentence', () => {
            expect(
                BindingRules.IsRunnable(
                    {
                        SourceType: 'Host Query',
                        Mode: 'Prefill Only',
                        QueryID: '11111111-1111-4111-8111-111111111111',
                        ResultField: 'MissingField',
                        PartyParameter: 'PartyID',
                    },
                    sampleQuery
                )
            ).toEqual({
                Allowed: false,
                Reason: 'This binding names a field the query does not return.',
            });
        });

        it('refuses missing query or missing parameter on Host Query binding', () => {
            expect(
                BindingRules.IsRunnable(
                    {
                        SourceType: 'Host Query',
                        Mode: 'Prefill Only',
                        QueryID: '11111111-1111-4111-8111-111111111111',
                        ResultField: 'MemberCount',
                        PartyParameter: 'PartyID',
                    },
                    null
                ).Allowed
            ).toBe(false);

            expect(
                BindingRules.IsRunnable(
                    {
                        SourceType: 'Host Query',
                        Mode: 'Prefill Only',
                        QueryID: '11111111-1111-4111-8111-111111111111',
                        ResultField: 'MemberCount',
                        PartyParameter: 'WrongParam',
                    },
                    sampleQuery
                ).Allowed
            ).toBe(false);
        });

        it('refuses Prior Response used for verification and allows Prefill Only', () => {
            expect(
                BindingRules.IsRunnable(
                    { SourceType: 'Prior Response', Mode: 'Prefill Only' },
                    null
                )
            ).toEqual({ Allowed: true });

            expect(
                BindingRules.IsRunnable(
                    { SourceType: 'Prior Response', Mode: 'Verify Only' },
                    null
                ).Allowed
            ).toBe(false);

            expect(
                BindingRules.IsRunnable(
                    { SourceType: 'Prior Response', Mode: 'Both' },
                    null
                ).Allowed
            ).toBe(false);
        });
    });

    describe('ValidatePartyValue', () => {
        it.each<[string, boolean]>([
            ['11111111-1111-4111-8111-111111111111', true],
            ['AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE', true],
            ["11111111-1111-4111-8111-111111111111'; DROP TABLE", false],
            ['not-a-uuid', false],
            ['', false],
            [' 11111111-1111-4111-8111-111111111111 ', false],
        ])('%s -> %s', (value, expected) => {
            expect(BindingRules.ValidatePartyValue(value).Allowed).toBe(expected);
        });
    });

    describe('FormatSentence', () => {
        it('formats Host Query prefill, verify, and both sentences', () => {
            expect(
                BindingRules.FormatSentence({
                    Rank: 2,
                    SourceType: 'Host Query',
                    Mode: 'Prefill Only',
                    ResultField: 'Email',
                    QueryName: 'Member Directory',
                })
            ).toBe("2. Reads Email from Member Directory for the applicant's record and drafts an answer.");

            expect(
                BindingRules.FormatSentence({
                    Rank: 1,
                    SourceType: 'Host Query',
                    Mode: 'Verify Only',
                    ResultField: 'MemberCount',
                    QueryName: 'Organization Stats',
                })
            ).toBe("1. Reads MemberCount from Organization Stats for the applicant's record and checks the confirmed answer against it.");

            expect(
                BindingRules.FormatSentence({
                    Rank: 3,
                    SourceType: 'Host Query',
                    Mode: 'Both',
                    ResultField: 'LegalName',
                    QueryName: 'Organization Stats',
                })
            ).toBe("3. Reads LegalName from Organization Stats for the applicant's record, drafts an answer, and checks the confirmed answer against it.");
        });

        it('formats Prior Response and Document Extraction sentences', () => {
            expect(
                BindingRules.FormatSentence({
                    Rank: 1,
                    SourceType: 'Prior Response',
                    Mode: 'Prefill Only',
                })
            ).toBe("1. Carries forward the applicant's last confirmed answer.");

            expect(
                BindingRules.FormatSentence({
                    Rank: 2,
                    SourceType: 'Document Extraction',
                    Mode: 'Prefill Only',
                    DocumentRequirementName: 'Safety Policy',
                })
            ).toBe("2. Reads the applicant's Safety Policy and drafts an answer.");
        });
    });
});
