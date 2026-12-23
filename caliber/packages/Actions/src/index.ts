/**
 * @mj-biz-apps/credentialing-caliber-actions — the add-on's Actions:
 * - `Credentialing Caliber: Send Interview Invite` (Credentialing hook target, `On Enter` In Review);
 * - `Credentialing Caliber: Send Pre-Submission Invites` (run by the add-on's scheduled job).
 */
import { SendInterviewInviteAction } from './SendInterviewInviteAction.js';
import { SendPreSubmissionInvitesAction } from './SendPreSubmissionInvitesAction.js';

export * from './constants.js';
export * from './InviteMapping.js';
export * from './InviteMailer.js';
export * from './InterviewInvites.js';
export { SendInterviewInviteAction, type SendInterviewInviteSeams } from './SendInterviewInviteAction.js';
export { SendPreSubmissionInvitesAction } from './SendPreSubmissionInvitesAction.js';

/** Keeps both `@RegisterClass(BaseAction, …)` modules in a bundle. */
export function LoadBizAppsCredentialingCaliberActions(): void {
    if (SendInterviewInviteAction == null || SendPreSubmissionInvitesAction == null) {
        throw new Error('credentialing-caliber: an Action class is missing from the bundle.');
    }
}
