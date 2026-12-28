import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMetadataProvider, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { MakeUser } from './support/TestDoubles.js';

interface StoredSweepRun {
    ID: string;
    StepName: string;
    Slot: string;
    ClaimID: string;
    StartedAt: Date;
    FinishedAt: Date | null;
    Outcome: string | null;
}

const SYSTEM = MakeUser('00000000-0000-4000-8000-000000000001', 'system@example.test');
const rows = new Map<string, StoredSweepRun>();
const locks: string[] = [];

let saveFailureHook: ((row: FakeSweepRunEntity) => Promise<boolean> | boolean) | null = null;

function keyFor(stepName: string, slot: string): string {
    return `${stepName.toLowerCase()}|${slot.toLowerCase()}`;
}

class FakeSweepRunEntity {
    public ID = '';
    public StepName = '';
    public Slot = '';
    public ClaimID = '';
    public StartedAt: Date = new Date(0);
    public FinishedAt: Date | null = null;
    public Outcome: string | null = null;
    public EntityInfo = { Name: CredentialingEntity.SweepRun };
    public LatestResult: { CompleteMessage: string } | null = null;
    private isNew = true;

    public NewRecord(): void {
        this.ID = randomUUID().toUpperCase();
        this.isNew = true;
    }

    public static FromStored(stored: StoredSweepRun): FakeSweepRunEntity {
        const entity = new FakeSweepRunEntity();
        entity.ID = stored.ID;
        entity.StepName = stored.StepName;
        entity.Slot = stored.Slot;
        entity.ClaimID = stored.ClaimID;
        entity.StartedAt = new Date(stored.StartedAt.getTime());
        entity.FinishedAt = stored.FinishedAt != null ? new Date(stored.FinishedAt.getTime()) : null;
        entity.Outcome = stored.Outcome;
        entity.isNew = false;
        return entity;
    }

    public async Save(): Promise<boolean> {
        if (saveFailureHook != null) {
            const proceed = await saveFailureHook(this);
            if (!proceed) {
                return false;
            }
        }
        const key = keyFor(this.StepName, this.Slot);
        const existing = rows.get(key);
        if (this.isNew && existing != null) {
            this.LatestResult = { CompleteMessage: 'Violation of UNIQUE KEY constraint UQ_SweepRun_StepName_Slot.' };
            return false;
        }
        rows.set(key, {
            ID: this.ID,
            StepName: this.StepName,
            Slot: this.Slot,
            ClaimID: this.ClaimID,
            StartedAt: new Date(this.StartedAt.getTime()),
            FinishedAt: this.FinishedAt != null ? new Date(this.FinishedAt.getTime()) : null,
            Outcome: this.Outcome,
        });
        this.isNew = false;
        return true;
    }

    public async Delete(): Promise<boolean> {
        const key = keyFor(this.StepName, this.Slot);
        const existing = rows.get(key);
        if (existing != null && existing.ID === this.ID) {
            rows.delete(key);
        }
        return true;
    }
}

const fakeProviders = vi.hoisted(() => {
    class DatabaseProviderBase {
        public TransactionDepth = 0;
    }
    return { DatabaseProviderBase };
});

vi.mock('@memberjunction/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/core')>();
    return {
        ...actual,
        DatabaseProviderBase: fakeProviders.DatabaseProviderBase,
        RunInEntityTransaction: async <T>(provider: { TransactionDepth?: number }, work: () => Promise<T>): Promise<T> => {
            provider.TransactionDepth = (provider.TransactionDepth ?? 0) + 1;
            try {
                return await work();
            } finally {
                provider.TransactionDepth = (provider.TransactionDepth ?? 1) - 1;
            }
        },
        RunView: {
            FromMetadataProvider: () => ({
                async RunView<T>(params: RunViewParams, _user: UserInfo): Promise<RunViewResult<T>> {
                    if (params.EntityName !== CredentialingEntity.SweepRun) {
                        return {
                            Success: false,
                            Results: [],
                            RowCount: 0,
                            TotalRowCount: 0,
                            ExecutionTime: 0,
                            ErrorMessage: `Unexpected entity ${params.EntityName}`,
                            UserViewRunID: '',
                        };
                    }
                    const filterText = typeof params.ExtraFilter === 'string' ? params.ExtraFilter : '';
                    const match = /StepName = '([^']*)' AND Slot = '([^']*)'/.exec(filterText);
                    if (!match) {
                        return {
                            Success: true,
                            Results: [],
                            RowCount: 0,
                            TotalRowCount: 0,
                            ExecutionTime: 0,
                            ErrorMessage: '',
                            UserViewRunID: '',
                        };
                    }
                    const stepName = match[1].replace(/''/g, "'");
                    const slot = match[2].replace(/''/g, "'");
                    const found = rows.get(keyFor(stepName, slot));
                    const results = found != null ? [FakeSweepRunEntity.FromStored(found)] : [];
                    return {
                        Success: true,
                        Results: results as unknown as T[],
                        RowCount: results.length,
                        TotalRowCount: results.length,
                        ExecutionTime: 0,
                        ErrorMessage: '',
                        UserViewRunID: '',
                    };
                },
            }),
        },
    };
});

vi.mock('@memberjunction/sqlserver-dataprovider', () => {
    class SQLServerDataProvider extends fakeProviders.DatabaseProviderBase {
        public async ExecuteSQL(
            _query: string,
            params: { LockResource: string },
            _options: object,
            _user: UserInfo,
        ): Promise<Array<{ Result: number }>> {
            locks.push(params.LockResource);
            return [{ Result: 0 }];
        }

        public async GetEntityObject<T>(_entityName: string, _user: UserInfo): Promise<T> {
            return new FakeSweepRunEntity() as unknown as T;
        }
    }
    return { SQLServerDataProvider };
});

vi.mock('../guards/SystemUser.js', () => ({
    SystemUser: {
        Get: () => SYSTEM,
    },
}));

const { SQLServerDataProvider } = await import('@memberjunction/sqlserver-dataprovider');
const { CredentialingServices } = await import('../services/CredentialingServices.js');
const { SweepClaims } = await import('../renewal/SweepClaim.js');

const STEP = 'renewal-scores';

function at(iso: string): Date {
    return new Date(iso);
}

beforeEach(() => {
    rows.clear();
    locks.length = 0;
    saveFailureHook = null;
    CredentialingServices.Register({
        Providers: {
            Create: async () => new SQLServerDataProvider() as unknown as IMetadataProvider,
            Release: async () => undefined,
        },
    });
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('SweepClaims run markers (StartRun / EndRun)', () => {
    it('a second start is refused while the first runs', async () => {
        const first = await SweepClaims.StartRun(STEP, at('2026-12-26T05:30:00Z'));
        expect(first).not.toBeNull();
        expect(first?.StepName).toBe(STEP);
        expect(first?.Slot).toBe('running');
        expect(locks).toContain(`cred-sweep-slot:${STEP}:running`);

        const second = await SweepClaims.StartRun(STEP, at('2026-12-26T05:31:00Z'));
        expect(second).toBeNull();
    });

    it('a start after EndRun succeeds in the same hour', async () => {
        const first = await SweepClaims.StartRun(STEP, at('2026-12-26T05:30:00Z'));
        expect(first).not.toBeNull();

        await SweepClaims.EndRun(first!);
        expect(rows.size).toBe(0);

        const second = await SweepClaims.StartRun(STEP, at('2026-12-26T05:35:00Z'));
        expect(second).not.toBeNull();
        expect(second?.ClaimID).not.toBe(first?.ClaimID);
    });

    it('a run started at 05:59 still blocks one at 06:00', async () => {
        const first = await SweepClaims.StartRun(STEP, at('2026-12-26T05:59:00Z'));
        expect(first).not.toBeNull();

        const nextHour = await SweepClaims.StartRun(STEP, at('2026-12-26T06:00:00Z'));
        expect(nextHour).toBeNull();
    });

    it('a marker older than 2 hours is replaced', async () => {
        const first = await SweepClaims.StartRun(STEP, at('2026-12-26T05:00:00Z'));
        expect(first).not.toBeNull();

        // Still younger than 2 hours: blocked
        const at119Min = await SweepClaims.StartRun(STEP, at('2026-12-26T06:59:00Z'));
        expect(at119Min).toBeNull();

        // Older than 2 hours: stale row deleted and replaced
        const replacement = await SweepClaims.StartRun(STEP, at('2026-12-26T07:01:00Z'));
        expect(replacement).not.toBeNull();
        expect(replacement?.ClaimID).not.toBe(first?.ClaimID);
        expect(rows.size).toBe(1);
        expect(rows.get(keyFor(STEP, 'running'))?.ClaimID).toBe(replacement?.ClaimID);
    });

    it("EndRun leaves another server's marker alone", async () => {
        const first = await SweepClaims.StartRun(STEP, at('2026-12-26T05:00:00Z'));
        expect(first).not.toBeNull();

        // Server B replaces the stale marker after 2 hours
        const second = await SweepClaims.StartRun(STEP, at('2026-12-26T07:05:00Z'));
        expect(second).not.toBeNull();
        expect(second?.ClaimID).not.toBe(first?.ClaimID);

        // Server A finishes late and calls EndRun with its stale handle
        await SweepClaims.EndRun(first!);

        // Server B's marker is still present and blocks a third caller
        expect(rows.get(keyFor(STEP, 'running'))?.ClaimID).toBe(second?.ClaimID);
        const third = await SweepClaims.StartRun(STEP, at('2026-12-26T07:06:00Z'));
        expect(third).toBeNull();

        // Server B ends its own run and clears the marker
        await SweepClaims.EndRun(second!);
        expect(rows.size).toBe(0);
    });

    it('returns null when the unique pair refuses an insert and a re-read finds an active marker', async () => {
        // Simulate a concurrent server inserting the row just before Save runs
        saveFailureHook = (entity) => {
            rows.set(keyFor(STEP, 'running'), {
                ID: randomUUID().toUpperCase(),
                StepName: STEP,
                Slot: 'running',
                ClaimID: randomUUID().toUpperCase(),
                StartedAt: at('2026-12-26T05:30:00Z'),
                FinishedAt: null,
                Outcome: null,
            });
            entity.LatestResult = { CompleteMessage: 'Violation of UNIQUE KEY constraint UQ_SweepRun_StepName_Slot.' };
            return false;
        };

        const handle = await SweepClaims.StartRun(STEP, at('2026-12-26T05:30:00Z'));
        expect(handle).toBeNull();
    });

    it('throws when saving fails and no marker exists in the database', async () => {
        saveFailureHook = (entity) => {
            entity.LatestResult = { CompleteMessage: 'Database connection lost.' };
            return false;
        };

        await expect(SweepClaims.StartRun(STEP, at('2026-12-26T05:30:00Z'))).rejects.toThrow('Database connection lost.');
    });
});
