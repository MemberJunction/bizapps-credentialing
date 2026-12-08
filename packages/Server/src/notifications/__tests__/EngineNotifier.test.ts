import { describe, expect, it } from 'vitest';
import { CredentialingEntity, ReadNotificationTarget } from '@mj-biz-apps/credentialing-core';
import { EngineNotifier } from '../EngineNotifier.js';

const APP = '11111111-1111-4111-8111-111111111111';
const CRED = '22222222-2222-4222-8222-222222222222';

describe('EngineNotifier', () => {
    it('names the Application form and carries the target the redirect form reads back', () => {
        const config = EngineNotifier.ResourceConfiguration({ Screen: 'Standards', ApplicationID: APP, StandardID: CRED });
        expect(config.Entity).toBe(CredentialingEntity.Application);
        expect(ReadNotificationTarget(JSON.parse(JSON.stringify(config)))).toEqual({ Screen: 'Standards', ApplicationID: APP, StandardID: CRED });
    });

    it('names the application, else the credential, else a fresh ID', () => {
        expect(EngineNotifier.ResourceRecordID({ Screen: 'Pipeline', ApplicationID: APP })).toBe(APP);
        expect(EngineNotifier.ResourceRecordID({ Screen: 'My Credentials', CredentialID: CRED })).toBe(CRED);
        expect(EngineNotifier.ResourceRecordID({ Screen: 'My Credentials' })).toMatch(/^[0-9a-f-]{36}$/i);
    });
});
