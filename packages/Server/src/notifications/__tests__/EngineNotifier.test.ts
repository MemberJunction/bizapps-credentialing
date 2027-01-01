import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserInfoEngine } from '@memberjunction/core-entities';
import {
    CREDENTIALING_APPLICATION_ID,
    CredentialingEntity,
    ReadNotificationTarget,
} from '@mj-biz-apps/credentialing-core';
import { NotificationActionCompletion } from '@mj-biz-apps/credentialing-core-entities-server';
import { EngineNotifier } from '../EngineNotifier.js';

const APP = '11111111-1111-4111-8111-111111111111';
const CRED = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const RECORDS_TYPE_ID = '44444444-4444-4444-8444-444444444444';

afterEach(() => {
    vi.restoreAllMocks();
});

describe('EngineNotifier', () => {
    it('names the Application form and carries the target the redirect form reads back', () => {
        const config = EngineNotifier.ResourceConfiguration({ Screen: 'Standards', ApplicationID: APP, StandardID: CRED });
        expect(config.Entity).toBe(CredentialingEntity.Application);
        expect(ReadNotificationTarget(JSON.parse(JSON.stringify(config)))).toEqual({
            Screen: 'Standards',
            ApplicationID: APP,
            StandardID: CRED,
        });
    });

    it('names the application, else the credential, else a fresh ID', () => {
        expect(EngineNotifier.ResourceRecordID({ Screen: 'Pipeline', ApplicationID: APP })).toBe(APP);
        expect(EngineNotifier.ResourceRecordID({ Screen: 'My Credentials', CredentialID: CRED })).toBe(CRED);
        expect(EngineNotifier.ResourceRecordID({ Screen: 'My Credentials' })).toMatch(/^[0-9a-f-]{36}$/i);
    });

    it('resolves ResourceEntityName for application and credential targets', () => {
        expect(EngineNotifier.ResourceEntityName({ Screen: 'Pipeline', ApplicationID: APP })).toBe(
            CredentialingEntity.Application,
        );
        expect(EngineNotifier.ResourceEntityName({ Screen: 'My Credentials', CredentialID: CRED })).toBe(
            CredentialingEntity.Credential,
        );
    });

    it('forwards Edge 10 Unified Inbox fields while preserving CredentialingTarget in ResourceConfiguration', () => {
        const highActionParams = EngineNotifier.BuildSendParams(
            USER,
            'Credentialing: Condition overdue',
            'Condition overdue',
            'A condition was due.',
            { Screen: 'Pipeline', ApplicationID: APP },
            RECORDS_TYPE_ID,
        );
        expect(highActionParams).toMatchObject({
            userId: USER,
            typeNameOrId: 'Credentialing: Condition overdue',
            priority: 'High',
            needsAction: true,
            resourceEntityName: CredentialingEntity.Application,
            sourceApplicationId: CREDENTIALING_APPLICATION_ID,
            resourceTypeId: RECORDS_TYPE_ID,
            resourceRecordId: APP,
        });
        expect(ReadNotificationTarget(highActionParams.resourceConfiguration)).toEqual({
            Screen: 'Pipeline',
            ApplicationID: APP,
        });

        const lowInfoParams = EngineNotifier.BuildSendParams(
            USER,
            'Credentialing: Application Submitted',
            'Application submitted',
            'An applicant submitted.',
            { Screen: 'Pipeline', ApplicationID: APP },
            RECORDS_TYPE_ID,
        );
        expect(lowInfoParams.priority).toBe('Low');
        expect(lowInfoParams.needsAction).toBe(false);

        const expiringCredParams = EngineNotifier.BuildSendParams(
            USER,
            'Credentialing: Credential expiring',
            'Credential expiring',
            'Expires soon.',
            { Screen: 'My Credentials', CredentialID: CRED },
            RECORDS_TYPE_ID,
        );
        expect(expiringCredParams.priority).toBe('Normal');
        expect(expiringCredParams.needsAction).toBe(true);
        expect(expiringCredParams.resourceEntityName).toBe(CredentialingEntity.Credential);
        expect(expiringCredParams.resourceRecordId).toBe(CRED);
    });

    it('Release() evicts only Credentialing rows from UserInfoEngine cache and stays safe alongside Inbox.ListFeed', () => {
        const credTypeId = 'EBE3ABDB-1F4B-463C-900B-AD14290794D3';
        const otherTypeId = '99999999-9999-4999-8999-999999999999';
        const fakeCache = [
            { ID: '1', NotificationTypeID: credTypeId },
            { ID: '2', NotificationTypeID: otherTypeId },
            { ID: '3', NotificationTypeID: credTypeId.toLowerCase() },
            { ID: '4', NotificationTypeID: null },
        ];
        const fakeTypes = [
            { ID: credTypeId, Name: 'Credentialing: Condition overdue' },
            { ID: otherTypeId, Name: 'Tasks: Assigned' },
        ];

        vi.spyOn(UserInfoEngine, 'Instance', 'get').mockReturnValue({
            NotificationTypes: fakeTypes,
            AllNotifications: fakeCache,
        } as unknown as UserInfoEngine);

        const notifier = new EngineNotifier();
        notifier.Release();

        // Credentialing rows evicted from server process memory; other apps' rows & NotificationTypes untouched
        expect(fakeCache.map((r) => r.ID)).toEqual(['2', '4']);
        expect(fakeTypes).toHaveLength(2);
    });

    it('Release() never throws if UserInfoEngine cache is unavailable or empty', () => {
        vi.spyOn(UserInfoEngine, 'Instance', 'get').mockReturnValue({
            NotificationTypes: undefined,
            AllNotifications: undefined,
        } as unknown as UserInfoEngine);

        const notifier = new EngineNotifier();
        expect(() => notifier.Release()).not.toThrow();
    });

    it('StampActionCompleted and CompleteNotificationAction delegate cleanly to NotificationActionCompletion', async () => {
        const stampSpy = vi.spyOn(NotificationActionCompletion, 'StampCompleted').mockResolvedValue(2);
        const notifier = new EngineNotifier();

        const countA = await notifier.StampActionCompleted(APP, 'Credentialing: Review assigned', undefined, USER);
        const countB = await EngineNotifier.CompleteNotificationAction(APP, ['Credentialing: Panel vote']);

        expect(countA).toBe(2);
        expect(countB).toBe(2);
        expect(stampSpy).toHaveBeenNthCalledWith(1, {
            ResourceRecordID: APP,
            NotificationTypeNames: ['Credentialing: Review assigned'],
            ContextUser: undefined,
            UserID: USER,
            Provider: undefined,
        });
        expect(stampSpy).toHaveBeenNthCalledWith(2, {
            ResourceRecordID: APP,
            NotificationTypeNames: ['Credentialing: Panel vote'],
            ContextUser: undefined,
            UserID: undefined,
            Provider: undefined,
        });
    });
});
