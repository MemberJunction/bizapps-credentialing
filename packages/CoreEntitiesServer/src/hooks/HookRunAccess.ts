import { CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import { CREDENTIALING_AUTOMATION_ROLE, CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingHookRunEntity } from '@mj-biz-apps/credentialing-entities';
import { OperationSupport } from '../operations/OperationSupport.js';
import { SystemUser } from '../guards/SystemUser.js';

type HookRunEntity = mjBizAppsCredentialingHookRunEntity;

/** Refusal when an application-only hook action is invoked for a credential/cycle run with no ApplicationID. */
export const HOOK_NOT_ABOUT_APPLICATION_REASON = 'This automation is not about an application.';

/**
 * Authorizes a credentialing hook Action caller and resolves the live `HookRun` it is acting for.
 *
 * The `Credentialing Automation` user holds no direct permissions on Credentialing entities, so every
 * hook Action must gate through {@link RequireRunning} first. It refuses with `Record not found.`
 * unless:
 * - the caller holds `Credentialing Automation`,
 * - `hookRunID` is a valid UUID naming an existing `HookRun`,
 * - that run is `Running` (`Superseded`, `Complete`, and `Failed` runs are refused), and
 * - when `applicationID` is supplied, the run's `ApplicationID` matches it.
 */
export class HookRunAccess {
    /**
     * Authorizes `user` and loads the live `Running` `HookRun` for `hookRunID`, optionally asserting
     * that it belongs to `applicationID`. Reads as the system user on `provider` so uncommitted
     * transaction state is visible and no automation-role Credentialing grants are needed.
     */
    public static async RequireRunning(
        hookRunID: string,
        applicationID: string | null,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<HookRunEntity> {
        if (user == null || !IsValidUUID(user.ID) || !OperationSupport.HoldsRole(user, CREDENTIALING_AUTOMATION_ROLE)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (hookRunID == null || !IsValidUUID(hookRunID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (applicationID != null && !IsValidUUID(applicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const system = SystemUser.Get('Authorizing a credentialing hook run');
        const run = await provider.GetEntityObject<HookRunEntity>(CredentialingEntity.HookRun, system);
        if (!(await run.InnerLoad(CompositeKey.FromID(hookRunID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (run.Status !== 'Running') {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (applicationID != null) {
            if (run.ApplicationID == null || !UUIDsEqual(run.ApplicationID, applicationID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
        }
        return run;
    }

    /**
     * Variant of {@link RequireRunning} for actions that write application-scoped records
     * (`Record Check Result`, `Post Observation`): refuses runs with no `ApplicationID`
     * ("This automation is not about an application.").
     */
    public static async RequireApplicationRunning(
        hookRunID: string,
        applicationID: string | null,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<HookRunEntity & { ApplicationID: string }> {
        const run = await HookRunAccess.RequireRunning(hookRunID, applicationID, provider, user);
        if (run.ApplicationID == null) {
            OperationSupport.Refuse(HOOK_NOT_ABOUT_APPLICATION_REASON);
        }
        return run as HookRunEntity & { ApplicationID: string };
    }
}
