import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import {
    AgreementStatistics,
    CommitteeWindow,
    OperationSupport,
    RenewalLikelihood,
    RenewalSweep,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * The per-record work a Credentialing Record Process runs on its schedule, one record per call. Each subclass
 * names the record's input parameter and does the work for that one record under the record's own locks, so
 * the schedule and a staff action never both do the same thing. Callable only by `SystemUser` or `Developer`.
 */
abstract class ScheduledRecordAction extends BaseAction {
    public static readonly AuthorizesCaller = true;

    /** The input parameter that carries the record's ID. */
    protected abstract readonly RecordParam: string;

    /** Does the work for one record; the returned sentence becomes the result message. */
    protected abstract RunFor(recordID: string): Promise<string>;

    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const system = SystemUser.Get('Running scheduled Credentialing work');
            if (!UUIDsEqual(caller.ID, system.ID) && !OperationSupport.HoldsRole(caller, 'Developer')) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const recordID = HookActionSupport.RequiredStringParam(params, this.RecordParam, NOT_FOUND_REASON);
            if (!IsValidUUID(recordID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            return { Success: true, ResultCode: 'SUCCESS', Message: await this.RunFor(recordID), Params: params.Params };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}

/** Action: `Credentialing: Advance Committee Window` — advances one application whose passive-approval window closed. */
@RegisterClass(BaseAction, 'Credentialing: Advance Committee Window')
export class AdvanceCommitteeWindowAction extends ScheduledRecordAction {
    protected readonly RecordParam = 'ApplicationID';

    protected async RunFor(applicationID: string): Promise<string> {
        const counts = await CommitteeWindow.AdvanceApplication(applicationID);
        if (counts.SentToExecutive > 0) return 'Sent to executive sign-off.';
        if (counts.ReadyToRecord > 0) return 'Ready to record.';
        return 'Waiting.';
    }
}

/** Action: `Credentialing: Advance Renewal` — opens, creates, carries forward, expires and reminds for one credential. */
@RegisterClass(BaseAction, 'Credentialing: Advance Renewal')
export class AdvanceRenewalAction extends ScheduledRecordAction {
    protected readonly RecordParam = 'CredentialID';

    protected async RunFor(credentialID: string): Promise<string> {
        const c = await RenewalSweep.AdvanceCredential(credentialID);
        return `Cycles opened ${c.CyclesOpened}, expired ${c.Expired}, reminders sent ${c.RemindersSent}.`;
    }
}

/** Action: `Credentialing: Recompute Agreement` — recomputes one program's per-lineage agreement statistics. */
@RegisterClass(BaseAction, 'Credentialing: Recompute Agreement')
export class RecomputeAgreementAction extends ScheduledRecordAction {
    protected readonly RecordParam = 'ProgramID';

    protected async RunFor(programID: string): Promise<string> {
        const { Lineages } = await AgreementStatistics.Recompute(programID, AgreementStatistics.Now());
        return `Recomputed ${Lineages} lineage(s).`;
    }
}

/** Action: `Credentialing: Score Renewals` — scores every open renewal cycle once per day. */
@RegisterClass(BaseAction, 'Credentialing: Score Renewals')
export class ScoreRenewalsAction extends ScheduledRecordAction {
    protected readonly RecordParam = 'ScoreModelID';

    protected async RunFor(scoreModelID: string): Promise<string> {
        if (!UUIDsEqual(scoreModelID, RenewalLikelihood.ModelID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const outcome = await RenewalLikelihood.Recompute(new Date());
        switch (outcome.Kind) {
            case 'Scored':
                return `Scored ${outcome.Count} renewal(s).`;
            case 'Off':
                return `Renewal scoring is off (${outcome.Status}).`;
            case 'In Progress':
                return 'Another run is scoring renewals now.';
        }
    }
}
