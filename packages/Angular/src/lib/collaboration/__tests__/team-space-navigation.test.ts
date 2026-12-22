import '@angular/compiler';
import { afterAll, beforeAll, describe, expect, it, vi, type Mock } from 'vitest';
import { ApplicationManager, BaseApplication, WorkspaceStateManager } from '@memberjunction/ng-base-application';
import { NavigationService } from '@memberjunction/ng-shared';
import { NavigateBackToCredentialing, NavigateToPipelineSection, NavigateToTeamSpace } from '../team-space-navigation';

/** NavigationService listens for mousedown on `document` when built; these node tests give it a bare event target. */
beforeAll(() => {
    vi.stubGlobal('document', new EventTarget());
});
afterAll(() => {
    vi.unstubAllGlobals();
});

function credentialingApp(): BaseApplication {
    return new BaseApplication({ ID: 'CRED-APP-ID', Name: 'Credentialing', Path: 'credentialing' });
}

/** A real ApplicationManager whose active app is `active`. */
function managerWithActive(active: BaseApplication): ApplicationManager {
    const appManager = new ApplicationManager();
    vi.spyOn(appManager, 'GetActiveApp').mockReturnValue(active);
    return appManager;
}

/** `SwitchToApp` as MemberJunction answers it now; 6.3.0-edge.6 still declares `Promise<void>`. */
type SwitchToApp = (...args: Parameters<NavigationService['SwitchToApp']>) => Promise<boolean>;

/** A real NavigationService over `appManager` whose SwitchToApp is a mock that reports the switch as made. */
function navigationOver(appManager: ApplicationManager): { navigation: NavigationService; switchToApp: Mock<SwitchToApp> } {
    const navigation = new NavigationService(new WorkspaceStateManager(), appManager);
    const switchToApp = vi.fn<SwitchToApp>().mockResolvedValue(true);
    Object.defineProperty(navigation, 'SwitchToApp', { value: switchToApp });
    return { navigation, switchToApp };
}

describe('NavigateToTeamSpace', () => {
    it('opens the Team spaces nav item inside the active Credentialing app with view=space and space params', async () => {
        const appManager = managerWithActive(credentialingApp());
        const getByName = vi.spyOn(appManager, 'GetAppByName');
        const { navigation, switchToApp } = navigationOver(appManager);

        const ok = await NavigateToTeamSpace(appManager, navigation, 'SPACE-123');

        expect(ok).toBe(true);
        expect(getByName).not.toHaveBeenCalledWith('Collaboration');
        expect(switchToApp).toHaveBeenCalledWith('CRED-APP-ID', 'Team spaces', { view: 'space', space: 'SPACE-123' });
    });

    it('returns false when the space ID or services are missing', async () => {
        const appManager = managerWithActive(credentialingApp());
        const { navigation } = navigationOver(appManager);

        expect(await NavigateToTeamSpace(appManager, navigation, '   ')).toBe(false);
        expect(await NavigateToTeamSpace(null, navigation, 'SPACE-1')).toBe(false);
        expect(await NavigateToTeamSpace(appManager, null, 'SPACE-1')).toBe(false);
    });

    it('returns to Pipeline (Staff) or Workspace (Reviewer) inside Credentialing', async () => {
        const appManager = managerWithActive(credentialingApp());
        const { navigation, switchToApp } = navigationOver(appManager);

        expect(await NavigateBackToCredentialing(appManager, navigation, 'Staff', 'APP-1')).toBe(true);
        expect(switchToApp).toHaveBeenCalledWith('CRED-APP-ID', 'Pipeline', { applicationId: 'APP-1' });

        expect(await NavigateBackToCredentialing(appManager, navigation, 'Reviewer', 'APP-2')).toBe(true);
        expect(switchToApp).toHaveBeenCalledWith('CRED-APP-ID', 'Workspace', { applicationId: 'APP-2' });
    });

    it('returns false when Explorer reports that it did not make the switch', async () => {
        const appManager = managerWithActive(credentialingApp());
        const { navigation, switchToApp } = navigationOver(appManager);
        switchToApp.mockResolvedValue(false);

        expect(await NavigateToTeamSpace(appManager, navigation, 'SPACE-123')).toBe(false);
        expect(await NavigateToPipelineSection(appManager, navigation, 'APP-1', 'assign')).toBe(false);
        expect(await NavigateBackToCredentialing(appManager, navigation, 'Staff', 'APP-1')).toBe(false);
        expect(switchToApp).toHaveBeenCalledTimes(3);
    });
});
