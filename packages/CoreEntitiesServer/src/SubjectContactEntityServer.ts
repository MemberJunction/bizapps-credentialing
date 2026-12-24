/**
 * Server-side subclass of SubjectContact — a subject's contact (the user who acts for it). The subject and the user never change.
 *
 * Applicant data: written only inside one of the application's own operations
 * (guards/OperationWrite.ts). Any other save or delete is refused for every caller
 * (guards/ApplicantRow.ts), so the generated GraphQL mutations are not a write path.
 *
 * A contact's user reads the subject's applications through their spaces' seats (a `client-member` seat in the Shared
 * band, written by the roster reconcile), so every save and delete enqueues a reconcile of each of the subject's
 * applications, and linking a contact grants its user `Space Participant`, the MJ role Collaboration's own entities are
 * read with. Both happen in the operation's transaction, as the system user.
 */
import { BaseEntity, LogError, RunView, type EntityDeleteOptions, type EntitySaveOptions, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import type { MJUserRoleEntity } from '@memberjunction/core-entities';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { mjBizAppsCredentialingSubjectContactEntity } from '@mj-biz-apps/credentialing-entities';
import { SPACE_PARTICIPANT_ROLE } from './collaboration/CollaborationCodes.js';
import { ApplicantRow } from './guards/ApplicantRow.js';
import { LockedWrite } from './guards/LockedWrite.js';
import { SystemUser } from './guards/SystemUser.js';
import { DurableSteps } from './hooks/HookTriggers.js';

const ROLES_ENTITY = 'MJ: Roles';
const USER_ROLES_ENTITY = 'MJ: User Roles';
/** Names the system-user step. */
const CONTACT_SEATS = "Seating a subject contact on its subject's application spaces";

interface IDRow {
    ID: string;
}

@RegisterClass(BaseEntity, CredentialingEntity.SubjectContact)
export class SubjectContactEntityServer extends mjBizAppsCredentialingSubjectContactEntity {
    public override async Save(options?: EntitySaveOptions): Promise<boolean> {
        const linking = !this.IsSaved;
        return ApplicantRow.Save(this, () => this.prepare(), async () => {
            if (!(await super.Save(options))) {
                return false;
            }
            return this.afterWrite(linking ? 'create' : 'update', linking, this.SubjectID);
        });
    }

    public override async Delete(options?: EntityDeleteOptions): Promise<boolean> {
        return ApplicantRow.Delete(this, async () => {
            // Read before the platform delete: MJ resets a deleted record with NewRecord() once the delete commits.
            const subjectID = this.SubjectID;
            if (!(await super.Delete(options))) {
                return false;
            }
            return this.afterWrite('delete', false, subjectID);
        });
    }

    /** Restores the immutable columns. */
    private async prepare(): Promise<string | null> {
        this.restoreImmutables();
        return null;
    }

    /**
     * After a write of the contact row: on a link, grants the user `Space Participant`; then enqueues a reconcile of
     * each of the subject's applications. A failure is recorded as the write's refusal, so the operation rolls back.
     */
    private async afterWrite(kind: 'create' | 'update' | 'delete', linking: boolean, subjectID: string): Promise<boolean> {
        try {
            const system = SystemUser.Get(CONTACT_SEATS);
            const provider = LockedWrite.ProviderOf(this);
            if (linking) {
                await SubjectContactEntityServer.grantSpaceParticipant(this.UserID, provider, system);
            }
            await SubjectContactEntityServer.enqueueReconciles(subjectID, provider, system);
            return true;
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : String(err);
            LogError(`Subject contact ${kind}: seating its user failed: ${message}`);
            LockedWrite.Refuse(this, kind, `The contact was not saved: its seats could not be set up (${message}).`);
            return false;
        }
    }

    /** Grants `userID` the `Space Participant` role, once, as `system` on `provider` (the operation's transaction). */
    private static async grantSpaceParticipant(userID: string, provider: IMetadataProvider, system: UserInfo): Promise<void> {
        const rv = RunView.FromMetadataProvider(provider);
        const roles = await rv.RunView<IDRow>(
            { EntityName: ROLES_ENTITY, ExtraFilter: `Name = '${EscapeSQLString(SPACE_PARTICIPANT_ROLE)}'`, Fields: ['ID'], MaxRows: 1, ResultType: 'simple' },
            system,
        );
        const roleID = roles.Success ? roles.Results[0]?.ID : undefined;
        if (roleID == null) {
            throw new Error(`The ${SPACE_PARTICIPANT_ROLE} role could not be read${roles.Success ? '' : `: ${roles.ErrorMessage}`}.`);
        }
        const held = await rv.RunView<IDRow>(
            {
                EntityName: USER_ROLES_ENTITY,
                ExtraFilter: `UserID = '${EscapeSQLString(userID)}' AND RoleID = '${EscapeSQLString(roleID)}'`,
                Fields: ['ID'],
                MaxRows: 1,
                ResultType: 'simple',
            },
            system,
        );
        if (!held.Success) {
            throw new Error(`Reading the roles of user ${userID} failed: ${held.ErrorMessage}`);
        }
        if (held.Results.length > 0) {
            return;
        }
        const grant = await provider.GetEntityObject<MJUserRoleEntity>(USER_ROLES_ENTITY, system);
        grant.NewRecord();
        grant.UserID = userID;
        grant.RoleID = roleID;
        if (!(await grant.Save())) {
            throw new Error(grant.LatestResult?.CompleteMessage || `User ${userID} could not be granted the ${SPACE_PARTICIPANT_ROLE} role.`);
        }
    }

    /** Enqueues `Credentialing: Reconcile Team Spaces` for every application of `subjectID`, whatever its status. */
    private static async enqueueReconciles(subjectID: string, provider: IMetadataProvider, system: UserInfo): Promise<void> {
        const apps = await RunView.FromMetadataProvider(provider).RunView<IDRow>(
            {
                EntityName: CredentialingEntity.Application,
                ExtraFilter: `SubjectID = '${EscapeSQLString(subjectID)}'`,
                Fields: ['ID'],
                IgnoreMaxRows: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!apps.Success) {
            throw new Error(`Reading the applications of subject ${subjectID} failed: ${apps.ErrorMessage}`);
        }
        for (const app of apps.Results) {
            await DurableSteps.Enqueue({ Provider: provider }, 'Credentialing: Reconcile Team Spaces', { ApplicationID: app.ID });
        }
    }

    /** Puts every immutable column back to the value the row was loaded with. */
    private restoreImmutables(): void {
        this.restore('SubjectID', this.SubjectID, (v) => (this.SubjectID = v));
        this.restore('UserID', this.UserID, (v) => (this.UserID = v));
    }

    private restore(fieldName: string, current: string, assign: (value: string) => void): void {
        const kept = ApplicantRow.Kept(this, fieldName, current) ?? current;
        if (kept !== current) {
            assign(kept);
        }
    }
}
