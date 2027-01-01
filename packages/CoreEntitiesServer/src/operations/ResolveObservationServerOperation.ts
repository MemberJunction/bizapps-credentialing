import { BaseRemotableOperation, CompositeKey, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    AssignmentRules,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    ObservationRules,
    type ResolveObservationInput,
    ResolveObservationOperation,
    type ResolveObservationOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingReviewObservationEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { AssertUuid, IsObservationVisible, RequireStandardInScope } from './WorkspaceSupport.js';

type ReviewObservationEntity = mjBizAppsCredentialingReviewObservationEntity;

/**
 * Marks an open non-automated, non-imported observation as `Resolved` for staff or an assigned
 * reviewer whose section scope covers the observation's standard.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ResolveObservation)
export class ResolveObservationServerOperation extends ResolveObservationOperation {
    protected override async Authorize(_input: ResolveObservationInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: ResolveObservationInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ResolveObservationOutput> {
        const observationID = AssertUuid(input.ObservationID);
        const system = SystemUser.Get('Resolving review observation');

        const initial = await provider.GetEntityObject<ReviewObservationEntity>(
            CredentialingEntity.ReviewObservation,
            system,
        );
        if (!(await initial.InnerLoad(CompositeKey.FromID(observationID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initialAccess = await ReviewAccess.Application(initial.ApplicationID, provider, user);
        ReviewAccess.Require(initialAccess, 'Reviewer', 'Staff');

        return OperationSupport.InTransaction(provider, async () => {
            await AuthoringLock.ForSubject(initialAccess.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initialAccess.Application.ID, provider, user);

            const access = await ReviewAccess.Application(initialAccess.Application.ID, provider, user);
            const standing = ReviewAccess.Require(access, 'Reviewer', 'Staff');

            const writer = standing.Audience === 'Reviewer' ? system : user;
            const obs = await provider.GetEntityObject<ReviewObservationEntity>(
                CredentialingEntity.ReviewObservation,
                writer,
            );
            if (!(await obs.InnerLoad(CompositeKey.FromID(observationID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (
                !IsObservationVisible(
                    {
                        AuthorType: obs.AuthorType,
                        IsSuperseded: obs.IsSuperseded,
                        EvaluationRunID: obs.EvaluationRunID,
                    },
                    standing,
                    Boolean(access.Version.AgentObservationsVisibleToReviewers),
                )
            ) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (standing.Audience === 'Reviewer') {
                if (obs.StandardID != null) {
                    await RequireStandardInScope(provider, obs.StandardID, access.Version.ID, standing, system);
                }
                RequireRule(AssignmentRules.CanPost({ Status: standing.Assignment.Status }));
            }

            RequireRule(
                ObservationRules.CanResolve(
                    {
                        Status: obs.Status,
                        IsAutomatedResult: Boolean(obs.IsAutomatedResult),
                        IsImported: Boolean(obs.IsImported),
                    },
                    standing.Audience,
                ),
            );

            await OperationWrite.Run(provider, async (scope) => {
                obs.Status = 'Resolved';
                obs.ResolvedByUserID = user.ID;
                obs.ResolvedAt = new Date();
                await scope.Save(obs);
            });

            return {
                ObservationID: obs.ID,
                Status: obs.Status,
            };
        });
    }
}
