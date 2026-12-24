import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    EVALUATION_NOT_SET_UP_REASON,
    StartEvaluationOperation,
    type StartEvaluationInput,
    type StartEvaluationOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingEvaluationRunEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { CredentialingServices, type ReviewerConfiguration } from '../services/CredentialingServices.js';
import { EvaluationPanels } from '../trust/EvaluationPanels.js';
import { EvaluationConfigurationHash, PlanEvaluationUnderLock } from '../trust/Replay.js';
import { TrustSupport } from '../trust/TrustSupport.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Server body of `Credentialing.StartEvaluation` (review plan Task 17, FR-15.6). The version is read
 * as the caller (another organization's reads as not found); the reviewer's configuration is pinned
 * into `ConfigurationHash`; then, in one transaction under the program's and the version's locks, the
 * evaluation is refused while another of the program is running or when the program has no historical
 * application carrying human commentary, is inserted, and has its `Replay` runs planned (subject, then
 * application lock each). The queue is nudged after the commit; the sweep does the rest.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.StartEvaluation)
export class StartEvaluationServerOperation extends StartEvaluationOperation {
    protected override async Authorize(_input: StartEvaluationInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(input: StartEvaluationInput, provider: IMetadataProvider, user: UserInfo): Promise<StartEvaluationOutput> {
        const version = await TrustSupport.LoadAuthorizedVersion(input.ProgramVersionID, provider, user);
        const configuration = await StartEvaluationServerOperation.reviewerConfiguration();
        const hash = EvaluationConfigurationHash(configuration, version.ID);
        const evaluationRunID = await OperationWrite.Run(provider, async (scope) => {
            const system = SystemUser.Get('Starting a replay evaluation');
            await AuthoringLock.ForProgram(version.ProgramID, provider, system);
            await AuthoringLock.ForVersion(version.ID, provider, system);
            const refusal = await EvaluationPanels.StartRefusal(version.ProgramID, provider, system);
            if (refusal != null) {
                OperationSupport.Refuse(refusal);
            }
            const evaluation = await OperationSupport.NewRecord<mjBizAppsCredentialingEvaluationRunEntity>(provider, CredentialingEntity.EvaluationRun, user);
            evaluation.ProgramVersionID = version.ID;
            evaluation.StartedByUserID = user.ID;
            evaluation.Status = 'Pending';
            evaluation.ConfigurationHash = hash;
            evaluation.ApplicationsPlanned = 0;
            evaluation.ApplicationsDone = 0;
            evaluation.PairsJudged = 0;
            await scope.Save(evaluation);
            await PlanEvaluationUnderLock(evaluation, version.ProgramID, scope, provider, system, new Date());
            return evaluation.ID;
        });
        return { EvaluationRunID: evaluationRunID };
    }

    /** The reviewer's pinned configuration; refuses when the reviewer or the judge is not set up here. */
    private static async reviewerConfiguration(): Promise<ReviewerConfiguration> {
        if (!CredentialingServices.IsRegistered('Reviewer') || !CredentialingServices.IsRegistered('ReplayJudge')) {
            OperationSupport.Refuse(EVALUATION_NOT_SET_UP_REASON);
        }
        const reviewer = CredentialingServices.Reviewer;
        const configuration = reviewer.Configuration == null ? null : await reviewer.Configuration(SystemUser.Get('Pinning an evaluation configuration'));
        if (configuration == null) {
            OperationSupport.Refuse(EVALUATION_NOT_SET_UP_REASON);
        }
        return configuration;
    }
}
