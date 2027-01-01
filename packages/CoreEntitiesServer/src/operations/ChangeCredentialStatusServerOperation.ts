import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    ChangeCredentialStatusOperation,
    CredentialingEntity,
    CredentialingOperation,
    CredentialRules,
    NOT_FOUND_REASON,
    type ChangeCredentialStatusInput,
    type ManualCredentialStatus,
    type StaffCredentialView,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCredentialStatusChangeEntity,
    mjBizAppsCredentialingCycleEntity,
} from '@mj-biz-apps/credentialing-entities';
import { CREDENTIAL_LIST_FIELDS, CredentialAccess, STATUS_CHANGE_FIELDS, type CredentialListRow, type StatusChangeRow } from '../decisions/CredentialSupport.js';
import { SignAndIssue } from '../decisions/SignAndIssue.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { Notifications } from '../notify/Notifications.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

const MANUAL: readonly ManualCredentialStatus[] = ['Suspended', 'Active', 'Revoked'];

/**
 * Staff's credential status change (FR-12.2): subject lock, then credential lock, on a fresh read;
 * `CredentialRules.CanChangeStatus` (Revoked is terminal; a reason is required); a status-change row with
 * the reason, actor and time; `Credential status changed` queued in the same transaction; and on
 * `Revoked` the credential's pending or open cycle closed (its renewal application, if any, stays for
 * staff to close or withdraw).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ChangeCredentialStatus)
export class ChangeCredentialStatusServerOperation extends ChangeCredentialStatusOperation {
    protected override async Authorize(_input: ChangeCredentialStatusInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(input: ChangeCredentialStatusInput, provider: IMetadataProvider, user: UserInfo): Promise<StaffCredentialView> {
        const before = await CredentialAccess.Load(input.CredentialID, provider, user);
        if (!before.IsStaff) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const to = MANUAL.find((s) => s === input.To);
        if (to == null) {
            OperationSupport.Refuse('Choose Suspended, Active or Revoked.');
        }
        const { view, issuingApplicationID, credentialID } = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(before.Subject.ID, provider, user);
            await AuthoringLock.ForCredential(before.Credential.ID, provider, user);
            const credential = await provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(CredentialingEntity.Credential, user);
            if (!(await credential.InnerLoad(CompositeKey.FromID(before.Credential.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const from = credential.Status;
            RequireRule(CredentialRules.CanChangeStatus(from, to, input.Reason ?? null));
            const now = SignAndIssue.Now();
            credential.Status = to;
            await scope.Save(credential);
            scope.CacheParentSubject(CredentialingEntity.Credential, credential.ID, credential.SubjectID);
            const change = await ChangeCredentialStatusServerOperation.recordChange(scope, credential, from, input.Reason.trim(), user, now, provider);
            if (credential.IssuingApplicationID != null) {
                await Notifications.Queue(scope, {
                    Kind: 'Credential status changed',
                    ApplicationID: credential.IssuingApplicationID,
                    ActorUserID: user.ID,
                    StatusChangeID: change.ID,
                    CredentialID: credential.ID,
                    NewStatus: to,
                });
            }
            if (to === 'Revoked') {
                await ChangeCredentialStatusServerOperation.closeCycles(scope, credential.ID, now, provider, user);
            }
            return {
                credentialID: credential.ID,
                issuingApplicationID: credential.IssuingApplicationID ?? null,
                view: await ChangeCredentialStatusServerOperation.view(credential.ID, before.Subject.DisplayName, provider, user),
            };
        });

        if (issuingApplicationID != null) {
            await NotificationActionCompletion.StampConditionNotMetForCredential(issuingApplicationID, provider);
        }
        if (to === 'Revoked') {
            await NotificationActionCompletion.StampCompleted({
                ResourceRecordID: credentialID,
                NotificationTypeNames: ['Credentialing: Credential expiring'],
                Provider: provider,
            });
        }

        return view;
    }

    private static async recordChange(
        scope: OperationWriteScope,
        credential: mjBizAppsCredentialingCredentialEntity,
        from: string,
        reason: string,
        user: UserInfo,
        now: Date,
        provider: IMetadataProvider,
    ): Promise<mjBizAppsCredentialingCredentialStatusChangeEntity> {
        const change = await OperationSupport.NewRecord<mjBizAppsCredentialingCredentialStatusChangeEntity>(provider, CredentialingEntity.CredentialStatusChange, user);
        change.CredentialID = credential.ID;
        change.SubjectID = credential.SubjectID;
        change.FromStatus = from;
        change.ToStatus = credential.Status;
        change.Reason = reason;
        change.ChangedByUserID = user.ID;
        change.ChangedAt = now;
        await scope.Save(change);
        return change;
    }

    /** Closes the credential's pending or open cycle (at most one, by the filtered unique index). */
    private static async closeCycles(scope: OperationWriteScope, credentialID: string, now: Date, provider: IMetadataProvider, user: UserInfo): Promise<void> {
        const result = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingCycleEntity>(
            { EntityName: CredentialingEntity.Cycle, ExtraFilter: `CredentialID = '${credentialID}' AND Status <> 'Closed'`, ResultType: 'entity_object', IgnoreMaxRows: true, SkipTotalRowCount: true },
            user,
        );
        if (!result.Success) {
            throw new Error(`Reading the cycles of credential ${credentialID} failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        for (const cycle of result.Results ?? []) {
            cycle.Status = 'Closed';
            cycle.ClosedAt = now;
            await scope.Save(cycle);
        }
    }

    /** The changed credential as the staff list shows it, read inside the transaction. */
    private static async view(credentialID: string, subjectName: string, provider: IMetadataProvider, user: UserInfo): Promise<StaffCredentialView> {
        const [rows, changes] = await RunView.FromMetadataProvider(provider).RunViews<CredentialListRow | StatusChangeRow>(
            [
                { EntityName: CredentialingEntity.Credential, ExtraFilter: `ID = '${credentialID}'`, Fields: CREDENTIAL_LIST_FIELDS, ResultType: 'simple', MaxRows: 1, SkipTotalRowCount: true },
                { EntityName: CredentialingEntity.CredentialStatusChange, ExtraFilter: `CredentialID = '${credentialID}'`, Fields: STATUS_CHANGE_FIELDS, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true },
            ],
            user,
        );
        const row = rows.Success ? (rows.Results[0] as CredentialListRow | undefined) : undefined;
        if (row == null || !changes.Success) {
            throw new Error(`Reading credential ${credentialID} after its status change failed.`);
        }
        return CredentialAccess.StaffView(row, subjectName, changes.Results as StatusChangeRow[]);
    }
}
