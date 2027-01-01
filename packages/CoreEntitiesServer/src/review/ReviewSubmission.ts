import { LogError } from '@memberjunction/core';
import { CredentialingEntity, FollowUpRules, type ApplicationKind } from '@mj-biz-apps/credentialing-core';
import { ApplicationEvents, type ApplicationSubmittedEvent } from '../events/ApplicationEvents.js';
import { SystemUser } from '../guards/SystemUser.js';
import { ApplicationScopeSupport } from '../operations/ApplicationScopeSupport.js';
import { QuoteSql, RunSimpleViews } from '../operations/WorkspaceSupport.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { ReviewRunQueue } from './ReviewRunQueue.js';

/** The name the submission subscriber registers under (`ApplicationEvents.OnSubmitted`). */
export const REVIEW_SUBMISSION_SUBSCRIBER = 'ReviewRunQueue.Submission';

const PURPOSE = 'Queueing the AI review of a submitted application';

/**
 * The submission subscriber (plan Tasks 8 and 10): when the version enables `AIPreReviewOnSubmit`, a
 * submitted application gets one `Verify` run followed by one `Review` run (when the version has at
 * least one standard that is not `Human Only`), each enqueued with `IsSubmissionRun`. Versions with
 * `AIPreReviewOnSubmit` off queue no submission run. Idempotent for the life of the application:
 * B2's dispatch is at-least-once, and a redispatched event finds the submission runs in any status
 * and adds nothing, so it never starts a second review that would supersede findings reviewers have
 * reacted to.
 */
export async function EnqueueSubmissionReview(event: ApplicationSubmittedEvent): Promise<void> {
    await CredentialingServices.InBackground(async (provider) => {
        const system = SystemUser.Get(PURPOSE);
        const plan = await StagePlanLoader.ForApplication(event, provider, system);
        if (!plan.AIPreReviewOnSubmit) {
            return false;
        }
        const [apps, standards] = (await RunSimpleViews(
            provider,
            system,
            [
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `ID = '${QuoteSql(event.ApplicationID)}'`,
                    Fields: ['ID', 'Kind'],
                    MaxRows: 1,
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID = '${QuoteSql(event.ProgramVersionID)}' AND EvaluationMode <> 'Human Only'`,
                    Fields: ['ID'],
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
            ],
            'ReviewSubmission.Standards',
        )) as [Array<{ ID: string; Kind: ApplicationKind | null }>, { ID: string }[]];
        const kind = apps[0]?.Kind ?? 'Initial';
        const scoped = FollowUpRules.IsFollowUpKind(kind)
            ? await ApplicationScopeSupport.LoadScopedStandardIDs(event.ApplicationID, kind, provider)
            : null;
        const inScopeAutomated =
            scoped == null ? standards : standards.filter((s) => scoped.has(s.ID.toLowerCase()));
        await ReviewRunQueue.Enqueue({ ApplicationID: event.ApplicationID, Kind: 'Verify', IsSubmissionRun: true }, provider, system);
        if (inScopeAutomated.length > 0) {
            await ReviewRunQueue.Enqueue({ ApplicationID: event.ApplicationID, Kind: 'Review', IsSubmissionRun: true }, provider, system);
        }
        return true;
    });
}

/** Registers {@link EnqueueSubmissionReview} with `ApplicationEvents`; registering again replaces it. */
export function RegisterReviewSubmissionSubscriber(): void {
    ApplicationEvents.OnSubmitted(REVIEW_SUBMISSION_SUBSCRIBER, async (event) => {
        try {
            await EnqueueSubmissionReview(event);
        } catch (err: unknown) {
            LogError(`ReviewRunQueue: queueing the review of application ${event.ApplicationID} failed: ${err instanceof Error ? err.message : String(err)}`);
            throw err;
        }
    });
}
