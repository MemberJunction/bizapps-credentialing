import { afterEach, describe, expect, it } from 'vitest';
import type { IEntityDataProvider, IMetadataProvider } from '@memberjunction/core';
import type { ContestResultSummary } from '@mj-biz-apps/voting-core-entities-server';

import { CredentialingPanelServerDriver, type PanelResultRecord } from '../CredentialingPanelServerDriver.js';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';

const APPLICATION_ID = '11111111-2222-4333-8444-555555555555';
const ELECTION_ID = '99999999-8888-4777-8666-555555555555';

function motion(outcome: ContestResultSummary['Outcome']): ContestResultSummary {
    return { ContestID: 'c-1', ContestName: 'Approve the application', Outcome: outcome };
}

function certified(results: ContestResultSummary[], entityName: string = CredentialingEntity.Application) {
    return { ElectionID: ELECTION_ID, PrimaryAnchor: { EntityName: entityName, RecordID: APPLICATION_ID }, Results: results };
}

describe('CredentialingPanelServerDriver.ResolveResult', () => {
    it.each(['Passed', 'Failed', 'Tied', 'Void'] as const)('records a certified %s motion on the anchored application', (outcome) => {
        expect(CredentialingPanelServerDriver.ResolveResult(certified([motion(outcome)]))).toEqual({
            ApplicationID: APPLICATION_ID,
            ExternalElectionID: ELECTION_ID,
            Result: outcome,
        });
    });

    it('refuses an election with no primary anchor', () => {
        expect(() => CredentialingPanelServerDriver.ResolveResult({ ElectionID: ELECTION_ID, PrimaryAnchor: null, Results: [motion('Passed')] })).toThrow(
            'has no primary anchor',
        );
    });

    it('refuses an election anchored to anything but an application', () => {
        expect(() => CredentialingPanelServerDriver.ResolveResult(certified([motion('Passed')], 'Committees: Motions'))).toThrow('has no primary anchor');
    });

    it('refuses an election without exactly one contest result', () => {
        expect(() => CredentialingPanelServerDriver.ResolveResult(certified([]))).toThrow('0 contest results');
        expect(() => CredentialingPanelServerDriver.ResolveResult(certified([motion('Passed'), motion('Failed')]))).toThrow('2 contest results');
    });

    it('refuses an office decision', () => {
        expect(() => CredentialingPanelServerDriver.ResolveResult(certified([motion('Decided')]))).toThrow('office contest');
    });
});

describe('CredentialingPanelServerDriver.Record', () => {
    afterEach(() => {
        CredentialingPanelServerDriver.Seams.RecordResult = undefined;
    });

    const record: PanelResultRecord = { ApplicationID: APPLICATION_ID, ExternalElectionID: ELECTION_ID, Result: 'Passed' };

    it('records on the certification provider', async () => {
        const provider: Pick<IMetadataProvider, 'EntityByName'> = { EntityByName: () => undefined };
        const calls: Array<{ record: PanelResultRecord; provider: IMetadataProvider }> = [];
        CredentialingPanelServerDriver.Seams.RecordResult = async (r, p) => {
            calls.push({ record: r, provider: p });
        };
        await CredentialingPanelServerDriver.Record(record, provider as IMetadataProvider);
        expect(calls).toHaveLength(1);
        expect(calls[0].record).toEqual(record);
        expect(calls[0].provider).toBe(provider);
    });

    it('refuses a provider that is not a metadata provider', async () => {
        const dataOnly: Pick<IEntityDataProvider, 'Load'> = { Load: async () => ({}) };
        await expect(CredentialingPanelServerDriver.Record(record, dataOnly as IEntityDataProvider)).rejects.toThrow('metadata provider');
    });
});

describe('CredentialingPanelServerDriver.ConfigurationKeys', () => {
    it('declares the idempotency key so the election configuration may hold it', () => {
        expect(new CredentialingPanelServerDriver().ConfigurationKeys).toEqual(['IdempotencyKey']);
    });
});
