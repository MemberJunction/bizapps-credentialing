import { describe, expect, it, vi } from 'vitest';
import {
    BuildCredentialingNavigationIntent,
    CREDENTIALING_ACTION_CARD_DRIVER_KEY,
    CREDENTIALING_ACTION_NOTIFICATION_TYPES,
    CREDENTIALING_APPLICATION_ID,
    CREDENTIALING_CARD_ACTIONS,
    CREDENTIALING_INFORMATIONAL_NOTIFICATION_TYPES,
    CREDENTIALING_NOTIFICATION_TYPES,
    CredentialingActionNotificationCardDriver,
    CredentialingEntity,
    CredentialingOperation,
    ExtractCredentialingTarget,
    FindCredentialingNotificationType,
    RegisterCredentialingActionNotificationCardDriver,
    type NotificationFeedRecord,
} from '../../index.js';

const APP_ID = '11111111-1111-4111-8111-111111111111';
const STD_ID = '22222222-2222-4222-8222-222222222222';
const CRED_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '44444444-4444-4444-8444-444444444444';
const NOTIF_ID = '55555555-5555-4555-8555-555555555555';

function makeRecord(overrides: Partial<NotificationFeedRecord> = {}): NotificationFeedRecord {
    return {
        ID: NOTIF_ID,
        UserID: USER_ID,
        Title: 'Condition overdue',
        Message: 'A condition for Acme Health (Accreditation (2027)) was due on 2027-02-01 (UTC): Submit staffing audit. Open Pipeline to see it.',
        NotificationTypeID: 'EBE3ABDB-1F4B-463C-900B-AD14290794D3',
        NotificationType: 'Credentialing: Condition overdue',
        ResourceRecordID: APP_ID,
        ResourceConfiguration: JSON.stringify({
            Entity: CredentialingEntity.Application,
            CredentialingTarget: {
                Screen: 'Pipeline',
                ApplicationID: APP_ID,
            },
        }),
        Unread: true,
        Priority: 'High',
        NeedsAction: true,
        ActionCompletedAt: null,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        SourceApplicationID: CREDENTIALING_APPLICATION_ID,
        __mj_CreatedAt: '2027-02-02T08:00:00.000Z',
        ...overrides,
    };
}

describe('CredentialingNotificationTypes catalog', () => {
    it('defines all 23 types: 10 action-needed (5 High + 5 Normal) and 13 informational (3 Normal + 10 Low)', () => {
        expect(CREDENTIALING_NOTIFICATION_TYPES).toHaveLength(23);
        expect(CREDENTIALING_ACTION_NOTIFICATION_TYPES).toHaveLength(10);
        expect(CREDENTIALING_INFORMATIONAL_NOTIFICATION_TYPES).toHaveLength(13);

        const highAction = CREDENTIALING_ACTION_NOTIFICATION_TYPES.filter((t) => t.DefaultPriority === 'High');
        const normalAction = CREDENTIALING_ACTION_NOTIFICATION_TYPES.filter((t) => t.DefaultPriority === 'Normal');
        expect(highAction).toHaveLength(5);
        expect(normalAction).toHaveLength(5);
        expect(CREDENTIALING_ACTION_NOTIFICATION_TYPES.every((t) => t.CardDriverClass === CREDENTIALING_ACTION_CARD_DRIVER_KEY)).toBe(true);

        const normalInfo = CREDENTIALING_INFORMATIONAL_NOTIFICATION_TYPES.filter((t) => t.DefaultPriority === 'Normal');
        const lowInfo = CREDENTIALING_INFORMATIONAL_NOTIFICATION_TYPES.filter((t) => t.DefaultPriority === 'Low');
        expect(normalInfo).toHaveLength(3);
        expect(lowInfo).toHaveLength(10);
        expect(CREDENTIALING_INFORMATIONAL_NOTIFICATION_TYPES.every((t) => t.CardDriverClass === null)).toBe(true);
    });

    it('resolves descriptors by ID, full name, or short name case-insensitively', () => {
        const byId = FindCredentialingNotificationType('ebe3abdb-1f4b-463c-900b-ad14290794d3');
        const byFull = FindCredentialingNotificationType('Credentialing: Condition overdue');
        const byShort = FindCredentialingNotificationType('condition overdue');
        expect(byId?.ID).toBe('EBE3ABDB-1F4B-463C-900B-AD14290794D3');
        expect(byFull).toEqual(byId);
        expect(byShort).toEqual(byId);
        expect(FindCredentialingNotificationType('Unknown: Type')).toBeNull();
    });
});

describe('CredentialingActionNotificationCardDriver (L0)', () => {
    const driver = new CredentialingActionNotificationCardDriver();

    it('exposes the exact DriverKey and registers into a card registry', () => {
        expect(driver.DriverKey).toBe('CredentialingActionNotificationCard');
        const register = vi.fn();
        const registered = RegisterCredentialingActionNotificationCardDriver({ Register: register });
        expect(register).toHaveBeenCalledTimes(1);
        expect(register).toHaveBeenCalledWith(registered);
        expect(registered.DriverKey).toBe('CredentialingActionNotificationCard');
    });

    it('CanRender accepts all 10 action-needed types and rejects informational or unrelated notifications', () => {
        for (const descriptor of CREDENTIALING_ACTION_NOTIFICATION_TYPES) {
            expect(
                driver.CanRender(
                    makeRecord({
                        NotificationTypeID: descriptor.ID,
                        NotificationType: descriptor.FullName,
                        CardDriverClass: null,
                        NeedsAction: null,
                    }),
                ),
                descriptor.FullName,
            ).toBe(true);
        }

        for (const descriptor of CREDENTIALING_INFORMATIONAL_NOTIFICATION_TYPES) {
            expect(
                driver.CanRender(
                    makeRecord({
                        NotificationTypeID: descriptor.ID,
                        NotificationType: descriptor.FullName,
                        CardDriverClass: null,
                        NeedsAction: false,
                    }),
                ),
                descriptor.FullName,
            ).toBe(false);
        }

        expect(
            driver.CanRender(
                makeRecord({
                    NotificationTypeID: '99999999-9999-4999-8999-999999999999',
                    NotificationType: 'OtherApp: Something',
                    CardDriverClass: null,
                    NeedsAction: false,
                    ResourceConfiguration: JSON.stringify({ Entity: 'Other' }),
                }),
            ),
        ).toBe(false);
    });

    it('builds rich model with direct deep-link intent, badges, metadata rows, and stripped body suffix', () => {
        const model = driver.BuildCardModel(makeRecord());
        expect(model.DriverKey).toBe(CREDENTIALING_ACTION_CARD_DRIVER_KEY);
        expect(model.Priority).toBe('High');
        expect(model.NeedsAction).toBe(true);
        expect(model.IsResolved).toBe(false);
        expect(model.Body).not.toContain('Open Pipeline to see it.');
        expect(model.Body).toContain('Submit staffing audit.');

        expect(model.Badges.map((b) => b.Key)).toEqual(['priority', 'stage', 'deadline']);
        expect(model.Badges[0]).toMatchObject({ Label: 'High priority', Tone: 'danger' });
        expect(model.Badges[1]).toMatchObject({ Label: 'Conditions', Tone: 'info' });
        expect(model.Badges[2]).toMatchObject({ Label: 'Due 2027-02-01', Tone: 'danger' });

        expect(model.MetadataRows.find((r) => r.Key === 'subject')?.Value).toBe('Acme Health');
        expect(model.MetadataRows.find((r) => r.Key === 'program')?.Value).toBe('Accreditation (2027)');
        expect(model.MetadataRows.find((r) => r.Key === 'deadline')?.Value).toBe('2027-02-01 (UTC)');
        expect(model.MetadataRows.find((r) => r.Key === 'screen')?.Value).toBe('Pipeline');

        expect(model.PrimaryNavigationIntent).toEqual({
            Kind: 'app-nav',
            ApplicationName: 'Credentialing',
            ApplicationID: CREDENTIALING_APPLICATION_ID,
            NavItemLabel: 'Pipeline',
            EntityName: CredentialingEntity.Application,
            RecordID: APP_ID,
            QueryParams: { applicationId: APP_ID },
            Configuration: { applicationId: APP_ID },
        });

        expect(model.Actions.map((a) => a.Key)).toEqual(['open-target', 'mark-done', 'mark-read']);
        expect(model.Actions[0]).toMatchObject({ Label: 'Review Condition', Disabled: false });
    });

    it('renders resolved state and omits Mark done when ActionCompletedAt is stamped', () => {
        const model = driver.BuildCardModel(
            makeRecord({
                ActionCompletedAt: '2027-02-03T10:30:00.000Z',
                Unread: false,
            }),
        );
        expect(model.IsResolved).toBe(true);
        expect(model.ResolvedBanner).toMatchObject({
            Title: 'Action completed',
            CompletedAt: '2027-02-03T10:30:00.000Z',
            Tone: 'success',
        });
        expect(model.Badges[0]).toMatchObject({ Key: 'status', Label: 'Completed', Tone: 'success' });
        expect(model.Actions.map((a) => a.Key)).toEqual(['open-target', 'mark-read']);
    });

    it('defends against open-redirect and invalid UUID injection in CredentialingTarget', () => {
        // Untrusted URL or unknown screen must be rejected
        expect(
            ExtractCredentialingTarget(
                JSON.stringify({
                    CredentialingTarget: {
                        Screen: 'https://evil.example/phish',
                        ApplicationID: APP_ID,
                    },
                }),
            ),
        ).toBeNull();

        expect(
            ExtractCredentialingTarget(
                JSON.stringify({
                    CredentialingTarget: {
                        Screen: 'javascript:alert(1)',
                    },
                }),
            ),
        ).toBeNull();

        // Malicious non-UUID IDs must be stripped while valid screen + UUID remain
        const sanitized = ExtractCredentialingTarget(
            JSON.stringify({
                CredentialingTarget: {
                    Screen: 'Workspace',
                    ApplicationID: APP_ID,
                    StandardID: "'; DROP TABLE Users; --",
                    SectionID: '../admin',
                    CredentialID: CRED_ID,
                },
            }),
        );
        expect(sanitized).toEqual({
            Screen: 'Workspace',
            ApplicationID: APP_ID,
            CredentialID: CRED_ID,
        });

        const intent = BuildCredentialingNavigationIntent(sanitized);
        expect(intent?.Kind).toBe('app-nav');
        expect(intent?.QueryParams).toEqual({ applicationId: APP_ID, credentialId: CRED_ID });
        expect('Url' in (intent ?? {})).toBe(false);
    });

    it('handles malformed ResourceConfiguration gracefully and disables primary open action', () => {
        const record = makeRecord({ ResourceConfiguration: '{not-valid-json' });
        const model = driver.BuildCardModel(record);
        expect(model.Target).toBeNull();
        expect(model.PrimaryNavigationIntent).toBeNull();
        expect(model.Actions[0].Disabled).toBe(true);

        const openResult = driver.ResolveAction(CREDENTIALING_CARD_ACTIONS.OpenTarget, record);
        expect(openResult.Handled).toBe(false);
        expect(openResult.Error).toBeTruthy();
    });

    it('resolves open-target, mark-done, mark-read, and rejects unknown actions', () => {
        const record = makeRecord({
            NotificationTypeID: '2A403A5B-21C6-4389-815B-A402DDB99E9E',
            NotificationType: 'Credentialing: Review assigned',
            ResourceConfiguration: JSON.stringify({
                Entity: CredentialingEntity.Application,
                CredentialingTarget: { Screen: 'Workspace', ApplicationID: APP_ID, StandardID: STD_ID },
            }),
        });

        const openRes = driver.ResolveAction(CREDENTIALING_CARD_ACTIONS.OpenTarget, record);
        expect(openRes.Handled).toBe(true);
        expect(openRes.MarkRead).toBe(true);
        expect(openRes.NavigationIntent?.NavItemLabel).toBe('Workspace');
        expect(openRes.NavigationIntent?.QueryParams).toEqual({ applicationId: APP_ID, standardId: STD_ID });

        const doneRes = driver.ResolveAction(CREDENTIALING_CARD_ACTIONS.MarkDone, record);
        expect(doneRes).toEqual({
            Handled: true,
            ActionKey: 'mark-done',
            MarkDone: true,
            MarkRead: true,
            OperationKey: CredentialingOperation.AcknowledgeNotification,
            OperationInput: { NotificationID: NOTIF_ID, MarkRead: true },
        });

        const alreadyDoneRes = driver.ResolveAction(
            CREDENTIALING_CARD_ACTIONS.MarkDone,
            makeRecord({ ActionCompletedAt: '2027-02-02T12:00:00.000Z' }),
        );
        expect(alreadyDoneRes).toEqual({ Handled: true, ActionKey: 'mark-done', MarkDone: false });

        const readRes = driver.ResolveAction(CREDENTIALING_CARD_ACTIONS.MarkRead, record);
        expect(readRes).toEqual({ Handled: true, ActionKey: 'mark-read', MarkRead: true });

        const unknownRes = driver.ResolveAction('drop-table', record);
        expect(unknownRes.Handled).toBe(false);
        expect(unknownRes.Error).toContain('Unknown');
    });
});
