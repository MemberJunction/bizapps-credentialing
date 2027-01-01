import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import type { IMetadataProvider } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { RunOnCallerOrIsolatedProvider } from '@mj-biz-apps/caliber-server';
import { TURN_OFF_CANCELLED_VISIT_LINKS_ACTION } from './constants.js';
import { VisitInterviewInvites } from './VisitInterviewInvites.js';

/**
 * Action: `Credentialing Caliber: Turn Off Cancelled Visit Links`, run every five minutes by the add-on's
 * scheduled job as its service user. Finds up to 100 oldest `Cancelled` site visit interviews that still
 * have an active Caliber invite scope and turns those links off ({@link VisitInterviewInvites.TurnOffCancelledSweep}).
 */
@RegisterClass(BaseAction, TURN_OFF_CANCELLED_VISIT_LINKS_ACTION)
export class TurnOffCancelledVisitLinksAction extends BaseAction {
    public static readonly AuthorizesCaller = false;

    protected override async InternalRunAction(params: RunActionParams): Promise<ActionResultSimple> {
        try {
            return await RunOnCallerOrIsolatedProvider(
                'Credentialing Caliber turn off cancelled visit links',
                params.Provider,
                (p) => this.sweep(params, p),
            );
        } catch (err: unknown) {
            return {
                Success: false,
                ResultCode: 'ERROR',
                Message: err instanceof Error ? err.message : String(err),
                Params: params.Params,
            };
        }
    }

    private async sweep(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        const summary = await VisitInterviewInvites.TurnOffCancelledSweep(provider);
        params.Params.push({ Name: 'LinksTurnedOff', Type: 'Output', Value: summary.LinksTurnedOff });
        const sentence = `Turned off ${summary.LinksTurnedOff} cancelled visit interview link${summary.LinksTurnedOff === 1 ? '' : 's'}.`;
        if (summary.FailedCount > 0) {
            return {
                Success: false,
                ResultCode: 'ERROR',
                Message: `${sentence} ${summary.FailedCount} interview${summary.FailedCount === 1 ? '' : 's'} failed.`,
                Params: params.Params,
            };
        }
        return {
            Success: true,
            ResultCode: 'SUCCESS',
            Message: sentence,
            Params: params.Params,
        };
    }
}
