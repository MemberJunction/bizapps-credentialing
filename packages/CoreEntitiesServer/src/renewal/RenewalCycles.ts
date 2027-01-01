import { CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID } from '@memberjunction/global';
import { CredentialingEntity, CycleRules } from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingCycleEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';

const PURPOSE = 'Closing the cycle of an ended renewal';

/** Minimal credential fields needed to open its next `Pending` renewal cycle. */
export interface PendingCycleCredential {
    ID: string;
    SubjectID: string;
    IssuedOn: Date;
    ExpiresOn: Date;
}

/**
 * Shared renewal cycle lifecycle helpers (FR-13.1 / FR-13.4): creates a `Pending` cycle on issuance,
 * renewal, or external-credential recording, and closes an ended renewal's cycle when it reaches
 * `Decided`, `Withdrawn` or `Closed`.
 */
export class RenewalCycles {
    /** Creates the credential's `Pending` cycle with its window computed by {@link CycleRules.Window}. */
    public static async CreatePending(
        scope: OperationWriteScope,
        credential: PendingCycleCredential,
        leadDays: number,
        provider: IMetadataProvider,
        writer: UserInfo,
    ): Promise<mjBizAppsCredentialingCycleEntity> {
        const window = CycleRules.Window(credential.ExpiresOn, leadDays, credential.IssuedOn);
        const cycle = await OperationSupport.NewRecord<mjBizAppsCredentialingCycleEntity>(provider, CredentialingEntity.Cycle, writer);
        cycle.CredentialID = credential.ID;
        cycle.SubjectID = credential.SubjectID;
        cycle.WindowOpensOn = window.OpensOn;
        cycle.WindowClosesOn = window.ClosesOn;
        cycle.Status = 'Pending';
        cycle.OpenedAt = null;
        cycle.ClosedAt = null;
        cycle.LastReminderLeadDays = null;
        await scope.Save(cycle);
        return cycle;
    }

    /** Takes the credential lock of the cycle `cycleID` belongs to; nothing for a first application (`cycleID` null). */
    public static async LockCredentialOf(cycleID: string | null, provider: IMetadataProvider): Promise<void> {
        if (cycleID == null || !IsValidUUID(cycleID)) {
            return;
        }
        const system = SystemUser.Get(PURPOSE);
        const res = await RunView.FromMetadataProvider(provider).RunView<{ CredentialID: string }>(
            { EntityName: CredentialingEntity.Cycle, ExtraFilter: `ID = '${cycleID}'`, Fields: ['CredentialID'], ResultType: 'simple', MaxRows: 1, SkipTotalRowCount: true },
            system,
        );
        if (!res.Success) {
            throw new Error(`Reading the credential of cycle ${cycleID} failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const credentialID = res.Results[0]?.CredentialID;
        if (credentialID != null) {
            await AuthoringLock.ForCredential(credentialID, provider, system);
        }
    }

    /** Closes the cycle `cycleID` at `at` unless it is already closed; nothing for a first application. */
    public static async Close(scope: OperationWriteScope, cycleID: string | null, at: Date): Promise<void> {
        if (cycleID == null || !IsValidUUID(cycleID)) {
            return;
        }
        const cycle = await scope.Provider.GetEntityObject<mjBizAppsCredentialingCycleEntity>(CredentialingEntity.Cycle, SystemUser.Get(PURPOSE));
        if (!(await cycle.InnerLoad(CompositeKey.FromID(cycleID))) || cycle.Status === 'Closed') {
            return;
        }
        cycle.Status = 'Closed';
        cycle.ClosedAt = at;
        await scope.Save(cycle);
    }
}
