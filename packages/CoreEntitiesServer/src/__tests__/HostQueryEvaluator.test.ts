import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { SystemUser } from '../guards/SystemUser.js';
import type { ResponseSourceRow } from '../prefill/SourceEvaluators.js';
import {
    HostQueryEvaluator,
    RequireQueryProvider,
    type BindableQueryMeta,
    type HostQueryData,
} from '../bindings/HostQueryEvaluator.js';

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
const PARTY_UUID = 'B0000000-0000-4000-8000-000000000001';
const QUERY_ID = 'C0000000-0000-4000-8000-000000000001';
const STD_ID = 'D0000000-0000-4000-8000-000000000001';

function makeSource(overrides: Partial<ResponseSourceRow> = {}): ResponseSourceRow {
    return {
        ID: 'SRC-1',
        StandardID: STD_ID,
        ProgramVersionID: 'V0000000-0000-4000-8000-000000000001',
        SourceType: 'Host Query',
        DocumentRequirementID: null,
        QueryID: QUERY_ID,
        ResultField: 'LegalName',
        PartyParameter: 'PartyID',
        Status: 'Active',
        Mode: 'Prefill Only',
        Rank: 1,
        Sequence: 0,
        ...overrides,
    };
}

function makeQueryMeta(overrides: Partial<BindableQueryMeta> = {}): BindableQueryMeta {
    return {
        QueryID: QUERY_ID,
        Name: 'Sample Organization Record',
        Fields: ['ID', 'LegalName', 'Email'],
        Parameters: ['PartyID'],
        InBindableCategory: true,
        ...overrides,
    };
}

function makeContext() {
    const user = new UserInfo();
    user.ID = 'U0000000-0000-4000-8000-000000000001';
    return {
        SubjectID: SUBJECT_ID,
        Provider: PROVIDER,
        User: user,
    };
}

describe('HostQueryEvaluator', () => {
    it('refuses a party value containing a quote before ExecuteQuery runs', async () => {
        const executeSpy = vi.fn();
        const data: HostQueryData = {
            LoadSubjectParty: async () => `${PARTY_UUID}' OR '1'='1`,
            LoadBindableQueries: async () => new Map([[QUERY_ID.toLowerCase(), makeQueryMeta()]]),
            ExecuteQuery: executeSpy,
        };
        const evaluator = new HostQueryEvaluator(data);

        const outcome = await evaluator.EvaluateOne(makeSource(), SUBJECT_ID, PROVIDER);
        expect(outcome.Outcome).toBe('Failed');
        expect(outcome.Value).toBeNull();
        expect(outcome.Note).toBe('The subject party identifier must be a valid UUID.');
        expect(executeSpy).not.toHaveBeenCalled();

        const candidates = await evaluator.Evaluate([makeSource()], makeContext());
        expect(candidates.size).toBe(0);
        expect(executeSpy).not.toHaveBeenCalled();
    });

    it('fails before running the query when ResultField is missing from the query fields', async () => {
        const executeSpy = vi.fn();
        const data: HostQueryData = {
            LoadSubjectParty: async () => PARTY_UUID,
            LoadBindableQueries: async () =>
                new Map([[QUERY_ID.toLowerCase(), makeQueryMeta({ Fields: ['ID', 'RenamedField'] })]]),
            ExecuteQuery: executeSpy,
        };
        const evaluator = new HostQueryEvaluator(data);

        const outcome = await evaluator.EvaluateOne(makeSource(), SUBJECT_ID, PROVIDER);
        expect(outcome).toEqual({
            Outcome: 'Failed',
            Value: null,
            Note: 'This binding names a field the query does not return.',
            QueryName: 'Sample Organization Record',
        });
        expect(executeSpy).not.toHaveBeenCalled();
    });

    it('fails when the query is not in the Credentialing Bindings category', async () => {
        const executeSpy = vi.fn();
        const data: HostQueryData = {
            LoadSubjectParty: async () => PARTY_UUID,
            LoadBindableQueries: async () =>
                new Map([[QUERY_ID.toLowerCase(), makeQueryMeta({ InBindableCategory: false })]]),
            ExecuteQuery: executeSpy,
        };
        const evaluator = new HostQueryEvaluator(data);

        const outcome = await evaluator.EvaluateOne(makeSource(), SUBJECT_ID, PROVIDER);
        expect(outcome.Outcome).toBe('Failed');
        expect(executeSpy).not.toHaveBeenCalled();
    });

    it('returns Value Found and emits a Host Query candidate when the query returns a value', async () => {
        const executeSpy = vi.fn(async () => ({
            Success: true,
            Results: [{ ID: PARTY_UUID, LegalName: 'Acme Risk Authority', Email: 'info@acme.test' }],
        }));
        const data: HostQueryData = {
            LoadSubjectParty: async () => PARTY_UUID,
            LoadBindableQueries: async () => new Map([[QUERY_ID.toLowerCase(), makeQueryMeta()]]),
            ExecuteQuery: executeSpy,
        };
        const evaluator = new HostQueryEvaluator(data);

        const outcome = await evaluator.EvaluateOne(makeSource(), SUBJECT_ID, PROVIDER);
        expect(outcome.Outcome).toBe('Value Found');
        expect(outcome.Value).toBe('Acme Risk Authority');
        expect(executeSpy).toHaveBeenCalledWith(QUERY_ID, { PartyID: PARTY_UUID }, expect.anything(), expect.anything());

        const map = await evaluator.Evaluate([makeSource()], makeContext());
        const list = map.get(STD_ID.toLowerCase()) ?? [];
        expect(list).toHaveLength(1);
        expect(list[0]).toMatchObject({
            SourceID: 'SRC-1',
            SourceType: 'Host Query',
            Value: 'Acme Risk Authority',
            Label: 'Sample Organization Record',
            Reference: QUERY_ID,
            Citation: null,
        });
    });

    it('returns Nothing Found and no candidate when the query returns zero rows or null field value', async () => {
        const dataEmpty: HostQueryData = {
            LoadSubjectParty: async () => PARTY_UUID,
            LoadBindableQueries: async () => new Map([[QUERY_ID.toLowerCase(), makeQueryMeta()]]),
            ExecuteQuery: async () => ({ Success: true, Results: [] }),
        };
        const evalEmpty = new HostQueryEvaluator(dataEmpty);
        expect((await evalEmpty.EvaluateOne(makeSource(), SUBJECT_ID, PROVIDER)).Outcome).toBe('Nothing Found');
        expect((await evalEmpty.Evaluate([makeSource()], makeContext())).size).toBe(0);

        const dataNull: HostQueryData = {
            LoadSubjectParty: async () => PARTY_UUID,
            LoadBindableQueries: async () => new Map([[QUERY_ID.toLowerCase(), makeQueryMeta()]]),
            ExecuteQuery: async () => ({ Success: true, Results: [{ ID: PARTY_UUID, LegalName: '   ' }] }),
        };
        const evalNull = new HostQueryEvaluator(dataNull);
        expect((await evalNull.EvaluateOne(makeSource(), SUBJECT_ID, PROVIDER)).Outcome).toBe('Nothing Found');
    });

    it('narrows ProviderBase cleanly and throws a clear error when provider is not a ProviderBase', () => {
        // A provider built by a second copy of @memberjunction/core: a full provider, but not this copy's ProviderBase.
        const foreign = new EntitiesOnlyProvider([]);
        Object.setPrototypeOf(foreign, Object.prototype);
        expect(() => RequireQueryProvider(foreign)).toThrow(
            'Evaluating a host-query data binding requires a ProviderBase that implements IRunQueryProvider.',
        );
    });
});
