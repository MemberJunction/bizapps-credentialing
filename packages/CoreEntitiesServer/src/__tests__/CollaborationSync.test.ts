import { describe, expect, it } from 'vitest';
import type { ApplicationStatus, CurrentSeat } from '@mj-biz-apps/credentialing-core';
import {
    CollaborationSyncWorker,
    ORGANIZATION_SUPERSEDED_CHECK_EVERY,
    type CollaborationSpaceHandle,
    type CollaborationSyncData,
    type CollaborationSyncUnit,
    type ReconcileApplicationState,
} from '../collaboration/CollaborationSync.js';
import { UUIDsEqual } from '@memberjunction/global';

interface FakeWorld {
    ApplicationID: string;
    ApplicationStatus: ApplicationStatus;
    IsHistorical: boolean;
    SubmittedAt: Date | null;
    StaffUserIDs: string[];
    ContactUserIDs: string[];
    Reviewers: ReconcileApplicationState['Reviewers'][number][];
    Teams: ReconcileApplicationState['Teams'][number][];
    ConflictedUserIDs: Set<string>;
    Spaces: {
        application: CollaborationSpaceHandle | null;
        'review-panel': CollaborationSpaceHandle | null;
    };
    TeamSpaces: Record<string, CollaborationSpaceHandle | null>;
    Seats: CurrentSeat[];
    EnsureSpaceThrowsOnce?: Set<string>;
    Log: string[];
}

function appSpace(overrides: Partial<CollaborationSpaceHandle> = {}): CollaborationSpaceHandle {
    return { SpaceID: 'APP-1', SpaceKey: 'application', ClosedAt: null, OwnerSeatStatus: 'Active', ...overrides };
}

function panelSpace(overrides: Partial<CollaborationSpaceHandle> = {}): CollaborationSpaceHandle {
    return { SpaceID: 'SPACE-review-panel', SpaceKey: 'review-panel', ClosedAt: null, OwnerSeatStatus: 'Active', ...overrides };
}

function teamSpace(teamID: string, overrides: Partial<CollaborationSpaceHandle> = {}): CollaborationSpaceHandle {
    return { SpaceID: teamID, SpaceKey: `team:${teamID}`, ClosedAt: null, OwnerSeatStatus: 'Active', ...overrides };
}

function seat(spaceKey: string, userID: string, roleCode = 'member', status: CurrentSeat['Status'] = 'Active', syncSource: string | null = 'credentialing'): CurrentSeat {
    return { SpaceKey: spaceKey, UserID: userID, RoleCode: roleCode, Status: status, SyncSource: syncSource };
}

function makeWorld(overrides: Partial<FakeWorld> = {}): FakeWorld {
    return {
        ApplicationID: 'APP-1',
        ApplicationStatus: 'Submitted',
        IsHistorical: false,
        SubmittedAt: new Date('2026-11-20T00:00:00Z'),
        StaffUserIDs: ['STAFF-1'],
        ContactUserIDs: [],
        Reviewers: [],
        Teams: [],
        ConflictedUserIDs: new Set<string>(),
        // Under IS-A an application's space is its own record: it exists from the application's first save.
        Spaces: { application: appSpace(), 'review-panel': null },
        TeamSpaces: {},
        Seats: [],
        Log: [],
        ...overrides,
    };
}

function findSpaceByKey(world: FakeWorld, spaceKey: string): CollaborationSpaceHandle | null {
    if (spaceKey === 'application') return world.Spaces.application;
    if (spaceKey === 'review-panel') return world.Spaces['review-panel'];
    return world.TeamSpaces[spaceKey] ?? null;
}

function allSpaceHandles(world: FakeWorld): CollaborationSpaceHandle[] {
    const list: CollaborationSpaceHandle[] = [];
    if (world.Spaces.application) list.push(world.Spaces.application);
    if (world.Spaces['review-panel']) list.push(world.Spaces['review-panel']);
    for (const h of Object.values(world.TeamSpaces)) {
        if (h) list.push(h);
    }
    return list;
}

function setSpaceByKey(world: FakeWorld, spaceKey: string, handle: CollaborationSpaceHandle): void {
    if (spaceKey === 'application') {
        world.Spaces.application = handle;
    } else if (spaceKey === 'review-panel') {
        world.Spaces['review-panel'] = handle;
    } else {
        world.TeamSpaces[spaceKey] = handle;
    }
}

function makeData(world: FakeWorld, orgApps: Record<string, string[]> = {}): CollaborationSyncData {
    const unit: CollaborationSyncUnit = {
        async Read(): Promise<ReconcileApplicationState | null> {
            const teamSpaces: Record<string, CollaborationSpaceHandle | null> = {};
            for (const [k, v] of Object.entries(world.TeamSpaces)) {
                teamSpaces[k] = v ? { ...v } : null;
            }
            return {
                ApplicationID: world.ApplicationID,
                ApplicationStatus: world.ApplicationStatus,
                IsHistorical: world.IsHistorical,
                SubmittedAt: world.SubmittedAt,
                SubjectID: 'SUB-1',
                SubjectDisplayName: 'Acme Health',
                ProgramName: 'Accreditation',
                AccreditingOrganizationID: 'ORG-1',
                StaffUserIDs: [...world.StaffUserIDs],
                ContactUserIDs: [...world.ContactUserIDs],
                Reviewers: world.Reviewers.map((r) => ({ ...r })),
                Teams: world.Teams.map((t) => ({ ...t })),
                ConflictedUserIDs: new Set(world.ConflictedUserIDs),
                Spaces: {
                    application: world.Spaces.application ? { ...world.Spaces.application } : null,
                    'review-panel': world.Spaces['review-panel'] ? { ...world.Spaces['review-panel'] } : null,
                },
                TeamSpaces: teamSpaces,
                CurrentSeats: world.Seats.map((s) => ({ ...s })),
            };
        },
        async EnsureReviewPanel(): Promise<CollaborationSpaceHandle> {
            const spaceKey = 'review-panel';
            world.Log.push(`ensure-space:${spaceKey}`);
            if (world.Spaces.application?.OwnerSeatStatus !== 'Active') {
                throw new Error('Space change refused: only an owner of the parent may create a space under it.');
            }
            if (world.EnsureSpaceThrowsOnce?.has(spaceKey)) {
                world.EnsureSpaceThrowsOnce.delete(spaceKey);
                // Simulate another concurrent writer having just created the panel and its anchor.
                setSpaceByKey(world, spaceKey, panelSpace({ OwnerSeatStatus: null }));
                throw new Error('Violation of UNIQUE KEY constraint UQ_SpaceAnchor_PrimaryPerType');
            }
            if (!findSpaceByKey(world, spaceKey)) {
                world.Log.push(`create-space:${spaceKey}`);
                setSpaceByKey(world, spaceKey, panelSpace({ OwnerSeatStatus: null }));
            }
            return { ...findSpaceByKey(world, spaceKey)! };
        },
        async EnsureSystemOwnerSeat(spaceID): Promise<void> {
            world.Log.push(`ensure-owner:${spaceID}`);
            const entry = allSpaceHandles(world).find((s) => UUIDsEqual(s.SpaceID, spaceID));
            if (entry) {
                entry.OwnerSeatStatus = 'Active';
            }
        },
        async AddSeat(spaceID, userID, roleCode): Promise<void> {
            const handle = allSpaceHandles(world).find((s) => UUIDsEqual(s.SpaceID, spaceID));
            const spaceKey = handle?.SpaceKey;
            if (!spaceKey) throw new Error(`Unknown space ${spaceID}`);
            if (handle.OwnerSeatStatus !== 'Active') {
                throw new Error(`Owner seat must be Active before adding ${userID} to ${spaceID}`);
            }
            world.Log.push(`add-seat:${spaceKey}:${userID}:${roleCode}`);
            const existing = world.Seats.find((s) => s.SpaceKey === spaceKey && UUIDsEqual(s.UserID, userID));
            if (existing) {
                existing.Status = 'Active';
                existing.RoleCode = roleCode;
                existing.SyncSource = 'credentialing';
            } else {
                world.Seats.push(seat(spaceKey, userID, roleCode));
            }
        },
        async RemoveSeat(spaceID, userID): Promise<void> {
            const handle = allSpaceHandles(world).find((s) => UUIDsEqual(s.SpaceID, spaceID));
            const spaceKey = handle?.SpaceKey;
            if (!spaceKey) throw new Error(`Unknown space ${spaceID}`);
            world.Log.push(`remove-seat:${spaceKey}:${userID}`);
            const existing = world.Seats.find((s) => s.SpaceKey === spaceKey && UUIDsEqual(s.UserID, userID));
            if (existing) {
                existing.Status = 'Removed';
            }
        },
        async CloseSpace(spaceID, closedAt): Promise<void> {
            const handle = allSpaceHandles(world).find((s) => UUIDsEqual(s.SpaceID, spaceID));
            const spaceKey = handle?.SpaceKey;
            if (!spaceKey) throw new Error(`Unknown space ${spaceID}`);
            if (handle.OwnerSeatStatus !== 'Active') {
                throw new Error(`Owner seat must be Active before closing ${spaceID}`);
            }
            world.Log.push(`close-space:${spaceKey}`);
            handle.ClosedAt = closedAt;
        },
    };

    return {
        async InApplicationUnit<T>(_applicationID: string, work: (u: CollaborationSyncUnit) => Promise<T>): Promise<T> {
            return work(unit);
        },
        async ListOrganizationApplications(accreditingOrganizationID: string): Promise<string[]> {
            return orgApps[accreditingOrganizationID] ?? [];
        },
    };
}

function writes(world: FakeWorld): string[] {
    return world.Log.filter((l) => !l.startsWith('ensure-space:'));
}

describe('CollaborationSyncWorker', () => {
    it('a Draft reconcile seats staff and contacts on the application space and creates no panel or team space', async () => {
        const world = makeWorld({ ApplicationStatus: 'Draft', SubmittedAt: null, StaffUserIDs: ['STAFF-1'], ContactUserIDs: ['CONTACT-1'] });

        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');

        expect(world.Log).toEqual(['add-seat:application:STAFF-1:member', 'add-seat:application:CONTACT-1:client-member']);
        expect(world.Spaces['review-panel']).toBeNull();
        expect(world.Seats).toEqual([seat('application', 'STAFF-1'), seat('application', 'CONTACT-1', 'client-member')]);
    });

    it('contacts get client-member on the application space from Draft on', async () => {
        for (const status of ['Draft', 'Submitted', 'In Review', 'Committee'] as const) {
            const world = makeWorld({ ApplicationStatus: status, StaffUserIDs: [], ContactUserIDs: ['CONTACT-1'] });
            await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');
            expect(world.Seats.filter((s) => s.UserID === 'CONTACT-1')).toEqual([seat('application', 'CONTACT-1', 'client-member')]);
        }
    });

    it('contact who is also staff keeps the Team seat and gains no sealed seat', async () => {
        const world = makeWorld({
            ApplicationStatus: 'In Review',
            StaffUserIDs: ['BOTH-1'],
            ContactUserIDs: ['BOTH-1'],
            ConflictedUserIDs: new Set(['both-1']),
            Teams: [{ ID: 'VISIT-1', Kind: 'Site Visit', Name: 'East Visit', Status: 'Active' }],
            TeamSpaces: { 'team:VISIT-1': teamSpace('VISIT-1') },
        });

        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');

        expect(world.Seats).toEqual([seat('application', 'BOTH-1', 'member')]);
    });

    it('staff who becomes only a contact is re-seated client-member, and the reverse', async () => {
        const toContact = makeWorld({ ApplicationStatus: 'Draft', StaffUserIDs: [], ContactUserIDs: ['USER-1'], Seats: [seat('application', 'USER-1', 'member')] });
        await new CollaborationSyncWorker(makeData(toContact)).ReconcileApplication('APP-1');
        expect(writes(toContact)).toEqual(['add-seat:application:USER-1:client-member']);
        expect(toContact.Seats).toEqual([seat('application', 'USER-1', 'client-member')]);

        const toStaff = makeWorld({ ApplicationStatus: 'Draft', StaffUserIDs: ['USER-1'], ContactUserIDs: ['USER-1'], Seats: [seat('application', 'USER-1', 'client-member')] });
        await new CollaborationSyncWorker(makeData(toStaff)).ReconcileApplication('APP-1');
        expect(writes(toStaff)).toEqual(['add-seat:application:USER-1:member']);
        expect(toStaff.Seats).toEqual([seat('application', 'USER-1', 'member')]);
    });

    it('a re-run with nothing changed writes nothing', async () => {
        const world = makeWorld({
            ApplicationStatus: 'In Review',
            StaffUserIDs: ['STAFF-1'],
            ContactUserIDs: ['CONTACT-1'],
            Reviewers: [{ UserID: 'REV-1', Status: 'Assigned', ReviewTeamID: null }],
        });
        const worker = new CollaborationSyncWorker(makeData(world));
        await worker.ReconcileApplication('APP-1');
        world.Log.length = 0;

        await worker.ReconcileApplication('APP-1');

        expect(writes(world)).toEqual([]);
    });

    it('removing a contact removes the seat', async () => {
        const world = makeWorld({ ApplicationStatus: 'Submitted', ContactUserIDs: [], Seats: [seat('application', 'STAFF-1'), seat('application', 'CONTACT-1', 'client-member')] });
        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');
        expect(world.Seats.find((s) => s.UserID === 'CONTACT-1')?.Status).toBe('Removed');
    });

    it("a contact's user change removes the old seat and adds the new one", async () => {
        const world = makeWorld({ ApplicationStatus: 'Draft', ContactUserIDs: ['NEW-USER'], Seats: [seat('application', 'STAFF-1'), seat('application', 'OLD-USER', 'client-member')] });
        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');
        expect(writes(world)).toEqual(['remove-seat:application:OLD-USER', 'add-seat:application:NEW-USER:client-member']);
    });

    it('closed application keeps contact seats and closes the space', async () => {
        const world = makeWorld({
            ApplicationStatus: 'Closed',
            StaffUserIDs: ['STAFF-1'],
            ContactUserIDs: ['CONTACT-1'],
            Spaces: { application: appSpace(), 'review-panel': panelSpace() },
            Seats: [seat('application', 'STAFF-1'), seat('application', 'CONTACT-1', 'client-member')],
        });

        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');

        expect(world.Seats.every((s) => s.Status === 'Active')).toBe(true);
        expect(world.Spaces.application?.ClosedAt).not.toBeNull();
        expect(world.Spaces['review-panel']?.ClosedAt).not.toBeNull();
    });

    it('staff of the organization are seated on a Draft and keep the seat after close', async () => {
        const world = makeWorld({ ApplicationStatus: 'Draft', StaffUserIDs: ['STAFF-1'] });
        const worker = new CollaborationSyncWorker(makeData(world));
        await worker.ReconcileApplication('APP-1');
        expect(world.Seats).toEqual([seat('application', 'STAFF-1')]);

        world.ApplicationStatus = 'Withdrawn';
        await worker.ReconcileApplication('APP-1');
        expect(world.Spaces.application?.ClosedAt).not.toBeNull();

        world.ApplicationStatus = 'Withdrawn';
        await worker.ReconcileApplication('APP-1');
        expect(world.Seats).toEqual([seat('application', 'STAFF-1')]);
    });

    it("imported historical application is seated for its organization's staff and its contacts", async () => {
        const closedAt = new Date('2020-01-01T00:00:00Z');
        const world = makeWorld({
            ApplicationStatus: 'Closed',
            IsHistorical: true,
            StaffUserIDs: ['STAFF-1'],
            ContactUserIDs: ['CONTACT-1'],
            Spaces: { application: appSpace({ ClosedAt: closedAt }), 'review-panel': null },
        });

        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');

        expect(world.Seats).toEqual([seat('application', 'STAFF-1'), seat('application', 'CONTACT-1', 'client-member')]);
        expect(world.Spaces['review-panel']).toBeNull();
        expect(world.Spaces.application?.ClosedAt).toBe(closedAt);
    });

    it('staff removed from the organization lose the seat on a closed application', async () => {
        const world = makeWorld({
            ApplicationStatus: 'Closed',
            StaffUserIDs: [],
            Spaces: { application: appSpace({ ClosedAt: new Date('2026-01-01T00:00:00Z') }), 'review-panel': null },
            Seats: [seat('application', 'STAFF-1')],
        });
        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');
        expect(world.Seats).toEqual([seat('application', 'STAFF-1', 'member', 'Removed')]);
    });

    it('staff added later gain a seat on a withdrawn application', async () => {
        const world = makeWorld({
            ApplicationStatus: 'Withdrawn',
            StaffUserIDs: ['STAFF-1', 'STAFF-NEW'],
            Spaces: { application: appSpace({ ClosedAt: new Date('2026-01-01T00:00:00Z'), OwnerSeatStatus: 'Removed' }), 'review-panel': null },
            Seats: [seat('application', 'STAFF-1')],
        });
        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');
        expect(writes(world)).toEqual(['ensure-owner:APP-1', 'add-seat:application:STAFF-NEW:member']);
    });

    it('staff added later gain a seat on the closed team space of a withdrawn application', async () => {
        const closed = new Date('2026-01-01T00:00:00Z');
        const world = makeWorld({
            ApplicationStatus: 'Withdrawn',
            StaffUserIDs: ['STAFF-1', 'STAFF-NEW'],
            Teams: [{ ID: 'DESK-1', Kind: 'Desk Review', Name: 'Desk', Status: 'Active' }],
            Reviewers: [{ UserID: 'REV-1', Status: 'Assigned', ReviewTeamID: 'DESK-1' }],
            Spaces: { application: appSpace({ ClosedAt: closed }), 'review-panel': panelSpace({ ClosedAt: closed }) },
            TeamSpaces: { 'team:DESK-1': teamSpace('DESK-1', { ClosedAt: closed }) },
            Seats: [seat('application', 'STAFF-1'), seat('team:DESK-1', 'STAFF-1'), seat('team:DESK-1', 'REV-1')],
        });
        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');
        expect(writes(world)).toEqual(['add-seat:application:STAFF-NEW:member', 'add-seat:team:DESK-1:STAFF-NEW:member']);
    });

    it('staff removed from the organization lose their seat on a closed team space; the reviewer seat there stays', async () => {
        const closed = new Date('2026-01-01T00:00:00Z');
        const world = makeWorld({
            ApplicationStatus: 'Closed',
            StaffUserIDs: [],
            Teams: [{ ID: 'DESK-1', Kind: 'Desk Review', Name: 'Desk', Status: 'Active' }],
            Reviewers: [{ UserID: 'REV-1', Status: 'Assigned', ReviewTeamID: 'DESK-1' }],
            Spaces: { application: appSpace({ ClosedAt: closed }), 'review-panel': panelSpace({ ClosedAt: closed }) },
            TeamSpaces: { 'team:DESK-1': teamSpace('DESK-1', { ClosedAt: closed }) },
            Seats: [seat('application', 'STAFF-1'), seat('team:DESK-1', 'STAFF-1'), seat('team:DESK-1', 'REV-1')],
        });
        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');
        expect(world.Seats.find((s) => s.SpaceKey === 'team:DESK-1' && UUIDsEqual(s.UserID, 'STAFF-1'))?.Status).toBe('Removed');
        expect(world.Seats.find((s) => s.SpaceKey === 'team:DESK-1' && UUIDsEqual(s.UserID, 'REV-1'))?.Status).toBe('Active');
    });

    it('staff removed from the organization lose the panel seat on a withdrawn application', async () => {
        const closed = new Date('2026-01-01T00:00:00Z');
        const world = makeWorld({
            ApplicationStatus: 'Withdrawn',
            StaffUserIDs: ['STAFF-1'],
            Reviewers: [{ UserID: 'REV-1', Status: 'Assigned', ReviewTeamID: null }],
            Spaces: { application: appSpace({ ClosedAt: closed }), 'review-panel': panelSpace({ ClosedAt: closed }) },
            Seats: [
                seat('application', 'STAFF-1'),
                seat('application', 'STAFF-GONE'),
                seat('review-panel', 'STAFF-1'),
                seat('review-panel', 'STAFF-GONE'),
                seat('review-panel', 'REV-1'),
            ],
        });
        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');
        expect(writes(world)).toEqual(['remove-seat:application:STAFF-GONE', 'remove-seat:review-panel:STAFF-GONE']);
        expect(world.Seats.find((s) => s.SpaceKey === 'review-panel' && UUIDsEqual(s.UserID, 'STAFF-1'))?.Status).toBe('Active');
        expect(world.Seats.find((s) => s.SpaceKey === 'review-panel' && UUIDsEqual(s.UserID, 'REV-1'))?.Status).toBe('Active');
    });

    it('removing a contact removes its seat on a closed application', async () => {
        const world = makeWorld({
            ApplicationStatus: 'Closed',
            ContactUserIDs: [],
            Spaces: { application: appSpace({ ClosedAt: new Date('2026-01-01T00:00:00Z') }), 'review-panel': null },
            Seats: [seat('application', 'STAFF-1'), seat('application', 'CONTACT-1', 'client-member')],
        });
        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');
        expect(writes(world)).toEqual(['remove-seat:application:CONTACT-1']);
    });

    it('closing leaves the sealed seats as they were and closes the panel and every team space', async () => {
        const world = makeWorld({
            ApplicationStatus: 'Withdrawn',
            StaffUserIDs: ['STAFF-1'],
            Reviewers: [{ UserID: 'REV-1', Status: 'Assigned', ReviewTeamID: 'DESK-1' }],
            Teams: [{ ID: 'DESK-1', Kind: 'Desk Review', Name: 'Desk', Status: 'Active' }],
            Spaces: { application: appSpace(), 'review-panel': panelSpace() },
            TeamSpaces: { 'team:DESK-1': teamSpace('DESK-1') },
            Seats: [seat('application', 'STAFF-1'), seat('review-panel', 'STAFF-1'), seat('team:DESK-1', 'STAFF-1'), seat('team:DESK-1', 'REV-1')],
        });

        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');

        expect(writes(world)).toEqual(['close-space:application', 'close-space:review-panel', 'close-space:team:DESK-1']);
        expect(world.Seats.every((s) => s.Status === 'Active')).toBe(true);
    });

    it('a read without the application space fails the reconcile instead of creating one', async () => {
        const world = makeWorld({ Spaces: { application: null, 'review-panel': null } });
        await expect(new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1')).rejects.toThrow(
            'The space of application APP-1 is missing',
        );
        expect(world.Log).toEqual([]);
    });

    it('a read without the space of an active team fails the reconcile instead of creating one', async () => {
        const world = makeWorld({
            ApplicationStatus: 'In Review',
            StaffUserIDs: ['STAFF-1'],
            Teams: [{ ID: 'VISIT-1', Kind: 'Site Visit', Name: 'East Visit', Status: 'Active' }],
            Spaces: { application: appSpace(), 'review-panel': panelSpace() },
            TeamSpaces: {},
        });
        await expect(new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1')).rejects.toThrow(
            'The space of review team VISIT-1 is missing',
        );
        expect(world.Log.filter((l) => l.startsWith('create-space:') || l.startsWith('add-seat:'))).toEqual([]);
    });

    it('creates the review panel, seats the system owner first, then seats staff and reviewers', async () => {
        const world = makeWorld({
            ApplicationStatus: 'In Review',
            StaffUserIDs: ['STAFF-1'],
            Reviewers: [{ UserID: 'REV-1', Status: 'Assigned', ReviewTeamID: null }],
        });

        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');

        expect(world.Log.slice(0, 3)).toEqual(['ensure-space:review-panel', 'create-space:review-panel', 'ensure-owner:SPACE-review-panel']);
        expect(world.Log.indexOf('ensure-owner:SPACE-review-panel')).toBeLessThan(world.Log.indexOf('add-seat:review-panel:REV-1:member'));
        expect(world.Seats).toEqual([seat('application', 'STAFF-1'), seat('review-panel', 'STAFF-1'), seat('review-panel', 'REV-1')]);
    });

    it('desk review teams get sealed seats like site visit teams', async () => {
        const world = makeWorld({
            ApplicationStatus: 'In Review',
            StaffUserIDs: ['STAFF-1'],
            Teams: [
                { ID: 'DESK-1', Kind: 'Desk Review', Name: 'Desk Team', Status: 'Active' },
                { ID: 'VISIT-1', Kind: 'Site Visit', Name: 'East Visit', Status: 'Active' },
            ],
            TeamSpaces: { 'team:DESK-1': teamSpace('DESK-1'), 'team:VISIT-1': teamSpace('VISIT-1') },
            Reviewers: [
                { UserID: 'REV-DESK', Status: 'Assigned', ReviewTeamID: 'DESK-1' },
                { UserID: 'REV-VISIT', Status: 'Assigned', ReviewTeamID: 'VISIT-1' },
            ],
        });

        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');

        expect(world.Seats).toEqual([
            seat('application', 'STAFF-1'),
            seat('review-panel', 'STAFF-1'),
            seat('team:DESK-1', 'STAFF-1'),
            seat('team:VISIT-1', 'STAFF-1'),
            seat('team:DESK-1', 'REV-DESK'),
            seat('team:VISIT-1', 'REV-VISIT'),
        ]);
    });

    it('removes the reviewer seats, keeps the staff seats and closes the team space when a team is dissolved', async () => {
        const world = makeWorld({
            ApplicationStatus: 'In Review',
            StaffUserIDs: ['STAFF-1'],
            Teams: [{ ID: 'VISIT-1', Kind: 'Site Visit', Name: 'East Visit', Status: 'Dissolved' }],
            Reviewers: [{ UserID: 'REV-VISIT', Status: 'Assigned', ReviewTeamID: 'VISIT-1' }],
            Spaces: { application: appSpace(), 'review-panel': panelSpace() },
            TeamSpaces: { 'team:VISIT-1': teamSpace('VISIT-1', { OwnerSeatStatus: null }) },
            Seats: [seat('application', 'STAFF-1'), seat('review-panel', 'STAFF-1'), seat('team:VISIT-1', 'STAFF-1'), seat('team:VISIT-1', 'REV-VISIT')],
        });

        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');

        // the reviewer's seat goes with the team; staff keep theirs, as they read the organization's teams through it
        expect(world.Seats.find((s) => s.SpaceKey === 'team:VISIT-1' && UUIDsEqual(s.UserID, 'REV-VISIT'))?.Status).toBe('Removed');
        expect(world.Seats.find((s) => s.SpaceKey === 'team:VISIT-1' && UUIDsEqual(s.UserID, 'STAFF-1'))?.Status).toBe('Active');
        expect(world.Seats.find((s) => s.SpaceKey === 'review-panel' && UUIDsEqual(s.UserID, 'REV-VISIT'))?.Status).toBe('Active');
        expect(world.TeamSpaces['team:VISIT-1']?.ClosedAt).not.toBeNull();
    });

    it('a review panel failure fails the reconcile, so the durable step retries it in a fresh transaction', async () => {
        // The panel is created under the application lock (ReviewPanelSpace.Ensure), so no concurrent creator can race it;
        // retrying inside the same unit would only hide the first error behind a second one.
        const world = makeWorld({ EnsureSpaceThrowsOnce: new Set(['review-panel']), StaffUserIDs: ['STAFF-1'] });

        await expect(new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1')).rejects.toThrow('UQ_SpaceAnchor_PrimaryPerType');
    });

    it('removes withdrawn credentialing seats and leaves hand-added seats alone', async () => {
        const world = makeWorld({
            ApplicationStatus: 'In Review',
            StaffUserIDs: ['STAFF-1'],
            Reviewers: [{ UserID: 'REV-1', Status: 'Withdrawn', ReviewTeamID: null }],
            Spaces: { application: appSpace(), 'review-panel': panelSpace() },
            Seats: [
                seat('application', 'STAFF-1'),
                seat('review-panel', 'STAFF-1'),
                seat('review-panel', 'REV-1'),
                seat('review-panel', 'HAND-USER', 'member', 'Active', null),
            ],
        });

        await new CollaborationSyncWorker(makeData(world)).ReconcileApplication('APP-1');

        expect(world.Seats.find((s) => UUIDsEqual(s.UserID, 'REV-1'))?.Status).toBe('Removed');
        expect(world.Seats.find((s) => UUIDsEqual(s.UserID, 'HAND-USER'))?.Status).toBe('Active');
    });

    it('the organization walk reconciles every application the data lists', async () => {
        const reconciled: string[] = [];
        const data: CollaborationSyncData = {
            async InApplicationUnit<T>(applicationID: string, _work: (u: CollaborationSyncUnit) => Promise<T>): Promise<T> {
                reconciled.push(applicationID);
                return undefined as T;
            },
            async ListOrganizationApplications(): Promise<string[]> {
                return ['APP-DRAFT', 'APP-CLOSED', 'APP-HISTORICAL'];
            },
        };
        const result = await new CollaborationSyncWorker(data).ReconcileOrganization('ORG-1');
        expect(result).toEqual({ Reconciled: 3, Total: 3, Superseded: false, FailedApplicationIDs: [] });
        expect(reconciled).toEqual(['APP-DRAFT', 'APP-CLOSED', 'APP-HISTORICAL']);
    });

    it('a walk with one failing application still reconciles the rest and reports the failure', async () => {
        const reconciled: string[] = [];
        const data: CollaborationSyncData = {
            async InApplicationUnit<T>(applicationID: string, _work: (u: CollaborationSyncUnit) => Promise<T>): Promise<T> {
                if (applicationID === 'APP-BROKEN') {
                    throw new Error('deadlock victim');
                }
                reconciled.push(applicationID);
                return undefined as T;
            },
            async ListOrganizationApplications(): Promise<string[]> {
                return ['APP-1', 'APP-BROKEN', 'APP-3'];
            },
        };
        const result = await new CollaborationSyncWorker(data).ReconcileOrganization('ORG-1');
        expect(result).toEqual({ Reconciled: 2, Total: 3, Superseded: false, FailedApplicationIDs: ['APP-BROKEN'] });
        expect(reconciled).toEqual(['APP-1', 'APP-3']);
    });

    it('stops an organization walk once a newer one supersedes it, asking every ORGANIZATION_SUPERSEDED_CHECK_EVERY applications', async () => {
        const reconciled: string[] = [];
        const total = ORGANIZATION_SUPERSEDED_CHECK_EVERY * 2 + 5;
        const data: CollaborationSyncData = {
            async InApplicationUnit<T>(applicationID: string, _work: (u: CollaborationSyncUnit) => Promise<T>): Promise<T> {
                reconciled.push(applicationID);
                return undefined as T;
            },
            async ListOrganizationApplications(): Promise<string[]> {
                return Array.from({ length: total }, (_, i) => `APP-${i}`);
            },
        };
        const answers = [false, false, true];
        let asked = 0;
        const result = await new CollaborationSyncWorker(data).ReconcileOrganization('ORG-1', async () => answers[asked++] ?? false);
        expect(asked).toBe(3);
        expect(result).toEqual({ Reconciled: ORGANIZATION_SUPERSEDED_CHECK_EVERY * 2, Total: total, Superseded: true, FailedApplicationIDs: [] });
        expect(reconciled).toHaveLength(ORGANIZATION_SUPERSEDED_CHECK_EVERY * 2);
    });

    it('skips an organization walk outright when it is superseded before it starts', async () => {
        const reconciled: string[] = [];
        const data: CollaborationSyncData = {
            async InApplicationUnit<T>(applicationID: string, _work: (u: CollaborationSyncUnit) => Promise<T>): Promise<T> {
                reconciled.push(applicationID);
                return undefined as T;
            },
            async ListOrganizationApplications(): Promise<string[]> {
                return ['APP-10'];
            },
        };
        const result = await new CollaborationSyncWorker(data).ReconcileOrganization('ORG-1', async () => true);
        expect(result).toEqual({ Reconciled: 0, Total: 1, Superseded: true, FailedApplicationIDs: [] });
        expect(reconciled).toEqual([]);
    });
});
