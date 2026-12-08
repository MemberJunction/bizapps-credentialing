import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    OverrideCheckOperation,
    RequiredTextRule,
    STALE_RECORD_REASON,
    type OverrideCheckInput,
    type OverrideCheckOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingApplicationCheckEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { OperationSupport } from './OperationSupport.js';

type ApplicationCheckEntity = mjBizAppsCredentialingApplicationCheckEntity;

/** Optional test seams for racing `OverrideCheck` against `Record Check Result`. */
export interface OverrideCheckSeams {
    BeforeLock?: (applicationCheckID: string) => Promise<void> | void;
}

/**
 * Staff override for a current non-passing `ApplicationCheck`. Requires a reason, refuses
 * already-passed or non-current/stale checks, and runs under `AuthoringLock.ForApplication`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.OverrideCheck)
export class OverrideCheckServerOperation extends OverrideCheckOperation {
    public static readonly Seams: OverrideCheckSeams = {};

    protected override async Authorize(_input: OverrideCheckInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: OverrideCheckInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<OverrideCheckOutput> {
        if (!IsValidUUID(input.ApplicationCheckID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initialCheck = await provider.GetEntityObject<ApplicationCheckEntity>(
            CredentialingEntity.ApplicationCheck,
            user,
        );
        if (!(await initialCheck.InnerLoad(CompositeKey.FromID(input.ApplicationCheckID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initial = await ReviewAccess.Application(initialCheck.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');

        if (RequiredTextRule.IsBlank(input.Reason)) {
            OperationSupport.Refuse('Give the reason for overriding this check.');
        }

        if (OverrideCheckServerOperation.Seams.BeforeLock) {
            await OverrideCheckServerOperation.Seams.BeforeLock(initialCheck.ID);
        }

        const trimmedReason = input.Reason.trim();
        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const freshCheck = await provider.GetEntityObject<ApplicationCheckEntity>(
                CredentialingEntity.ApplicationCheck,
                user,
            );
            if (!(await freshCheck.InnerLoad(CompositeKey.FromID(initialCheck.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            if (!freshCheck.IsCurrent) {
                OperationSupport.Refuse(STALE_RECORD_REASON);
            }
            if (freshCheck.Result === 'Passed') {
                OperationSupport.Refuse('This check has already passed.');
            }

            const now = new Date();
            freshCheck.OverriddenByUserID = user.ID;
            freshCheck.OverriddenAt = now;
            freshCheck.OverrideReason = trimmedReason;
            await scope.Save(freshCheck);

            return { OverriddenAt: now.toISOString() };
        });
    }
}
