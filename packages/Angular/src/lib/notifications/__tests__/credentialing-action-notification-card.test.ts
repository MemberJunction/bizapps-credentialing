import '@angular/compiler';
import { Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { MJGlobal } from '@memberjunction/global';
import {
    CREDENTIALING_ACTION_CARD_DRIVER_KEY,
    CREDENTIALING_APPLICATION_ID,
    CREDENTIALING_CARD_ACTIONS,
    CredentialingEntity,
    type NotificationFeedRecord,
    type NotificationNavigationIntent,
} from '@mj-biz-apps/credentialing-core';
import { CredentialingActionNotificationCardController } from '../credentialing-action-notification-card.controller';
import {
    CredentialingActionNotificationCardComponent,
    CredentialingBaseNotificationCardComponent,
    RegisterCredentialingActionNotificationCard,
} from '../credentialing-action-notification-card.component';

const APP_ID = '11111111-1111-4111-8111-111111111111';
const STD_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const NOTIF_ID = '44444444-4444-4444-8444-444444444444';

function makeNotification(overrides: Partial<NotificationFeedRecord> = {}): NotificationFeedRecord {
    return {
        ID: NOTIF_ID,
        UserID: USER_ID,
        Title: 'Review assigned',
        Message: 'You have been assigned to review Acme Hospital for Accreditation (2027). Open Workspace to see it.',
        NotificationTypeID: '2A403A5B-21C6-4389-815B-A402DDB99E9E',
        NotificationType: 'Credentialing: Review assigned',
        ResourceRecordID: APP_ID,
        ResourceConfiguration: JSON.stringify({
            Entity: CredentialingEntity.Application,
            CredentialingTarget: {
                Screen: 'Workspace',
                ApplicationID: APP_ID,
                StandardID: STD_ID,
            },
        }),
        Unread: true,
        Priority: 'Normal',
        NeedsAction: true,
        ActionCompletedAt: null,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        SourceApplicationID: CREDENTIALING_APPLICATION_ID,
        __mj_CreatedAt: '2027-03-01T12:00:00.000Z',
        ...overrides,
    };
}

/** Minimal fake DOM node/document to verify XSS-safe rendering (zero innerHTML). */
interface FakeNode {
    tagName: string;
    className: string;
    textContent: string;
    disabled: boolean;
    type: string;
    style: Record<string, string>;
    attributes: Record<string, string>;
    children: FakeNode[];
    listeners: Record<string, Array<() => void>>;
    firstChild: FakeNode | null;
    ownerDocument: FakeDocument;
    innerHTMLAccessed: boolean;
    setAttribute(name: string, value: string): void;
    appendChild(child: FakeNode): FakeNode;
    removeChild(child: FakeNode): void;
    addEventListener(type: string, fn: () => void): void;
    removeEventListener(type: string, fn: () => void): void;
}

interface FakeDocument {
    createElement(tag: string): FakeNode;
}

function createFakeContainer(): FakeNode {
    const doc: FakeDocument = {
        createElement(tag: string): FakeNode {
            const node: FakeNode = {
                tagName: tag.toUpperCase(),
                className: '',
                textContent: '',
                disabled: false,
                type: '',
                style: {},
                attributes: {},
                children: [],
                listeners: {},
                get firstChild(): FakeNode | null {
                    return node.children[0] ?? null;
                },
                ownerDocument: doc,
                innerHTMLAccessed: false,
                setAttribute(name: string, value: string): void {
                    node.attributes[name] = value;
                },
                appendChild(child: FakeNode): FakeNode {
                    node.children.push(child);
                    return child;
                },
                removeChild(child: FakeNode): void {
                    const idx = node.children.indexOf(child);
                    if (idx >= 0) node.children.splice(idx, 1);
                },
                addEventListener(type: string, fn: () => void): void {
                    node.listeners[type] = [...(node.listeners[type] ?? []), fn];
                },
                removeEventListener(type: string, fn: () => void): void {
                    node.listeners[type] = (node.listeners[type] ?? []).filter((f) => f !== fn);
                },
            };
            Object.defineProperty(node, 'innerHTML', {
                set() {
                    node.innerHTMLAccessed = true;
                    throw new Error('XSS violation: innerHTML must never be used');
                },
                get() {
                    return '';
                },
            });
            return node;
        },
    };
    return doc.createElement('div');
}

function findNodes(root: FakeNode, predicate: (n: FakeNode) => boolean): FakeNode[] {
    const matches: FakeNode[] = [];
    if (predicate(root)) matches.push(root);
    for (const child of root.children) {
        matches.push(...findNodes(child, predicate));
    }
    return matches;
}

describe('CredentialingActionNotificationCardController (L1)', () => {
    it('renders safely via createElement + textContent without touching innerHTML even on XSS payloads', () => {
        const controller = new CredentialingActionNotificationCardController();
        const xssPayload = '<img src=x onerror="alert(1)"><script>evil()</script>';
        controller.SetNotification(
            makeNotification({
                Title: xssPayload,
                Message: `${xssPayload} Open Workspace to see it.`,
            }),
        );

        const container = createFakeContainer();
        controller.RenderInto(container as unknown as HTMLElement);

        const titleNodes = findNodes(container, (n) => n.className === 'cred-action-card__title');
        expect(titleNodes).toHaveLength(1);
        expect(titleNodes[0].textContent).toBe(xssPayload);

        const buttons = findNodes(container, (n) => n.tagName === 'BUTTON');
        expect(buttons.map((b) => b.attributes['data-action-key'])).toEqual(['open-target', 'mark-done', 'mark-read']);

        controller.Destroy();
        expect(buttons.every((b) => (b.listeners['click'] ?? []).length === 0)).toBe(true);
    });

    it('invokes executeAcknowledge, stamps resolved banner, and emits ActionCompleted + MarkReadChange without double-emitting MarkDone', async () => {
        const controller = new CredentialingActionNotificationCardController();
        controller.SetNotification(makeNotification());

        const onMarkDone = vi.fn();
        const onActionCompleted = vi.fn();
        const onMarkReadChange = vi.fn();
        const executeAcknowledge = vi.fn().mockResolvedValue({
            ActionCompletedAt: '2027-03-01T14:00:00.000Z',
            AlreadyCompleted: false,
        });

        const res = await controller.HandleAction(CREDENTIALING_CARD_ACTIONS.MarkDone, {
            executeAcknowledge,
            onMarkDone,
            onActionCompleted,
            onMarkReadChange,
        });

        expect(res.Handled).toBe(true);
        expect(executeAcknowledge).toHaveBeenCalledWith(NOTIF_ID);
        expect(onMarkDone).not.toHaveBeenCalled();
        expect(onActionCompleted).toHaveBeenCalledWith({ NotificationID: NOTIF_ID });
        expect(onMarkReadChange).toHaveBeenCalledWith({ NotificationID: NOTIF_ID, Unread: false });
        expect(controller.State.Model?.IsResolved).toBe(true);
        expect(controller.State.Busy).toBe(false);
        expect(controller.State.ErrorMessage).toBeNull();
    });

    it('prevents recycled-card race condition when notification changes while executeAcknowledge is in flight', async () => {
        const controller = new CredentialingActionNotificationCardController();
        const secondNotifId = '99999999-9999-4999-8999-999999999999';
        controller.SetNotification(makeNotification({ ID: NOTIF_ID }));

        let resolveAck!: (value: { ActionCompletedAt: string }) => void;
        const executeAcknowledge = vi.fn(
            () =>
                new Promise<{ ActionCompletedAt: string }>((resolve) => {
                    resolveAck = resolve;
                }),
        );

        const inFlight = controller.HandleAction(CREDENTIALING_CARD_ACTIONS.MarkDone, {
            executeAcknowledge,
        });

        // Host recycles the card for a different notification before the first request finishes
        controller.SetNotification(makeNotification({ ID: secondNotifId, Title: 'Second notification' }));
        expect(controller.State.Model?.IsResolved).toBe(false);

        resolveAck({ ActionCompletedAt: '2027-03-01T14:00:00.000Z' });
        await inFlight;

        // The second notification MUST NOT be marked resolved by the first notification's response
        expect(controller.State.Notification?.ID).toBe(secondNotifId);
        expect(controller.State.Model?.IsResolved).toBe(false);
    });

    it('surfaces an error and keeps action retryable when executeAcknowledge fails', async () => {
        const controller = new CredentialingActionNotificationCardController();
        controller.SetNotification(makeNotification());

        const onActionCompleted = vi.fn();
        const executeAcknowledge = vi.fn().mockRejectedValue(new Error('Network offline'));

        const res = await controller.HandleAction(CREDENTIALING_CARD_ACTIONS.MarkDone, {
            executeAcknowledge,
            onActionCompleted,
        });

        expect(res.Handled).toBe(false);
        expect(controller.State.ErrorMessage).toBe('Network offline');
        expect(controller.State.Model?.IsResolved).toBe(false);
        expect(controller.State.Busy).toBe(false);
        expect(onActionCompleted).not.toHaveBeenCalled();
    });
});

describe('CredentialingActionNotificationCardComponent (Angular)', () => {
    function createCardComponent(): CredentialingActionNotificationCardComponent {
        const injector = Injector.create({ providers: [] });
        return runInInjectionContext(injector, () => new CredentialingActionNotificationCardComponent());
    }

    it('emits Navigate with direct deep-link intent and MarkReadChange on Open click', async () => {
        const component = createCardComponent();
        component.Notification = makeNotification();
        component.ngOnChanges();

        const navigated: NotificationNavigationIntent[] = [];
        const readChanges: Array<{ NotificationID: string; Unread: boolean }> = [];
        component.Navigate.subscribe((intent) => navigated.push(intent));
        component.MarkReadChange.subscribe((ev) => readChanges.push(ev));

        await component.OnOpenClick();

        expect(navigated).toHaveLength(1);
        expect(navigated[0]).toMatchObject({
            Kind: 'app-nav',
            ApplicationName: 'Credentialing',
            NavItemLabel: 'Workspace',
            QueryParams: { applicationId: APP_ID, standardId: STD_ID },
        });
        expect(readChanges).toEqual([{ NotificationID: NOTIF_ID, Unread: false }]);
    });

    it('calls AcknowledgeExecutor on Mark Done, resolves the card, and emits ActionCompleted', async () => {
        const component = createCardComponent();
        const ackSpy = vi.fn().mockResolvedValue({ ActionCompletedAt: '2027-03-01T15:00:00.000Z' });
        component.AcknowledgeExecutor = ackSpy;
        component.Notification = makeNotification();
        component.ngOnChanges();

        const completed: Array<{ NotificationID: string }> = [];
        const done: Array<{ NotificationID: string }> = [];
        component.ActionCompleted.subscribe((ev) => completed.push(ev));
        component.MarkDone.subscribe((ev) => done.push(ev));

        await component.OnMarkDoneClick();

        expect(ackSpy).toHaveBeenCalledTimes(1);
        expect(completed).toEqual([{ NotificationID: NOTIF_ID }]);
        expect(done).toEqual([]);
        expect(component.IsResolved).toBe(true);
        expect(component.Model?.Actions.some((a) => a.Key === CREDENTIALING_CARD_ACTIONS.MarkDone)).toBe(false);
    });

    it('registers under both CredentialingBaseNotificationCardComponent and an Edge 10 runtime base class', () => {
        class FakeEdge10BaseNotificationCardComponent {}

        const result = RegisterCredentialingActionNotificationCard(FakeEdge10BaseNotificationCardComponent);
        expect(result).toEqual({ RegisteredLocal: true, RegisteredRuntimeBase: true });

        const localReg = MJGlobal.Instance.ClassFactory.GetRegistration(
            CredentialingBaseNotificationCardComponent,
            CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        );
        const runtimeReg = MJGlobal.Instance.ClassFactory.GetRegistration(
            FakeEdge10BaseNotificationCardComponent,
            CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        );
        expect(localReg?.SubClass).toBe(CredentialingActionNotificationCardComponent);
        expect(runtimeReg?.SubClass).toBe(CredentialingActionNotificationCardComponent);
    });
});
