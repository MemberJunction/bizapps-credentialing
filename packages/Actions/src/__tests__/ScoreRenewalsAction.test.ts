import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import type { UserInfo } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import type { RenewalScoringOutcome } from '@mj-biz-apps/credentialing-core-entities-server';
import { ActionParamsFor, TestUser } from './support/TestDoubles.js';

const SYSTEM = TestUser('00000000-0000-4000-8000-000000000001', 'system@example.test');
const DEV = TestUser('00000000-0000-4000-8000-000000000002', 'dev@example.test', ['Developer']);
const STAFF = TestUser('00000000-0000-4000-8000-000000000003', 'staff@example.test', ['Credentialing Staff']);

const MODEL_ID = 'D4DE9990-7B13-4764-9DAF-67C21DB0CE13';
const OTHER_MODEL_ID = '11111111-1111-4111-8111-111111111111';

const recomputeSpy = vi.fn<(now: Date) => Promise<RenewalScoringOutcome>>();

vi.mock('@mj-biz-apps/credentialing-core-entities-server', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@mj-biz-apps/credentialing-core-entities-server')>();
    return {
        ...actual,
        RenewalLikelihood: {
            ModelID: MODEL_ID,
            Recompute: recomputeSpy,
        },
        SystemUser: { Get: () => SYSTEM },
    };
});

const { ScoreRenewalsAction } = await import('../ScheduledRecordActions.js');

class ExposedScoreRenewalsAction extends ScoreRenewalsAction {
    public Execute(params: RunActionParams): Promise<ActionResultSimple> {
        return this.InternalRunAction(params);
    }
}

function paramsFor(user: UserInfo, scoreModelID: string): RunActionParams {
    return ActionParamsFor(user, [{ Name: 'ScoreModelID', Value: scoreModelID, Type: 'Input' }], new EntitiesOnlyProvider([]));
}

afterEach(() => {
    recomputeSpy.mockReset();
});

describe('ScoreRenewalsAction', () => {
    it('refuses a caller who is neither the system user nor a Developer', async () => {
        const res = await new ExposedScoreRenewalsAction().Execute(paramsFor(STAFF, MODEL_ID));
        expect(res.Success).toBe(false);
        expect(res.ResultCode).toBe('REFUSED');
        expect(res.Message).toBe(NOT_FOUND_REASON);
        expect(recomputeSpy).not.toHaveBeenCalled();
    });

    it('refuses any ScoreModelID other than RenewalLikelihood.ModelID with NOT_FOUND_REASON', async () => {
        const res = await new ExposedScoreRenewalsAction().Execute(paramsFor(SYSTEM, OTHER_MODEL_ID));
        expect(res.Success).toBe(false);
        expect(res.ResultCode).toBe('REFUSED');
        expect(res.Message).toBe(NOT_FOUND_REASON);
        expect(recomputeSpy).not.toHaveBeenCalled();
    });

    it('reports Scored outcome for SystemUser', async () => {
        recomputeSpy.mockResolvedValue({ Kind: 'Scored', Count: 12 });
        const res = await new ExposedScoreRenewalsAction().Execute(paramsFor(SYSTEM, MODEL_ID.toLowerCase()));
        expect(res.Success).toBe(true);
        expect(res.ResultCode).toBe('SUCCESS');
        expect(res.Message).toBe('Scored 12 renewal(s).');
        expect(recomputeSpy).toHaveBeenCalledTimes(1);
    });

    it('reports Off outcome for Developer', async () => {
        recomputeSpy.mockResolvedValue({ Kind: 'Off', Status: 'Paused' });
        const res = await new ExposedScoreRenewalsAction().Execute(paramsFor(DEV, MODEL_ID));
        expect(res.Success).toBe(true);
        expect(res.ResultCode).toBe('SUCCESS');
        expect(res.Message).toBe('Renewal scoring is off (Paused).');
    });

    it('reports In Progress outcome', async () => {
        recomputeSpy.mockResolvedValue({ Kind: 'In Progress' });
        const res = await new ExposedScoreRenewalsAction().Execute(paramsFor(SYSTEM, MODEL_ID));
        expect(res.Success).toBe(true);
        expect(res.ResultCode).toBe('SUCCESS');
        expect(res.Message).toBe('Another run is scoring renewals now.');
    });
});
