/**
 * The credcal-* integration check bundles. `mj test run` side-effect-imports this module (mj.config.cjs
 * `testing.checkModules`) and never loads the host's dynamic packages, so the startup MJAPI would run for the apps
 * these checks exercise runs here: BizApps Common, Committees, Forms, Credentialing, Caliber and this add-on, and
 * the SendGrid transport MJAPI imports (the add-on mails through it; locally as a dry run).
 */
import '@memberjunction/communication-sendgrid';
import { DatabaseProviderBase, Metadata } from '@memberjunction/core';
import { LoadBizAppsCaliberServer } from '@mj-biz-apps/caliber-server';
import { LoadCommitteeSpaceDrivers } from '@mj-biz-apps/committees-core-entities-server';
import { LoadGeneratedEntities as LoadCommitteesEntities } from '@mj-biz-apps/committees-entities';
import { LoadGeneratedEntities as LoadCommonEntities } from '@mj-biz-apps/common-entities';
import { LoadBizAppsCommonServer } from '@mj-biz-apps/common-server';
import { LoadBizAppsCredentialingActions } from '@mj-biz-apps/credentialing-actions';
import { LoadBizAppsCredentialingCaliberServer } from '@mj-biz-apps/credentialing-caliber-server';
import '@mj-biz-apps/credentialing-core';
import { CredentialingServices, LoadBizAppsCredentialingEntitiesServer } from '@mj-biz-apps/credentialing-core-entities-server';
import '@mj-biz-apps/credentialing-entities';
import { PdfRenderer, TextTemplates } from '@mj-biz-apps/credentialing-server';
import { LoadGeneratedEntities as LoadFormsEntities } from '@mj-biz-apps/forms-entities';
import { CredentialingCaliberStubEval } from './StubEvalModel.js';

LoadCommonEntities();
LoadBizAppsCommonServer();
LoadCommitteesEntities();
// A committee is a Space of Committees' own type, so saving the scratch committee needs its driver.
LoadCommitteeSpaceDrivers();
LoadFormsEntities();
LoadBizAppsCredentialingEntitiesServer();
LoadBizAppsCredentialingActions();
// Isolated providers come straight from Metadata.Provider, as Credentialing's own check bundle does, so this
// process never runs MJServer's server setup.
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
LoadBizAppsCaliberServer();
LoadBizAppsCredentialingCaliberServer();
if (CredentialingCaliberStubEval == null) {
    throw new Error('credcal checks: the stub scorer is missing from the bundle.');
}

export * from './checks/credcal-interview.checks.js';
export { CredentialingCaliberStubEval, STUB_EVAL_MODEL } from './StubEvalModel.js';

export function LoadCredentialingCaliberIntegrationTests(): void {}
