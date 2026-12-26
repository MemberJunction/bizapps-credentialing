import { DatabaseProviderBase, Metadata } from '@memberjunction/core';
import { LoadGeneratedEntities as LoadCommonEntities } from '@mj-biz-apps/common-entities';
import { LoadBizAppsCommonServer } from '@mj-biz-apps/common-server';
import { LoadGeneratedEntities as LoadCommitteesEntities } from '@mj-biz-apps/committees-entities';
import { LoadCommitteeSpaceDrivers } from '@mj-biz-apps/committees-core-entities-server';
import { LoadGeneratedEntities as LoadFormsEntities } from '@mj-biz-apps/forms-entities';
import { LoadGeneratedEntities as LoadTasksEntities } from '@mj-biz-apps/tasks-entities';
import { LoadBizAppsTasksEntitiesServer } from '@mj-biz-apps/tasks-entities-server';
import { LoadBizAppsVotingServer } from '@mj-biz-apps/voting-server';
import { LoadGeneratedEntities as LoadSonarEntities } from '@mj-biz-apps/sonar-entities';
import { SONAR_CORE_ENTITIES_SERVER_LOADED } from '@mj-biz-apps/sonar-core-entities-server';
import { LoadBizAppsCredentialingActions } from '@mj-biz-apps/credentialing-actions';
import '@mj-biz-apps/credentialing-entities';
import '@mj-biz-apps/credentialing-core';
import {
    AuthoringLock,
    CredentialingServices,
    LoadBizAppsCredentialingEntitiesServer,
    OperationWrite,
    RegisterReviewSubmissionSubscriber,
    RenewalSweep,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { PdfRenderer, StorageEvidenceStore, TextTemplates } from '@mj-biz-apps/credentialing-server';
import { SetApplicantWorldWriter } from './world/applicant-world.js';
import { SetEvaluationMode } from './world/evaluation-modes.js';
import { InstallQueueHold } from './queue-hold.js';

LoadCommonEntities();
// BizApps Common's server startup, as MJAPI runs it (mj.config.cjs dynamicPackages StartupExport): its
// entity actions (Common.LogActivity on every person, organization and relationship save) run post-commit
// in this process too, and `mj test run` loads only `testing.checkModules`, never the dynamic packages.
LoadBizAppsCommonServer();
LoadCommitteesEntities();
// Committees' Space drivers (CommitteeSpaceServerDriver, TermSpaceServerDriver), as MJAPI registers them: a committee
// and its terms are Spaces of Committees' own types, so the world's committee-term saves need its driver here too.
LoadCommitteeSpaceDrivers();
LoadFormsEntities();
// BizApps Tasks' meeting rules (organizer, attendees, links, status moves), as MJAPI runs them through tasks-server:
// a site visit writes its team's Tasks meeting in-process here (cred-teams.11).
LoadTasksEntities();
LoadBizAppsTasksEntitiesServer();
// BizApps Voting's server startup, as MJAPI runs it: panel votes are its elections (cred-panel.12-14).
LoadBizAppsVotingServer();
// BizApps Sonar's entity subclasses and server hooks, as MJAPI loads them: renewal scoring runs here (cred-renewal).
LoadSonarEntities();
void SONAR_CORE_ENTITIES_SERVER_LOADED;
LoadBizAppsCredentialingEntitiesServer();
LoadBizAppsCredentialingActions();
// Registers isolated provider creation directly against Metadata.Provider (matching CreateIsolatedProvider)
// so mj test run exercises real isolated providers without pulling MJServer's top-level LoadConfig() into Vitest.
CredentialingServices.Register({
    Providers: {
        Create: async () => {
            if (!(Metadata.Provider instanceof DatabaseProviderBase)) {
                throw new Error('Expected DatabaseProviderBase for isolated provider creation.');
            }
            return Metadata.Provider.CreateIndependentInstance();
        },
        Release: async (provider) => {
            if (provider instanceof DatabaseProviderBase) {
                await provider.ReleaseIndependentInstance();
            }
        },
    },
    Templates: new TextTemplates(),
    Documents: new PdfRenderer(),
});
// A submitted application gets one AI review run, as on the server (register.ts). This process runs no
// work-queue host, and the review-run and reading messages its writes publish are held back (queue-hold.ts):
// the checks drain their own applications and subjects in-process with fixture services, and a check that
// wants MJAPI's host to do the work lets its own partition key through.
RegisterReviewSubmissionSubscriber();
InstallQueueHold();
// The server process (mj test run) writes the applicant world through the operation-only path, as the
// system user. The client harness never imports this barrel, so it only finds that world.
SetApplicantWorldWriter({
    WriterUser: () => SystemUser.Get('Writing the applicant world'),
    Run: (provider, work) => OperationWrite.Run(provider, work),
    LockSubject: (subjectID, provider) => AuthoringLock.ForSubject(subjectID, provider, SystemUser.Get('Writing a contact of a world subject')),
    StoreEvidenceFile: async (bytes, fileName, contentType) => {
        const accountName = process.env.CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT?.trim();
        if (!accountName) {
            throw new Error('CREDENTIALING_EVIDENCE_STORAGE_ACCOUNT is not configured.');
        }
        return new StorageEvidenceStore(accountName).Put(bytes, fileName, contentType);
    },
    SetEvaluationMode: (ctx, standardID, mode) => SetEvaluationMode(ctx, standardID, mode),
    RunRenewalSweep: async (now, credentialIDs) => {
        RenewalSweep.Seams.OnlyCredentialIDs = credentialIDs;
        try {
            return await RenewalSweep.Run(now);
        } finally {
            RenewalSweep.Seams.OnlyCredentialIDs = undefined;
        }
    },
});

export * from './wire.js';
export * from './queue-hold.js';
export * from './actors.js';
export * from './world/world.js';
export * from './world/program-tree.js';
export * from './world/placeholder-organization-program.js';
export * from './world/load-world.js';
export * from './world/accreditation-world.js';
export * from './world/applicant-world.js';
export * from './world/review-world.js';
export * from './world/renewal-world.js';
export * from './world/replay-world.js';
export * from './world/adversarial/fixtures.js';
export * from './world/adversarial/adversarial-world.js';
export * from './world/FixtureReading.js';
export * from './checks/cred-smoke.checks.js';
export * from './checks/cred-schema.checks.js';
export * from './checks/cred-applicant-schema.checks.js';
export * from './checks/cred-review-schema.checks.js';
export * from './checks/cred-version-rules.checks.js';
export * from './checks/cred-standard-rules.checks.js';
export * from './checks/cred-operations.checks.js';
export * from './checks/cred-isolation.checks.js';
export * from './checks/cred-world.checks.js';
export * from './checks/cred-applicant-world.checks.js';
export * from './checks/cred-subject-isolation.checks.js';
export * from './checks/cred-review-isolation.checks.js';
export * from './checks/cred-invite.checks.js';
export * from './checks/cred-responses.checks.js';
export * from './checks/cred-evidence-rules.checks.js';
export * from './checks/cred-reader.checks.js';
export * from './checks/cred-prefill.checks.js';
export * from './checks/cred-submission.checks.js';
export * from './checks/cred-people.checks.js';
export * from './checks/cred-pipeline.checks.js';
export * from './checks/cred-assign.checks.js';
export * from './checks/cred-workspace.checks.js';
export * from './checks/cred-review-run.checks.js';
export * from './checks/cred-bindings.checks.js';
export * from './checks/cred-verify.checks.js';
export * from './checks/cred-conversation.checks.js';
export * from './checks/cred-docket.checks.js';
export * from './checks/cred-decisions.checks.js';
export * from './checks/cred-issue.checks.js';
export * from './checks/cred-renewal.checks.js';
export * from './checks/cred-trust.checks.js';
export * from './checks/cred-replay.checks.js';
export * from './checks/cred-adversarial.checks.js';
export * from './checks/cred-import.checks.js';
export * from './checks/cred-studio-more.checks.js';
export * from './checks/cred-stage-plan.checks.js';
export * from './checks/cred-hooks.checks.js';
export * from './checks/cred-collaboration.checks.js';
export * from './checks/cred-teams.checks.js';
export * from './checks/cred-team-report.checks.js';
export * from './checks/cred-follow-up.checks.js';
export * from './checks/cred-intake.checks.js';
export * from './checks/cred-panel.checks.js';
export * from './checks/cred-assessment.checks.js';
export * from './checks/cred-chief-of-staff.checks.js';
export * from './world/bindable-query.js';
export * from './world/evaluation-modes.js';

export function LoadCredentialingIntegrationTests(): void {}
