import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import type { IMetadataProvider } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { CredentialingServices, type IsolatedProviderFactory } from '@mj-biz-apps/credentialing-core-entities-server';
import * as Actions from '../index.js';
import { OwnProviderAction } from '../OwnProviderAction.js';
import { ActionParamsFor, TestUser } from './support/TestDoubles.js';

class RecordingFactory implements IsolatedProviderFactory {
    public readonly Created: IMetadataProvider[] = [];
    public readonly Released: IMetadataProvider[] = [];

    public async Create(): Promise<IMetadataProvider> {
        const provider = new EntitiesOnlyProvider([]);
        this.Created.push(provider);
        return provider;
    }

    public async Release(provider: IMetadataProvider): Promise<void> {
        this.Released.push(provider);
    }
}

/** Records the provider each run works on; a run waits until `Expected` runs are in progress, so they overlap. */
class Probe extends OwnProviderAction {
    public readonly Seen: IMetadataProvider[] = [];
    private release: () => void = () => undefined;
    private readonly all = new Promise<void>((resolve) => {
        this.release = resolve;
    });

    constructor(private readonly expected: number) {
        super();
    }

    public Execute(params: RunActionParams): Promise<ActionResultSimple> {
        return this.InternalRunAction(params);
    }

    protected override async RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        this.Seen.push(provider);
        if (this.Seen.length === this.expected) {
            this.release();
        }
        await this.all;
        return { Success: true, ResultCode: 'SUCCESS', Message: 'Done.', Params: params.Params };
    }
}

const user = TestUser('11111111-1111-4111-8111-111111111111', 'sys@test.local');

describe('OwnProviderAction', () => {
    beforeEach(() => {
        CredentialingServices.Register({ Providers: undefined });
    });

    it('gives each of two overlapping runs a provider of its own, and releases both', async () => {
        const factory = new RecordingFactory();
        CredentialingServices.Register({ Providers: factory });
        const probe = new Probe(2);

        const results = await Promise.all([probe.Execute(ActionParamsFor(user, [])), probe.Execute(ActionParamsFor(user, []))]);

        expect(results.map((r) => r.Success)).toEqual([true, true]);
        expect(probe.Seen).toHaveLength(2);
        expect(probe.Seen[0]).not.toBe(probe.Seen[1]);
        expect(new Set(factory.Released)).toEqual(new Set(factory.Created));
    });

    it("works on the caller's provider when it gives one, and creates none", async () => {
        const factory = new RecordingFactory();
        CredentialingServices.Register({ Providers: factory });
        const provider = new EntitiesOnlyProvider([]);
        const probe = new Probe(1);

        await probe.Execute(ActionParamsFor(user, [], provider));

        expect(probe.Seen[0]).toBe(provider);
        expect(factory.Created).toHaveLength(0);
    });

    it('fails with the missing service named, and does no work, when no provider can be created', async () => {
        const probe = new Probe(1);

        const result = await probe.Execute(ActionParamsFor(user, []));

        expect(result.Success).toBe(false);
        expect(result.Message).toBe('The Providers service is not registered on this server.');
        expect(probe.Seen).toHaveLength(0);
    });

    it.each([
        ['CleanUpAfterWithdrawalAction', Actions.CleanUpAfterWithdrawalAction],
        ['CreateApplicationFromIntakeAction', Actions.CreateApplicationFromIntakeAction],
        ['FinishHookRunAction', Actions.FinishHookRunAction],
        ['GetHookContextAction', Actions.GetHookContextAction],
        ['NotifyOverdueConditionAction', Actions.NotifyOverdueConditionAction],
        ['OpenPanelVoteAction', Actions.OpenPanelVoteAction],
        ['PostObservationHookAction', Actions.PostObservationHookAction],
        ['ReconcileOrganizationTeamSpacesAction', Actions.ReconcileOrganizationTeamSpacesAction],
        ['ReconcileTeamSpacesAction', Actions.ReconcileTeamSpacesAction],
        ['RecordAssessmentResultAction', Actions.RecordAssessmentResultAction],
        ['RecordCheckResultAction', Actions.RecordCheckResultAction],
        ['RunWorkflowAgentAction', Actions.RunWorkflowAgentAction],
        ['SendIntakeInvitationAction', Actions.SendIntakeInvitationAction],
        ['SignalStaffTaskAction', Actions.SignalStaffTaskAction],
        ['StartHooksAction', Actions.StartHooksAction],
    ])('%s never runs on a shared provider', (_name, actionClass) => {
        expect(new actionClass()).toBeInstanceOf(OwnProviderAction);
        expect(Object.getOwnPropertyDescriptor(actionClass, 'AuthorizesCaller')?.value).toBe(true);
    });
});
