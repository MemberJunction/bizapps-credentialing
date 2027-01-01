import { describe, expect, it } from 'vitest';
import { CREDENTIALING_SPACE_TYPES, SpaceRules } from '../SpaceRules.js';

const SYSTEM_USER_ID = 'ECAFCCEC-6A37-EF11-86D4-000D3A4E707E';
const OTHER_USER_ID = '11111111-1111-1111-1111-111111111111';

describe('SpaceRules', () => {
    it('defines the five credentialing space type codes', () => {
        expect(CREDENTIALING_SPACE_TYPES).toEqual({
            Application: 'credential-application',
            ReviewPanel: 'review-panel',
            DeskReviewTeam: 'desk-review-team',
            SiteVisitTeam: 'site-visit-team',
            OralBoard: 'oral-board',
        });
    });

    describe('CanCreateSpace', () => {
        it('allows the system user regardless of UUID casing', () => {
            expect(SpaceRules.CanCreateSpace(SYSTEM_USER_ID.toLowerCase(), SYSTEM_USER_ID)).toEqual({
                Allowed: true,
            });
        });

        it('refuses anyone other than the system user', () => {
            expect(SpaceRules.CanCreateSpace(OTHER_USER_ID, SYSTEM_USER_ID)).toEqual({
                Allowed: false,
                Reason: 'Credentialing creates these spaces when an application is submitted.',
            });
        });
    });

    describe('CanChangeSeat', () => {
        it('allows the system user regardless of UUID casing', () => {
            expect(SpaceRules.CanChangeSeat(SYSTEM_USER_ID.toLowerCase(), SYSTEM_USER_ID)).toEqual({
                Allowed: true,
            });
        });

        it('refuses seat changes by anyone other than the system user', () => {
            expect(SpaceRules.CanChangeSeat(OTHER_USER_ID, SYSTEM_USER_ID)).toEqual({
                Allowed: false,
                Reason: "Seats in credentialing spaces follow the application's assignments. Change the assignment in Credentialing.",
            });
        });
    });

    describe('CanAddItem', () => {
        it('refuses any MJ_BizApps_Credentialing entity', () => {
            expect(SpaceRules.CanAddItem('MJ_BizApps_Credentialing: Evidence Documents')).toEqual({
                Allowed: false,
                Reason: 'Evidence stays in the application. Link to it from Credentialing instead.',
            });
            expect(SpaceRules.CanAddItem('mj_bizapps_credentialing: Applications')).toEqual({
                Allowed: false,
                Reason: 'Evidence stays in the application. Link to it from Credentialing instead.',
            });
        });

        it('allows entities outside Credentialing', () => {
            expect(SpaceRules.CanAddItem('MJ_BizApps_Tasks: Tasks')).toEqual({ Allowed: true });
            expect(SpaceRules.CanAddItem('MJ: Files')).toEqual({ Allowed: true });
        });
    });

    describe('type classification helpers', () => {
        it('marks review-panel, desk-review-team, site-visit-team, and oral-board as sealed', () => {
            expect(SpaceRules.IsSealedType(CREDENTIALING_SPACE_TYPES.Application)).toBe(false);
            expect(SpaceRules.IsSealedType(CREDENTIALING_SPACE_TYPES.ReviewPanel)).toBe(true);
            expect(SpaceRules.IsSealedType(CREDENTIALING_SPACE_TYPES.DeskReviewTeam)).toBe(true);
            expect(SpaceRules.IsSealedType(CREDENTIALING_SPACE_TYPES.SiteVisitTeam)).toBe(true);
            expect(SpaceRules.IsSealedType(CREDENTIALING_SPACE_TYPES.OralBoard)).toBe(true);
            expect(SpaceRules.IsSealedType('workspace')).toBe(false);
        });

        it('desk review team is sealed', () => {
            expect(SpaceRules.IsSealedType(CREDENTIALING_SPACE_TYPES.DeskReviewTeam)).toBe(true);
        });

        it('recognizes all five credentialing space type codes', () => {
            expect(SpaceRules.IsCredentialingSpaceType('credential-application')).toBe(true);
            expect(SpaceRules.IsCredentialingSpaceType('review-panel')).toBe(true);
            expect(SpaceRules.IsCredentialingSpaceType('desk-review-team')).toBe(true);
            expect(SpaceRules.IsCredentialingSpaceType('site-visit-team')).toBe(true);
            expect(SpaceRules.IsCredentialingSpaceType('oral-board')).toBe(true);
            expect(SpaceRules.IsCredentialingSpaceType('workspace')).toBe(false);
        });

        it('maps each credentialing space type code to its team space Kind label', () => {
            expect(SpaceRules.TeamSpaceKindForCode('credential-application')).toBe('Application');
            expect(SpaceRules.TeamSpaceKindForCode('review-panel')).toBe('Review panel');
            expect(SpaceRules.TeamSpaceKindForCode('desk-review-team')).toBe('Desk review team');
            expect(SpaceRules.TeamSpaceKindForCode('site-visit-team')).toBe('Site visit team');
            expect(SpaceRules.TeamSpaceKindForCode('oral-board')).toBe('Oral board');
            expect(SpaceRules.TeamSpaceKindForCode('  REVIEW-PANEL ')).toBe('Review panel');
            expect(SpaceRules.TeamSpaceKindForCode('workspace')).toBeNull();
            expect(SpaceRules.TeamSpaceKindForCode(null)).toBeNull();
        });

        it('orders team space kinds with Desk review team after Review panel', () => {
            expect(SpaceRules.TeamSpaceKindOrder('Application')).toBeLessThan(
                SpaceRules.TeamSpaceKindOrder('Review panel'),
            );
            expect(SpaceRules.TeamSpaceKindOrder('Review panel')).toBeLessThan(
                SpaceRules.TeamSpaceKindOrder('Desk review team'),
            );
            expect(SpaceRules.TeamSpaceKindOrder('Desk review team')).toBeLessThan(
                SpaceRules.TeamSpaceKindOrder('Site visit team'),
            );
            expect(SpaceRules.TeamSpaceKindOrder('Site visit team')).toBeLessThan(
                SpaceRules.TeamSpaceKindOrder('Oral board'),
            );
        });
    });

    describe('TypeCodeForTeamKind', () => {
        it('maps each team kind to its space type', () => {
            expect(SpaceRules.TypeCodeForTeamKind('Desk Review')).toBe('desk-review-team');
            expect(SpaceRules.TypeCodeForTeamKind('Site Visit')).toBe('site-visit-team');
            expect(SpaceRules.TypeCodeForTeamKind('Oral Board')).toBe('oral-board');
        });
    });

    describe('CanSeatSubjectContact', () => {
        const expectedReason = "The applicant's contacts sit only in the application space's shared band.";

        it('contacts may hold client-member in the application space', () => {
            expect(SpaceRules.CanSeatSubjectContact('credential-application', 'client-member')).toEqual({
                Allowed: true,
            });
            expect(SpaceRules.CanSeatSubjectContact('  CREDENTIAL-APPLICATION ', ' Client-Member ')).toEqual({
                Allowed: true,
            });
        });

        it('contacts are refused in the panel and every team type', () => {
            for (const typeCode of [
                CREDENTIALING_SPACE_TYPES.ReviewPanel,
                CREDENTIALING_SPACE_TYPES.DeskReviewTeam,
                CREDENTIALING_SPACE_TYPES.SiteVisitTeam,
                CREDENTIALING_SPACE_TYPES.OralBoard,
            ]) {
                expect(SpaceRules.CanSeatSubjectContact(typeCode, 'client-member')).toEqual({
                    Allowed: false,
                    Reason: expectedReason,
                });
            }
        });

        it('contacts are refused every other role in the application space', () => {
            for (const roleCode of ['member', 'guest', 'owner']) {
                expect(
                    SpaceRules.CanSeatSubjectContact(CREDENTIALING_SPACE_TYPES.Application, roleCode),
                ).toEqual({
                    Allowed: false,
                    Reason: expectedReason,
                });
            }
        });
    });
});
