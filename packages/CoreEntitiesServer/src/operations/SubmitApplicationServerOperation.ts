import {
    BaseRemotableOperation,
    LogError,
    RunView,
    type IMetadataProvider,
    type UserInfo,
} from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    ApplicationLifecycleRules,
    CREDENTIALING_APPLICANT_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    FollowUpRules,
    NOT_FOUND_REASON,
    ONLY_APPLICANT_SUBMIT_REASON,
    SubmissionGate,
    SubmitApplicationOperation,
    type AttestationInput,
    type SubmitApplicationInput,
    type SubmitApplicationOutput,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationDocumentEntity,
    mjBizAppsCredentialingApplicationStageChangeEntity,
    mjBizAppsCredentialingDecisionConditionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { ApplicationEvents } from '../events/ApplicationEvents.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SubjectAccess } from '../guards/SubjectAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { DurableSteps, HookTriggers } from '../hooks/HookTriggers.js';
import { Notifications } from '../notify/Notifications.js';
import { NotificationActionCompletion } from '../notify/NotificationActionCompletion.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { LoadSubmissionGateData } from './SubmissionGateHelper.js';

type ApplicationDocumentEntity = mjBizAppsCredentialingApplicationDocumentEntity;

interface CommittedSubmission {
    ApplicationID: string;
    ApplicationKind: string;
    CycleID: string | null;
    SubjectName: string;
    ProgramName: string;
    VersionLabel: string;
    OrganizationID: string;
    SubmittedAt: string;
}

function trimmedOrNull(value: string | null | undefined): string | null {
    if (value == null) return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function parseApprovalDate(raw: string | null | undefined): Date | null {
    const trimmed = trimmedOrNull(raw);
    if (trimmed == null) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (match != null) {
        return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.SubmitApplication)
export class SubmitApplicationServerOperation extends SubmitApplicationOperation {
    protected override async Authorize(_input: SubmitApplicationInput, user: UserInfo): Promise<boolean> {
        return (
            OperationSupport.HoldsRole(user, CREDENTIALING_APPLICANT_ROLE) ||
            OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE)
        );
    }

    protected override async InternalExecute(
        input: SubmitApplicationInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SubmitApplicationOutput> {
        const initial = await SubjectAccess.Application(input.ApplicationID, provider, user);
        const actor = await SubjectAccess.ActorFor(user, initial.Subject, provider);
        if (actor == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (actor !== 'Applicant') {
            OperationSupport.Refuse(ONLY_APPLICANT_SUBMIT_REASON);
        }

        const committed = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await SubjectAccess.Application(input.ApplicationID, provider, user);
            const plan = await StagePlanLoader.ForApplication(fresh.Application, provider, user);
            RequireRule(
                ApplicationLifecycleRules.CanTransition(
                    fresh.Application.Status,
                    'Submitted',
                    'Applicant',
                    plan,
                    fresh.Application.Kind ?? 'Initial',
                    Boolean(plan.FollowUpRequiresCommittee),
                ),
            );

            const now = new Date();
            const loaded = await LoadSubmissionGateData(fresh, provider, user, input.Attestation);
            const evaluation = SubmissionGate.Evaluate(loaded.GateInput, now);
            const nonAttestationGaps = evaluation.Gaps.filter((g) => g.Kind !== 'Attestation');
            if (nonAttestationGaps.length > 0 && !evaluation.CanSubmit) {
                OperationSupport.Refuse(evaluation.Reason ?? 'This application cannot be submitted yet.');
            }

            const requiresAttestation = Boolean(fresh.Version.RequiresGoverningBodyAttestation);
            RequireRule(SubmissionGate.ValidateAttestation(input.Attestation, requiresAttestation, now));

            await this.applySubmissionWrites(
                scope,
                provider,
                user,
                fresh,
                loaded.InScopeDocuments,
                loaded.InScopeAttestations,
                requiresAttestation,
                input.Attestation,
                now,
            );

            // Staff are told through the outbox, in this transaction: owed exactly when the submission commits.
            await Notifications.Queue(scope, { Kind: 'Application submitted', ApplicationID: fresh.Application.ID, ActorUserID: user.ID });
            // The submission's subscribers run in a durable step committed with it: a server that stops before
            // dispatch leaves the step queued, and the dispatcher retries a failed dispatch with backoff.
            await ApplicationEvents.EnqueueDispatch(scope, fresh.Application.ID);

            return {
                ApplicationID: fresh.Application.ID,
                ApplicationKind: fresh.Application.Kind ?? 'Initial',
                CycleID: fresh.Application.CycleID ?? null,
                SubjectName: fresh.Subject.DisplayName,
                ProgramName: fresh.Program.Name,
                VersionLabel: fresh.Version.Label,
                OrganizationID: fresh.Program.AccreditingOrganizationID,
                SubmittedAt: now.toISOString(),
            } satisfies CommittedSubmission;
        });

        if (FollowUpRules.IsFollowUpKind(committed.ApplicationKind)) {
            await NotificationActionCompletion.StampCompleted({
                ResourceRecordID: committed.ApplicationID,
                NotificationTypeNames: ['Credentialing: Follow-up requested'],
                Provider: provider,
            });
        }
        if (committed.CycleID != null) {
            try {
                const cycleRes = await RunView.FromMetadataProvider(provider).RunView<{ CredentialID: string }>(
                    {
                        EntityName: CredentialingEntity.Cycle,
                        ExtraFilter: `ID = '${EscapeSQLString(committed.CycleID)}'`,
                        Fields: ['CredentialID'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    SystemUser.Get('Resolving credential expiring notification on renewal submission'),
                );
                const credentialID = cycleRes.Success ? cycleRes.Results?.[0]?.CredentialID : undefined;
                if (credentialID != null) {
                    await NotificationActionCompletion.StampCompleted({
                        ResourceRecordID: credentialID,
                        NotificationTypeNames: ['Credentialing: Credential expiring'],
                        Provider: provider,
                    });
                }
            } catch (err: unknown) {
                LogError(
                    `SubmitApplication: stamping expiring credential notification failed: ${err instanceof Error ? err.message : String(err)}`,
                );
            }
        }

        return { SubmittedAt: committed.SubmittedAt };
    }

    private async applySubmissionWrites(
        scope: OperationWriteScope,
        provider: IMetadataProvider,
        user: UserInfo,
        fresh: Awaited<ReturnType<typeof SubjectAccess.Application>>,
        inScopeDocuments: readonly { ID: string }[],
        inScopeAttestations: readonly { ID: string }[],
        requiresAttestation: boolean,
        attestation: AttestationInput | null,
        now: Date,
    ): Promise<void> {
        fresh.Application.Status = 'Submitted';
        fresh.Application.SubmittedAt = now;
        fresh.Application.SubmittedByUserID = user.ID;
        fresh.Application.StageEnteredAt = now;
        fresh.Application.SubjectSnapshot = JSON.stringify({
            ID: fresh.Subject.ID,
            DisplayName: fresh.Subject.DisplayName,
            SubjectType: fresh.Subject.SubjectType,
            PrimaryEmail: fresh.Subject.PrimaryEmail,
            PartyEntityID: fresh.Subject.PartyEntityID,
            PartyRecordID: fresh.Subject.PartyRecordID,
        });

        if (requiresAttestation && attestation != null) {
            fresh.Application.AttestationOfficerName = trimmedOrNull(attestation.OfficerName);
            fresh.Application.AttestationOfficerRole = trimmedOrNull(attestation.OfficerRole);
            fresh.Application.AttestationApprovalDate = parseApprovalDate(attestation.ApprovalDate);
            fresh.Application.AttestationStatement = SubmissionGate.FormatAttestationStatement(fresh.Subject.DisplayName);
            fresh.Application.AttestedByUserID = user.ID;
            fresh.Application.AttestedAt = now;
        }

        await scope.Save(fresh.Application);
        scope.CacheParentSubject(CredentialingEntity.Application, fresh.Application.ID, fresh.Subject.ID);

        const stageChange = await OperationSupport.NewRecord<mjBizAppsCredentialingApplicationStageChangeEntity>(
            provider,
            CredentialingEntity.ApplicationStageChange,
            SystemUser.Get('Recording application submission stage change'),
        );
        stageChange.ApplicationID = fresh.Application.ID;
        stageChange.SubjectID = fresh.Subject.ID;
        stageChange.FromStatus = 'Draft';
        stageChange.ToStatus = 'Submitted';
        stageChange.ChangedByUserID = user.ID;
        stageChange.ChangedAt = now;
        stageChange.Note = null;
        await scope.Save(stageChange);
        await HookTriggers.Enqueue(scope, {
            TriggerEntity: 'Application Stage Changes',
            RecordID: stageChange.ID,
            Point: 'On Enter',
        });
        await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', {
            ApplicationID: fresh.Application.ID,
        });

        for (const doc of inScopeDocuments) {
            const freeze = await OperationSupport.NewRecord<ApplicationDocumentEntity>(
                provider,
                CredentialingEntity.ApplicationDocument,
                user,
            );
            freeze.ApplicationID = fresh.Application.ID;
            freeze.SubjectID = fresh.Subject.ID;
            freeze.EvidenceDocumentID = doc.ID;
            freeze.DocumentAttestationID = null;
            freeze.FrozenAt = now;
            await scope.Save(freeze);
        }

        for (const att of inScopeAttestations) {
            const freeze = await OperationSupport.NewRecord<ApplicationDocumentEntity>(
                provider,
                CredentialingEntity.ApplicationDocument,
                user,
            );
            freeze.ApplicationID = fresh.Application.ID;
            freeze.SubjectID = fresh.Subject.ID;
            freeze.EvidenceDocumentID = null;
            freeze.DocumentAttestationID = att.ID;
            freeze.FrozenAt = now;
            await scope.Save(freeze);
        }

        if (fresh.Application.Kind === 'Monitoring Report') {
            const condSystem = SystemUser.Get('Submitting monitoring report conditions');
            const condRes = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingDecisionConditionEntity>(
                {
                    EntityName: CredentialingEntity.DecisionCondition,
                    ExtraFilter: `MonitoringApplicationID = '${EscapeSQLString(fresh.Application.ID)}'`,
                    ResultType: 'entity_object',
                },
                condSystem,
            );
            if (!condRes.Success) {
                throw new Error(condRes.ErrorMessage || 'Could not update monitoring report conditions.');
            }
            for (const condition of condRes.Results ?? []) {
                scope.CacheParentSubject(CredentialingEntity.Decision, condition.DecisionID, fresh.Subject.ID);
                if (condition.Status === 'Open') {
                    condition.Status = 'Submitted';
                    await scope.Save(condition);
                }
            }
        }
    }
}
