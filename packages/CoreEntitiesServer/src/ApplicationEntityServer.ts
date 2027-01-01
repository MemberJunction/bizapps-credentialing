/**
 * Server-side subclass of Application — an application. Its subject and program version never change.
 * An imported historical application (`IsHistorical`) is never changed (BR-16), except by the save that closes its
 * space: a space is created open and closed in a second save (spec, "Write boundary").
 *
 * An application is a Collaboration space (IS-A `MJ_BizApps_Collaboration: Spaces`, shared ID). Its Space columns are
 * set here, its Space leg is saved and deleted as the system user, and a new one is seated in its creating
 * transaction (collaboration/SpaceRecord.ts).
 *
 * Applicant data: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ApplicantRow.ts), so the generated GraphQL mutations are not a write path.
 */
import {
    BaseEntity,
    LogError,
    ValidationResult,
    type EntityDeleteOptions,
    type EntitySaveOptions,
    type IMetadataProvider,
    type UserInfo,
} from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    ApplicationLifecycleRules,
    CREDENTIALING_SPACE_TYPES,
    CredentialingEntity,
    type ApplicationStatus,
} from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingApplicationEntity } from '@mj-biz-apps/credentialing-entities';
import { CollaborationCodes } from './collaboration/CollaborationCodes.js';
import { ApplicationSpaceName } from './collaboration/CollaborationSync.js';
import { SpaceRecord } from './collaboration/SpaceRecord.js';
import { IMPORTED_RECORD_REASON } from './guards/AppendOnly.js';
import { ApplicantRow } from './guards/ApplicantRow.js';
import { LockedWrite } from './guards/LockedWrite.js';
import { OperationWrite } from './guards/OperationWrite.js';
import { ReviewRow } from './guards/ReviewRow.js';
import { StagePlanLoader } from './stages/StagePlanLoader.js';

const SOURCE = 'ApplicationEntityServer';
/** Names the system-user step: an application's Space leg is written as the system user. */
const SPACE_WRITE = 'Writing the space of an application';

@RegisterClass(BaseEntity, CredentialingEntity.Application)
export class ApplicationEntityServer extends mjBizAppsCredentialingApplicationEntity {
    /** Async validation enforces the version's stage plan on status updates, so it must run on every save. */
    public override get DefaultSkipAsyncValidation(): boolean {
        return false;
    }

    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ApplicantRow.Save(this, () => this.prepare(), () =>
            SpaceRecord.Save(this, SPACE_WRITE, (system, provider) => this.fillSpace(system, provider), () => super.Save(options)),
        );
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        if (ReviewRow.LoadedBoolean(this, 'IsHistorical') && OperationWrite.IsAllowed(this)) {
            LockedWrite.Refuse(this, 'delete', IMPORTED_RECORD_REASON);
            return false;
        }
        return ApplicantRow.Delete(this, () => SpaceRecord.Delete(this, SPACE_WRITE, () => super.Delete(options)));
    }

    /** The record's own `Status`, not its space's ({@link SpaceRecord.WithOwnStatus}). */
    public override GetAll(oldValues: boolean = false, onlyDirtyFields: boolean = false): Record<string, unknown> {
        return SpaceRecord.WithOwnStatus(this, super.GetAll(oldValues, onlyDirtyFields), oldValues, onlyDirtyFields);
    }

    public override async ValidateAsync(): Promise<ValidationResult> {
        const result = await super.ValidateAsync();
        if (!this.IsSaved || !LockedWrite.AnyChanged(this, ['Status']) || ReviewRow.LoadedBoolean(this, 'IsHistorical')) {
            return result;
        }
        const fromStatus = LockedWrite.LoadedString(this, 'Status') as ApplicationStatus | null;
        if (fromStatus == null || fromStatus === this.Status) {
            return result;
        }
        try {
            const provider = LockedWrite.ProviderOf(this);
            const plan = await StagePlanLoader.ForApplication(this, provider, this.ActiveUser);
            const kind = this.Kind ?? 'Initial';
            if (!ApplicationLifecycleRules.IsLegalEdge(fromStatus, this.Status, plan, kind, Boolean(plan.FollowUpRequiresCommittee))) {
                LockedWrite.Fail(result, SOURCE, `An application cannot move from ${fromStatus} to ${this.Status}.`);
            }
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            LogError(`${SOURCE}: checking application ${this.ID ?? '(new)'} transition failed: ${msg}`);
            LockedWrite.Fail(result, SOURCE, `The application was not saved: its stage plan could not be checked (${msg}).`);
        }
        return result;
    }

    /**
     * Restores the immutable columns, and refuses any change to an imported historical application but the one that
     * closes its space.
     */
    private async prepare(): Promise<string | null> {
        this.restoreImmutables();
        if (!ReviewRow.LoadedBoolean(this, 'IsHistorical')) {
            return null;
        }
        return this.onlyClosesSpace() ? null : IMPORTED_RECORD_REASON;
    }

    /** Whether this save of a saved application changes nothing but `ClosedAt`, from open to closed. */
    private onlyClosesSpace(): boolean {
        const changed = LockedWrite.ChangedFields(this);
        return changed.length === 1 && changed[0] === 'ClosedAt' && this.GetFieldByName('ClosedAt')?.OldValue == null && this.ClosedAt != null;
    }

    /**
     * Sets the Space columns. A new application's space is a root of type `credential-application`, owned by the
     * system user, inheriting no membership, belonging to its accrediting organization's Common organization (as the
     * roster reconcile anchored it before IS-A) and named for its subject and program unless a name is set. A saved
     * application keeps those columns as created; only an empty name is filled.
     */
    private async fillSpace(system: UserInfo, provider: IMetadataProvider): Promise<void> {
        if (this.IsSaved) {
            SpaceRecord.KeepCreateOnlyColumns(this);
            if (SpaceRecord.NeedsName(this)) {
                const facts = await SpaceRecord.ReadApplicationFacts(this.SubjectID, this.ProgramVersionID, system, provider);
                this.Name = ApplicationSpaceName(facts.SubjectDisplayName, facts.ProgramName);
            }
            return;
        }
        const facts = await SpaceRecord.ReadApplicationFacts(this.SubjectID, this.ProgramVersionID, system, provider);
        this.SpaceTypeID = await CollaborationCodes.SpaceTypeID(CREDENTIALING_SPACE_TYPES.Application, provider, system);
        this.OwnerID = system.ID;
        this.ParentID = null;
        this.InheritsMembership = false;
        this.OrganizationID = facts.CommonOrganizationID;
        if (SpaceRecord.NeedsName(this)) {
            this.Name = ApplicationSpaceName(facts.SubjectDisplayName, facts.ProgramName);
        }
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        this.restore('SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
        this.restore('ProgramVersionID', this.ProgramVersionID, (v) => (this.ProgramVersionID = v));
    }

    private restore(fieldName: string, current: string, assign: (value: string) => void): void {
        const kept = ApplicantRow.Kept(this, fieldName, current) ?? current;
        if (kept !== current) {
            assign(kept);
        }
    }
}
