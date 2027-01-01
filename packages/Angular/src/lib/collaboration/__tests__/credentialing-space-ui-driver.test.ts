import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import { DEFAULT_SPACE_RULES } from '@mj-biz-apps/collaboration-core';
import { UIDriverRegistry, type SpaceTabDescriptor, type SpaceUIContext } from '@mj-biz-apps/collaboration-ng-widgets';
import { ApplicationSpaceTabComponent } from '../application-space-tab.component';
import { CredentialingSpaceUIDriver, LoadCredentialingSpaceUIDriver, ResolveMeetingsTabComponent } from '../credentialing-space-ui-driver';
import { CredentialingMeetingsTabComponent } from '../tabs/credentialing-meetings-tab.component';
import { ChecksSpaceTabComponent, ReviewWorkspaceSpaceTabComponent } from '../tabs/team-space-tabs.component';
import { StandardsSpaceTabComponent } from '../tabs/standards-space-tab.component';

function viewer(roles: string[]): UserInfo {
    return new UserInfo(undefined, {
        ID: '11111111-1111-1111-1111-111111111111',
        Email: 'v@example.test',
        Name: 'Viewer',
        UserRoles: roles.map((Role) => ({ Role })),
    });
}

function context(code: string, roles: string[]): SpaceUIContext {
    return {
        space: null,
        type: null,
        spaceTypeCode: code,
        rules: structuredClone(DEFAULT_SPACE_RULES),
        viewer: viewer(roles),
    };
}

const DEFAULTS: SpaceTabDescriptor[] = [
    { key: 'Overview', label: 'Overview', sortKey: 10 },
    { key: 'Chat', label: 'Chat', sortKey: 40 },
    { key: 'People', label: 'People', sortKey: 50 },
];

describe('CredentialingSpaceUIDriver', () => {
    it('registers under CredentialingSpaceUIDriver in UIDriverRegistry', () => {
        LoadCredentialingSpaceUIDriver();
        const resolved = UIDriverRegistry.Instance.ResolveDriver('CredentialingSpaceUIDriver');
        expect(resolved).toBeInstanceOf(CredentialingSpaceUIDriver);
    });

    it('gives an applicant the Shared tabs and keeps Overview, Chat and People', () => {
        const tabs = new CredentialingSpaceUIDriver().GetTabs(context('credential-application', ['Credentialing Applicant']), DEFAULTS);
        expect(tabs.map((t) => t.key)).toEqual(['Overview', 'standards', 'documents', 'report-response', 'decision', 'Chat', 'People']);
        expect(tabs[1].component).toBe(StandardsSpaceTabComponent);
    });

    it('gives staff the Team tabs too', () => {
        const tabs = new CredentialingSpaceUIDriver().GetTabs(context('credential-application', ['Credentialing Staff']), DEFAULTS);
        expect(tabs.map((t) => t.key)).toEqual([
            'Overview',
            'standards',
            'documents',
            'report-response',
            'decision',
            'Chat',
            'People',
            'review',
            'checks',
            'conditions',
            'history',
        ]);
        expect(tabs.find((t) => t.key === 'checks')?.component).toBe(ChecksSpaceTabComponent);
    });

    it('gives the sealed spaces the application summary, the review workspace and the registered Meetings tab', () => {
        const tabs = new CredentialingSpaceUIDriver().GetTabs(context('desk-review-team', ['Credentialing Reviewer']), DEFAULTS);
        expect(tabs.map((t) => t.key)).toEqual(['Overview', 'credentialing-application', 'review-workspace', 'Chat', 'meetings', 'People']);
        expect(tabs.find((t) => t.key === 'credentialing-application')?.component).toBe(ApplicationSpaceTabComponent);
        expect(tabs.find((t) => t.key === 'review-workspace')?.component).toBe(ReviewWorkspaceSpaceTabComponent);
        expect(tabs.find((t) => t.key === 'meetings')?.component).toBe(CredentialingMeetingsTabComponent);
        expect(ResolveMeetingsTabComponent()).toBe(CredentialingMeetingsTabComponent);
    });

    it('applies the type labels', () => {
        const ctx = context('credential-application', ['Credentialing Applicant']);
        ctx.rules = { ...ctx.rules, Labels: { Tabs: { standards: 'My standards' } } };
        const tabs = new CredentialingSpaceUIDriver().GetTabs(ctx, DEFAULTS);
        expect(tabs.find((t) => t.key === 'standards')?.label).toBe('My standards');
    });

    it('shows the risk card to Team only', () => {
        const driver = new CredentialingSpaceUIDriver();
        expect(driver.GetOverviewCards(context('credential-application', ['Credentialing Applicant']), []).map((c) => [c.key, c.side])).toEqual([
            ['credentialing-application-hero', 'Shared'],
        ]);
        expect(driver.GetOverviewCards(context('credential-application', ['Credentialing Staff']), []).map((c) => [c.key, c.side])).toEqual([
            ['credentialing-application-hero', 'Shared'],
            ['credentialing-application-risk', 'Team'],
        ]);
        expect(driver.GetOverviewCards(context('review-panel', ['Credentialing Staff']), [])).toEqual([]);
    });

    it('leaves chips and actions alone before the bundle is loaded', () => {
        const driver = new CredentialingSpaceUIDriver();
        const ctx = context('credential-application', ['Credentialing Staff']);
        expect(driver.GetHeaderChips(ctx, [])).toEqual([]);
        expect(driver.GetHeaderActions(ctx, [])).toEqual([]);
    });

    it('describes the application record for the details form, and keeps the vocabulary', () => {
        const driver = new CredentialingSpaceUIDriver();
        expect(driver.GetDetailsForm(context('credential-application', []))?.entityName).toBe('MJ_BizApps_Credentialing: Applications');
        expect(driver.GetDetailsForm(context('review-panel', []))).toBeUndefined();
        expect(driver.GetVocabulary(context('credential-application', []))).toBe('Application');
    });

    it('AfterSpaceOpened returns a promise, so Collaboration rebuilds the header once the bundle has loaded', async () => {
        const result = new CredentialingSpaceUIDriver().AfterSpaceOpened({
            spaceId: '22222222-2222-2222-2222-222222222222',
            spaceTypeCode: 'credential-application',
        } as Parameters<CredentialingSpaceUIDriver['AfterSpaceOpened']>[0]);
        expect(result).toBeInstanceOf(Promise);
        await expect(result).resolves.toBeUndefined();
    });
});
