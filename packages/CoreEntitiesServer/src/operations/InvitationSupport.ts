import { LogError, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import type { MJUserApplicationEntity, MJUserEntity, MJUserRoleEntity } from '@memberjunction/core-entities';
import { UserCache } from '@memberjunction/generic-database-provider';
import { EscapeSQLString, IsValidUUID } from '@memberjunction/global';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    CREDENTIALING_APPLICANT_ROLE,
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_REVIEWER_ROLE,
    CredentialingEntity,
    INVITATION_FAILED_NOTE,
    InvitationRules,
    MAGIC_LINK_BASELINE_ROLE,
    NOT_FOUND_REASON,
    REVIEW_INVITATION_FAILED_NOTE,
    type InviteApplicantOutput,
    type PeopleLinkResult,
    type ReissueInvitationOutput,
} from '@mj-biz-apps/credentialing-core';
import { SPACE_PARTICIPANT_ROLE } from '../collaboration/CollaborationCodes.js';
import { PersonUserLink } from '../guards/PersonUserLink.js';
import { CredentialingServices, type ExternalCredentialingRole } from '../services/CredentialingServices.js';
import { OperationSupport } from './OperationSupport.js';

export const USERS_ENTITY = 'MJ: Users';
export const ROLES_ENTITY = 'MJ: Roles';
export const APPLICATIONS_ENTITY = 'MJ: Applications';
export const USER_ROLES_ENTITY = 'MJ: User Roles';
export const USER_APPLICATIONS_ENTITY = 'MJ: User Applications';
export const COMMON_PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
export const COMMON_ORGANIZATIONS_ENTITY = 'MJ_BizApps_Common: Organizations';
export const CREDENTIALING_APPLICATION_NAME = 'Credentialing';

export const INTERNAL_ACCOUNT_REASON = 'This email belongs to an internal account and cannot be invited as an applicant.';
export const INVITATION_LINK_FAILED_NOTE = INVITATION_FAILED_NOTE;

/**
 * The roles an external account may hold: the three external Credentialing roles, `Magic Link Baseline`, and
 * `Space Participant`, which a subject contact's user holds to read its application space (SubjectContactEntityServer).
 */
const ALLOWED_EXTERNAL_ROLES: ReadonlySet<string> = new Set(
    [CREDENTIALING_APPLICANT_ROLE, CREDENTIALING_REVIEWER_ROLE, CREDENTIALING_COMMITTEE_ROLE, MAGIC_LINK_BASELINE_ROLE, SPACE_PARTICIPANT_ROLE].map((r) =>
        r.trim().toLowerCase(),
    ),
);

/** An ID-only row. */
export interface IDRow {
    ID: string;
}

/** A user row read as the system user. */
export interface UserAccountRow {
    ID: string;
    Email: string;
    Type: string;
    LinkedEntityID?: string | null;
    LinkedEntityRecordID?: string | null;
}

/** An accrediting organization row read as the calling staff member. */
export interface StaffOrganizationRow {
    ID: string;
    OrganizationID: string;
    Name: string;
}

/** A role name row from `MJ: User Roles`. */
interface UserRoleRow {
    Role: string;
}

/** Shared helpers for applicant, reviewer, committee-member, and signatory invitation operations. */
export class InvitationSupport {
    /**
     * True when `userRow` is an Owner or holds any role outside the three credentialing external
     * roles, `Magic Link Baseline` and `Space Participant`.
     */
    public static async IsInternalAccount(userRow: UserAccountRow, provider: IMetadataProvider, system: UserInfo): Promise<boolean> {
        if ((userRow.Type ?? '').trim().toLowerCase() === 'owner') {
            return true;
        }
        const res = await RunView.FromMetadataProvider(provider).RunView<UserRoleRow>(
            { EntityName: USER_ROLES_ENTITY, ExtraFilter: `UserID = '${EscapeSQLString(userRow.ID)}'`, Fields: ['Role'], ResultType: 'simple' },
            system,
        );
        if (!res.Success) {
            throw new Error(`Checking existing user roles failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? []).some((r) => !ALLOWED_EXTERNAL_ROLES.has((r.Role ?? '').trim().toLowerCase()));
    }

    /** Throws {@link INTERNAL_ACCOUNT_REASON} when `userRow` is an internal account. */
    public static async AssertExternalAccount(userRow: UserAccountRow, provider: IMetadataProvider, system: UserInfo): Promise<void> {
        if (await InvitationSupport.IsInternalAccount(userRow, provider, system)) {
            OperationSupport.Refuse(INTERNAL_ACCOUNT_REASON);
        }
    }

    /** Loads the accrediting organization by `accreditingOrganizationID` as `user`, or refuses as not found. */
    public static async LoadStaffOrganization(
        accreditingOrganizationID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<StaffOrganizationRow> {
        if (accreditingOrganizationID == null || !IsValidUUID(accreditingOrganizationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const [orgs] = await InvitationSupport.read<StaffOrganizationRow>(
            [
                {
                    EntityName: CredentialingEntity.AccreditingOrganization,
                    ExtraFilter: `ID = '${accreditingOrganizationID}'`,
                    Fields: ['ID', 'OrganizationID', 'Name'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            user,
            'accrediting organization',
        );
        if (orgs[0] == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return orgs[0];
    }

    /** Finds a user by normalized email as `system`, or null. */
    public static async FindUserByEmail(email: string, provider: IMetadataProvider, system: UserInfo): Promise<UserAccountRow | null> {
        const [users] = await InvitationSupport.read<UserAccountRow>(
            [
                {
                    EntityName: USERS_ENTITY,
                    ExtraFilter: `LOWER(Email) = LOWER('${EscapeSQLString(email)}')`,
                    Fields: ['ID', 'Email', 'Type', 'LinkedEntityID', 'LinkedEntityRecordID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            system,
            'user by email',
        );
        return users[0] ?? null;
    }

    /** Loads a user by `userID` as `system`, or null. */
    public static async LoadUserByID(userID: string, provider: IMetadataProvider, system: UserInfo): Promise<UserAccountRow | null> {
        if (userID == null || !IsValidUUID(userID)) {
            return null;
        }
        const [users] = await InvitationSupport.read<UserAccountRow>(
            [
                {
                    EntityName: USERS_ENTITY,
                    ExtraFilter: `ID = '${userID}'`,
                    Fields: ['ID', 'Email', 'Type', 'LinkedEntityID', 'LinkedEntityRecordID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            system,
            'user by ID',
        );
        return users[0] ?? null;
    }

    /**
     * Finds or creates the Common `People` row for `email`, then finds or creates the `MJ: Users`
     * row bound through `LinkedEntityID` / `LinkedEntityRecordID` (matching B2's `InviteApplicant`).
     * Uses {@link PersonUserLink.PersonIDForUser} so an existing user already linked either via
     * `User.LinkedEntityID` or legacy `People.LinkedUserID` reuses their existing Person record.
     */
    public static async EnsureUserAndPerson(
        input: { Email: string; FirstName: string; LastName: string },
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<{ UserID: string; PersonID: string; IsInternal: boolean }> {
        const email = InvitationRules.NormalizeEmail(input.Email);
        const peopleEntity = provider.EntityByName(COMMON_PEOPLE_ENTITY);
        if (peopleEntity == null) {
            throw new Error(`Entity '${COMMON_PEOPLE_ENTITY}' is not registered.`);
        }

        const existingUser = await InvitationSupport.FindUserByEmail(email, provider, system);
        if (existingUser != null) {
            const isInternal = await InvitationSupport.IsInternalAccount(existingUser, provider, system);
            let personID = await PersonUserLink.PersonIDForUser(existingUser.ID, provider, system);
            if (personID == null) {
                personID = await InvitationSupport.EnsurePersonForEmail(email, input.FirstName, input.LastName, provider, system);
                await InvitationSupport.linkExistingUserToPerson(existingUser, peopleEntity.ID, personID, provider, system);
            }
            return { UserID: existingUser.ID, PersonID: personID, IsInternal: isInternal };
        }

        const personID = await InvitationSupport.EnsurePersonForEmail(email, input.FirstName, input.LastName, provider, system);
        const newUser = await OperationSupport.NewRecord<MJUserEntity>(provider, USERS_ENTITY, system);
        newUser.Name = email;
        newUser.Email = email;
        newUser.FirstName = input.FirstName.trim();
        newUser.LastName = input.LastName.trim();
        newUser.Type = 'User';
        newUser.IsActive = true;
        newUser.LinkedEntityID = peopleEntity.ID;
        newUser.LinkedEntityRecordID = personID;
        await OperationSupport.Save(newUser);
        return { UserID: newUser.ID, PersonID: personID, IsInternal: false };
    }

    /** Finds an existing `MJ_BizApps_Common: People` row by normalized email or creates one as `system`. */
    public static async EnsurePersonForEmail(
        email: string,
        firstName: string,
        lastName: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<string> {
        const [existing] = await InvitationSupport.read<IDRow>(
            [
                {
                    EntityName: COMMON_PEOPLE_ENTITY,
                    ExtraFilter: `LOWER(Email) = LOWER('${EscapeSQLString(email)}')`,
                    Fields: ['ID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            system,
            'common person by email',
        );
        if (existing[0] != null) {
            return existing[0].ID;
        }
        const person = await OperationSupport.NewRecord<mjBizAppsCommonPersonEntity>(provider, COMMON_PEOPLE_ENTITY, system);
        person.FirstName = firstName.trim();
        person.LastName = lastName.trim();
        person.Email = email;
        await OperationSupport.Save(person);
        return person.ID;
    }

    /** Ensures `userID` holds `Credentialing Applicant` and a `Credentialing` application row, as `system`. */
    public static async EnsureApplicantGrants(userID: string, provider: IMetadataProvider, system: UserInfo): Promise<void> {
        await InvitationSupport.EnsureRoleAndAppGrants(userID, CREDENTIALING_APPLICANT_ROLE, provider, system);
    }

    /** Ensures `userID` holds the fixed external `roleName` and a `Credentialing` application row, as `system`. */
    public static async EnsureRoleAndAppGrants(
        userID: string,
        roleName: ExternalCredentialingRole,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<void> {
        const [roles, apps] = await InvitationSupport.read<IDRow>(
            [
                { EntityName: ROLES_ENTITY, ExtraFilter: `Name = '${EscapeSQLString(roleName)}'`, Fields: ['ID'], ResultType: 'simple' },
                { EntityName: APPLICATIONS_ENTITY, ExtraFilter: `Name = '${EscapeSQLString(CREDENTIALING_APPLICATION_NAME)}'`, Fields: ['ID'], ResultType: 'simple' },
            ],
            provider,
            system,
            'invitation grant targets',
        );
        if (roles.length !== 1 || apps.length !== 1) {
            throw new Error(`Inviting a person needs the ${roleName} role and the ${CREDENTIALING_APPLICATION_NAME} application.`);
        }
        const roleID = roles[0].ID;
        const appID = apps[0].ID;
        const [existingRoles, existingApps] = await InvitationSupport.read<IDRow>(
            [
                { EntityName: USER_ROLES_ENTITY, ExtraFilter: `UserID = '${userID}' AND RoleID = '${roleID}'`, Fields: ['ID'], ResultType: 'simple' },
                {
                    EntityName: USER_APPLICATIONS_ENTITY,
                    ExtraFilter: `UserID = '${userID}' AND ApplicationID = '${appID}'`,
                    Fields: ['ID'],
                    ResultType: 'simple',
                },
            ],
            provider,
            system,
            'existing role and application grants',
        );
        if (existingRoles.length === 0) {
            const grant = await OperationSupport.NewRecord<MJUserRoleEntity>(provider, USER_ROLES_ENTITY, system);
            grant.UserID = userID;
            grant.RoleID = roleID;
            await OperationSupport.Save(grant);
        }
        if (existingApps.length === 0) {
            const appGrant = await OperationSupport.NewRecord<MJUserApplicationEntity>(provider, USER_APPLICATIONS_ENTITY, system);
            appGrant.UserID = userID;
            appGrant.ApplicationID = appID;
            appGrant.IsActive = true;
            await OperationSupport.Save(appGrant);
        }
    }

    /** Refreshes the server-wide user cache after commit so new users and grants are immediately visible. */
    public static async RefreshUserCache(): Promise<void> {
        try {
            await UserCache.Instance.RefreshNow();
        } catch (err: unknown) {
            LogError(`Invitation committed, but refreshing the user cache failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    /**
     * Issues an applicant magic-link sign-in URL after commit. If issuing throws, the invitation
     * stays committed and the caller receives {@link INVITATION_LINK_FAILED_NOTE}.
     */
    public static async IssueLinkAfterCommit(email: string): Promise<ReissueInvitationOutput> {
        return InvitationSupport.IssueRoleLinkAfterCommit(email, CREDENTIALING_APPLICANT_ROLE, INVITATION_LINK_FAILED_NOTE);
    }

    /**
     * Issues a magic-link sign-in URL for one of the fixed external roles after commit. If issuing
     * throws, the committed records stay committed and the caller receives `failedNote`.
     */
    public static async IssueRoleLinkAfterCommit(
        email: string,
        roleName: ExternalCredentialingRole,
        failedNote: string = REVIEW_INVITATION_FAILED_NOTE,
    ): Promise<PeopleLinkResult> {
        try {
            const issuer = CredentialingServices.Invitations;
            const issued =
                issuer.IssueRoleLink != null
                    ? await issuer.IssueRoleLink(email, roleName)
                    : roleName === CREDENTIALING_APPLICANT_ROLE
                      ? await issuer.IssueApplicantLink(email)
                      : (() => {
                            throw new Error('The invitation issuer does not support review-area links.');
                        })();
            return {
                EmailSent: issued.EmailSent,
                InvitationUrl: issued.InvitationUrl,
                ExpiresAt: issued.ExpiresAt.toISOString(),
                InvitationNote: null,
            };
        } catch (err: unknown) {
            LogError(`Invitation committed for ${email}, but issuing the link failed: ${err instanceof Error ? err.message : String(err)}`);
            return {
                EmailSent: false,
                InvitationUrl: null,
                ExpiresAt: null,
                InvitationNote: failedNote,
            };
        }
    }

    /** Today's UTC date at midnight (for `DATE` columns). */
    public static TodayUtcDate(): Date {
        const now = new Date();
        return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    }

    /** Human-readable display name for a user row. */
    public static FormatPersonName(user: { FirstName: string | null; LastName: string | null; Name: string | null; Email: string }): string {
        const full = [user.FirstName?.trim() ?? '', user.LastName?.trim() ?? ''].filter((p) => p.length > 0).join(' ');
        if (full.length > 0) {
            return full;
        }
        const name = (user.Name ?? '').trim();
        return name.length > 0 ? name : user.Email;
    }

    /** Runs `params` in one RunViews call; throws on any failed view. */
    public static async Read<T>(params: RunViewParams[], provider: IMetadataProvider, user: UserInfo, label: string): Promise<T[][]> {
        return InvitationSupport.read<T>(params, provider, user, label);
    }

    private static async linkExistingUserToPerson(
        existingUser: UserAccountRow,
        peopleEntityID: string,
        personID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<void> {
        if (existingUser.LinkedEntityID == null || existingUser.LinkedEntityRecordID == null) {
            const userEntity = await provider.GetEntityObject<MJUserEntity>(USERS_ENTITY, system);
            if (await userEntity.Load(existingUser.ID)) {
                userEntity.LinkedEntityID = peopleEntityID;
                userEntity.LinkedEntityRecordID = personID;
                await OperationSupport.Save(userEntity);
                return;
            }
        }
        // Fallback when the user already links to another entity type (e.g. Employees): bind via LinkedUserID.
        const personEntity = await provider.GetEntityObject<mjBizAppsCommonPersonEntity>(COMMON_PEOPLE_ENTITY, system);
        if (await personEntity.Load(personID)) {
            personEntity.LinkedUserID = existingUser.ID;
            await OperationSupport.Save(personEntity);
        }
    }

    private static async read<T>(params: RunViewParams[], provider: IMetadataProvider, user: UserInfo, label: string): Promise<T[][]> {
        const results = await RunView.FromMetadataProvider(provider).RunViews<T>(params, user);
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Reading ${label} failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }
        return results.map((r) => r.Results);
    }
}

export type { InviteApplicantOutput };
