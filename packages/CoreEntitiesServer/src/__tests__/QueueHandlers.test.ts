import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { WorkContext, WorkMessage } from '@memberjunction/work-queue-core';
import type { RunCandidate } from '../review/ReviewRunData.js';
import type { RunDelivery, RunDeliveryResult } from '../review/ReviewRunWorker.js';
import type { ReadingDelivery, ReadingDeliveryResult } from '../reading/ReadingWorker.js';

const { deliverRun, deliverReading, isRegistered } = vi.hoisted(() => ({
    deliverRun: vi.fn<(candidate: RunCandidate, delivery: RunDelivery) => Promise<RunDeliveryResult>>(),
    deliverReading: vi.fn<(documentID: string, delivery: ReadingDelivery) => Promise<ReadingDeliveryResult>>(),
    isRegistered: vi.fn<(name: string) => boolean>(),
}));

vi.mock('../review/ReviewRunQueue.js', () => ({ ReviewRunQueue: { Deliver: deliverRun } }));
vi.mock('../reading/ReadingQueue.js', () => ({ ReadingQueue: { Deliver: deliverReading } }));
vi.mock('../services/CredentialingServices.js', () => ({ CredentialingServices: { IsRegistered: isRegistered } }));

import { ReviewRunHandler } from '../queue/ReviewRunHandler.js';
import { ReadingHandler } from '../queue/ReadingHandler.js';
import type { ReviewRunMessage } from '../review/ReviewRunMessages.js';
import type { ReadingMessage } from '../reading/ReadingMessages.js';
import { MakeWorkContext, MakeWorkMessage } from './support/TestDoubles.js';

const RUN = '7F2C9B1E-4A3D-4E5F-9A8B-1C2D3E4F5A6B';
const APP = '1F2C9B1E-4A3D-4E5F-9A8B-1C2D3E4F5A6C';
const DOC = '2F2C9B1E-4A3D-4E5F-9A8B-1C2D3E4F5A6D';
const SUBJECT = '3F2C9B1E-4A3D-4E5F-9A8B-1C2D3E4F5A6E';

function message<T extends ReviewRunMessage | ReadingMessage>(payload: T | null): WorkMessage<T> {
    return MakeWorkMessage(payload);
}

function context(attempt: number, maxAttempts = 3): WorkContext {
    const log = { Info: vi.fn(), Warn: vi.fn(), Error: vi.fn() };
    return MakeWorkContext(attempt, maxAttempts, log);
}

describe('ReviewRunHandler', () => {
    beforeEach(() => {
        deliverRun.mockReset();
        isRegistered.mockReset();
        isRegistered.mockReturnValue(true);
    });

    it('passes the queue\'s attempt to the worker and completes once the run ended or had nothing to do', async () => {
        deliverRun.mockResolvedValueOnce({ Kind: 'Done', Status: 'Complete' }).mockResolvedValueOnce({ Kind: 'NoOp', Reason: 'Finished' });
        const handler = new ReviewRunHandler();
        expect((await handler.Handle(message({ ReviewRunID: RUN, ApplicationID: APP }), context(1))).Kind).toBe('Complete');
        expect((await handler.Handle(message({ ReviewRunID: RUN, ApplicationID: APP }), context(2))).Kind).toBe('Complete');
        expect(deliverRun.mock.calls[1][0]).toEqual({ ID: RUN, ApplicationID: APP });
        expect(deliverRun.mock.calls[1][1]).toMatchObject({ Attempt: 2, MaxAttempts: 3 });
    });

    it('answers the worker\'s retry with its delay', async () => {
        deliverRun.mockResolvedValue({ Kind: 'Retry', Reason: 'r', DelaySeconds: 600 });
        expect(await new ReviewRunHandler().Handle(message({ ReviewRunID: RUN, ApplicationID: APP }), context(1))).toEqual({ Kind: 'Retry', Reason: 'r', DelaySeconds: 600 });
    });

    it('dead-letters a message that names no run', async () => {
        await expect(new ReviewRunHandler().Handle(message<ReviewRunMessage>(null), context(1))).rejects.toThrow('names no review run');
        await expect(new ReviewRunHandler().Handle(message({ ReviewRunID: 'x', ApplicationID: APP }), context(1))).rejects.toThrow();
    });
});

describe('ReadingHandler', () => {
    beforeEach(() => {
        deliverReading.mockReset();
        isRegistered.mockReset();
        isRegistered.mockReturnValue(true);
    });

    it('completes a finished reading and retries a failed attempt with its delay', async () => {
        deliverReading.mockResolvedValueOnce({ Kind: 'Done', Status: 'Complete' }).mockResolvedValueOnce({ Kind: 'Retry', Reason: 'r', DelaySeconds: 1200 });
        const handler = new ReadingHandler();
        expect((await handler.Handle(message({ EvidenceDocumentID: DOC, SubjectID: SUBJECT }), context(1))).Kind).toBe('Complete');
        expect(await handler.Handle(message({ EvidenceDocumentID: DOC, SubjectID: SUBJECT }), context(2))).toEqual({ Kind: 'Retry', Reason: 'r', DelaySeconds: 1200 });
        expect(deliverReading).toHaveBeenCalledWith(DOC, { Attempt: 2, MaxAttempts: 3 });
    });

    it('dead-letters a message that names no document', async () => {
        await expect(new ReadingHandler().Handle(message<ReadingMessage>(null), context(1))).rejects.toThrow('names no evidence document');
    });
});
