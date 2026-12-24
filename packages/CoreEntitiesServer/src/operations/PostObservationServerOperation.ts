import { BaseRemotableOperation, CompositeKey, RemoteOperationError, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    AssignmentRules,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    type ObservationLane,
    ObservationRules,
    type ObservationView,
    type PostObservationInput,
    PostObservationOperation,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingReviewObservationEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { VisitInterviews } from '../visits/VisitInterviews.js';
import { OperationSupport } from './OperationSupport.js';
import { CleanMentions, ResolveMentions } from '../conversation/Mentions.js';
import { ReadAssignments } from '../conversation/ConversationSupport.js';
import { Notifications } from '../notify/Notifications.js';
import { LockedRunScope } from '../review/DatabaseReviewRunData.js';
import { EnqueueUnderLock } from '../review/ReviewRunWorker.js';
import { TrimmedOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import {
    AssertUuid,
    IsObservationVisible,
    LoadReviewerNumbers,
    ProjectObservation,
    type RawObservationRow,
    RequireStandardInScope,
} from './WorkspaceSupport.js';

type ReviewObservationEntity = mjBizAppsCredentialingReviewObservationEntity;

/**
 * Posts a human commentary observation (always `Internal` lane) or a one-level reply inheriting
 * its parent's application, standard, and lane. `AuthorUserID` is always derived from `user`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.PostObservation)
export class PostObservationServerOperation extends PostObservationOperation {
    protected override async Authorize(_input: PostObservationInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: PostObservationInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ObservationView> {
        const body = TrimmedOrNull(input.Body);
        if (!body) {
            OperationSupport.Refuse('Write a note before posting.');
        }

        const parentIDInput = TrimmedOrNull(input.ParentObservationID);
        if (parentIDInput != null) {
            AssertUuid(parentIDInput);
        }

        const initialAccess = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(initialAccess, 'Reviewer', 'Staff');

        const system = SystemUser.Get('Posting review observation');

        const posted = await OperationSupport.InTransaction(provider, async () => {
            await AuthoringLock.ForSubject(initialAccess.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initialAccess.Application.ID, provider, user);

            const access = await ReviewAccess.Application(initialAccess.Application.ID, provider, user);
            const standing = ReviewAccess.Require(access, 'Reviewer', 'Staff');

            if (standing.Audience === 'Reviewer') {
                RequireRule(AssignmentRules.CanPost({ Status: standing.Assignment.Status }));
            }

            let standardID: string | null = null;
            let lane: ObservationLane = 'Internal';
            let parentID: string | null = null;

            if (parentIDInput != null) {
                const parent = await provider.GetEntityObject<ReviewObservationEntity>(
                    CredentialingEntity.ReviewObservation,
                    system,
                );
                if (!(await parent.InnerLoad(CompositeKey.FromID(parentIDInput)))) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                if (!UUIDsEqual(parent.ApplicationID, access.Application.ID)) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                if (
                    !IsObservationVisible(
                        {
                            AuthorType: parent.AuthorType,
                            IsSuperseded: parent.IsSuperseded,
                            EvaluationRunID: parent.EvaluationRunID,
                        },
                        standing,
                        Boolean(access.Version.AgentObservationsVisibleToReviewers),
                    )
                ) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                if (standing.Audience === 'Reviewer' && parent.StandardID != null) {
                    await RequireStandardInScope(provider, parent.StandardID, access.Version.ID, standing, system);
                }

                RequireRule(
                    ObservationRules.CanReply(
                        {
                            ParentObservationID: parent.ParentObservationID,
                            Lane: parent.Lane,
                            IsImported: Boolean(parent.IsImported),
                        },
                        standing.Audience,
                    ),
                );

                standardID = parent.StandardID;
                lane = parent.Lane;
                parentID = parent.ID;
            } else {
                const stdInput = TrimmedOrNull(input.StandardID);
                if (stdInput != null) {
                    try {
                        const std = await RequireStandardInScope(
                            provider,
                            stdInput,
                            access.Version.ID,
                            standing,
                            system,
                        );
                        standardID = std.ID;
                    } catch (err: unknown) {
                        if (
                            standing.Audience === 'Reviewer' &&
                            err instanceof RemoteOperationError &&
                            err.ResultCode === OPERATION_REFUSED
                        ) {
                            const interviewed = await VisitInterviews.ReviewerMayNoteStandard(
                                access.Application.ID,
                                access.Version.ID,
                                stdInput,
                                standing,
                                provider,
                            );
                            if (interviewed != null) {
                                standardID = interviewed.ID;
                            } else {
                                throw err;
                            }
                        } else {
                            throw err;
                        }
                    }
                }
            }

            const { Numbers, Agents } = CleanMentions(input.MentionReviewerNumbers, input.MentionAgents);
            const assignments = Numbers.length > 0 ? await ReadAssignments(provider, system, access.Application.ID) : [];
            const mentioned = await ResolveMentions({
                Numbers,
                Agents,
                Lane: lane,
                Audience: standing.Audience,
                Author: user,
                System: system,
                Assignments: assignments,
                SubjectID: access.Subject.ID,
                Provider: provider,
            });

            const writer = standing.Audience === 'Reviewer' ? system : user;
            const obs = await OperationWrite.Run(provider, async (scope) => {
                const row = await OperationSupport.NewRecord<ReviewObservationEntity>(
                    provider,
                    CredentialingEntity.ReviewObservation,
                    writer,
                );
                row.ApplicationID = access.Application.ID;
                row.SubjectID = access.Subject.ID;
                row.StandardID = standardID;
                row.AuthorType = 'Human';
                row.AuthorUserID = user.ID;
                row.AgentName = null;
                row.ObservationType = 'Comment';
                row.Severity = 'Low';
                row.Confidence = null;
                row.Body = body;
                row.Reasoning = null;
                row.Lane = lane;
                row.Status = 'Open';
                row.ParentObservationID = parentID;
                row.IsBoardAction = false;
                row.IsAutomatedResult = false;
                row.IsImported = false;
                row.IsSuperseded = false;
                await scope.Save(row);
                if (mentioned.length > 0) {
                    await Notifications.Queue(scope, {
                        Kind: 'Reviewer mentioned',
                        ApplicationID: access.Application.ID,
                        ActorUserID: user.ID,
                        SourceID: row.ID,
                        StandardID: row.StandardID,
                        MentionedUserIDs: mentioned,
                    });
                }
                if (Agents.length > 0) {
                    const runScope = await LockedRunScope.Open(access.Application.ID, scope, provider, system);
                    await EnqueueUnderLock(runScope, { ApplicationID: access.Application.ID, Kind: 'Reply', TriggerObservationID: row.ID, RequestedByUserID: user.ID });
                }
                return row;
            });

            const reviewerNumbers = await LoadReviewerNumbers(provider, access.Application.ID, system);
            const raw: RawObservationRow = {
                ID: obs.ID,
                ApplicationID: obs.ApplicationID,
                StandardID: obs.StandardID,
                AuthorType: obs.AuthorType,
                AuthorUserID: obs.AuthorUserID,
                AuthorUser: user.Name ?? user.Email,
                AgentName: obs.AgentName,
                ObservationType: obs.ObservationType,
                Severity: obs.Severity,
                Confidence: obs.Confidence,
                Body: obs.Body,
                Reasoning: obs.Reasoning,
                Lane: obs.Lane,
                Status: obs.Status,
                ParentObservationID: obs.ParentObservationID,
                IsBoardAction: obs.IsBoardAction,
                IsAutomatedResult: obs.IsAutomatedResult,
                IsImported: obs.IsImported,
                IsSuperseded: obs.IsSuperseded,
                ReviewRunID: obs.ReviewRunID,
                EvaluationRunID: obs.EvaluationRunID,
                EvidenceDocumentID: obs.EvidenceDocumentID,
                Excerpt: obs.Excerpt,
                StartOffset: obs.StartOffset,
                EndOffset: obs.EndOffset,
                ExpectedValue: obs.ExpectedValue,
                FoundValue: obs.FoundValue,
                __mj_CreatedAt: obs.__mj_CreatedAt ?? new Date(),
            };
            return ProjectObservation(raw, [], standing, reviewerNumbers, user.Name ?? user.Email);
        });
        return posted;
    }
}
