import { Metadata, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import type { MJUserEntity } from '@memberjunction/core-entities';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    ApplicationLifecycleRules,
    CredentialingEntity,
    InvitationRules,
    NOT_FOUND_REASON,
    type ApplicationKind,
    type ApplicationStatus,
    type RuleResult,
    type VersionStatus,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { LockedWrite } from '../guards/LockedWrite.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { DurableSteps } from '../hooks/HookTriggers.js';
import { ApplicationCreation } from '../operations/ApplicationCreation.js';
import {
    COMMON_PEOPLE_ENTITY,
    InvitationSupport,
    USERS_ENTITY,
    type IDRow,
    type UserAccountRow,
} from '../operations/InvitationSupport.js';
import { OperationSupport } from '../operations/OperationSupport.js';

const SUBJECT_NAME_MAX_LENGTH = 255;

export interface CreateIntakeApplicationInput {
    FormResponseID: string;
    PersonID: string;
    Email: string;
    DisplayName: string;
    VersionID: string;
}

export interface CreateIntakeApplicationResult {
    ApplicationID: string;
    Created: boolean;
}

export interface IntakeApplicationSeams {
    /** Called inside the write transaction after creating the application, before committing/returning. */
    AfterCreateBeforeReturn?: (applicationID: string) => Promise<void> | void;
}

interface LoadedIntakeVersion {
    ID: string;
    ProgramID: string;
    Status: VersionStatus;
    IntakeFormID: string | null;
}

interface LoadedIntakeProgram {
    ID: string;
    AccreditingOrganizationID: string;
    SubjectType: mjBizAppsCredentialingProgramEntity['SubjectType'];
}

interface PersonNameRow {
    ID: string;
    FirstName: string;
    LastName: string;
    Email: string | null;
}

interface SubjectMatchRow {
    ID: string;
    SubjectType: mjBizAppsCredentialingProgramEntity['SubjectType'];
}

interface SubjectNameRow {
    DisplayName: string;
}

interface ExistingApplicationRow {
    Status: ApplicationStatus;
    IsHistorical: boolean;
    Kind: ApplicationKind;
}

interface ExistingContactRow {
    ID: string;
    UserID: string;
}

/**
 * Creates (or idempotently returns) a Draft application from a submitted anonymous intake form
 * response, matching or creating the respondent's Subject and user grants under a serialized
 * `(AccreditingOrganizationID, PersonID)` lock and queueing the applicant invitation only after commit.
 */
export class IntakeApplication {
    public static readonly Seams: IntakeApplicationSeams = {};

    public static async Create(
        input: CreateIntakeApplicationInput,
        provider: IMetadataProvider = Metadata.Provider,
        caller?: UserInfo,
    ): Promise<CreateIntakeApplicationResult> {
        if (!IsValidUUID(input.FormResponseID) || !IsValidUUID(input.PersonID) || !IsValidUUID(input.VersionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const email = InvitationRules.NormalizeEmail(input.Email ?? '');
        if (!InvitationRules.IsValidEmail(email)) {
            OperationSupport.Refuse('Enter a valid email address.');
        }

        const system = SystemUser.Get('Creating application from intake');
        const creatorUser = caller ?? system;
        const initial = await IntakeApplication.loadVersionAndProgram(input.VersionID, provider, system);

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForUserEmail(email, provider, system);
            await AuthoringLock.ForPartyPerson(initial.Program.AccreditingOrganizationID, input.PersonID, provider, system);

            const existingByResponse = await IntakeApplication.findByIntakeResponse(input.FormResponseID, provider, system);
            if (existingByResponse != null) {
                return { ApplicationID: existingByResponse, Created: false };
            }

            const { Version: version, Program: program } = await IntakeApplication.loadVersionAndProgram(input.VersionID, provider, system);
            IntakeApplication.require(
                ApplicationLifecycleRules.CanStart([], version.Status, program.SubjectType, program.SubjectType, 'Initial'),
            );

            const peopleEntity = provider.EntityByName(COMMON_PEOPLE_ENTITY);
            if (peopleEntity == null) {
                throw new Error(`Entity '${COMMON_PEOPLE_ENTITY}' is not registered.`);
            }

            const person = await IntakeApplication.loadPerson(input.PersonID, provider, system);
            const names = IntakeApplication.resolveNames(person, input.DisplayName);
            const contactUserID = await IntakeApplication.ensureExternalUserForPerson(
                input.PersonID,
                peopleEntity.ID,
                email,
                names,
                provider,
                system,
            );
            await InvitationSupport.EnsureApplicantGrants(contactUserID, provider, system);

            const subjectID = await IntakeApplication.ensureSubjectAndContact(
                {
                    OrganizationID: program.AccreditingOrganizationID,
                    ProgramSubjectType: program.SubjectType,
                    VersionID: version.ID,
                    VersionStatus: version.Status,
                    PeopleEntityID: peopleEntity.ID,
                    PersonID: input.PersonID,
                    Email: email,
                    DisplayName: input.DisplayName,
                    ContactUserID: contactUserID,
                },
                provider,
                creatorUser,
                system,
                scope,
            );

            const application = await ApplicationCreation.CreateDraft(
                {
                    SubjectID: subjectID,
                    ProgramVersionID: version.ID,
                    Kind: 'Initial',
                    IntakeFormResponseID: input.FormResponseID,
                    ResponseUser: system,
                },
                provider,
                creatorUser,
                scope,
            );

            await DurableSteps.Enqueue(
                scope,
                'Credentialing: Send Intake Invitation',
                {
                    FormResponseID: input.FormResponseID,
                    ApplicationID: application.ID,
                    Email: email,
                },
                {
                    WorkflowName: `Credentialing intake invitation ${input.FormResponseID}`,
                    Reasoning: `Send applicant invitation for intake response ${input.FormResponseID} after application ${application.ID} commits.`,
                    Description: `Send magic-link applicant invitation for intake response ${input.FormResponseID}.`,
                    Purpose: 'Enqueueing intake invitation delivery',
                },
            );

            await IntakeApplication.Seams.AfterCreateBeforeReturn?.(application.ID);
            return { ApplicationID: application.ID, Created: true };
        });
    }

    private static async findByIntakeResponse(
        formResponseID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<string | null> {
        const [rows] = await InvitationSupport.Read<IDRow>(
            [
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `IntakeFormResponseID = '${EscapeSQLString(formResponseID)}'`,
                    Fields: ['ID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            system,
            'existing intake application',
        );
        return rows[0]?.ID ?? null;
    }

    private static async loadVersionAndProgram(
        versionID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<{ Version: LoadedIntakeVersion; Program: LoadedIntakeProgram }> {
        const [versions] = await InvitationSupport.Read<LoadedIntakeVersion>(
            [
                {
                    EntityName: CredentialingEntity.ProgramVersion,
                    ExtraFilter: `ID = '${EscapeSQLString(versionID)}'`,
                    Fields: ['ID', 'ProgramID', 'Status', 'IntakeFormID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            system,
            'intake program version',
        );
        const version = versions[0];
        if (version == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const [programs] = await InvitationSupport.Read<LoadedIntakeProgram>(
            [
                {
                    EntityName: CredentialingEntity.Program,
                    ExtraFilter: `ID = '${EscapeSQLString(version.ProgramID)}'`,
                    Fields: ['ID', 'AccreditingOrganizationID', 'SubjectType'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            system,
            'intake program',
        );
        const program = programs[0];
        if (program == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return { Version: version, Program: program };
    }

    private static async loadPerson(personID: string, provider: IMetadataProvider, system: UserInfo): Promise<PersonNameRow> {
        const [people] = await InvitationSupport.Read<PersonNameRow>(
            [
                {
                    EntityName: COMMON_PEOPLE_ENTITY,
                    ExtraFilter: `ID = '${EscapeSQLString(personID)}'`,
                    Fields: ['ID', 'FirstName', 'LastName', 'Email'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            system,
            'respondent person',
        );
        if (people[0] == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return people[0];
    }

    private static async ensureExternalUserForPerson(
        personID: string,
        peopleEntityID: string,
        email: string,
        names: { FirstName: string; LastName: string },
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<string> {
        const existingUser: UserAccountRow | null = await InvitationSupport.FindUserByEmail(email, provider, system);
        if (existingUser != null) {
            await InvitationSupport.AssertExternalAccount(existingUser, provider, system);
            if (existingUser.LinkedEntityID == null || existingUser.LinkedEntityRecordID == null) {
                const userEntity = await provider.GetEntityObject<MJUserEntity>(USERS_ENTITY, system);
                if (await userEntity.Load(existingUser.ID)) {
                    userEntity.LinkedEntityID = peopleEntityID;
                    userEntity.LinkedEntityRecordID = personID;
                    await OperationSupport.Save(userEntity);
                }
            }
            return existingUser.ID;
        }

        const newUser = await OperationSupport.NewRecord<MJUserEntity>(provider, USERS_ENTITY, system);
        newUser.Name = email;
        newUser.Email = email;
        newUser.FirstName = names.FirstName;
        newUser.LastName = names.LastName;
        newUser.Type = 'User';
        newUser.IsActive = true;
        newUser.LinkedEntityID = peopleEntityID;
        newUser.LinkedEntityRecordID = personID;
        await OperationSupport.Save(newUser);
        return newUser.ID;
    }

    private static async ensureSubjectAndContact(
        opts: {
            OrganizationID: string;
            ProgramSubjectType: mjBizAppsCredentialingProgramEntity['SubjectType'];
            VersionID: string;
            VersionStatus: VersionStatus;
            PeopleEntityID: string;
            PersonID: string;
            Email: string;
            DisplayName: string;
            ContactUserID: string;
        },
        provider: IMetadataProvider,
        creatorUser: UserInfo,
        system: UserInfo,
        scope: OperationWriteScope,
    ): Promise<string> {
        const [matched] = await InvitationSupport.Read<SubjectMatchRow>(
            [
                {
                    EntityName: CredentialingEntity.Subject,
                    ExtraFilter: `AccreditingOrganizationID = '${EscapeSQLString(opts.OrganizationID)}' AND PartyEntityID = '${EscapeSQLString(opts.PeopleEntityID)}' AND PartyRecordID = '${EscapeSQLString(opts.PersonID)}'`,
                    Fields: ['ID', 'SubjectType'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            system,
            'existing subject by party person',
        );

        if (matched[0] != null) {
            const subjectID = matched[0].ID;
            await AuthoringLock.ForSubject(subjectID, provider, system);
            const [existingApps] = await InvitationSupport.Read<ExistingApplicationRow>(
                [
                    {
                        EntityName: CredentialingEntity.Application,
                        ExtraFilter: `SubjectID = '${EscapeSQLString(subjectID)}' AND ProgramVersionID = '${EscapeSQLString(opts.VersionID)}'`,
                        Fields: ['Status', 'IsHistorical', 'Kind'],
                        ResultType: 'simple',
                    },
                ],
                provider,
                system,
                'existing subject applications',
            );
            IntakeApplication.require(
                ApplicationLifecycleRules.CanStart(
                    existingApps,
                    opts.VersionStatus,
                    opts.ProgramSubjectType,
                    matched[0].SubjectType,
                    'Initial',
                ),
            );
            await IntakeApplication.ensureContact(subjectID, opts.ContactUserID, provider, creatorUser, system, scope);
            return subjectID;
        }

        const displayName = await IntakeApplication.chooseDisplayName(
            opts.OrganizationID,
            opts.DisplayName,
            opts.Email,
            opts.PersonID,
            provider,
            system,
        );
        const subject = await OperationSupport.NewRecord<mjBizAppsCredentialingSubjectEntity>(
            provider,
            CredentialingEntity.Subject,
            creatorUser,
        );
        subject.AccreditingOrganizationID = opts.OrganizationID;
        subject.SubjectType = opts.ProgramSubjectType;
        subject.DisplayName = displayName;
        subject.PrimaryEmail = opts.Email;
        subject.Status = 'Active';
        subject.PartyEntityID = opts.PeopleEntityID;
        subject.PartyRecordID = opts.PersonID;
        await scope.Save(subject);
        await AuthoringLock.ForSubject(subject.ID, provider, system);
        await IntakeApplication.ensureContact(subject.ID, opts.ContactUserID, provider, creatorUser, system, scope);
        return subject.ID;
    }

    private static async ensureContact(
        subjectID: string,
        contactUserID: string,
        provider: IMetadataProvider,
        creatorUser: UserInfo,
        system: UserInfo,
        scope: OperationWriteScope,
    ): Promise<void> {
        const [contacts] = await InvitationSupport.Read<ExistingContactRow>(
            [
                {
                    EntityName: CredentialingEntity.SubjectContact,
                    ExtraFilter: `SubjectID = '${EscapeSQLString(subjectID)}'`,
                    Fields: ['ID', 'UserID'],
                    ResultType: 'simple',
                },
            ],
            provider,
            system,
            'subject contacts',
        );
        if (contacts.some((c) => UUIDsEqual(c.UserID, contactUserID))) {
            return;
        }
        const contact = await OperationSupport.NewRecord<mjBizAppsCredentialingSubjectContactEntity>(
            provider,
            CredentialingEntity.SubjectContact,
            creatorUser,
        );
        contact.SubjectID = subjectID;
        contact.UserID = contactUserID;
        contact.ContactRole = contacts.length === 0 ? 'Primary' : 'Staff';
        contact.InvitedByUserID = creatorUser.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);
    }

    private static async chooseDisplayName(
        organizationID: string,
        rawDisplayName: string,
        email: string,
        personID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<string> {
        const trimmed = rawDisplayName.trim();
        const baseName = (trimmed.length > 0 ? trimmed : email).slice(0, SUBJECT_NAME_MAX_LENGTH);
        const candidates = [
            baseName,
            IntakeApplication.withSuffix(baseName, ` (${email})`),
            IntakeApplication.withSuffix(baseName, ` (${email}, ${personID.slice(0, 8)})`),
        ];
        const filterList = candidates.map((c) => `LOWER('${EscapeSQLString(c)}')`).join(', ');
        const [existing] = await InvitationSupport.Read<SubjectNameRow>(
            [
                {
                    EntityName: CredentialingEntity.Subject,
                    ExtraFilter: `AccreditingOrganizationID = '${EscapeSQLString(organizationID)}' AND LOWER(LTRIM(RTRIM(DisplayName))) IN (${filterList})`,
                    Fields: ['DisplayName'],
                    ResultType: 'simple',
                },
            ],
            provider,
            system,
            'subject display name uniqueness check',
        );
        const taken = new Set(existing.map((r) => r.DisplayName.trim().toLowerCase()));
        return candidates.find((c) => !taken.has(c.trim().toLowerCase())) ?? candidates[candidates.length - 1];
    }

    private static withSuffix(base: string, suffix: string): string {
        if (base.length + suffix.length <= SUBJECT_NAME_MAX_LENGTH) {
            return `${base}${suffix}`;
        }
        const maxBase = Math.max(1, SUBJECT_NAME_MAX_LENGTH - suffix.length);
        return `${base.slice(0, maxBase).trimEnd()}${suffix}`;
    }

    private static resolveNames(person: PersonNameRow, fallbackDisplayName: string): { FirstName: string; LastName: string } {
        const first = (person.FirstName ?? '').trim();
        const last = (person.LastName ?? '').trim();
        if (first.length > 0 && last.length > 0) {
            return { FirstName: first, LastName: last };
        }
        const parts = fallbackDisplayName.trim().split(/\s+/).filter((p) => p.length > 0);
        if (parts.length <= 1) {
            const single = first || last || parts[0] || 'Applicant';
            return { FirstName: single, LastName: last || single };
        }
        return {
            FirstName: first || parts.slice(0, -1).join(' '),
            LastName: last || parts[parts.length - 1],
        };
    }

    private static require(rule: RuleResult): void {
        const reason = LockedWrite.ReasonOf(rule);
        if (reason != null) {
            OperationSupport.Refuse(reason);
        }
    }
}
