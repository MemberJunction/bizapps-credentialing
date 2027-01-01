import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation, SignDecisionOperation, type SignDecisionInput, type SignDecisionOutput } from '@mj-biz-apps/credentialing-core';
import { SignAndIssue } from '../decisions/SignAndIssue.js';
import { SystemUser } from '../guards/SystemUser.js';

/**
 * The signatory's `Sign and issue` (FR-11.5). Standing — an active signatory of the subject's
 * organization who is not a contact of the subject — is decided by `ReviewAccess`, before any lock and
 * again under the locks; anyone else is told the decision does not exist. A signatory holds no entity
 * permission, so the rows are written as the system user with the signatory stamped as the signer.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SignDecision)
export class SignDecisionServerOperation extends SignDecisionOperation {
    protected override async Authorize(_input: SignDecisionInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(input: SignDecisionInput, provider: IMetadataProvider, user: UserInfo): Promise<SignDecisionOutput> {
        return SignAndIssue.Run(input.DecisionID, { User: user, Mode: 'Sign' }, provider, SystemUser.Get('Signing a decision for its signatory'));
    }
}
