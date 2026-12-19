/**
 * Server-side subclass of OrganizationMembership — a membership names one person in one accrediting
 * organization for its whole life: both keys are fixed once it is created.
 */
import {
    BaseEntity,
    RunView,
    ValidationResult,
    type EntityDeleteOptions,
    type EntitySaveOptions,
} from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import { ALREADY_MEMBER_REASON, CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingOrganizationMembershipEntity } from '@mj-biz-apps/credentialing-entities';
import { LockedWrite } from './guards/LockedWrite.js';
import { DurableSteps } from './hooks/HookTriggers.js';

const SOURCE = 'OrganizationMembershipEntityServer';
const IMMUTABLE_FIELDS: readonly string[] = ['AccreditingOrganizationID', 'UserID'];

@RegisterClass(BaseEntity, CredentialingEntity.OrganizationMembership)
export class OrganizationMembershipEntityServer extends mjBizAppsCredentialingOrganizationMembershipEntity {
    /** Async validation carries the rules, so it must run on every save. */
    public override get DefaultSkipAsyncValidation(): boolean {
        return false;
    }

    public override async ValidateAsync(): Promise<ValidationResult> {
        const result = await super.ValidateAsync();
        if (this.IsSaved && LockedWrite.AnyChanged(this, IMMUTABLE_FIELDS)) {
            LockedWrite.Fail(result, SOURCE, 'A membership cannot be moved to another organization or person.');
        }
        // One membership per person and organization (UQ_OrganizationMembership_AccreditingOrganizationID_UserID),
        // said in a sentence rather than the database's constraint text (review plan Task 21, probe P27).
        if (!this.IsSaved && (await this.alreadyMember())) {
            LockedWrite.Fail(result, SOURCE, ALREADY_MEMBER_REASON);
        }
        return result;
    }

    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        const wasNew = !this.IsSaved;
        const hasDirty = this.Fields.some((f) => f.Dirty);
        const accreditingOrganizationID = this.AccreditingOrganizationID;
        const ok = await super.Save(options);
        if (ok && (wasNew || hasDirty) && IsValidUUID(accreditingOrganizationID)) {
            await DurableSteps.Enqueue(
                { Provider: LockedWrite.ProviderOf(this) },
                'Credentialing: Reconcile Organization Team Spaces',
                { AccreditingOrganizationID: accreditingOrganizationID },
                { Purpose: 'Enqueueing organization team space reconciliation' },
            );
        }
        return ok;
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        const accreditingOrganizationID = this.AccreditingOrganizationID;
        const ok = await super.Delete(options);
        if (ok && IsValidUUID(accreditingOrganizationID)) {
            await DurableSteps.Enqueue(
                { Provider: LockedWrite.ProviderOf(this) },
                'Credentialing: Reconcile Organization Team Spaces',
                { AccreditingOrganizationID: accreditingOrganizationID },
                { Purpose: 'Enqueueing organization team space reconciliation after delete' },
            );
        }
        return ok;
    }

    /** Whether the person already holds a membership of the organization, read as the saving user. */
    private async alreadyMember(): Promise<boolean> {
        if (!IsValidUUID(this.AccreditingOrganizationID) || !IsValidUUID(this.UserID)) {
            return false;
        }
        const res = await RunView.FromMetadataProvider(LockedWrite.ProviderOf(this)).RunView<{ ID: string }>(
            {
                EntityName: CredentialingEntity.OrganizationMembership,
                ExtraFilter: `AccreditingOrganizationID = '${this.AccreditingOrganizationID}' AND UserID = '${this.UserID}'`,
                Fields: ['ID'],
                MaxRows: 1,
                ResultType: 'simple',
            },
            this.ActiveUser,
        );
        return res.Success && (res.Results ?? []).length > 0;
    }
}
