/**
 * @mj-biz-apps/credentialing-actions — MJ Actions exposed by BizApps Credentialing.
 *
 * Hook Actions are bound to a live `Running` `HookRun` and authorize their caller through
 * `HookRunAccess`, running writes as `SystemUser` inside `OperationWrite.Run` under `AuthoringLock`.
 *
 * The Load function is imported by the server bootstrap so bundlers cannot tree-shake
 * the @RegisterClass side effects away.
 */
import { GetHookContextAction } from './GetHookContextAction.js';
import { PostObservationHookAction } from './PostObservationHookAction.js';
import { RecordCheckResultAction } from './RecordCheckResultAction.js';
import { RecordAssessmentResultAction } from './RecordAssessmentResultAction.js';
import { StartHooksAction } from './StartHooksAction.js';
import { FinishHookRunAction } from './FinishHookRunAction.js';
import { RunWorkflowAgentAction } from './RunWorkflowAgentAction.js';
import { CleanUpAfterWithdrawalAction } from './CleanUpAfterWithdrawalAction.js';
import { SignalStaffTaskAction } from './SignalStaffTaskAction.js';
import { ReconcileTeamSpacesAction } from './ReconcileTeamSpacesAction.js';
import { DispatchSubmissionAction } from './DispatchSubmissionAction.js';
import { CompleteLetterAction } from './CompleteLetterAction.js';
import {
    AdvanceCommitteeWindowAction,
    AdvanceRenewalAction,
    RecomputeAgreementAction,
    ScoreRenewalsAction,
} from './ScheduledRecordActions.js';
import { ReconcileOrganizationTeamSpacesAction } from './ReconcileOrganizationTeamSpacesAction.js';
import { NotifyOverdueConditionAction } from './NotifyOverdueConditionAction.js';
import { CreateApplicationFromIntakeAction, SendIntakeInvitationAction } from './CreateApplicationFromIntakeAction.js';
import { OpenPanelVoteAction } from './OpenPanelVoteAction.js';

export {
    HookActionSupport,
    type CheckResult,
    type HookContext,
    type HookContextAnswer,
    type HookContextCredential,
} from './HookActionSupport.js';
export { GetHookContextAction } from './GetHookContextAction.js';
export { RecordCheckResultAction } from './RecordCheckResultAction.js';
export { RecordAssessmentResultAction } from './RecordAssessmentResultAction.js';
export { PostObservationHookAction } from './PostObservationHookAction.js';
export { StartHooksAction } from './StartHooksAction.js';
export { FinishHookRunAction } from './FinishHookRunAction.js';
export { RunWorkflowAgentAction } from './RunWorkflowAgentAction.js';
export { CleanUpAfterWithdrawalAction } from './CleanUpAfterWithdrawalAction.js';
export { SignalStaffTaskAction } from './SignalStaffTaskAction.js';
export { ReconcileTeamSpacesAction } from './ReconcileTeamSpacesAction.js';
export { DispatchSubmissionAction } from './DispatchSubmissionAction.js';
export { CompleteLetterAction } from './CompleteLetterAction.js';
export {
    AdvanceCommitteeWindowAction,
    AdvanceRenewalAction,
    RecomputeAgreementAction,
    ScoreRenewalsAction,
} from './ScheduledRecordActions.js';
export { ReconcileOrganizationTeamSpacesAction } from './ReconcileOrganizationTeamSpacesAction.js';
export { NotifyOverdueConditionAction } from './NotifyOverdueConditionAction.js';
export {
    CreateApplicationFromIntakeAction,
    SendIntakeInvitationAction,
    type CreateApplicationFromIntakeSeams,
    type SendIntakeInvitationSeams,
} from './CreateApplicationFromIntakeAction.js';
export { OpenPanelVoteAction } from './OpenPanelVoteAction.js';

export function LoadBizAppsCredentialingActions(): void {
    const registered = [
        GetHookContextAction,
        RecordCheckResultAction,
        RecordAssessmentResultAction,
        PostObservationHookAction,
        StartHooksAction,
        FinishHookRunAction,
        RunWorkflowAgentAction,
        CleanUpAfterWithdrawalAction,
        SignalStaffTaskAction,
        ReconcileTeamSpacesAction,
        DispatchSubmissionAction,
        CompleteLetterAction,
        AdvanceCommitteeWindowAction,
        AdvanceRenewalAction,
        RecomputeAgreementAction,
        ScoreRenewalsAction,
        ReconcileOrganizationTeamSpacesAction,
        NotifyOverdueConditionAction,
        CreateApplicationFromIntakeAction,
        SendIntakeInvitationAction,
        OpenPanelVoteAction,
    ];
    // Naming each class keeps the bundler from dropping its @RegisterClass; a missing one is an import that
    // resolved to nothing. (A hand-kept count here broke the server's startup the day an action was added.)
    if (registered.some((actionClass) => actionClass == null)) {
        throw new Error('credentialing action classes missing');
    }
}
