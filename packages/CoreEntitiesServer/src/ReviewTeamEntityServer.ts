/**
 * Server-side subclass of ReviewTeam — a named team of reviewers on an application. Its
 * application, subject and kind never change; the subject is always the application's.
 *
 * Review data of a subject: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ReviewRow.ts), so the generated GraphQL mutations are not a write path.
 *
 * A review team is a Collaboration space (IS-A `MJ_BizApps_Collaboration: Spaces`, shared ID) under its application's
 * review panel. Its Space columns are set here once the row guards admitted the write, its Space leg is saved and
 * deleted as the system user, and a new one is seated in its creating transaction (collaboration/SpaceRecord.ts).
 */
import { BaseEntity, type EntityDeleteOptions, type EntitySaveOptions, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity, SpaceRules } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingReviewTeamEntity } from '@mj-biz-apps/credentialing-entities';
import { CollaborationCodes } from './collaboration/CollaborationCodes.js';
import { ReviewPanelSpace } from './collaboration/ReviewPanelSpace.js';
import { SpaceRecord } from './collaboration/SpaceRecord.js';
import { ReviewRow, type ReviewRowRules } from './guards/ReviewRow.js';

const KINDS: readonly mjBizAppsCredentialingReviewTeamEntity['Kind'][] = ['Desk Review', 'Site Visit', 'Oral Board'];
/** Names the system-user step: a review team's Space leg is written as the system user. */
const SPACE_WRITE = 'Writing the space of a review team';

@RegisterClass(BaseEntity, CredentialingEntity.ReviewTeam)
export class ReviewTeamEntityServer extends mjBizAppsCredentialingReviewTeamEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        return ReviewRow.Save(this, this.rules(), () =>
            SpaceRecord.Save(this, SPACE_WRITE, (system, provider) => this.fillSpace(system, provider), () => super.Save(options)),
        );
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ReviewRow.Delete(this, this.rules(), () => SpaceRecord.Delete(this, SPACE_WRITE, () => super.Delete(options)));
    }

    /** The record's own `Status`, not its space's ({@link SpaceRecord.WithOwnStatus}). */
    public override GetAll(oldValues: boolean = false, onlyDirtyFields: boolean = false): Record<string, unknown> {
        return SpaceRecord.WithOwnStatus(this, super.GetAll(oldValues, onlyDirtyFields), oldValues, onlyDirtyFields);
    }

    private rules(): ReviewRowRules {
        return {
            Restore: () => this.restoreImmutables(),
            ApplicationID: () => this.ApplicationID,
            Parent: { EntityName: CredentialingEntity.Application, ID: () => this.ApplicationID, Assign: (subjectID) => (this.SubjectID = subjectID) },
        };
    }

    /**
     * Sets the Space columns. A new team's space has the type of its kind, is owned by the system user, inherits no
     * membership and sits under its application's review panel, created here when the application has none yet; it is
     * named for its kind unless a name is set. A saved team keeps those columns as created; only an empty name is filled.
     */
    private async fillSpace(system: UserInfo, provider: IMetadataProvider): Promise<void> {
        if (this.IsSaved) {
            SpaceRecord.KeepCreateOnlyColumns(this);
            if (SpaceRecord.NeedsName(this)) {
                this.Name = this.Kind;
            }
            return;
        }
        this.SpaceTypeID = await CollaborationCodes.SpaceTypeID(SpaceRules.TypeCodeForTeamKind(this.Kind), provider, system);
        this.OwnerID = system.ID;
        this.InheritsMembership = false;
        this.ParentID = await ReviewPanelSpace.Ensure(this.ApplicationID, system, provider);
        if (SpaceRecord.NeedsName(this)) {
            this.Name = this.Kind;
        }
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        ReviewRow.KeepText(this, 'ApplicationID', this.ApplicationID, (v) => (this.ApplicationID = v));
        ReviewRow.KeepText(this, 'SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
        ReviewRow.KeepChoice(this, 'Kind', this.Kind, KINDS, (v) => (this.Kind = v));
    }
}
