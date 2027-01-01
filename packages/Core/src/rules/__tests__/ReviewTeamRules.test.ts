import { describe, expect, it } from 'vitest';
import { ReviewTeamRules } from '../ReviewTeamRules.js';

const A1 = '11111111-1111-4111-8111-111111111111';
const A2 = '22222222-2222-4222-8222-222222222222';

describe('ReviewTeamRules', () => {
    describe('CanCreate', () => {
        it('requires a During Review assessment standard with a rubric before creating an Oral Board team', () => {
            expect(
                ReviewTeamRules.CanCreate({
                    ApplicationStatus: 'In Review',
                    Kind: 'Oral Board',
                    Name: 'Oral Panel',
                    SiteVisitEnabled: true,
                    OralBoardEnabled: false,
                }),
            ).toEqual({
                Allowed: false,
                Reason: 'Add a During Review assessment standard with a rubric to this version first.',
            });

            expect(
                ReviewTeamRules.CanCreate({
                    ApplicationStatus: 'In Review',
                    Kind: 'Oral Board',
                    Name: 'Oral Panel',
                    SiteVisitEnabled: false,
                    OralBoardEnabled: true,
                }),
            ).toEqual({ Allowed: true });
        });

        it('refuses Site Visit teams when the Site Visit stage is off on the version', () => {
            expect(
                ReviewTeamRules.CanCreate({
                    ApplicationStatus: 'In Review',
                    Kind: 'Site Visit',
                    Name: 'East Site Visit',
                    SiteVisitEnabled: false,
                }),
            ).toEqual({
                Allowed: false,
                Reason: 'Turn on the Site Visit stage for this version first.',
            });
        });

        it('allows Site Visit teams when the Site Visit stage is enabled', () => {
            expect(
                ReviewTeamRules.CanCreate({
                    ApplicationStatus: 'In Review',
                    Kind: 'Site Visit',
                    Name: 'East Site Visit',
                    SiteVisitEnabled: true,
                }),
            ).toEqual({ Allowed: true });
        });

        it('allows Desk Review teams even when Site Visit is disabled', () => {
            expect(
                ReviewTeamRules.CanCreate({
                    ApplicationStatus: 'Submitted',
                    Kind: 'Desk Review',
                    Name: 'Primary Desk Team',
                    SiteVisitEnabled: false,
                }),
            ).toEqual({ Allowed: true });
        });

        it('requires a non-empty team name', () => {
            expect(
                ReviewTeamRules.CanCreate({
                    ApplicationStatus: 'In Review',
                    Kind: 'Desk Review',
                    Name: '   ',
                    SiteVisitEnabled: false,
                }),
            ).toEqual({
                Allowed: false,
                Reason: 'Give this team a name.',
            });
        });

        it('refuses creating teams on Draft or post-review applications', () => {
            for (const status of ['Draft', 'Committee', 'Executive Sign-Off', 'Decided', 'Closed', 'Withdrawn'] as const) {
                expect(
                    ReviewTeamRules.CanCreate({
                        ApplicationStatus: status,
                        Kind: 'Desk Review',
                        Name: 'Team A',
                        SiteVisitEnabled: true,
                    }),
                ).toEqual({
                    Allowed: false,
                    Reason: 'Review teams are created while an application is under review.',
                });
            }
        });
    });

    describe('CanSetRole', () => {
        it('refuses setting a second active chair on the same team', () => {
            expect(
                ReviewTeamRules.CanSetRole(
                    { Status: 'Active' },
                    [
                        { AssignmentID: A1, Role: 'Chair', Status: 'Assigned' },
                        { AssignmentID: A2, Role: 'Member', Status: 'In Progress' },
                    ],
                    A2,
                    'Chair',
                ),
            ).toEqual({
                Allowed: false,
                Reason: "This team already has a chair. Change the current chair's role first.",
            });
        });

        it('allows keeping the existing chair as Chair (case-insensitive ID match)', () => {
            expect(
                ReviewTeamRules.CanSetRole(
                    { Status: 'Active' },
                    [{ AssignmentID: A1.toLowerCase(), Role: 'Chair', Status: 'Assigned' }],
                    A1.toUpperCase(),
                    'Chair',
                ),
            ).toEqual({ Allowed: true });
        });

        it('ignores withdrawn chairs when assigning a new chair', () => {
            expect(
                ReviewTeamRules.CanSetRole(
                    { Status: 'Active' },
                    [
                        { AssignmentID: A1, Role: 'Chair', Status: 'Withdrawn' },
                        { AssignmentID: A2, Role: 'Member', Status: 'Assigned' },
                    ],
                    A2,
                    'Chair',
                ),
            ).toEqual({ Allowed: true });
        });

        it('allows changing the chair to Member so another member can become Chair', () => {
            expect(
                ReviewTeamRules.CanSetRole(
                    { Status: 'Active' },
                    [
                        { AssignmentID: A1, Role: 'Chair', Status: 'Assigned' },
                        { AssignmentID: A2, Role: 'Member', Status: 'Assigned' },
                    ],
                    A1,
                    'Member',
                ),
            ).toEqual({ Allowed: true });
        });

        it('refuses any role change on a dissolved team', () => {
            expect(
                ReviewTeamRules.CanSetRole(
                    { Status: 'Dissolved' },
                    [{ AssignmentID: A1, Role: 'Member', Status: 'Assigned' }],
                    A1,
                    'Chair',
                ),
            ).toEqual({
                Allowed: false,
                Reason: 'A dissolved team cannot change.',
            });
        });
    });

    describe('CanDissolve & CanAssignToTeam', () => {
        it('refuses dissolving a team that is already dissolved or complete', () => {
            expect(ReviewTeamRules.CanDissolve({ Status: 'Active' })).toEqual({ Allowed: true });
            expect(ReviewTeamRules.CanDissolve({ Status: 'Dissolved' })).toEqual({
                Allowed: false,
                Reason: 'This team is already dissolved.',
            });
            expect(ReviewTeamRules.CanDissolve({ Status: 'Complete' })).toEqual({
                Allowed: false,
                Reason: 'A completed team cannot be dissolved.',
            });
        });

        it('refuses assigning into a dissolved or complete team', () => {
            expect(ReviewTeamRules.CanAssignToTeam({ Status: 'Active' })).toEqual({ Allowed: true });
            expect(ReviewTeamRules.CanAssignToTeam({ Status: 'Dissolved' })).toEqual({
                Allowed: false,
                Reason: 'A dissolved team cannot change.',
            });
            expect(ReviewTeamRules.CanAssignToTeam({ Status: 'Complete' })).toEqual({
                Allowed: false,
                Reason: 'Only an active team can change.',
            });
        });
    });
});
