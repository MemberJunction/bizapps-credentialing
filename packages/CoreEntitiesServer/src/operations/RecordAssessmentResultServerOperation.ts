import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    AssessmentRules,
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    NOT_FOUND_REASON,
    RecordAssessmentResultOperation,
    RequiredTextRule,
    type RecordAssessmentResultInput,
    type RecordAssessmentResultOutput,
} from '@mj-biz-apps/credentialing-core';
import { Assessments } from '../assessments/Assessments.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

/**
 * Staff operation recording a current `AssessmentResult` on an Assessment standard with a
 * recorded reason. Runs under Subject/Application locks and refuses historical or post-`In Review`
 * applications.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RecordAssessmentResult)
export class RecordAssessmentResultServerOperation extends RecordAssessmentResultOperation {
    protected override async Authorize(_input: RecordAssessmentResultInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: RecordAssessmentResultInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<RecordAssessmentResultOutput> {
        if (!IsValidUUID(input.ApplicationID) || !IsValidUUID(input.StandardID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');

        if (RequiredTextRule.IsBlank(input.Reason)) {
            OperationSupport.Refuse('Give the reason for recording this assessment result.');
        }
        if (RequiredTextRule.IsBlank(input.Source)) {
            OperationSupport.Refuse('Give the source of this assessment result.');
        }
        RequireRule(AssessmentRules.ValidateScore(input.Score));

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const saved = await Assessments.WriteInLockedScope(
                {
                    ApplicationID: initial.Application.ID,
                    StandardID: input.StandardID,
                    Passed: input.Passed,
                    Score: input.Score ?? null,
                    Source: input.Source,
                    ExternalReference: input.ExternalReference ?? null,
                    RubricEvaluationID: null,
                    RecordedByUserID: user.ID,
                    HookRunID: null,
                    WriterUser: user,
                },
                scope,
                provider,
            );

            return {
                AssessmentResultID: saved.ID,
                RecordedAt: (saved.RecordedAt instanceof Date ? saved.RecordedAt : new Date(saved.RecordedAt)).toISOString(),
            };
        });
    }
}
