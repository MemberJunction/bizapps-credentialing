import { describe, expect, it, vi } from 'vitest';
import type { RunActionParams } from '@memberjunction/actions-base';
import type { UserInfo } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { ActionParamsFor, TestUser } from './support/TestDoubles.js';

const SYSTEM = TestUser('00000000-0000-4000-8000-000000000001', 'system@example.test');
const DEV = TestUser('00000000-0000-4000-8000-000000000002', 'dev@example.test', ['Developer']);
const STAFF = TestUser('00000000-0000-4000-8000-000000000003', 'staff@example.test', ['Credentialing Staff']);

const notifySpy = vi.fn(async () => ({ Notified: true }));

vi.mock('@mj-biz-apps/credentialing-core-entities-server', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@mj-biz-apps/credentialing-core-entities-server')>();
    return {
        ...actual,
        ConditionOverdueNotifier: { Notify: notifySpy },
        SystemUser: { Get: () => SYSTEM },
    };
});

const { NotifyOverdueConditionAction } = await import('../NotifyOverdueConditionAction.js');

function paramsFor(user: UserInfo, conditionID: string): RunActionParams {
    return ActionParamsFor(user, [{ Name: 'DecisionConditionID', Value: conditionID, Type: 'Input' }], new EntitiesOnlyProvider([]));
}

describe('NotifyOverdueConditionAction', () => {
    it('refuses non-system and non-developer callers', async () => {
        const action = new NotifyOverdueConditionAction();
        const res = await action.Run(paramsFor(STAFF, '11111111-1111-4111-8111-111111111111'));
        expect(res.Success).toBe(false);
        expect(res.Message).toContain(NOT_FOUND_REASON);
        expect(notifySpy).not.toHaveBeenCalled();
    });

    it('invokes ConditionOverdueNotifier.Notify for System or Developer callers', async () => {
        const action = new NotifyOverdueConditionAction();
        const res = await action.Run(paramsFor(DEV, '11111111-1111-4111-8111-111111111111'));
        expect(res.Success).toBe(true);
        expect(res.ResultCode).toBe('SUCCESS');
        expect(notifySpy).toHaveBeenCalledTimes(1);
    });
});
