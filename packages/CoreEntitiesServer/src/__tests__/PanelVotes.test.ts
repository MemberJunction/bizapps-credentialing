import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CREDENTIALING_AUTOMATION_ROLE,
    CredentialingEntity,
    NOT_FOUND_REASON,
} from '@mj-biz-apps/credentialing-core';
import { BasePanelVoteProvider } from '../panel/BasePanelVoteProvider.js';
import { PanelVotes } from '../panel/PanelVotes.js';
import { UUIDsEqual } from '@memberjunction/global';
import { EntityInfo, UserInfo } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';

const APP_ID = '10000000-0000-0000-0000-000000000001';
const SUBJ_ID = '20000000-0000-0000-0000-000000000001';
const VER_ID = '30000000-0000-0000-0000-000000000001';
const PROG_ID = '40000000-0000-0000-0000-000000000001';
const COMM_ID = '50000000-0000-0000-0000-000000000001';
const SC_ID = '60000000-0000-0000-0000-000000000001';
const PERSON_A = '70000000-0000-0000-0000-000000000001';
const PERSON_B = '70000000-0000-0000-0000-000000000002';
const USER_A = '80000000-0000-0000-0000-000000000001';
const USER_B = '80000000-0000-0000-0000-000000000002';
const SYSTEM = new UserInfo(null, { ID: '90000000-0000-0000-0000-000000000001', Email: 'system@example.test', UserRoles: [] });
const AUTO = new UserInfo(null, {
    ID: '90000000-0000-0000-0000-000000000002',
    Email: 'auto@example.test',
    UserRoles: [{ Role: CREDENTIALING_AUTOMATION_ROLE }],
});
const OTHER_USER = new UserInfo(null, { ID: '90000000-0000-0000-0000-000000000003', Email: 'staff@example.test', UserRoles: [] });

interface FakeVoteRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    ProviderName: string;
    ExternalElectionID: string;
    Status: 'Open' | 'Passed' | 'Failed' | 'Tied' | 'Void';
    OpenedAt: Date;
    RecordedAt: Date | null;
    EntityInfo: { Name: string };
    LatestResult: { CompleteMessage: string };
    NewRecord: () => void;
    Save: () => Promise<boolean>;
}

const state = {
    appStatus: 'Committee' as 'Committee' | 'Withdrawn' | 'Closed' | 'Decided',
    appHistorical: false,
    decisionMode: 'Panel Vote' as 'Passive Window' | 'Panel Vote',
    threshold: 'Majority' as 'Majority' | 'Two Thirds' | 'Unanimous',
    latestChangeID: SC_ID,
    stageChangeToStatus: 'Committee',
    memberships: [{ PersonID: PERSON_A }, { PersonID: PERSON_B }],
    conflictedUserIDs: new Set<string>(),
    usersByPerson: new Map<string, string>([
        [PERSON_A.toLowerCase(), USER_A],
        [PERSON_B.toLowerCase(), USER_B],
    ]),
    votes: [] as FakeVoteRow[],
    queuedNotifications: [] as Array<Record<string, unknown>>,
    locksTaken: [] as string[],
};

function makeVoteEntity(seed?: Partial<FakeVoteRow>): FakeVoteRow {
    const row: FakeVoteRow = {
        ID: seed?.ID ?? `V0000000-0000-0000-0000-00000000000${state.votes.length + 1}`,
        ApplicationID: seed?.ApplicationID ?? APP_ID,
        SubjectID: seed?.SubjectID ?? SUBJ_ID,
        ProviderName: seed?.ProviderName ?? 'Fixture Provider',
        ExternalElectionID: seed?.ExternalElectionID ?? '',
        Status: seed?.Status ?? 'Open',
        OpenedAt: seed?.OpenedAt ?? new Date('2026-12-01T00:00:00Z'),
        RecordedAt: seed?.RecordedAt ?? null,
        EntityInfo: { Name: CredentialingEntity.PanelVote },
        LatestResult: { CompleteMessage: '' },
        NewRecord: () => {},
        Save: async () => {
            const idx = state.votes.findIndex((v) => UUIDsEqual(v.ID, row.ID));
            if (idx >= 0) {
                state.votes[idx] = row;
            } else {
                state.votes.push(row);
            }
            return true;
        },
    };
    return row;
}

class MemoryPanelProvider extends BasePanelVoteProvider {
    public readonly Name = 'Memory Panel Provider';
    public readonly OpenedCalls: Array<{
        ApplicationID: string;
        IdempotencyKey: string;
        Title: string;
        VoterPersonIDs: readonly string[];
        Threshold: 'Majority' | 'Two Thirds' | 'Unanimous';
        ClosesAt: Date;
    }> = [];
    public readonly VoidedIDs: string[] = [];
    private byKey = new Map<string, string>();
    private nextSeq = 1;

    public async Open(input: {
        ApplicationID: string;
        IdempotencyKey: string;
        Title: string;
        VoterPersonIDs: readonly string[];
        Threshold: 'Majority' | 'Two Thirds' | 'Unanimous';
        ClosesAt: Date;
    }): Promise<{ ExternalElectionID: string }> {
        this.OpenedCalls.push(input);
        let existing = this.byKey.get(input.IdempotencyKey);
        if (existing == null) {
            existing = `ELEC-${this.nextSeq++}`;
            this.byKey.set(input.IdempotencyKey, existing);
        }
        return { ExternalElectionID: existing };
    }

    public async Void(externalElectionID: string): Promise<void> {
        this.VoidedIDs.push(externalElectionID);
    }

    public async Turnout(): Promise<{ Cast: number; Eligible: number }> {
        return { Cast: 0, Eligible: 0 };
    }

    public async CloseAndCertify(): Promise<void> {}
}

vi.mock('@memberjunction/global', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/global')>();
    return {
        ...actual,
        MJGlobal: {
            Instance: {
                ClassFactory: {
                    GetRegistration: vi.fn(() => null),
                    CreateInstance: vi.fn(() => null),
                },
            },
        },
    };
});

vi.mock('@memberjunction/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/core')>();
    return {
        ...actual,
        RunView: {
            FromMetadataProvider: () => ({
                RunView: async (params: { EntityName: string; ExtraFilter?: string }) => {
                    switch (params.EntityName) {
                        case 'Committees: Memberships':
                            return { Success: true, Results: state.memberships };
                        case CredentialingEntity.ApplicationStageChange:
                            if ((params.ExtraFilter ?? '').includes(`ID = '`)) {
                                return {
                                    Success: true,
                                    Results: [
                                        {
                                            ID: SC_ID,
                                            ApplicationID: APP_ID,
                                            SubjectID: SUBJ_ID,
                                            ToStatus: state.stageChangeToStatus,
                                        },
                                    ],
                                };
                            }
                            return { Success: true, Results: [{ ID: state.latestChangeID }] };
                        case CredentialingEntity.Application:
                            return {
                                Success: true,
                                Results: [
                                    {
                                        ID: APP_ID,
                                        SubjectID: SUBJ_ID,
                                        ProgramVersionID: VER_ID,
                                        Status: state.appStatus,
                                        IsHistorical: state.appHistorical,
                                        CommitteeWindowClosesAt: new Date('2026-12-08T12:00:00Z'),
                                    },
                                ],
                            };
                        case CredentialingEntity.ProgramVersion:
                            return {
                                Success: true,
                                Results: [
                                    {
                                        ID: VER_ID,
                                        ProgramID: PROG_ID,
                                        CommitteeID: COMM_ID,
                                        DecisionMode: state.decisionMode,
                                        PanelVoteThreshold: state.threshold,
                                        PassiveApprovalWindowDays: 7,
                                    },
                                ],
                            };
                        case CredentialingEntity.Subject:
                            return { Success: true, Results: [{ ID: SUBJ_ID, DisplayName: 'Apex Lab' }] };
                        case CredentialingEntity.Program:
                            return { Success: true, Results: [{ ID: PROG_ID, Name: 'ISO 17025' }] };
                        case CredentialingEntity.PanelVote: {
                            const filter = params.ExtraFilter ?? '';
                            if (filter.includes("Status = 'Open'")) {
                                return { Success: true, Results: state.votes.filter((v) => v.Status === 'Open') };
                            }
                            const match = /ExternalElectionID = N'([^']+)'/.exec(filter);
                            if (match != null) {
                                return {
                                    Success: true,
                                    Results: state.votes.filter((v) => UUIDsEqual(v.ExternalElectionID, match[1])),
                                };
                            }
                            return { Success: true, Results: state.votes };
                        }
                        default:
                            return { Success: false, Results: [], ErrorMessage: `unexpected entity ${params.EntityName}` };
                    }
                },
            }),
        },
    };
});

vi.mock('../guards/SystemUser.js', () => ({
    SystemUser: { Get: () => SYSTEM },
}));

vi.mock('../guards/AuthoringLock.js', () => ({
    AuthoringLock: {
        ForSubject: async (id: string) => {
            state.locksTaken.push(`subject:${id}`);
        },
        ForApplication: async (id: string) => {
            state.locksTaken.push(`app:${id}`);
        },
    },
}));

vi.mock('../guards/ReviewAccess.js', () => ({
    ReviewAccess: {
        ConflictedUserIDs: async () => state.conflictedUserIDs,
    },
}));

vi.mock('../guards/PersonUserLink.js', () => ({
    PersonUserLink: {
        UserIDsForPeople: async (personIDs: readonly string[]) => {
            const out = new Map<string, string>();
            for (const id of personIDs) {
                const u = state.usersByPerson.get(id.toLowerCase());
                if (u != null) {
                    out.set(id.toLowerCase(), u);
                }
            }
            return out;
        },
    },
}));

vi.mock('../notify/Notifications.js', () => ({
    Notifications: {
        Queue: async (_scope: unknown, entry: Record<string, unknown>) => {
            state.queuedNotifications.push(entry);
        },
    },
}));

vi.mock('../operations/OperationWrite.js', () => ({
    OperationWrite: {
        Run: async <T>(_provider: unknown, work: (scope: { Save: (rec: FakeVoteRow) => Promise<void> }) => Promise<T>) => {
            const staged: FakeVoteRow[] = [];
            const result = await work({
                Save: async (rec: FakeVoteRow) => {
                    staged.push(rec);
                },
            });
            for (const rec of staged) {
                const idx = state.votes.findIndex((v) => UUIDsEqual(v.ID, rec.ID));
                if (idx >= 0) {
                    state.votes[idx] = rec;
                } else {
                    state.votes.push(rec);
                }
            }
            return result;
        },
    },
}));

vi.mock('../operations/OperationSupport.js', () => ({
    OperationSupport: {
        HoldsRole: (user: { UserRoles?: Array<{ Role: string }> }, role: string) =>
            (user.UserRoles ?? []).some((r) => r.Role === role),
        Refuse: (message: string) => {
            throw new Error(`REFUSED:${message}`);
        },
        NewRecord: async () => makeVoteEntity(),
        InTransaction: async <T>(_provider: unknown, work: () => Promise<T>) => work(),
    },
}));

/** The provider knows Committees' Terms entity, whose view the roster read names. */
const fakeProvider = new EntitiesOnlyProvider([new EntityInfo({ Name: 'Committees: Terms', SchemaName: '__mj_BizAppsCommittees', BaseView: 'vwTerms' })]);

describe('PanelVotes', () => {
    beforeEach(() => {
        state.appStatus = 'Committee';
        state.appHistorical = false;
        state.decisionMode = 'Panel Vote';
        state.threshold = 'Majority';
        state.latestChangeID = SC_ID;
        state.stageChangeToStatus = 'Committee';
        state.memberships = [{ PersonID: PERSON_A }, { PersonID: PERSON_B }];
        state.conflictedUserIDs = new Set();
        state.votes = [];
        state.queuedNotifications = [];
        state.locksTaken = [];
        PanelVotes.Seams.OverrideProvider = undefined;
        PanelVotes.Seams.AfterOpenBeforeInsert = undefined;
        PanelVotes.Seams.AfterOpenFail = undefined;
    });

    it('reports no provider registered by default and detects a seam provider', () => {
        expect(PanelVotes.IsProviderRegistered()).toBe(false);
        expect(PanelVotes.GetProvider()).toBeNull();

        const mem = new MemoryPanelProvider();
        PanelVotes.Seams.OverrideProvider = mem;
        expect(PanelVotes.IsProviderRegistered()).toBe(true);
        expect(PanelVotes.GetProvider()).toBe(mem);
    });

    it('filters conflicted committee members out of GetRoster', async () => {
        state.conflictedUserIDs = new Set([USER_A.toLowerCase()]);
        const roster = await PanelVotes.GetRoster(SUBJ_ID, COMM_ID, fakeProvider);
        expect(roster).toEqual([PERSON_B]);
    });

    it('opens one election with idempotency key and avoids creating a second on retry', async () => {
        const mem = new MemoryPanelProvider();
        PanelVotes.Seams.OverrideProvider = mem;
        PanelVotes.Seams.AfterOpenFail = () => {
            PanelVotes.Seams.AfterOpenFail = undefined;
            throw new Error('simulated crash');
        };

        await expect(PanelVotes.OpenForStageChange(SC_ID, fakeProvider, AUTO)).rejects.toThrow(
            'simulated crash',
        );
        expect(state.votes).toHaveLength(0);

        const second = await PanelVotes.OpenForStageChange(SC_ID, fakeProvider, AUTO);
        expect(second).toMatchObject({ Outcome: 'Opened', ExternalElectionID: 'ELEC-1' });
        expect(mem.OpenedCalls).toHaveLength(2);
        expect(mem.OpenedCalls[0].IdempotencyKey).toBe(SC_ID);
        expect(mem.OpenedCalls[1].IdempotencyKey).toBe(SC_ID);
        expect(state.votes).toHaveLength(1);
    });

    it('notifies staff and opens no election when the roster has no unconflicted voters', async () => {
        const mem = new MemoryPanelProvider();
        PanelVotes.Seams.OverrideProvider = mem;
        state.conflictedUserIDs = new Set([USER_A.toLowerCase(), USER_B.toLowerCase()]);

        const res = await PanelVotes.OpenForStageChange(SC_ID, fakeProvider, AUTO);
        expect(res).toEqual({ Outcome: 'EmptyRoster' });
        expect(mem.OpenedCalls).toHaveLength(0);
        expect(state.votes).toHaveLength(0);
        expect(state.queuedNotifications).toHaveLength(1);
        expect(state.queuedNotifications[0]).toMatchObject({ Kind: 'Panel vote empty roster', ApplicationID: APP_ID });
    });

    it('voids an election opened before withdrawal interleaved prior to insert', async () => {
        const mem = new MemoryPanelProvider();
        PanelVotes.Seams.OverrideProvider = mem;
        PanelVotes.Seams.AfterOpenBeforeInsert = () => {
            state.appStatus = 'Withdrawn';
        };

        const res = await PanelVotes.OpenForStageChange(SC_ID, fakeProvider, AUTO);
        expect(res).toEqual({ Outcome: 'VoidedAfterRace', ExternalElectionID: 'ELEC-1' });
        expect(mem.VoidedIDs).toEqual(['ELEC-1']);
        expect(state.votes).toHaveLength(0);
    });

    it('records result once (idempotent), notifies staff on Failed/Tied, and ignores non-Committee or Void', async () => {
        state.votes.push(makeVoteEntity({ ExternalElectionID: 'ELEC-1', Status: 'Open' }));

        await expect(
            PanelVotes.RecordResult(
                { ApplicationID: APP_ID, ExternalElectionID: 'ELEC-1', Result: 'Failed' },
                OTHER_USER,
                fakeProvider,
            ),
        ).rejects.toThrow(`REFUSED:${NOT_FOUND_REASON}`);

        await PanelVotes.RecordResult(
            { ApplicationID: APP_ID, ExternalElectionID: 'ELEC-1', Result: 'Failed' },
            SYSTEM,
            fakeProvider,
        );
        expect(state.votes[0].Status).toBe('Failed');
        expect(state.queuedNotifications).toHaveLength(1);
        expect(state.queuedNotifications[0]).toMatchObject({ Kind: 'Panel vote did not pass', Result: 'Failed' });

        // Second call is a no-op
        await PanelVotes.RecordResult(
            { ApplicationID: APP_ID, ExternalElectionID: 'ELEC-1', Result: 'Passed' },
            SYSTEM,
            fakeProvider,
        );
        expect(state.votes[0].Status).toBe('Failed');
        expect(state.queuedNotifications).toHaveLength(1);

        // Non-Committee ignores open vote update
        state.votes[0].Status = 'Open';
        state.appStatus = 'Withdrawn';
        await PanelVotes.RecordResult(
            { ApplicationID: APP_ID, ExternalElectionID: 'ELEC-1', Result: 'Passed' },
            SYSTEM,
            fakeProvider,
        );
        expect(state.votes[0].Status).toBe('Open');
    });

    it('voids open panel votes on Withdrawn applications and notifies provider.Void', async () => {
        const mem = new MemoryPanelProvider();
        PanelVotes.Seams.OverrideProvider = mem;
        state.appStatus = 'Withdrawn';
        state.votes.push(makeVoteEntity({ ExternalElectionID: 'ELEC-7', Status: 'Open' }));

        const count = await PanelVotes.VoidOpenForApplication(APP_ID, fakeProvider, SYSTEM);
        expect(count).toBe(1);
        expect(mem.VoidedIDs).toEqual(['ELEC-7']);
        expect(state.votes[0].Status).toBe('Void');
    });
});
