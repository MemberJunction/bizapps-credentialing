import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { SystemUser } from '../guards/SystemUser.js';
import type { ResponseSourceRow } from '../prefill/SourceEvaluators.js';
import {
    PriorResponseEvaluator,
    type PriorConfirmedRow,
    type PriorResponseData,
} from '../bindings/PriorResponseEvaluator.js';

/** The evaluator hands the provider only to its injected data seams, so a provider with no entities serves. */
const PROVIDER = new EntitiesOnlyProvider([]);

const SYSTEM_USER = new UserInfo();
SYSTEM_USER.ID = '00000000-0000-0000-0000-000000000099';

beforeEach(() => {
    vi.spyOn(SystemUser, 'Get').mockReturnValue(SYSTEM_USER);
});

afterEach(() => {
    vi.restoreAllMocks();
});

const SUBJECT_ID = 'A0000000-0000-4000-8000-000000000001';
const PROGRAM_ID = 'P0000000-0000-4000-8000-000000000001';
const VERSION_ID = 'V0000000-0000-4000-8000-000000000002';
const CURRENT_APP_ID = 'APP00000-0000-4000-8000-000000000002';
const STD_ID = 'S0000000-0000-4000-8000-000000000001';
const LINEAGE_KEY = 'L0000000-0000-4000-8000-000000000001';

function makeSource(overrides: Partial<ResponseSourceRow> = {}): ResponseSourceRow {
    return {
        ID: 'SRC-PRIOR',
        StandardID: STD_ID,
        ProgramVersionID: VERSION_ID,
        SourceType: 'Prior Response',
        DocumentRequirementID: null,
        QueryID: null,
        ResultField: null,
        PartyParameter: null,
        Status: 'Active',
        Mode: 'Prefill Only',
        Rank: 1,
        Sequence: 0,
        ...overrides,
    };
}

function makeContext() {
    const user = new UserInfo();
    user.ID = 'U0000000-0000-4000-8000-000000000001';
    return {
        SubjectID: SUBJECT_ID,
        ApplicationID: CURRENT_APP_ID,
        Provider: PROVIDER,
        User: user,
    };
}

describe('PriorResponseEvaluator', () => {
    it('picks the most recent confirmed answer on the same lineage in another application, historical included', async () => {
        const rows: PriorConfirmedRow[] = [
            {
                ResponseID: 'RESP-OLD',
                ApplicationID: 'APP-OLD',
                StandardID: 'S-OLD',
                LineageKey: LINEAGE_KEY,
                ResponseText: '2023 confirmed answer.',
                IsHistorical: true,
                ConfirmedAt: new Date('2023-05-01T00:00:00Z'),
            },
            {
                ResponseID: 'RESP-NEWER-HIST',
                ApplicationID: 'APP-HIST',
                StandardID: 'S-HIST',
                LineageKey: LINEAGE_KEY,
                ResponseText: '2025 historical confirmed answer.',
                IsHistorical: true,
                ConfirmedAt: new Date('2025-06-01T00:00:00Z'),
            },
        ];
        const data: PriorResponseData = {
            LoadVersionProgram: async () => PROGRAM_ID,
            LoadStandardLineages: async () => new Map([[STD_ID.toLowerCase(), LINEAGE_KEY]]),
            LoadPriorConfirmedAnswers: async () => rows,
            LoadStatements: async () => new Map(),
            LoadSupersededCitedResponses: async () => new Set(),
        };
        const evaluator = new PriorResponseEvaluator(data);

        const map = await evaluator.Evaluate([makeSource()], makeContext());
        const list = map.get(STD_ID.toLowerCase()) ?? [];
        expect(list).toHaveLength(1);
        expect(list[0]).toMatchObject({
            SourceID: 'SRC-PRIOR',
            SourceType: 'Prior Response',
            Value: '2025 historical confirmed answer.',
            Label: 'Prior application',
            Reference: 'RESP-NEWER-HIST',
            Citation: null,
        });
    });

    it('never evaluates Verify Only Prior Response sources and returns Nothing Found when none exist', async () => {
        const data: PriorResponseData = {
            LoadVersionProgram: async () => PROGRAM_ID,
            LoadStandardLineages: async () => new Map([[STD_ID.toLowerCase(), LINEAGE_KEY]]),
            LoadPriorConfirmedAnswers: async () => [],
            LoadStatements: async () => new Map(),
            LoadSupersededCitedResponses: async () => new Set(),
        };
        const evaluator = new PriorResponseEvaluator(data);

        const outcome = await evaluator.EvaluateOne(makeSource(), SUBJECT_ID, CURRENT_APP_ID, PROVIDER);
        expect(outcome.Outcome).toBe('Nothing Found');
        expect(outcome.Value).toBeNull();

        const verifyOnly = await evaluator.Evaluate([makeSource({ Mode: 'Verify Only' })], makeContext());
        expect(verifyOnly.size).toBe(0);
    });

    describe('on a renewal (carried answers, review plan Task 15)', () => {
        const PRIOR_STD = 'S0000000-0000-4000-8000-0000000000AA';
        const prior: PriorConfirmedRow = {
            ResponseID: 'RESP-PRIOR',
            ApplicationID: 'APP-PRIOR',
            StandardID: PRIOR_STD,
            LineageKey: LINEAGE_KEY,
            ResponseText: 'Prior confirmed answer.',
            IsHistorical: false,
            ConfirmedAt: new Date('2026-01-01T00:00:00Z'),
        };
        function dataWith(statements: Map<string, string>, superseded: Set<string>, calls: string[] = []): PriorResponseData {
            return {
                LoadVersionProgram: async () => PROGRAM_ID,
                LoadStandardLineages: async () => new Map([[STD_ID.toLowerCase(), LINEAGE_KEY]]),
                LoadPriorConfirmedAnswers: async () => [prior],
                LoadStatements: async (ids) => {
                    calls.push(`statements:${[...ids].sort().join(',')}`);
                    return statements;
                },
                LoadSupersededCitedResponses: async (ids) => {
                    calls.push(`superseded:${[...ids].join(',')}`);
                    return superseded;
                },
            };
        }
        const renewalContext = () => ({ ...makeContext(), IsRenewal: true });

        it('marks the carried answer stale when its standard statement changed since the prior version', async () => {
            const statements = new Map([
                [STD_ID.toLowerCase(), 'The practice keeps a written safety policy reviewed each year.'],
                [PRIOR_STD.toLowerCase(), 'The practice keeps a written safety policy.'],
            ]);
            const map = await new PriorResponseEvaluator(dataWith(statements, new Set())).Evaluate([makeSource()], renewalContext());
            expect(map.get(STD_ID.toLowerCase())?.[0]).toMatchObject({ Reference: 'RESP-PRIOR', MarkStale: true });
        });

        it('does not mark it when the statement is the same apart from spacing', async () => {
            const statements = new Map([
                [STD_ID.toLowerCase(), 'The practice keeps  a written safety policy. '],
                [PRIOR_STD.toLowerCase(), 'The practice keeps a written safety policy.'],
            ]);
            const map = await new PriorResponseEvaluator(dataWith(statements, new Set())).Evaluate([makeSource()], renewalContext());
            expect(map.get(STD_ID.toLowerCase())?.[0].MarkStale).toBe(false);
        });

        it('marks it when a document the prior answer cited has since been superseded', async () => {
            const statements = new Map([
                [STD_ID.toLowerCase(), 'Same.'],
                [PRIOR_STD.toLowerCase(), 'Same.'],
            ]);
            const map = await new PriorResponseEvaluator(dataWith(statements, new Set(['resp-prior']))).Evaluate([makeSource()], renewalContext());
            expect(map.get(STD_ID.toLowerCase())?.[0].MarkStale).toBe(true);
        });

        it('reads no staleness facts for a first application, and leaves MarkStale unset', async () => {
            const calls: string[] = [];
            const map = await new PriorResponseEvaluator(dataWith(new Map(), new Set(), calls)).Evaluate([makeSource()], makeContext());
            expect(calls).toEqual([]);
            expect(map.get(STD_ID.toLowerCase())?.[0].MarkStale).toBeUndefined();
        });
    });
});
