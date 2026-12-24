import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { Metadata, type IMetadataProvider } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import { RunOnCallerOrIsolatedProvider } from '@mj-biz-apps/caliber-server';
import { SEND_PRE_SUBMISSION_INVITES_ACTION } from './constants.js';
import { InterviewInvites } from './InterviewInvites.js';

/**
 * Action: `Credentialing Caliber: Send Pre-Submission Invites`, run every five minutes by the add-on's scheduled job
 * as its service user (the job's owner). Credentialing's hooks never fire on a Draft, so the job looks for live Drafts
 * whose mapped `Before Submission` Assessment standards have no invitation yet and invites each applicant
 * ({@link InterviewInvites.SendForDueDrafts}). With `ApplicationID` it serves that application only.
 *
 * Re-runnable: a standard the application already has an `InterviewInvite` for (sent, or pending while another run
 * mints and mails it) is skipped. A historical application, or one no longer in Draft, gets nothing.
 */
@RegisterClass(BaseAction, SEND_PRE_SUBMISSION_INVITES_ACTION)
export class SendPreSubmissionInvitesAction extends BaseAction {
    public static readonly AuthorizesCaller = false;

    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        try {
            const raw = params.Params.find((p) => p.Name.toLowerCase() === 'applicationid')?.Value;
            const applicationID = raw == null ? '' : String(raw).trim();
            if (applicationID.length === 0) {
                // The scheduler hands an Action no provider; the shared one's transactions are not this job's alone.
                return await RunOnCallerOrIsolatedProvider('Credentialing Caliber pre-submission invitations', params.Provider, (p) => this.sweep(params, p));
            }
            if (!IsValidUUID(applicationID)) {
                return { Success: false, ResultCode: 'NOT_FOUND', Message: 'Record not found.', Params: params.Params };
            }
            const provider = params.Provider ?? Metadata.Provider;
            const { Context, Sent } = await InterviewInvites.SendForApplication(
                { ApplicationID: applicationID, Timing: 'Before Submission', RequireLiveDraft: true },
                provider,
            );
            if (Context.IsHistorical || Context.Status !== 'Draft') {
                // A durable run can arrive after the application moved on; SendForApplication sent nothing then.
                return { Success: true, ResultCode: 'NOTHING_TO_SEND', Message: 'The application is not a live Draft.', Params: params.Params };
            }
            params.Params.push({ Name: 'InvitesSent', Type: 'Output', Value: Sent.length });
            return {
                Success: true,
                ResultCode: Sent.length === 0 ? 'NOTHING_TO_SEND' : 'SUCCESS',
                Message: Sent.length === 0
                    ? 'No Before Submission assessment of this application is mapped to a Caliber interview, or every one was already sent.'
                    : `Sent ${Sent.length} interview invitation${Sent.length === 1 ? '' : 's'} (${Sent.map((s) => s.StandardCode).join(', ')}).`,
                Params: params.Params,
            };
        } catch (err: unknown) {
            return { Success: false, ResultCode: 'ERROR', Message: err instanceof Error ? err.message : String(err), Params: params.Params };
        }
    }

    private async sweep(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        const { Sent, Failures } = await InterviewInvites.SendForDueDrafts(provider);
        params.Params.push({ Name: 'InvitesSent', Type: 'Output', Value: Sent.length });
        const sentence = `Sent ${Sent.length} interview invitation${Sent.length === 1 ? '' : 's'}.`;
        if (Failures.length > 0) {
            return { Success: false, ResultCode: 'ERROR', Message: `${sentence} ${Failures.length} failed: ${Failures.join(' ')}`, Params: params.Params };
        }
        return { Success: true, ResultCode: Sent.length === 0 ? 'NOTHING_TO_SEND' : 'SUCCESS', Message: sentence, Params: params.Params };
    }
}
