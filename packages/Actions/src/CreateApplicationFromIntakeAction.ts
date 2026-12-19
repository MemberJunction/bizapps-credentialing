import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { RunView } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    FORMS_AUTOMATION_RUNNER_ROLE,
    InvitationRules,
    NOT_FOUND_REASON,
} from '@mj-biz-apps/credentialing-core';
import {
    IntakeApplication,
    InvitationSupport,
    OperationSupport,
    SystemUser,
    type CreateIntakeApplicationInput,
    type CreateIntakeApplicationResult,
} from '@mj-biz-apps/credentialing-core-entities-server';
import {
    isActionDataProvider,
    loadFormResponseContext,
    resolveActionProvider,
    type ActionDataProvider,
    type FormResponseContextResult,
} from '@mj-biz-apps/forms-core-entities-server';
import { HookActionSupport } from './HookActionSupport.js';

const NO_PROGRAM_REASON = 'No program takes applications from this form.';
const INCOMPLETE_FORM_REASON = 'This response did not complete the form.';
const MISSING_PERSON_REASON = "The respondent has no person record. Put 'Upsert Respondent Person' before this step.";

interface ActiveIntakeVersionRow {
    ID: string;
}

interface PersonContactRow {
    ID: string;
    FirstName: string | null;
    LastName: string | null;
    Email: string | null;
}

interface IntakeApplicationRow {
    ID: string;
    SubjectID: string;
}

interface ContactUserRow {
    ID: string;
    Email: string | null;
}

export interface CreateApplicationFromIntakeSeams {
    LoadContext?: typeof loadFormResponseContext;
    CreateApplication?: (
        input: CreateIntakeApplicationInput,
        provider: RunActionParams['Provider'],
        caller: RunActionParams['ContextUser'],
    ) => Promise<CreateIntakeApplicationResult>;
}

export interface SendIntakeInvitationSeams {
    RefreshUserCache?: () => Promise<void>;
    IssueLinkAfterCommit?: typeof InvitationSupport.IssueLinkAfterCommit;
}

/**
 * Action: `Credentialing: Create Application From Intake`
 *
 * Reads the submitted `FormResponse`, verifies completion and `RespondentPersonID`, finds the
 * Active `ProgramVersion` whose `IntakeFormID = FormID`, and creates (or idempotently returns) a
 * Draft application for that respondent, queueing the applicant invitation until after commit.
 */
@RegisterClass(BaseAction, 'Credentialing: Create Application From Intake')
export class CreateApplicationFromIntakeAction extends BaseAction {
    public static readonly AuthorizesCaller = true;
    public static readonly Seams: CreateApplicationFromIntakeSeams = {};

    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const system = SystemUser.Get('Creating application from intake');
            const allowed =
                UUIDsEqual(caller.ID, system.ID) ||
                OperationSupport.HoldsRole(caller, FORMS_AUTOMATION_RUNNER_ROLE) ||
                OperationSupport.HoldsRole(caller, 'Developer');
            if (!allowed) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const formResponseID = HookActionSupport.RequiredStringParam(params, 'FormResponseID', NOT_FOUND_REASON);
            const formID = HookActionSupport.RequiredStringParam(params, 'FormID', NO_PROGRAM_REASON);
            if (!IsValidUUID(formResponseID) || !IsValidUUID(formID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const provider = HookActionSupport.ProviderFor(params);
            const loadContext = CreateApplicationFromIntakeAction.Seams.LoadContext;
            const actionProvider: ActionDataProvider = isActionDataProvider(provider)
                ? provider
                : loadContext != null
                  ? (provider as ActionDataProvider)
                  : resolveActionProvider({ Provider: provider });
            const contextResult: FormResponseContextResult = await (loadContext ?? loadFormResponseContext)(
                formResponseID,
                caller,
                actionProvider,
            );
            if (contextResult.status === 'absent') {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (contextResult.status === 'failed') {
                throw new Error(contextResult.error);
            }

            const { response } = contextResult.context;
            if (!UUIDsEqual(response.FormID, formID)) {
                OperationSupport.Refuse(NO_PROGRAM_REASON);
            }
            if (response.Status !== 'Complete') {
                OperationSupport.Refuse(INCOMPLETE_FORM_REASON);
            }
            const personID = response.RespondentPersonID;
            if (personID == null || !IsValidUUID(personID)) {
                OperationSupport.Refuse(MISSING_PERSON_REASON);
            }

            const rv = RunView.FromMetadataProvider(provider);
            const personResult = await rv.RunView<PersonContactRow>(
                {
                    EntityName: 'MJ_BizApps_Common: People',
                    ExtraFilter: `ID = '${EscapeSQLString(personID)}'`,
                    Fields: ['ID', 'FirstName', 'LastName', 'Email'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
                caller,
            );
            if (!personResult.Success) {
                throw new Error(`Reading respondent person failed: ${personResult.ErrorMessage ?? 'unknown error'}`);
            }
            const person = personResult.Results[0];
            if (person == null) {
                OperationSupport.Refuse(MISSING_PERSON_REASON);
            }

            const versionResult = await rv.RunView<ActiveIntakeVersionRow>(
                {
                    EntityName: CredentialingEntity.ProgramVersion,
                    ExtraFilter: `IntakeFormID = '${EscapeSQLString(formID)}' AND Status = 'Active'`,
                    Fields: ['ID'],
                    ResultType: 'simple',
                    MaxRows: 2,
                },
                caller,
            );
            if (!versionResult.Success) {
                throw new Error(`Reading intake program version failed: ${versionResult.ErrorMessage ?? 'unknown error'}`);
            }
            const activeVersion = versionResult.Results[0];
            if (activeVersion == null) {
                OperationSupport.Refuse(NO_PROGRAM_REASON);
            }

            const email = InvitationRules.NormalizeEmail(person.Email ?? '');
            if (!InvitationRules.IsValidEmail(email)) {
                OperationSupport.Refuse('The respondent person has no valid email address.');
            }
            const fullName = [person.FirstName?.trim() ?? '', person.LastName?.trim() ?? ''].filter((p) => p.length > 0).join(' ');
            const displayName = fullName.length > 0 ? fullName : email;

            const create = CreateApplicationFromIntakeAction.Seams.CreateApplication ?? IntakeApplication.Create;
            const created = await create(
                {
                    FormResponseID: formResponseID,
                    PersonID: person.ID,
                    Email: email,
                    DisplayName: displayName,
                    VersionID: activeVersion.ID,
                },
                provider,
                caller,
            );

            HookActionSupport.SetOutputParam(params, 'ApplicationID', created.ApplicationID);
            HookActionSupport.SetOutputParam(params, 'Created', created.Created);

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: created.Created
                    ? `Created Draft application ${created.ApplicationID}.`
                    : `Existing Draft application ${created.ApplicationID} returned.`,
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}

/**
 * Action: `Credentialing: Send Intake Invitation`
 *
 * Enqueued asynchronously via `DurableSteps.Enqueue` inside `IntakeApplication.Create` so the
 * applicant magic-link invitation is issued and sent strictly after the application write commits.
 */
@RegisterClass(BaseAction, 'Credentialing: Send Intake Invitation')
export class SendIntakeInvitationAction extends BaseAction {
    public static readonly AuthorizesCaller = true;
    public static readonly Seams: SendIntakeInvitationSeams = {};

    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const system = SystemUser.Get('Sending intake application invitation');
            const allowed =
                UUIDsEqual(caller.ID, system.ID) || OperationSupport.HoldsRole(caller, 'Developer');
            if (!allowed) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const formResponseID = HookActionSupport.RequiredStringParam(params, 'FormResponseID', NOT_FOUND_REASON);
            if (!IsValidUUID(formResponseID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const provider = HookActionSupport.ProviderFor(params);
            const rv = RunView.FromMetadataProvider(provider);
            const appResult = await rv.RunView<IntakeApplicationRow>(
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `IntakeFormResponseID = '${EscapeSQLString(formResponseID)}'`,
                    Fields: ['ID', 'SubjectID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
                system,
            );
            if (!appResult.Success) {
                throw new Error(`Reading intake application failed: ${appResult.ErrorMessage ?? 'unknown error'}`);
            }
            const application = appResult.Results[0];
            if (application == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            let email = HookActionSupport.OptionalStringParam(params, 'Email');
            if (email == null) {
                email = await SendIntakeInvitationAction.resolveContactEmail(application.SubjectID, provider, system);
            }
            const normalizedEmail = InvitationRules.NormalizeEmail(email);
            if (!InvitationRules.IsValidEmail(normalizedEmail)) {
                OperationSupport.Refuse('Enter a valid email address.');
            }

            const refreshCache = SendIntakeInvitationAction.Seams.RefreshUserCache ?? InvitationSupport.RefreshUserCache;
            const issueLink = SendIntakeInvitationAction.Seams.IssueLinkAfterCommit ?? InvitationSupport.IssueLinkAfterCommit;
            await refreshCache();
            const issued = await issueLink(normalizedEmail);

            HookActionSupport.SetOutputParam(params, 'EmailSent', issued.EmailSent);
            HookActionSupport.SetOutputParam(params, 'InvitationUrl', issued.InvitationUrl);

            if (issued.InvitationNote != null) {
                return {
                    Success: false,
                    ResultCode: 'ERROR',
                    Message: issued.InvitationNote,
                    Params: params.Params,
                };
            }

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: issued.EmailSent
                    ? `Intake invitation sent to ${normalizedEmail}.`
                    : `Intake invitation issued for ${normalizedEmail}.`,
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }

    private static async resolveContactEmail(
        subjectID: string,
        provider: RunActionParams['Provider'],
        system: ReturnType<typeof SystemUser.Get>,
    ): Promise<string> {
        const rv = RunView.FromMetadataProvider(provider!);
        const contactRes = await rv.RunView<{ UserID: string }>(
            {
                EntityName: CredentialingEntity.SubjectContact,
                ExtraFilter: `SubjectID = '${EscapeSQLString(subjectID)}'`,
                Fields: ['UserID'],
                OrderBy: '__mj_CreatedAt ASC',
                ResultType: 'simple',
                MaxRows: 1,
            },
            system,
        );
        if (!contactRes.Success || contactRes.Results[0] == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const userRes = await rv.RunView<ContactUserRow>(
            {
                EntityName: 'MJ: Users',
                ExtraFilter: `ID = '${EscapeSQLString(contactRes.Results[0].UserID)}'`,
                Fields: ['ID', 'Email'],
                ResultType: 'simple',
                MaxRows: 1,
            },
            system,
        );
        const userEmail = userRes.Success ? userRes.Results[0]?.Email : null;
        if (userEmail == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return userEmail;
    }
}
