import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CommitteeWindowRules,
    CredentialingEntity,
    CredentialingOperation,
    RaiseObjectionOperation,
    type RaiseObjectionInput,
    type RaiseObjectionOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingCommitteeObjectionEntity } from '@mj-biz-apps/credentialing-entities';
import { CommitteeWindow } from '../committee/CommitteeWindow.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { Notifications } from '../notify/Notifications.js';
import { OperationSupport } from './OperationSupport.js';
import { ParseDateOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

/**
 * Records a committee member's objection during the passive approval window (`CommitteeWindowRules.CanRaiseObjection`),
 * re-read under the subject and application locks so an objection and `CommitteeWindow.AdvanceDue` never both win.
 * Saved as the system user after Committee standing is established; queues a staff notification in the same transaction.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RaiseObjection)
export class RaiseObjectionServerOperation extends RaiseObjectionOperation {
    protected override async Authorize(_input: RaiseObjectionInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: RaiseObjectionInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<RaiseObjectionOutput> {
        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Committee');

        const system = SystemUser.Get('Recording a committee objection');

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const access = await ReviewAccess.Application(initial.Application.ID, provider, user);
            ReviewAccess.Require(access, 'Committee');

            const now = CommitteeWindow.Now();
            RequireRule(
                CommitteeWindowRules.CanRaiseObjection({
                    ApplicationStatus: access.Application.Status,
                    IsCommitteeMember: true,
                    Now: now,
                    ClosesAt: ParseDateOrNull(access.Application.CommitteeWindowClosesAt),
                    Note: input.Note ?? null,
                }),
            );

            const objection = await OperationSupport.NewRecord<mjBizAppsCredentialingCommitteeObjectionEntity>(
                provider,
                CredentialingEntity.CommitteeObjection,
                system,
            );
            objection.ApplicationID = access.Application.ID;
            objection.SubjectID = access.Subject.ID;
            objection.RaisedByUserID = user.ID;
            objection.Note = input.Note.trim();
            objection.Status = 'Open';
            objection.Outcome = null;
            objection.ResolvedByUserID = null;
            objection.ResolvedAt = null;
            await scope.Save(objection);

            await Notifications.Queue(scope, {
                Kind: 'Committee objection raised',
                ApplicationID: access.Application.ID,
                ActorUserID: user.ID,
                ObjectionID: objection.ID,
            });

            return { ObjectionID: objection.ID };
        });
    }
}
