import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { CollaborationSync, DurableSteps, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import { ReconcileTeamSpacesAction } from '../ReconcileTeamSpacesAction.js';
import { ReconcileOrganizationTeamSpacesAction } from '../ReconcileOrganizationTeamSpacesAction.js';
import { ActionParamsFor, TestUser } from './support/TestDoubles.js';

/** Exposes the protected entry point so the tests exercise the action's own logic, not BaseAction's logging. */
class TeamSpaces extends ReconcileTeamSpacesAction {
    public Run(params: RunActionParams): Promise<ActionResultSimple> {
        return this.InternalRunAction(params);
    }
}

class OrganizationTeamSpaces extends ReconcileOrganizationTeamSpacesAction {
    public Run(params: RunActionParams): Promise<ActionResultSimple> {
        return this.InternalRunAction(params);
    }
}

const system = TestUser('11111111-1111-4111-8111-111111111111', 'sys@test.local');
const provider = new EntitiesOnlyProvider([]);
const APPLICATION_ID = '22222222-2222-4222-8222-222222222222';
const ORGANIZATION_ID = '33333333-3333-4333-8333-333333333333';

function paramsWith(name: string, value: string): RunActionParams {
    return ActionParamsFor(system, [{ Name: name, Type: 'Input', Value: value }], provider);
}

describe('reconcile actions skip when a newer identical reconcile supersedes them', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('Reconcile Team Spaces runs when nothing newer is queued', async () => {
        vi.spyOn(SystemUser, 'Get').mockReturnValue(system);
        const queued = vi.spyOn(DurableSteps, 'IsSuperseded').mockResolvedValue(false);
        const reconcile = vi.spyOn(CollaborationSync, 'ReconcileApplication').mockResolvedValue(undefined);

        const result = await new TeamSpaces().Run(paramsWith('ApplicationID', APPLICATION_ID));

        expect(result.Success).toBe(true);
        expect(queued).toHaveBeenCalledWith('Credentialing: Reconcile Team Spaces', { ApplicationID: APPLICATION_ID }, provider, system, null);
        expect(reconcile).toHaveBeenCalledWith(APPLICATION_ID);
    });

    it('Reconcile Team Spaces skips the work when a newer one is queued', async () => {
        vi.spyOn(SystemUser, 'Get').mockReturnValue(system);
        vi.spyOn(DurableSteps, 'IsSuperseded').mockResolvedValue(true);
        const reconcile = vi.spyOn(CollaborationSync, 'ReconcileApplication').mockResolvedValue(undefined);

        const result = await new TeamSpaces().Run(paramsWith('ApplicationID', APPLICATION_ID));

        expect(result.Success).toBe(true);
        expect(result.Message).toMatch(/newer reconciliation/);
        expect(reconcile).not.toHaveBeenCalled();
    });

    it('Reconcile Organization Team Spaces hands the walk a supersession check for its own step, and reports a full walk', async () => {
        vi.spyOn(SystemUser, 'Get').mockReturnValue(system);
        const superseded = vi.spyOn(DurableSteps, 'IsSuperseded').mockResolvedValue(false);
        const reconcile = vi.spyOn(CollaborationSync, 'ReconcileOrganization').mockImplementation(async (_id: string, check?: () => Promise<boolean>) => {
            expect(check).toBeDefined();
            expect(await check?.()).toBe(false);
            return { Reconciled: 3, Total: 3, Superseded: false, FailedApplicationIDs: [] };
        });

        const ran = await new OrganizationTeamSpaces().Run(paramsWith('AccreditingOrganizationID', ORGANIZATION_ID));

        expect(ran.Success).toBe(true);
        expect(ran.Message).toMatch(/3 live application/);
        expect(reconcile).toHaveBeenCalledWith(ORGANIZATION_ID, expect.any(Function));
        expect(superseded).toHaveBeenCalledWith(
            'Credentialing: Reconcile Organization Team Spaces',
            { AccreditingOrganizationID: ORGANIZATION_ID },
            provider,
            system,
            null,
        );
    });

    it('Reconcile Organization Team Spaces reports a skipped walk and a walk stopped part-way', async () => {
        vi.spyOn(SystemUser, 'Get').mockReturnValue(system);
        vi.spyOn(CollaborationSync, 'ReconcileOrganization')
            .mockResolvedValueOnce({ Reconciled: 0, Total: 40, Superseded: true, FailedApplicationIDs: [] })
            .mockResolvedValueOnce({ Reconciled: 25, Total: 40, Superseded: true, FailedApplicationIDs: [] });

        const skipped = await new OrganizationTeamSpaces().Run(paramsWith('AccreditingOrganizationID', ORGANIZATION_ID));
        expect(skipped.Success).toBe(true);
        expect(skipped.Message).toMatch(/newer reconciliation .* was skipped/);

        const stopped = await new OrganizationTeamSpaces().Run(paramsWith('AccreditingOrganizationID', ORGANIZATION_ID));
        expect(stopped.Success).toBe(true);
        expect(stopped.Message).toMatch(/stopped after 25 of 40/);
    });

    it('Reconcile Organization Team Spaces fails when any application of the walk failed, so its step is retried', async () => {
        vi.spyOn(SystemUser, 'Get').mockReturnValue(system);
        vi.spyOn(DurableSteps, 'IsSuperseded').mockResolvedValue(false);
        vi.spyOn(CollaborationSync, 'ReconcileOrganization').mockResolvedValue({
            Reconciled: 2,
            Total: 3,
            Superseded: false,
            FailedApplicationIDs: [APPLICATION_ID],
        });

        const ran = await new OrganizationTeamSpaces().Run(paramsWith('AccreditingOrganizationID', ORGANIZATION_ID));

        expect(ran.Success).toBe(false);
        expect(ran.ResultCode).toBe('ERROR');
        expect(ran.Message).toContain(APPLICATION_ID);
        expect(ran.Message).toMatch(/1 of 3/);
    });

    it('Reconcile Organization Team Spaces fails a stopped walk that had a failure', async () => {
        vi.spyOn(SystemUser, 'Get').mockReturnValue(system);
        vi.spyOn(CollaborationSync, 'ReconcileOrganization').mockResolvedValue({
            Reconciled: 24,
            Total: 40,
            Superseded: true,
            FailedApplicationIDs: [APPLICATION_ID],
        });

        const ran = await new OrganizationTeamSpaces().Run(paramsWith('AccreditingOrganizationID', ORGANIZATION_ID));

        expect(ran.Success).toBe(false);
        expect(ran.Message).toContain(APPLICATION_ID);
    });
});
