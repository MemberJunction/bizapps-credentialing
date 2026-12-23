import { BaseAction } from '@memberjunction/actions';
import type { ActionParam, ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { Metadata, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { GET_HOOK_CONTEXT_ACTION, INVITATION_SENT_SUMMARY, RECORD_CHECK_RESULT_ACTION, SEND_INTERVIEW_INVITE_ACTION } from './constants.js';
import { InterviewInvites, type ActionRunOutcome } from './InterviewInvites.js';
import { ParseHookContext } from './InviteMapping.js';

/** Test seam: replaces the two Credentialing hook Actions this target calls as its caller. */
export interface SendInterviewInviteSeams {
    RunHookAction?: (actionName: string, params: ActionParam[], caller: UserInfo, provider: IMetadataProvider) => Promise<ActionRunOutcome>;
}

function param(params: RunActionParams, name: string): string | null {
    const value = params.Params.find((p) => p.Name.toLowerCase() === name.toLowerCase())?.Value;
    if (value == null) {
        return null;
    }
    const text = String(value).trim();
    return text.length > 0 ? text : null;
}

/**
 * Action: `Credentialing Caliber: Send Interview Invite` — a Credentialing hook target, bound `On Enter` on
 * `In Review` (see the README's setup). For the application of the hook run it:
 *
 * 1. reads `Credentialing: Get Hook Context` as its caller (the automation principal; the run must be `Running`);
 * 2. invites the applicant to the Caliber Step of each mapped `During Review` Assessment standard not invited yet
 *    ({@link InterviewInvites.SendForApplication}: record pending, mint as the add-on's service user, mail, mark sent);
 * 3. records `Needs Review` "Interview invitation sent." through `Credentialing: Record Check Result`, so staff see
 *    the interview is outstanding. The standard's passing result, recorded by the Caliber review driver, is what
 *    lets the application leave In Review.
 *
 * Inputs are the hook payload: `HookRunID` (required) and `ApplicationID` (checked against the run when given).
 */
@RegisterClass(BaseAction, SEND_INTERVIEW_INVITE_ACTION)
export class SendInterviewInviteAction extends BaseAction {
    public static readonly AuthorizesCaller = true;
    public static readonly Seams: SendInterviewInviteSeams = {};

    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        try {
            const caller = params.ContextUser;
            if (caller == null) {
                return { Success: false, ResultCode: 'NOT_FOUND', Message: 'Record not found.', Params: params.Params };
            }
            const provider = params.Provider ?? Metadata.Provider;
            const hookRunID = param(params, 'HookRunID');
            if (hookRunID == null) {
                return { Success: false, ResultCode: 'NOT_FOUND', Message: 'Record not found.', Params: params.Params };
            }
            const hookParams: ActionParam[] = [{ Name: 'HookRunID', Type: 'Input', Value: hookRunID }];
            const applicationID = param(params, 'ApplicationID');
            if (applicationID != null) {
                hookParams.push({ Name: 'ApplicationID', Type: 'Input', Value: applicationID });
            }
            const runHook = SendInterviewInviteAction.Seams.RunHookAction
                ?? ((name: string, p: ActionParam[], user: UserInfo, prov: IMetadataProvider) => InterviewInvites.RunAction(name, p, user, prov, false));

            const context = await runHook(GET_HOOK_CONTEXT_ACTION, hookParams, caller, provider);
            if (!context.Success) {
                return { Success: false, ResultCode: 'NOT_FOUND', Message: context.Message ?? 'Record not found.', Params: params.Params };
            }
            const hook = ParseHookContext(context.Params.find((p) => p.Name === 'Context')?.Value);

            // A re-run (a retried step, a second entry into In Review) skips every standard already invited.
            const { Context, Sent } = await InterviewInvites.SendForApplication({ ApplicationID: hook.ApplicationID, Timing: 'During Review' }, provider);
            if (Context.Targets.length === 0) {
                return {
                    Success: true,
                    ResultCode: 'NOTHING_TO_SEND',
                    Message: 'No During Review assessment of this application is mapped to a Caliber interview.',
                    Params: params.Params,
                };
            }

            const check = await runHook(
                RECORD_CHECK_RESULT_ACTION,
                [
                    { Name: 'HookRunID', Type: 'Input', Value: hookRunID },
                    { Name: 'ApplicationID', Type: 'Input', Value: hook.ApplicationID },
                    { Name: 'Result', Type: 'Input', Value: 'Needs Review' },
                    { Name: 'Summary', Type: 'Input', Value: INVITATION_SENT_SUMMARY },
                ],
                caller,
                provider,
            );
            if (!check.Success) {
                throw new Error(`The invitation was sent but the check could not be recorded: ${check.Message ?? 'no reason was given'}`);
            }
            params.Params.push({ Name: 'InvitesSent', Type: 'Output', Value: Sent.length });
            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: Sent.length === 0
                    ? 'Every mapped assessment of this application was already invited; the interview is still outstanding.'
                    : `Sent ${Sent.length} interview invitation${Sent.length === 1 ? '' : 's'} (${Sent.map((s) => s.StandardCode).join(', ')}).`,
                Params: params.Params,
            };
        } catch (err: unknown) {
            return { Success: false, ResultCode: 'ERROR', Message: err instanceof Error ? err.message : String(err), Params: params.Params };
        }
    }
}
