import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    ClosePanelVoteOperation,
    CREDENTIALING_STAFF_ROLE,
    CredentialingOperation,
    PanelVoteRules,
    type ClosePanelVoteInput,
    type ClosePanelVoteOutput,
} from '@mj-biz-apps/credentialing-core';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { PanelVotes } from '../panel/PanelVotes.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { OperationSupport } from './OperationSupport.js';

/** The voting system checks that the caller may run votes; the result reaches the application through `PanelVotes.RecordResult`. */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ClosePanelVote)
export class ClosePanelVoteServerOperation extends ClosePanelVoteOperation {
    protected override async Authorize(_input: ClosePanelVoteInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ClosePanelVoteInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ClosePanelVoteOutput> {
        const access = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(access, 'Staff');
        const [vote, conflicted] = await Promise.all([
            PanelVotes.LatestVote(access.Application.ID, provider),
            ReviewAccess.ConflictedUserIDs(access.Subject.ID, provider),
        ]);
        if (vote == null || !UUIDsEqual(vote.ID, input.PanelVoteID)) {
            OperationSupport.Refuse(PanelVoteRules.NotCurrentReason);
        }
        if (vote.Status !== 'Open') {
            return { Result: vote.Status };
        }
        const allowed = PanelVoteRules.CanClose({
            ApplicationStatus: access.Application.Status,
            IsHistorical: Boolean(access.Application.IsHistorical),
            HasConflict: conflicted.has(user.ID.toLowerCase()),
        });
        if (allowed.Allowed === false) {
            OperationSupport.Refuse(allowed.Reason);
        }
        const panel = PanelVotes.GetProvider();
        if (panel == null) {
            OperationSupport.Refuse(PanelVoteRules.NoProviderActivationReason);
        }
        await OperationSupport.InExternalSystem(
            `Closing panel vote ${vote.ID}`,
            'The vote could not be closed. Try again; if it keeps happening, tell an administrator.',
            () => panel.CloseAndCertify(vote.ExternalElectionID, user, provider),
        );

        const recorded = await PanelVotes.LatestVote(access.Application.ID, provider);
        if (recorded == null || !UUIDsEqual(recorded.ID, vote.ID) || recorded.Status === 'Open') {
            throw new Error(`Panel vote ${vote.ID} was closed, but its result was not recorded on the application.`);
        }
        if (recorded.Status === 'Passed') {
            await NotificationActionCompletion.StampCompleted({
                ResourceRecordID: access.Application.ID,
                NotificationTypeNames: ['Credentialing: Panel vote'],
                Provider: provider,
            });
        }
        return { Result: recorded.Status };
    }
}
