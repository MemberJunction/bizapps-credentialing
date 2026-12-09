import { RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, UUIDsEqual } from '@memberjunction/global';
import type { mjBizAppsCollaborationSpaceMemberEntity } from '@mj-biz-apps/collaboration-entities';
import { CREDENTIALING_SYNC_SOURCE, CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import {
    mjBizAppsCredentialingReviewTeamEntity,
    type mjBizAppsCredentialingApplicationEntity,
} from '@mj-biz-apps/credentialing-entities';
import { CollaborationCodes } from './CollaborationCodes.js';
import { SPACE_MEMBERS_ENTITY } from './SpaceOwnerSeat.js';

interface SubjectRow {
    ID: string;
    AccreditingOrganizationID: string;
}

interface UserRow {
    UserID: string | null;
}

/** One seat to write: Team-band `member` for staff, Shared-band `client-member` for the subject's contacts. */
interface ReaderSeat {
    UserID: string;
    Role: 'member' | 'client-member';
    Band: 'Team' | 'Shared';
}

/**
 * The first reader seats of a new Application or Review Team space, written in the transaction that creates it.
 *
 * Applications and Review Teams are read through `Collaboration: Visible Spaces`, so a reader needs a seat. The
 * roster reconcile writes seats as a durable step after the commit; these are the seats a read needs at once, so a
 * record is readable by its organization's staff (and an application by its subject's contacts) the moment its
 * creating operation returns. Every later change belongs to the reconcile (`CollaborationSync`).
 */
export class InitialReaderSeats {
    /**
     * Seats, on the space of `record` (its own ID): a `member` for each user with an `OrganizationMembership` of the
     * subject's accrediting organization, and for an application a `client-member` for each `SubjectContact` user of
     * the subject who is not also staff. Written as the system user on `provider` with `SyncSource = 'credentialing'`.
     */
    public static async Write(
        record: mjBizAppsCredentialingApplicationEntity | mjBizAppsCredentialingReviewTeamEntity,
        system: UserInfo,
        provider: IMetadataProvider,
    ): Promise<void> {
        const isApplication = !(record instanceof mjBizAppsCredentialingReviewTeamEntity);
        const rv = RunView.FromMetadataProvider(provider);
        const subjectRes = await rv.RunView<SubjectRow>(
            {
                EntityName: CredentialingEntity.Subject,
                ExtraFilter: `ID = '${EscapeSQLString(record.SubjectID)}'`,
                Fields: ['ID', 'AccreditingOrganizationID'],
                MaxRows: 1,
                ResultType: 'simple',
            },
            system,
        );
        const subject = subjectRes.Success ? subjectRes.Results[0] : undefined;
        if (subject == null) {
            throw new Error(`The subject ${record.SubjectID} of the new space could not be read${subjectRes.Success ? '' : `: ${subjectRes.ErrorMessage}`}.`);
        }

        const views: RunViewParams[] = [
            {
                EntityName: CredentialingEntity.OrganizationMembership,
                ExtraFilter: `AccreditingOrganizationID = '${EscapeSQLString(subject.AccreditingOrganizationID)}'`,
                Fields: ['UserID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ];
        if (isApplication) {
            views.push({
                EntityName: CredentialingEntity.SubjectContact,
                ExtraFilter: `SubjectID = '${EscapeSQLString(subject.ID)}' AND UserID IS NOT NULL`,
                Fields: ['UserID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            });
        }
        const results = await rv.RunViews<UserRow>(views, system);
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Reading the readers of the new space failed: ${failed.ErrorMessage}`);
        }
        const staff = results[0]?.Results ?? [];
        const contacts = results[1]?.Results ?? [];

        const planned: ReaderSeat[] = [];
        const add = (userID: string | null, role: ReaderSeat['Role'], band: ReaderSeat['Band']): void => {
            if (userID == null || UUIDsEqual(userID, system.ID) || planned.some((s) => UUIDsEqual(s.UserID, userID))) {
                return;
            }
            planned.push({ UserID: userID, Role: role, Band: band });
        };
        // Staff first: a user who is both staff and a contact keeps the Team seat (RosterRules gives the staff seat only).
        for (const row of staff) {
            add(row.UserID, 'member', 'Team');
        }
        for (const row of contacts) {
            add(row.UserID, 'client-member', 'Shared');
        }

        for (const entry of planned) {
            const seat = await provider.GetEntityObject<mjBizAppsCollaborationSpaceMemberEntity>(SPACE_MEMBERS_ENTITY, system);
            seat.NewRecord();
            seat.SpaceID = record.ID;
            seat.UserID = entry.UserID;
            seat.SpaceRoleTypeID = await CollaborationCodes.RoleTypeID(entry.Role, provider, system);
            seat.Band = entry.Band;
            seat.Status = 'Active';
            seat.SyncSource = CREDENTIALING_SYNC_SOURCE;
            if (!(await seat.Save())) {
                throw new Error(seat.LatestResult?.CompleteMessage || `User ${entry.UserID} could not be seated on space ${record.ID}.`);
            }
        }
    }
}
