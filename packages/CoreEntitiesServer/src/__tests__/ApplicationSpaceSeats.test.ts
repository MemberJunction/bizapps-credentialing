import { describe, expect, it } from 'vitest';
import { ApplicationSpaceSeats, type UnseatedSpaces } from '../collaboration/ApplicationSpaceSeats.js';

class FakeUnseatedSpaces implements UnseatedSpaces {
    public readonly Enqueued: string[] = [];

    public constructor(private readonly ids: string[]) {}

    public ApplicationIDs(): Promise<string[]> {
        return Promise.resolve(this.ids);
    }

    public EnqueueReconcile(applicationID: string): Promise<void> {
        this.Enqueued.push(applicationID);
        return Promise.resolve();
    }
}

describe('ApplicationSpaceSeats.SeatUnseated', () => {
    it('enqueues the roster reconcile once for each application space nobody is seated on', async () => {
        const data = new FakeUnseatedSpaces(['APP-1', 'APP-2']);

        const count = await ApplicationSpaceSeats.SeatUnseated(data);

        expect(count).toBe(2);
        expect(data.Enqueued).toEqual(['APP-1', 'APP-2']);
    });

    it('enqueues nothing when every application space is seated', async () => {
        const data = new FakeUnseatedSpaces([]);

        const count = await ApplicationSpaceSeats.SeatUnseated(data);

        expect(count).toBe(0);
        expect(data.Enqueued).toEqual([]);
    });
});
