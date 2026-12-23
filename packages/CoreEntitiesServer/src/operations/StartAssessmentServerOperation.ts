import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    AssessmentRules,
    CREDENTIALING_APPLICANT_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    StartAssessmentOperation,
    type AssessmentTiming,
    type StartAssessmentInput,
    type StartAssessmentOutput,
} from '@mj-biz-apps/credentialing-core';
import { AssessmentSessions } from '../assessments/BaseAssessmentSessionProvider.js';
import { SubjectAccess } from '../guards/SubjectAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';

/** Only the subject's own contact may start an assessment: staff who can open the application may not take it. */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.StartAssessment)
export class StartAssessmentServerOperation extends StartAssessmentOperation {
    protected override async Authorize(_input: StartAssessmentInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_APPLICANT_ROLE);
    }

    protected override async InternalExecute(
        input: StartAssessmentInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<StartAssessmentOutput> {
        if (!IsValidUUID(input.StandardID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const { Application: application, Subject: subject } = await SubjectAccess.Application(input.ApplicationID, provider, user);
        if ((await SubjectAccess.ActorFor(user, subject, provider)) !== 'Applicant') {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const system = SystemUser.Get('Reading the assessment an applicant starts');
        const standardID = EscapeSQLString(input.StandardID);
        const [standards, results] = await RunView.FromMetadataProvider(provider).RunViews<{ ID: string; ResponseType?: string; AssessmentTiming?: AssessmentTiming | null }>(
            [
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ID = '${standardID}' AND ProgramVersionID = '${EscapeSQLString(application.ProgramVersionID)}'`,
                    Fields: ['ID', 'ResponseType', 'AssessmentTiming'],
                    MaxRows: 1,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.AssessmentResult,
                    ExtraFilter: `ApplicationID = '${EscapeSQLString(application.ID)}' AND StandardID = '${standardID}'`,
                    Fields: ['ID'],
                    MaxRows: 1,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        if (!standards.Success || !results.Success) {
            throw new Error(`Reading the assessment failed: ${standards.ErrorMessage || results.ErrorMessage || 'unknown error'}`);
        }
        const standard = standards.Results[0];
        if (standard == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (standard.ResponseType !== 'Assessment') {
            OperationSupport.Refuse('This standard is not an assessment.');
        }
        const allowed = AssessmentRules.CanTake({
            ApplicationStatus: application.Status,
            IsHistorical: Boolean(application.IsHistorical),
            Timing: standard.AssessmentTiming ?? 'Before Submission',
            HasResult: results.Results.length > 0,
        });
        if (allowed.Allowed === false) {
            OperationSupport.Refuse(allowed.Reason);
        }

        return OperationSupport.InExternalSystem(
            `Opening the assessment of standard ${input.StandardID} on application ${application.ID}`,
            "This assessment could not be opened. Try again; if it keeps happening, tell the program's staff.",
            () => StartAssessmentServerOperation.start({ ...input, ApplicationID: application.ID, Continue: input.Continue === true }, provider),
        );
    }

    private static async start(input: StartAssessmentInput, provider: IMetadataProvider): Promise<StartAssessmentOutput> {
        const sessions = AssessmentSessions.GetProvider();
        const state = (await sessions?.States(input.ApplicationID, provider))?.get(input.StandardID.toLowerCase());
        if (sessions == null || state == null) {
            OperationSupport.Refuse('This assessment is not ready to take online yet.');
        }
        if (state === 'Awaiting Review') {
            OperationSupport.Refuse('You have finished this assessment. Staff are reviewing it.');
        }
        return sessions.Start(input, provider);
    }
}
