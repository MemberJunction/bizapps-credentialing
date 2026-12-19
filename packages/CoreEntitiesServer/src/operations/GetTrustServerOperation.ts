import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    EVALUATION_NOT_SET_UP_REASON,
    GetTrustOperation,
    type GetTrustInput,
    type GetTrustOutput,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { EvaluationPanels } from '../trust/EvaluationPanels.js';
import { TrustSupport } from '../trust/TrustSupport.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Server body of `Credentialing.GetTrust` (FR-15.4): reads the version, sections, standards,
 * agreement statistics and the version's latest replay evaluation as the calling staff member and
 * projects the Trust screen payload; whether an evaluation may start is read as the system user after
 * that standing (`docs/isolation-read-paths.md`).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetTrust)
export class GetTrustServerOperation extends GetTrustOperation {
    protected override async Authorize(_input: GetTrustInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetTrustInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetTrustOutput> {
        const version = await TrustSupport.LoadAuthorizedVersion(input.ProgramVersionID, provider, user);
        const [trust, evaluation, refusal] = await Promise.all([
            TrustSupport.LoadTrustForVersion(version, provider, user),
            EvaluationPanels.Latest(version.ID, provider, user),
            EvaluationPanels.StartRefusal(version.ProgramID, provider, SystemUser.Get('Reading whether an evaluation may start')),
        ]);
        const setUp = CredentialingServices.IsRegistered('Reviewer') && CredentialingServices.IsRegistered('ReplayJudge');
        const reason = refusal ?? (setUp ? null : EVALUATION_NOT_SET_UP_REASON);
        return { ...trust, Evaluation: evaluation, EvaluationStart: { CanStart: reason == null, Reason: reason } };
    }
}
