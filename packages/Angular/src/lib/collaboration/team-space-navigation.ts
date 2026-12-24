import type { ApplicationManager, BaseApplication } from '@memberjunction/ng-base-application';
import type { NavigationService } from '@memberjunction/ng-shared';
import { AreaNav } from '../application/area-nav';

function resolveCredentialingApp(appManager: ApplicationManager, appName: string): BaseApplication | null {
    const active = appManager.GetActiveApp?.();
    if (active && active.Name === appName) {
        return active;
    }
    const existing = appManager.GetAppByName(appName) ?? appManager.GetAppByPath('credentialing');
    if (existing) {
        return existing;
    }
    const authorized = appManager
        .GetAuthorizedSystemApps()
        .find((a) => a.Name === appName || a.Path?.toLowerCase() === 'credentialing');
    if (!authorized) {
        return null;
    }
    appManager.AdoptSessionApplication(authorized.ID);
    return appManager.GetAppById(authorized.ID) ?? authorized;
}

/**
 * Whether Explorer made the switch. `SwitchToApp` answers `false` when it did not (the navigation was
 * refused, or the nav item is gone); the MJ releases before that change answer nothing, which is a switch.
 */
function switched(outcome: boolean | void): boolean {
    return outcome !== false;
}

/** Switches Explorer to Credentialing's `Team spaces` resource opened to `spaceID` (on tab `tab` when given). */
export async function NavigateToTeamSpace(
    appManager: ApplicationManager | null,
    navigation: NavigationService | null,
    spaceID: string,
    tab?: string | null,
): Promise<boolean> {
    const intent = AreaNav.TeamSpaceNavigationIntent(spaceID);
    if (!intent || !appManager || !navigation) {
        return false;
    }
    const credApp = resolveCredentialingApp(appManager, intent.AppName);
    if (!credApp) {
        return false;
    }
    const params: Record<string, string> = { ...intent.QueryParams };
    if (tab && tab.trim().length > 0) {
        params['tab'] = tab.trim();
    }
    return switched(await navigation.SwitchToApp(credApp.ID, intent.NavItemLabel, params));
}

/** Opens Credentialing's Pipeline on `applicationID`, with the detail's `section` (`assign` or `decision`) brought forward. */
export async function NavigateToPipelineSection(
    appManager: ApplicationManager | null,
    navigation: NavigationService | null,
    applicationID: string,
    section: 'assign' | 'decision' | null,
): Promise<boolean> {
    const intent = AreaNav.CredentialingApplicationIntent('Staff', applicationID);
    if (!intent || !appManager || !navigation) {
        return false;
    }
    const credApp = resolveCredentialingApp(appManager, intent.AppName);
    if (!credApp) {
        return false;
    }
    return switched(await navigation.SwitchToApp(credApp.ID, intent.NavItemLabel, section ? { ...intent.QueryParams, section } : { ...intent.QueryParams }));
}

/** Switches Explorer back to Credentialing's `Pipeline` (staff) or `Workspace` (reviewer) for `applicationID`. */
export async function NavigateBackToCredentialing(
    appManager: ApplicationManager | null,
    navigation: NavigationService | null,
    audience: 'Staff' | 'Reviewer',
    applicationID: string,
): Promise<boolean> {
    const intent = AreaNav.CredentialingApplicationIntent(audience, applicationID);
    if (!intent || !appManager || !navigation) {
        return false;
    }
    const credApp = resolveCredentialingApp(appManager, intent.AppName);
    if (!credApp) {
        return false;
    }
    return switched(await navigation.SwitchToApp(credApp.ID, intent.NavItemLabel, intent.QueryParams));
}
