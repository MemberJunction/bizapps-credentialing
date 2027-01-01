import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    ChangeCredentialStandingOperation,
    CredentialingEntity,
    CredentialingOperation,
    CredentialRules,
    NOT_FOUND_REASON,
    type ChangeCredentialStandingInput,
    type StaffCredentialView,
    type Standing,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCredentialStatusChangeEntity,
} from '@mj-biz-apps/credentialing-entities';
import { CREDENTIAL_LIST_FIELDS, CredentialAccess, STATUS_CHANGE_FIELDS, type CredentialListRow, type StatusChangeRow } from '../decisions/CredentialSupport.js';
import { SignAndIssue } from '../decisions/SignAndIssue.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

const STANDINGS: readonly Standing[] = ['Full', 'Conditional', 'Probation'];

/**
 * Staff's credential standing change: subject lock, then credential lock, on a fresh read;
 * `CredentialRules.CanChangeStanding` (only an active credential has a standing; a reason is
 * required); writes a `CredentialStatusChange` row with `ChangeKind = 'Standing'`, the reason,
 * actor and time.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ChangeCredentialStanding)
export class ChangeCredentialStandingServerOperation extends ChangeCredentialStandingOperation {
    protected override async Authorize(_input: ChangeCredentialStandingInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ChangeCredentialStandingInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<StaffCredentialView> {
        const before = await CredentialAccess.Load(input.CredentialID, provider, user);
        if (!before.IsStaff) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const to = STANDINGS.find((s) => s === input.To);
        if (to == null) {
            OperationSupport.Refuse('Choose Full, Conditional or Probation standing.');
        }

        const { view, issuingApplicationID } = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(before.Subject.ID, provider, user);
            await AuthoringLock.ForCredential(before.Credential.ID, provider, user);

            const credential = await provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(
                CredentialingEntity.Credential,
                user,
            );
            if (!(await credential.InnerLoad(CompositeKey.FromID(before.Credential.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const from = credential.Standing ?? 'Full';
            RequireRule(CredentialRules.CanChangeStanding(credential.Status, from, to, input.Reason ?? null));

            const now = SignAndIssue.Now();
            credential.Standing = to;
            await scope.Save(credential);
            scope.CacheParentSubject(CredentialingEntity.Credential, credential.ID, credential.SubjectID);

            await ChangeCredentialStandingServerOperation.recordChange(
                scope,
                credential,
                from,
                to,
                input.Reason.trim(),
                user,
                now,
                provider,
            );

            return {
                issuingApplicationID: credential.IssuingApplicationID ?? null,
                view: await ChangeCredentialStandingServerOperation.view(
                    credential.ID,
                    before.Subject.DisplayName,
                    provider,
                    user,
                ),
            };
        });

        if (issuingApplicationID != null) {
            await NotificationActionCompletion.StampConditionNotMetForCredential(issuingApplicationID, provider);
        }

        return view;
    }

    private static async recordChange(
        scope: OperationWriteScope,
        credential: mjBizAppsCredentialingCredentialEntity,
        from: Standing,
        to: Standing,
        reason: string,
        user: UserInfo,
        now: Date,
        provider: IMetadataProvider,
    ): Promise<mjBizAppsCredentialingCredentialStatusChangeEntity> {
        const change = await OperationSupport.NewRecord<mjBizAppsCredentialingCredentialStatusChangeEntity>(
            provider,
            CredentialingEntity.CredentialStatusChange,
            user,
        );
        change.CredentialID = credential.ID;
        change.SubjectID = credential.SubjectID;
        change.FromStatus = from;
        change.ToStatus = to;
        change.ChangeKind = 'Standing';
        change.Reason = reason;
        change.ChangedByUserID = user.ID;
        change.ChangedAt = now;
        await scope.Save(change);
        return change;
    }

    private static async view(
        credentialID: string,
        subjectName: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<StaffCredentialView> {
        const [rows, changes] = await RunView.FromMetadataProvider(provider).RunViews<CredentialListRow | StatusChangeRow>(
            [
                {
                    EntityName: CredentialingEntity.Credential,
                    ExtraFilter: `ID = '${credentialID}'`,
                    Fields: CREDENTIAL_LIST_FIELDS,
                    ResultType: 'simple',
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.CredentialStatusChange,
                    ExtraFilter: `CredentialID = '${credentialID}'`,
                    Fields: STATUS_CHANGE_FIELDS,
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
            ],
            user,
        );
        const row = rows.Success ? (rows.Results[0] as CredentialListRow | undefined) : undefined;
        if (row == null || !changes.Success) {
            throw new Error(`Reading credential ${credentialID} after its standing change failed.`);
        }
        return CredentialAccess.StaffView(row, subjectName, changes.Results as StatusChangeRow[]);
    }
}
