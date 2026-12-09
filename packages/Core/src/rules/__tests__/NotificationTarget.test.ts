import { describe, expect, it } from 'vitest';
import { NOTIFICATION_TARGET_CONFIG_KEY, ParseNotificationTarget, ReadNotificationTarget } from '../../notifications/NotificationTarget.js';

const APP = '11111111-1111-4111-8111-111111111111';

describe('NotificationTarget', () => {
    it('reads a bare target and one inside a platform configuration', () => {
        expect(ReadNotificationTarget({ Screen: 'Pipeline', ApplicationID: APP })).toEqual({ Screen: 'Pipeline', ApplicationID: APP });
        expect(ReadNotificationTarget({ Entity: 'X', [NOTIFICATION_TARGET_CONFIG_KEY]: { Screen: 'Standards', ApplicationID: APP, StandardID: APP } })).toEqual({
            Screen: 'Standards',
            ApplicationID: APP,
            StandardID: APP,
        });
    });

    it('refuses an unknown screen and drops IDs that are not UUIDs', () => {
        expect(ReadNotificationTarget({ Screen: 'Record' })).toBeNull();
        expect(ReadNotificationTarget({ Screen: 'Workspace', ApplicationID: "x'; DROP" })).toEqual({ Screen: 'Workspace' });
    });

    it('parses JSON text and returns null for anything else', () => {
        expect(ParseNotificationTarget(JSON.stringify({ Screen: 'My Credentials' }))).toEqual({ Screen: 'My Credentials' });
        expect(ParseNotificationTarget('not json')).toBeNull();
        expect(ParseNotificationTarget(null)).toBeNull();
        expect(ParseNotificationTarget('[1]')).toBeNull();
    });
});
