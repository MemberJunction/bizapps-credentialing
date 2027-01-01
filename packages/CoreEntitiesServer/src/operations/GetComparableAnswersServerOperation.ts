import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    COMPARABLE_ANSWERS_NOTE,
    CredentialingOperation,
    type GetComparableAnswersInput,
    GetComparableAnswersOperation,
    type GetComparableAnswersOutput,
    NO_COMPARABLE_ANSWERS_NOTE,
} from '@mj-biz-apps/credentialing-core';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { LoadComparableAnswers } from './ComparableAnswers.js';
import { AssertUuid, RequireStandardInScope } from './WorkspaceSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetComparableAnswers)
export class GetComparableAnswersServerOperation extends GetComparableAnswersOperation {
    protected override async Authorize(_input: GetComparableAnswersInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: GetComparableAnswersInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetComparableAnswersOutput> {
        const applicationID = AssertUuid(input.ApplicationID);
        const standardID = AssertUuid(input.StandardID);

        const access = await ReviewAccess.Application(applicationID, provider, user);
        const standing = ReviewAccess.Require(access, 'Reviewer', 'Staff', 'Committee', 'Signatory');

        const system = SystemUser.Get('Loading anonymized comparable answers');
        const targetStd = await RequireStandardInScope(provider, standardID, access.Version.ID, standing, system);

        const answers = await LoadComparableAnswers(provider, system, {
            OrganizationID: access.Subject.AccreditingOrganizationID,
            SubjectID: access.Subject.ID,
            LineageKey: targetStd.LineageKey,
        });
        if (answers.length === 0) {
            return { Answers: [], Note: NO_COMPARABLE_ANSWERS_NOTE };
        }
        return {
            Answers: answers,
            Note: COMPARABLE_ANSWERS_NOTE,
        };
    }
}
