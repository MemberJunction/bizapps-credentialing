/**
 * @mj-biz-apps/credentialing-caliber-server — runs BizApps Credentialing's assessment standards as BizApps Caliber
 * interviews.
 *
 * - `CredentialingReviewAdvanceDriver` is registered as `(ReviewAdvanceDriverBase, 'Credentialing')`: a Caliber Step
 *   whose `DriverOverrides` select it records each human review decision as the standard's `AssessmentResult`.
 * - The add-on's two Actions (`@mj-biz-apps/credentialing-caliber-actions`) send the interview invitations.
 * - The generated resolvers serve the add-on's two entities.
 */
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { LoadBizAppsCredentialingCaliberActions } from '@mj-biz-apps/credentialing-caliber-actions';
import '@mj-biz-apps/credentialing-caliber-entities';
import { CredentialingReviewAdvanceDriver } from './CredentialingReviewAdvanceDriver.js';

export * from './generated/generated.js';
export * from './ReviewResultMapping.js';
export {
    CredentialingReviewAdvanceDriver,
    CREDENTIALING_REVIEW_ADVANCE_DRIVER,
    type CredentialingReviewAdvanceSeams,
    type ReviewSessionFacts,
} from './CredentialingReviewAdvanceDriver.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

/** The generated resolvers, for MJAPI's schema build. */
export const RESOLVER_PATHS: string[] = [resolve(__dirname, 'generated/*.js')];

/**
 * The startup export MJAPI runs (mj-app.json `startupExport`). The driver and the Actions register through
 * `@RegisterClass` when their modules load; referencing them keeps a bundler from dropping either.
 */
export function LoadBizAppsCredentialingCaliberServer(): void {
    LoadBizAppsCredentialingCaliberActions();
    if (CredentialingReviewAdvanceDriver == null) {
        throw new Error('credentialing-caliber: the review driver is missing from the bundle.');
    }
}
