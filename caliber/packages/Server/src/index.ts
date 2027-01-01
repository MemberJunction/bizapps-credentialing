/**
 * @mj-biz-apps/credentialing-caliber-server — runs BizApps Credentialing's assessment standards and site-visit staff
 * interviews as BizApps Caliber interviews.
 *
 * - `CredentialingReviewAdvanceDriver` is registered as `(ReviewAdvanceDriverBase, 'Credentialing')`: a Caliber Step
 *   whose `DriverOverrides` select it records each human review decision as the standard's `AssessmentResult`.
 * - `InterviewSessionProvider` is registered as `(BaseAssessmentSessionProvider, ASSESSMENT_SESSION_KEY)`: an invited
 *   applicant starts the interview from their application.
 * - `VisitInterviewProvider` is registered as `(BaseVisitInterviewProvider, VISIT_INTERVIEW_PROVIDER_KEY)`: sends,
 *   revokes and reads site-visit staff interviews.
 * - The add-on's three Actions (`@mj-biz-apps/credentialing-caliber-actions`) send assessment invitations and turn off
 *   cancelled site-visit links.
 * - The generated resolvers serve the add-on's three entities.
 */
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { LoadBizAppsCredentialingCaliberActions } from '@mj-biz-apps/credentialing-caliber-actions';
import '@mj-biz-apps/credentialing-caliber-entities';
import { CredentialingReviewAdvanceDriver } from './CredentialingReviewAdvanceDriver.js';
import { InterviewSessionProvider } from './InterviewSessionProvider.js';
import { VisitInterviewProvider } from './VisitInterviewProvider.js';

export * from './generated/generated.js';
export * from './ReviewResultMapping.js';
export * from './VisitInterviewResults.js';
export {
    CredentialingReviewAdvanceDriver,
    CREDENTIALING_REVIEW_ADVANCE_DRIVER,
    type CredentialingReviewAdvanceSeams,
    type ReviewSessionFacts,
} from './CredentialingReviewAdvanceDriver.js';
export { InterviewSessionProvider, type InterviewReads, type InterviewSessionSeams, type SentInterview } from './InterviewSessionProvider.js';
export {
    VisitInterviewProvider,
    type VisitAssessmentRow,
    type VisitInterviewDueRow,
    type VisitInterviewProviderSeams,
    type VisitInviteReadRow,
    type VisitResultReadData,
    type VisitScopeReadRow,
    type VisitSessionReadRow,
    type VisitStateReadData,
    type VisitTopicData,
} from './VisitInterviewProvider.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

/** The generated resolvers, for MJAPI's schema build. */
export const RESOLVER_PATHS: string[] = [resolve(__dirname, 'generated/*.js')];

/**
 * The startup export MJAPI runs (mj-app.json `startupExport`). The driver, the session and visit interview providers,
 * and the Actions register through `@RegisterClass` when their modules load; referencing them keeps a bundler from
 * dropping any of them.
 */
export function LoadBizAppsCredentialingCaliberServer(): void {
    LoadBizAppsCredentialingCaliberActions();
    if (
        CredentialingReviewAdvanceDriver == null ||
        InterviewSessionProvider == null ||
        VisitInterviewProvider == null
    ) {
        throw new Error('credentialing-caliber: the review driver, session provider or visit interview provider is missing from the bundle.');
    }
}
