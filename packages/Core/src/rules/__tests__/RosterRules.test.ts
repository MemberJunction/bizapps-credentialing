import { describe, expect, it } from 'vitest';
import { RosterRules, type CurrentSeat, type DesiredSeat, type RosterInput } from '../RosterRules.js';

function baseInput(overrides: Partial<RosterInput> = {}): RosterInput {
    return {
        ApplicationStatus: 'In Review',
        StaffUserIDs: ['STAFF-1'],
        Reviewers: [{ UserID: 'REV-1', Status: 'Assigned', ReviewTeamID: null }],
        ContactUserIDs: [],
        Teams: [],
        ConflictedUserIDs: new Set<string>(),
        ...overrides,
    };
}

describe('RosterRules.DesiredSeats', () => {
    it('a Draft seats staff and contacts on the application space, staff on its team spaces, and no reviewer', () => {
        const seats = RosterRules.DesiredSeats(
            baseInput({
                ApplicationStatus: 'Draft',
                StaffUserIDs: ['STAFF-1', 'STAFF-2'],
                ContactUserIDs: ['CONTACT-1'],
                Reviewers: [{ UserID: 'REV-1', Status: 'Assigned', ReviewTeamID: 'TEAM-1' }],
                Teams: [{ ID: 'TEAM-1', Kind: 'Site Visit', Status: 'Active' }],
            }),
        );
        expect(seats).toEqual([
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'team:TEAM-1', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'application', UserID: 'STAFF-2', RoleCode: 'member' },
            { SpaceKey: 'team:TEAM-1', UserID: 'STAFF-2', RoleCode: 'member' },
            { SpaceKey: 'application', UserID: 'CONTACT-1', RoleCode: 'client-member' },
        ]);
    });

    it('contacts get client-member on the application space from Draft on', () => {
        for (const status of ['Draft', 'Submitted', 'In Review', 'Committee', 'Closed', 'Withdrawn'] as const) {
            const seats = RosterRules.DesiredSeats(baseInput({ ApplicationStatus: status, StaffUserIDs: [], Reviewers: [], ContactUserIDs: ['CONTACT-1'] }));
            expect(seats.filter((s) => s.UserID === 'CONTACT-1')).toEqual([{ SpaceKey: 'application', UserID: 'CONTACT-1', RoleCode: 'client-member' }]);
        }
    });

    it('contact who is also staff keeps the Team seat and gains no sealed seat', () => {
        const seats = RosterRules.DesiredSeats(
            baseInput({
                ApplicationStatus: 'In Review',
                StaffUserIDs: ['STAFF-1', 'BOTH-1'],
                ContactUserIDs: ['both-1'],
                Teams: [{ ID: 'VISIT-1', Kind: 'Site Visit', Status: 'Active' }],
                Reviewers: [{ UserID: 'BOTH-1', Status: 'Assigned', ReviewTeamID: 'VISIT-1' }],
                // ReviewAccess counts a subject's contacts as conflicted with it.
                ConflictedUserIDs: new Set(['both-1']),
            }),
        );
        expect(seats.filter((s) => s.UserID.toLowerCase() === 'both-1')).toEqual([{ SpaceKey: 'application', UserID: 'BOTH-1', RoleCode: 'member' }]);
    });

    it('contacts never sit in a sealed space, even when the conflict list misses them', () => {
        const seats = RosterRules.DesiredSeats(
            baseInput({
                ApplicationStatus: 'In Review',
                StaffUserIDs: ['CONTACT-STAFF'],
                ContactUserIDs: ['CONTACT-STAFF', 'CONTACT-REV'],
                Reviewers: [{ UserID: 'CONTACT-REV', Status: 'Assigned', ReviewTeamID: null }],
            }),
        );
        expect(seats.filter((s) => s.SpaceKey !== 'application')).toEqual([]);
    });

    it('conflicted staff keep their application seat and lose only sealed seats', () => {
        const seats = RosterRules.DesiredSeats(
            baseInput({ ApplicationStatus: 'In Review', StaffUserIDs: ['CONFLICT-STAFF'], Reviewers: [], ConflictedUserIDs: new Set(['conflict-staff']) }),
        );
        expect(seats).toEqual([{ SpaceKey: 'application', UserID: 'CONFLICT-STAFF', RoleCode: 'member' }]);
    });

    it('staff are seated on the application space and every team space of closed, withdrawn and historical applications, and on no panel', () => {
        const input = { StaffUserIDs: ['STAFF-1'], ContactUserIDs: ['CONTACT-1'], Teams: [{ ID: 'VISIT-1', Kind: 'Site Visit' as const, Status: 'Active' }] };
        const expected = [
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'team:VISIT-1', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'application', UserID: 'CONTACT-1', RoleCode: 'client-member' },
        ];
        expect(RosterRules.DesiredSeats(baseInput({ ...input, ApplicationStatus: 'Closed' }))).toEqual(expected);
        expect(RosterRules.DesiredSeats(baseInput({ ...input, ApplicationStatus: 'Withdrawn' }))).toEqual(expected);
        expect(RosterRules.DesiredSeats(baseInput({ ...input, ApplicationStatus: 'In Review', IsHistorical: true }))).toEqual(expected);
    });

    it('staff keep a seat on a dissolved team space and on the team spaces of a Draft, so they can read every team; reviewers do not', () => {
        const teams = [{ ID: 'VISIT-1', Kind: 'Site Visit' as const, Status: 'Dissolved' }];
        const reviewers = [{ UserID: 'REV-1', Status: 'Assigned' as const, ReviewTeamID: 'VISIT-1' }];
        const live = RosterRules.DesiredSeats(baseInput({ Teams: teams, Reviewers: reviewers }));
        expect(live.filter((s) => s.SpaceKey === 'team:VISIT-1')).toEqual([{ SpaceKey: 'team:VISIT-1', UserID: 'STAFF-1', RoleCode: 'member' }]);
        const draft = RosterRules.DesiredSeats(baseInput({ ApplicationStatus: 'Draft', Teams: [{ ID: 'DESK-1', Kind: 'Desk Review', Status: 'Active' }] }));
        expect(draft).toEqual([
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'team:DESK-1', UserID: 'STAFF-1', RoleCode: 'member' },
        ]);
    });

    it('contact without a user is not listed and a blank contact ID gets no seat', () => {
        const seats = RosterRules.DesiredSeats(baseInput({ ApplicationStatus: 'Draft', StaffUserIDs: [], ContactUserIDs: ['  ', 'contact-1', 'CONTACT-1'] }));
        expect(seats).toEqual([{ SpaceKey: 'application', UserID: 'contact-1', RoleCode: 'client-member' }]);
    });

    it('seats staff in both the application and review-panel spaces from Submitted onward', () => {
        const seats = RosterRules.DesiredSeats(
            baseInput({
                ApplicationStatus: 'Submitted',
                StaffUserIDs: ['STAFF-1', 'STAFF-2'],
                Reviewers: [],
            }),
        );
        expect(seats).toEqual([
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'application', UserID: 'STAFF-2', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'STAFF-2', RoleCode: 'member' },
        ]);
    });

    it('seats non-withdrawn reviewers without a sub-space team only in the review panel', () => {
        const seats = RosterRules.DesiredSeats(
            baseInput({
                ApplicationStatus: 'In Review',
                StaffUserIDs: ['STAFF-1'],
                Reviewers: [
                    { UserID: 'REV-1', Status: 'Assigned', ReviewTeamID: null },
                    { UserID: 'REV-2', Status: 'In Progress', ReviewTeamID: null },
                    { UserID: 'REV-3', Status: 'Complete', ReviewTeamID: null },
                ],
            }),
        );
        expect(seats).toEqual([
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'REV-1', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'REV-2', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'REV-3', RoleCode: 'member' },
        ]);
    });

    it('desk review teams get sealed seats like site visit teams: reviewers of every active team sit in team:<id>, not in review-panel', () => {
        const seats = RosterRules.DesiredSeats(
            baseInput({
                ApplicationStatus: 'In Review',
                StaffUserIDs: ['STAFF-1'],
                Teams: [
                    { ID: 'DESK-1', Kind: 'Desk Review', Status: 'Active' },
                    { ID: 'VISIT-1', Kind: 'Site Visit', Status: 'Active' },
                    { ID: 'ORAL-1', Kind: 'Oral Board', Status: 'Active' },
                    { ID: 'DISSOLVED-1', Kind: 'Site Visit', Status: 'Dissolved' },
                ],
                Reviewers: [
                    { UserID: 'REV-DESK', Status: 'Assigned', ReviewTeamID: 'DESK-1' },
                    { UserID: 'REV-VISIT', Status: 'Assigned', ReviewTeamID: 'visit-1' },
                    { UserID: 'REV-ORAL', Status: 'In Progress', ReviewTeamID: 'ORAL-1' },
                    { UserID: 'REV-WITHDRAWN-VISIT', Status: 'Withdrawn', ReviewTeamID: 'VISIT-1' },
                    { UserID: 'REV-DISSOLVED', Status: 'Assigned', ReviewTeamID: 'DISSOLVED-1' },
                ],
            }),
        );
        expect(seats).toEqual([
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'team:DESK-1', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'team:VISIT-1', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'team:ORAL-1', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'team:DISSOLVED-1', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'team:DESK-1', UserID: 'REV-DESK', RoleCode: 'member' },
            { SpaceKey: 'team:VISIT-1', UserID: 'REV-VISIT', RoleCode: 'member' },
            { SpaceKey: 'team:ORAL-1', UserID: 'REV-ORAL', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'REV-DISSOLVED', RoleCode: 'member' },
        ]);
    });

    it('drops withdrawn reviewers and never seats conflicted users in sealed spaces (case-insensitively)', () => {
        const seats = RosterRules.DesiredSeats(
            baseInput({
                ApplicationStatus: 'In Review',
                StaffUserIDs: ['STAFF-1', 'CONFLICT-STAFF'],
                Teams: [{ ID: 'VISIT-1', Kind: 'Site Visit', Status: 'Active' }],
                Reviewers: [
                    { UserID: 'REV-ACTIVE', Status: 'Assigned', ReviewTeamID: 'VISIT-1' },
                    { UserID: 'REV-WITHDRAWN', Status: 'Withdrawn', ReviewTeamID: 'VISIT-1' },
                    { UserID: 'REV-CONFLICTED', Status: 'Assigned', ReviewTeamID: 'VISIT-1' },
                ],
                ConflictedUserIDs: new Set(['conflict-staff', 'rev-conflicted']),
            }),
        );
        expect(seats).toEqual([
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'team:VISIT-1', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'application', UserID: 'CONFLICT-STAFF', RoleCode: 'member' },
            { SpaceKey: 'team:VISIT-1', UserID: 'REV-ACTIVE', RoleCode: 'member' },
        ]);
    });

    it('deduplicates repeated staff or reviewer user IDs across casing', () => {
        const seats = RosterRules.DesiredSeats(
            baseInput({
                ApplicationStatus: 'Committee',
                StaffUserIDs: ['STAFF-1', 'staff-1'],
                Reviewers: [
                    { UserID: 'STAFF-1', Status: 'Assigned', ReviewTeamID: null },
                    { UserID: 'REV-1', Status: 'Assigned', ReviewTeamID: null },
                    { UserID: 'rev-1', Status: 'In Progress', ReviewTeamID: null },
                ],
            }),
        );
        expect(seats).toEqual([
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'REV-1', RoleCode: 'member' },
        ]);
    });
});

describe('RosterRules.Diff', () => {
    it('adds missing seats and reinstates Removed seats', () => {
        const desired: DesiredSeat[] = [
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'STAFF-1', RoleCode: 'member' },
            { SpaceKey: 'review-panel', UserID: 'REV-1', RoleCode: 'member' },
        ];
        const current: CurrentSeat[] = [
            { SpaceKey: 'application', UserID: 'staff-1', RoleCode: 'member', Status: 'Active', SyncSource: 'credentialing' },
            { SpaceKey: 'review-panel', UserID: 'STAFF-1', RoleCode: 'member', Status: 'Removed', SyncSource: 'credentialing' },
        ];
        expect(RosterRules.Diff(desired, current)).toEqual({
            Add: [
                { SpaceKey: 'review-panel', UserID: 'STAFF-1', RoleCode: 'member' },
                { SpaceKey: 'review-panel', UserID: 'REV-1', RoleCode: 'member' },
            ],
            Remove: [],
        });
    });

    it('removes withdrawn reviewer seats owned by credentialing, including team sub-space seats case-insensitively', () => {
        const desired = RosterRules.DesiredSeats(
            baseInput({
                StaffUserIDs: ['STAFF-1'],
                Teams: [{ ID: 'VISIT-1', Kind: 'Site Visit', Status: 'Active' }],
                Reviewers: [{ UserID: 'REV-1', Status: 'Withdrawn', ReviewTeamID: 'VISIT-1' }],
            }),
        );
        const current: CurrentSeat[] = [
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member', Status: 'Active', SyncSource: 'credentialing' },
            { SpaceKey: 'review-panel', UserID: 'STAFF-1', RoleCode: 'member', Status: 'Active', SyncSource: 'credentialing' },
            { SpaceKey: 'team:visit-1', UserID: 'STAFF-1', RoleCode: 'member', Status: 'Active', SyncSource: 'credentialing' },
            { SpaceKey: 'team:visit-1', UserID: 'REV-1', RoleCode: 'member', Status: 'Active', SyncSource: 'credentialing' },
        ];
        expect(RosterRules.Diff(desired, current)).toEqual({
            Add: [],
            Remove: [{ SpaceKey: 'team:visit-1', UserID: 'REV-1' }],
        });
    });

    it('leaves seats someone added by hand alone (SyncSource null or non-credentialing)', () => {
        const desired: DesiredSeat[] = [{ SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member' }];
        const current: CurrentSeat[] = [
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member', Status: 'Active', SyncSource: 'credentialing' },
            { SpaceKey: 'application', UserID: 'HAND-NULL', RoleCode: 'member', Status: 'Active', SyncSource: null },
            { SpaceKey: 'review-panel', UserID: 'HAND-MANUAL', RoleCode: 'member', Status: 'Active', SyncSource: 'manual' },
            { SpaceKey: 'review-panel', UserID: 'OLD-SYNC', RoleCode: 'member', Status: 'Active', SyncSource: 'credentialing' },
            { SpaceKey: 'review-panel', UserID: 'ALREADY-REMOVED', RoleCode: 'member', Status: 'Removed', SyncSource: 'credentialing' },
        ];
        expect(RosterRules.Diff(desired, current)).toEqual({
            Add: [],
            Remove: [{ SpaceKey: 'review-panel', UserID: 'OLD-SYNC' }],
        });
    });

    it('staff who becomes only a contact is re-seated client-member', () => {
        const desired = RosterRules.DesiredSeats(baseInput({ ApplicationStatus: 'Draft', StaffUserIDs: [], ContactUserIDs: ['USER-1'] }));
        const current: CurrentSeat[] = [{ SpaceKey: 'application', UserID: 'user-1', RoleCode: 'member', Status: 'Active', SyncSource: 'credentialing' }];
        expect(RosterRules.Diff(desired, current)).toEqual({ Add: [{ SpaceKey: 'application', UserID: 'USER-1', RoleCode: 'client-member' }], Remove: [] });
    });

    it('a contact who becomes staff is re-seated member', () => {
        const desired = RosterRules.DesiredSeats(baseInput({ ApplicationStatus: 'Draft', StaffUserIDs: ['USER-1'], ContactUserIDs: ['USER-1'] }));
        const current: CurrentSeat[] = [{ SpaceKey: 'application', UserID: 'USER-1', RoleCode: 'client-member', Status: 'Active', SyncSource: 'credentialing' }];
        expect(RosterRules.Diff(desired, current)).toEqual({ Add: [{ SpaceKey: 'application', UserID: 'USER-1', RoleCode: 'member' }], Remove: [] });
    });

    it('a re-run with nothing changed writes nothing', () => {
        const desired = RosterRules.DesiredSeats(baseInput({ ApplicationStatus: 'Draft', StaffUserIDs: ['STAFF-1'], ContactUserIDs: ['CONTACT-1'] }));
        const current: CurrentSeat[] = [
            { SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member', Status: 'Active', SyncSource: 'credentialing' },
            { SpaceKey: 'application', UserID: 'CONTACT-1', RoleCode: 'client-member', Status: 'Active', SyncSource: 'credentialing' },
        ];
        expect(RosterRules.Diff(desired, current)).toEqual({ Add: [], Remove: [] });
    });

    it('removing a contact removes the seat', () => {
        const desired = RosterRules.DesiredSeats(baseInput({ ApplicationStatus: 'Closed', StaffUserIDs: [], ContactUserIDs: [] }));
        const current: CurrentSeat[] = [{ SpaceKey: 'application', UserID: 'CONTACT-1', RoleCode: 'client-member', Status: 'Active', SyncSource: 'credentialing' }];
        expect(RosterRules.Diff(desired, current)).toEqual({ Add: [], Remove: [{ SpaceKey: 'application', UserID: 'CONTACT-1' }] });
    });

    it("a contact's user change removes the old seat and adds the new one", () => {
        const desired = RosterRules.DesiredSeats(baseInput({ ApplicationStatus: 'Submitted', StaffUserIDs: [], Reviewers: [], ContactUserIDs: ['NEW-USER'] }));
        const current: CurrentSeat[] = [{ SpaceKey: 'application', UserID: 'OLD-USER', RoleCode: 'client-member', Status: 'Active', SyncSource: 'credentialing' }];
        expect(RosterRules.Diff(desired, current)).toEqual({
            Add: [{ SpaceKey: 'application', UserID: 'NEW-USER', RoleCode: 'client-member' }],
            Remove: [{ SpaceKey: 'application', UserID: 'OLD-USER' }],
        });
    });

    it('leaves the role of a seat someone added by hand alone', () => {
        const desired: DesiredSeat[] = [{ SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'member' }];
        const current: CurrentSeat[] = [{ SpaceKey: 'application', UserID: 'STAFF-1', RoleCode: 'owner', Status: 'Active', SyncSource: null }];
        expect(RosterRules.Diff(desired, current)).toEqual({ Add: [], Remove: [] });
    });
});
