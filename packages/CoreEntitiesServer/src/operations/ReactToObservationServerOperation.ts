import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    type ObservationTally,
    ObservationRules,
    type ReactToObservationInput,
    ReactToObservationOperation,
    type ReactToObservationOutput,
    ReactionRules,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingObservationReactionEntity,
    mjBizAppsCredentialingReviewObservationEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';
import { TrimmedOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { AssertUuid, QuoteSql, RequireStandardInScope } from './WorkspaceSupport.js';
import { WorkspaceSeams } from './WorkspaceSeams.js';

type ReviewObservationEntity = mjBizAppsCredentialingReviewObservationEntity;
type ObservationReactionEntity = mjBizAppsCredentialingObservationReactionEntity;

/**
 * Records or supersedes a reviewer's reaction on an active AI finding and returns the tally of
 * other assigned reviewers' current reactions.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ReactToObservation)
export class ReactToObservationServerOperation extends ReactToObservationOperation {
    protected override async Authorize(_input: ReactToObservationInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: ReactToObservationInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ReactToObservationOutput> {
        const observationID = AssertUuid(input.ObservationID);
        const system = SystemUser.Get('Recording observation reaction');

        const initialObs = await provider.GetEntityObject<ReviewObservationEntity>(
            CredentialingEntity.ReviewObservation,
            system,
        );
        if (!(await initialObs.InnerLoad(CompositeKey.FromID(observationID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initialAccess = await ReviewAccess.Application(initialObs.ApplicationID, provider, user);
        const initialStanding = ReviewAccess.Require(initialAccess, 'Reviewer');
        if (initialStanding.Audience !== 'Reviewer') {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        if (
            !ObservationRules.VisibleToReviewer(
                { AuthorType: initialObs.AuthorType },
                { AgentObservationsVisibleToReviewers: Boolean(initialAccess.Version.AgentObservationsVisibleToReviewers) },
            )
        ) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (initialObs.StandardID != null) {
            await RequireStandardInScope(provider, initialObs.StandardID, initialAccess.Version.ID, initialStanding, system);
        }

        if (WorkspaceSeams.Seams.BeforeReactLock) {
            await WorkspaceSeams.Seams.BeforeReactLock(observationID, user.ID);
        }

        const rationale = TrimmedOrNull(input.Rationale);

        return OperationSupport.InTransaction(provider, async () => {
            await AuthoringLock.ForSubject(initialAccess.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initialAccess.Application.ID, provider, user);

            const access = await ReviewAccess.Application(initialAccess.Application.ID, provider, user);
            const standing = ReviewAccess.Require(access, 'Reviewer');
            if (standing.Audience !== 'Reviewer') {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const obs = await provider.GetEntityObject<ReviewObservationEntity>(
                CredentialingEntity.ReviewObservation,
                system,
            );
            if (!(await obs.InnerLoad(CompositeKey.FromID(observationID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            if (
                !ObservationRules.VisibleToReviewer(
                    { AuthorType: obs.AuthorType },
                    { AgentObservationsVisibleToReviewers: Boolean(access.Version.AgentObservationsVisibleToReviewers) },
                )
            ) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (obs.StandardID != null) {
                await RequireStandardInScope(provider, obs.StandardID, access.Version.ID, standing, system);
            }

            RequireRule(
                ReactionRules.CanReact(
                    {
                        AuthorType: obs.AuthorType,
                        IsAutomatedResult: Boolean(obs.IsAutomatedResult),
                        IsSuperseded: Boolean(obs.IsSuperseded),
                        IsImported: Boolean(obs.IsImported),
                        EvaluationRunID: obs.EvaluationRunID ?? null,
                    },
                    input.Reaction,
                    rationale,
                    {
                        IsAssignedReviewer: true,
                        AssignmentStatus: standing.Assignment.Status,
                    },
                ),
            );

            const rv = RunView.FromMetadataProvider(provider);
            const currentResult = await rv.RunView<ObservationReactionEntity>(
                {
                    EntityName: CredentialingEntity.ObservationReaction,
                    ExtraFilter: `ReviewObservationID = '${QuoteSql(obs.ID)}' AND IsCurrent = 1`,
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'entity_object',
                },
                system,
            );
            if (!currentResult.Success) {
                throw new Error(`ReactToObservation current lookup failed: ${currentResult.ErrorMessage}`);
            }

            const existingRows = currentResult.Results ?? [];
            const tally: ObservationTally = { Agree: 0, Disagree: 0, AgreeWithChanges: 0 };

            await OperationWrite.Run(provider, async (scope) => {
                for (const row of existingRows) {
                    if (UUIDsEqual(row.ReviewerUserID, user.ID)) {
                        row.IsCurrent = false;
                        await scope.Save(row);
                    } else if (row.Reaction === 'Agree') {
                        tally.Agree += 1;
                    } else if (row.Reaction === 'Disagree') {
                        tally.Disagree += 1;
                    } else if (row.Reaction === 'Agree With Changes') {
                        tally.AgreeWithChanges += 1;
                    }
                }

                const inserted = await OperationSupport.NewRecord<ObservationReactionEntity>(
                    provider,
                    CredentialingEntity.ObservationReaction,
                    system,
                );
                inserted.ReviewObservationID = obs.ID;
                inserted.SubjectID = access.Subject.ID;
                inserted.ReviewerUserID = user.ID;
                inserted.Reaction = input.Reaction;
                inserted.Rationale = rationale;
                inserted.IsCurrent = true;
                await scope.Save(inserted);
            });

            return { Tally: tally };
        });
    }
}
