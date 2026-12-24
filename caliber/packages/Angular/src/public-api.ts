/**
 * @mj-biz-apps/credentialing-caliber-ng: the add-on's client bootstrap. Importing it registers the interview review
 * that Credentialing opens on an application.
 */
import { InterviewReviewPanelComponent } from './lib/interview-review-panel.component';

export { InterviewReviewPanelComponent };

/** Startup export: keeps the registration above from being tree-shaken. */
export function LoadBizAppsCredentialingCaliberClient(): void {
    void InterviewReviewPanelComponent;
}
