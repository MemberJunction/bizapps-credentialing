import { DatabaseProviderBase } from '@memberjunction/core';
import { CredentialingServices, RegisterReviewSubmissionSubscriber } from '@mj-biz-apps/credentialing-core-entities-server';
import { WorkerTextExtractor } from '../evidence/WorkerTextExtractor.js';
import { MagicLinkInvitationIssuer } from '../invitations/MagicLinkInvitationIssuer.js';
import { EngineNotifier } from '../notifications/EngineNotifier.js';
import { PromptEvidenceReader } from '../reading/PromptEvidenceReader.js';
import { PromptTextRecognizer } from '../reading/PromptTextRecognizer.js';
import { PromptEquivalenceJudge } from '../review/PromptEquivalenceJudge.js';
import { PromptConversationReplier } from '../review/PromptConversationReplier.js';
import { PromptReviewer } from '../review/PromptReviewer.js';
import { PromptReplayJudge } from '../review/PromptReplayJudge.js';
import { PromptHandbookReader } from '../review/PromptHandbookReader.js';
import { TextTemplates } from '../documents/TextTemplates.js';
import { PdfRenderer } from '../documents/PdfRenderer.js';
import { ApiRouteLinks } from './ApiRouteLinks.js';

/**
 * Registers the server-side implementations (`@memberjunction/server`, magic-link service, storage,
 * parsing, AI, notifications) into {@link CredentialingServices}. Called at server startup from
 * `LoadBizAppsCredentialingServer()`.
 */
export function RegisterCredentialingServices(): void {
    CredentialingServices.Register({
        Providers: {
            // Dynamic import keeps importing @mj-biz-apps/credentialing-server safe in unit tests
            // where MJServer's top-level LoadConfig() has no mj.config.cjs.
            Create: async () => {
                const { CreateIsolatedProvider } = await import('@memberjunction/server');
                return CreateIsolatedProvider();
            },
            Release: async (provider) => {
                if (provider instanceof DatabaseProviderBase) {
                    await provider.ReleaseIndependentInstance();
                }
            },
        },
        Invitations: new MagicLinkInvitationIssuer(),
        Text: new WorkerTextExtractor(),
        Recognizer: new PromptTextRecognizer(),
        Reader: new PromptEvidenceReader(),
        Notifier: new EngineNotifier(),
        Reviewer: new PromptReviewer(),
        EquivalenceJudge: new PromptEquivalenceJudge(),
        Replier: new PromptConversationReplier(),
        ReplayJudge: new PromptReplayJudge(),
        HandbookReader: new PromptHandbookReader(),
        Templates: new TextTemplates(),
        Documents: new PdfRenderer(),
        Links: new ApiRouteLinks(),
        // Uploads are read by the credentialing.reading work-queue handler, not a nudge (OnEvidenceStored is unset).
        // The evidence store is registered by EvidenceRouteExtension when it starts, because the
        // storage account it uses is one of that extension's settings.
    });
    // A submitted application gets one AI review run (idempotent per application; review plan Task 8).
    // The run is worked by the credentialing.review-runs work-queue handler (each enqueue publishes its message);
    // the app's sweep (a step registered by LoadBizAppsCredentialingEntitiesServer) is that queue's safety net.
    RegisterReviewSubmissionSubscriber();
}
