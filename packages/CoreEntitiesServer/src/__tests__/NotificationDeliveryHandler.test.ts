import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { WorkContext, WorkMessage } from '@memberjunction/work-queue-core';

const { deliverOne, isRegistered } = vi.hoisted(() => ({
    deliverOne: vi.fn<(id: string) => Promise<'Delivered' | 'Failed' | 'Skipped'>>(),
    isRegistered: vi.fn<(name: string) => boolean>(),
}));

vi.mock('../notify/Notifications.js', () => ({ Notifications: { DeliverOne: deliverOne } }));
vi.mock('../services/CredentialingServices.js', () => ({ CredentialingServices: { IsRegistered: isRegistered } }));

import { NotificationDeliveryHandler, type NotificationDeliveryMessage } from '../queue/NotificationDeliveryHandler.js';
import { MakeWorkContext, MakeWorkMessage } from './support/TestDoubles.js';

const ROW = '7F2C9B1E-4A3D-4E5F-9A8B-1C2D3E4F5A6B';

function message(payload: NotificationDeliveryMessage | null): WorkMessage<NotificationDeliveryMessage> {
    return MakeWorkMessage(payload);
}
const context: WorkContext = MakeWorkContext();

describe('NotificationDeliveryHandler', () => {
    beforeEach(() => {
        deliverOne.mockReset();
        isRegistered.mockReset();
        isRegistered.mockReturnValue(true);
    });

    it('completes once the row is delivered, or was already', async () => {
        deliverOne.mockResolvedValueOnce('Delivered').mockResolvedValueOnce('Skipped');
        const handler = new NotificationDeliveryHandler();
        expect((await handler.Handle(message({ NotificationLogID: ROW }), context)).Kind).toBe('Complete');
        expect((await handler.Handle(message({ NotificationLogID: ROW }), context)).Kind).toBe('Complete');
        expect(deliverOne).toHaveBeenCalledWith(ROW);
    });

    it('retries while the send fails and the row is still owed', async () => {
        deliverOne.mockResolvedValue('Failed');
        expect((await new NotificationDeliveryHandler().Handle(message({ NotificationLogID: ROW }), context)).Kind).toBe('Retry');
    });

    it('dead-letters a message that names no row', async () => {
        await expect(new NotificationDeliveryHandler().Handle(message(null), context)).rejects.toThrow('names no notification row');
        await expect(new NotificationDeliveryHandler().Handle(message({ NotificationLogID: 'not-a-uuid' }), context)).rejects.toThrow();
    });
});
