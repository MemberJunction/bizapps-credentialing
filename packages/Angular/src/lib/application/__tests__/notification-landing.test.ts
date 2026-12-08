import { describe, expect, it } from 'vitest';
import { CredentialingRole, type Standing } from '../area-nav';
import { CLICK_WINDOW_MS, LandingFor, PickClickedNotification, TargetOf } from '../notification-landing';

const APP = '11111111-1111-4111-8111-111111111111';
const STD = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-11-18T12:00:00Z');

function standing(roles: string[], subjects = 1): Standing {
    return { RoleNames: roles, StaffOrganizations: roles.includes(CredentialingRole.Staff) ? [{ ID: APP, Name: 'Org' }] : [], OrganizationCount: null, SubjectCount: subjects };
}

function config(screen: string, extra: Record<string, string> = {}): string {
    return JSON.stringify({ Entity: 'MJ_BizApps_Credentialing: Applications', CredentialingTarget: { Screen: screen, ...extra } });
}

describe('notification-landing', () => {
    it('opens each audience on its screen with the record parameters', () => {
        expect(LandingFor(TargetOf(config('Pipeline', { ApplicationID: APP })), standing([CredentialingRole.Staff]))).toEqual({ Label: 'Pipeline', QueryParams: { applicationId: APP }, IsFallback: false });
        expect(LandingFor(TargetOf(config('Workspace', { ApplicationID: APP, StandardID: STD })), standing([CredentialingRole.Reviewer]))).toEqual({
            Label: 'Workspace',
            QueryParams: { applicationId: APP, standardId: STD },
            IsFallback: false,
        });
        expect(LandingFor(TargetOf(config('Standards', { ApplicationID: APP, StandardID: STD })), standing([CredentialingRole.Applicant]))?.Label).toBe('Standards');
        expect(LandingFor(TargetOf(config('My Applications', { ApplicationID: APP })), standing([CredentialingRole.Applicant]))?.Label).toBe('My Applications');
        expect(LandingFor(TargetOf(config('My Credentials', { ApplicationID: APP })), standing([CredentialingRole.Applicant]))).toMatchObject({ Label: 'My Credentials', IsFallback: false });
    });

    it('opens the default screen, without parameters, for a screen the user does not have', () => {
        expect(LandingFor(TargetOf(config('My Credentials')), standing([CredentialingRole.Applicant], 0))).toEqual({ Label: 'My Applications', QueryParams: {}, IsFallback: true });
        expect(LandingFor(TargetOf(config('Pipeline', { ApplicationID: APP })), standing([CredentialingRole.Reviewer]))).toEqual({ Label: 'Assignments', QueryParams: {}, IsFallback: true });
        expect(LandingFor(null, standing([CredentialingRole.Staff]))?.IsFallback).toBe(true);
        expect(LandingFor(null, standing([]))).toBeNull();
    });

    it('picks the notification being saved as read, else the one read most recently within the window', () => {
        const old = { Unread: false, Dirty: false, ReadAt: new Date(NOW.getTime() - CLICK_WINDOW_MS - 1000), UpdatedAt: null, ResourceConfiguration: config('Pipeline') };
        const recent = { Unread: false, Dirty: false, ReadAt: new Date(NOW.getTime() - 5000), UpdatedAt: null, ResourceConfiguration: config('Standards') };
        const saving = { Unread: false, Dirty: true, ReadAt: null, UpdatedAt: null, ResourceConfiguration: config('Workspace') };
        const other = { Unread: false, Dirty: true, ReadAt: null, UpdatedAt: null, ResourceConfiguration: JSON.stringify({ Entity: 'X' }) };
        expect(PickClickedNotification([old, recent, saving, other], NOW)).toBe(saving);
        expect(PickClickedNotification([old, recent, other], NOW)).toBe(recent);
        expect(PickClickedNotification([old], NOW)).toBeNull();
    });
});
