import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    AssignmentRules,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    REVIEW_RUN_KIND_NOT_AVAILABLE_REASON,
    REVIEW_RUN_NOT_IN_REVIEW_REASON,
    type RequestReviewRunInput,
    RequestReviewRunOperation,
    type RequestReviewRunOutput,
} from '@mj-biz-apps/credentialing-core';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { ReviewRunPlanning } from '../review/ReviewRunData.js';
import { ReviewRunQueue } from '../review/ReviewRunQueue.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { OperationSupport } from './OperationSupport.js';
import { TrimmedOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { AssertUuid, QuoteSql, RunSimpleViews } from './WorkspaceSupport.js';

/**
 * `Credentialing.RequestReviewRun` (plan Task 8): queues an AI review of an application, or of one of
 * its sections. Staff of the subject's organization may ask for either; an assigned reviewer only for
 * a section in the assignment's scope, while the assignment is open. The application must be in
 * review. The run itself happens in the background (`ReviewRunQueue`); the caller gets the run's ID
 * and whether a run of the same scope was already waiting.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RequestReviewRun)
export class RequestReviewRunServerOperation extends RequestReviewRunOperation {
    protected override async Authorize(_input: RequestReviewRunInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(input: RequestReviewRunInput, provider: IMetadataProvider, user: UserInfo): Promise<RequestReviewRunOutput> {
        const kind = input.Kind ?? 'Review';
        if (kind !== 'Review' && kind !== 'Verify') {
            OperationSupport.Refuse(REVIEW_RUN_KIND_NOT_AVAILABLE_REASON);
        }
        const applicationID = AssertUuid(input.ApplicationID);
        const sectionInput = TrimmedOrNull(input.SectionID);
        const sectionID = sectionInput == null ? null : AssertUuid(sectionInput);
        const access = await ReviewAccess.Application(applicationID, provider, user);
        const standing = ReviewAccess.Require(access, 'Staff', 'Reviewer');
        if (standing.Audience === 'Reviewer') {
            if (sectionID == null || !standing.SectionIDs.some((id) => UUIDsEqual(id, sectionID))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            RequireRule(AssignmentRules.CanPost({ Status: standing.Assignment.Status }));
        }
        if (sectionID != null) {
            await RequestReviewRunServerOperation.requireSectionOfVersion(provider, sectionID, access.Version.ID);
        }
        const state = { ID: access.Application.ID, SubjectID: access.Subject.ID, Status: access.Application.Status, IsHistorical: Boolean(access.Application.IsHistorical) };
        if (!ReviewRunPlanning.IsReviewable(state, null)) {
            OperationSupport.Refuse(REVIEW_RUN_NOT_IN_REVIEW_REASON);
        }
        // A new run's work-queue message is published in the enqueue's transaction.
        const output = await ReviewRunQueue.Enqueue(
            { ApplicationID: access.Application.ID, Kind: kind, SectionID: sectionID, RequestedByUserID: user.ID },
            provider,
            user,
        );
        await NotificationActionCompletion.StampCompleted({
            ResourceRecordID: access.Application.ID,
            NotificationTypeNames: ['Credentialing: Agent run failed'],
            Provider: provider,
        });
        return output;
    }

    private static async requireSectionOfVersion(provider: IMetadataProvider, sectionID: string, versionID: string): Promise<void> {
        const [sections] = (await RunSimpleViews(
            provider,
            SystemUser.Get('Checking the section of an AI review request'),
            [{ EntityName: CredentialingEntity.Section, ExtraFilter: `ID = '${QuoteSql(sectionID)}' AND ProgramVersionID = '${QuoteSql(versionID)}'`, Fields: ['ID'], ResultType: 'simple' }],
            'RequestReviewRun.Section',
        )) as [{ ID: string }[]];
        if (sections.length === 0) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
    }
}
