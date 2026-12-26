import { LogError, RunView, type UserInfo } from '@memberjunction/core';
import { RecomputeOrchestrator } from '@mj-biz-apps/sonar-engine';
import {
    SONAR_CACHED_ENTITY_NAMES,
    SonarEngineBase,
    type mjBizAppsSonarScoreModelEntity,
} from '@mj-biz-apps/sonar-entities';
import { SystemUser } from '../guards/SystemUser.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { QuoteSql } from '../operations/WorkspaceSupport.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { SweepClaims } from './SweepClaim.js';

/** The step name of the renewal scoring run marker (`SweepRun.StepName`). */
export const RENEWAL_SCORES_CLAIM_STEP = 'renewal-scores';

/** Entity name for Sonar's persisted score rows. */
const SONAR_SCORES_ENTITY = 'MJ_BizApps_Sonar: Scores';

/** Statuses in which the renewal scoring rules are turned off and left alone. */
export type RenewalScoringOffStatus = 'Draft' | 'Paused' | 'Archived';

/** Result of one {@link RenewalLikelihood.Recompute} pass. */
export type RenewalScoringOutcome =
    | { Kind: 'Scored'; Count: number }
    | { Kind: 'Off'; Status: RenewalScoringOffStatus }
    | { Kind: 'In Progress' };

/** Deterministic seams for tests and integration checks (all unset in production). */
export interface RenewalLikelihoodSeams {
    ClaimStepName?: string;
}

const PURPOSE = 'Scoring open renewal cycles';

function hasVersion(versionID: string | null | undefined): boolean {
    return typeof versionID === 'string' && versionID.trim().length > 0;
}

function errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

/**
 * Daily scoring of open renewal cycles through BizApps Sonar. Serialized across servers with a
 * `SweepRun` run marker (`renewal-scores`), auto-publishing the shipped model only on first run
 * (when it has never had a version) and respecting any administrator pause, unpublish, or archive.
 */
export class RenewalLikelihood {
    /** Fixed primary key of the shipped `Likelihood to renew` score model row. */
    public static readonly ModelID = 'D4DE9990-7B13-4764-9DAF-67C21DB0CE13';

    public static readonly Seams: RenewalLikelihoodSeams = {};

    /**
     * Scores every open renewal cycle as of `now` as the system user. Requires isolated background
     * providers to be registered on {@link CredentialingServices} (never returns success without
     * them).
     */
    public static async Recompute(now: Date): Promise<RenewalScoringOutcome> {
        // Fail loudly when background providers are not registered instead of returning success.
        void CredentialingServices.Providers;

        const stepName = RenewalLikelihood.Seams.ClaimStepName ?? RENEWAL_SCORES_CLAIM_STEP;
        const marker = await SweepClaims.StartRun(stepName, now);
        if (marker == null) {
            return { Kind: 'In Progress' };
        }

        try {
            const system = SystemUser.Get(PURPOSE);
            const readiness = await RenewalLikelihood.ensurePublished(system);
            if (readiness !== 'Ready') {
                return readiness;
            }

            await RenewalLikelihood.refreshAndVerifyRules(system);

            const orchestrator = new RecomputeOrchestrator();
            const runResult = await orchestrator.recompute(RenewalLikelihood.ModelID, now, system);
            if (runResult.status !== 'Succeeded') {
                throw new Error(
                    `BizApps Sonar recompute run ${runResult.runId} ended with status '${runResult.status}'.`,
                );
            }

            if (runResult.recordsScored > 0) {
                await RenewalLikelihood.verifyAllScoresSaved(runResult.recordsScored, system);
            }

            return { Kind: 'Scored', Count: runResult.recordsScored };
        } finally {
            try {
                await SweepClaims.EndRun(marker);
            } catch (err: unknown) {
                LogError(`RenewalLikelihood: ending the run marker failed: ${errorText(err)}`);
            }
        }
    }

    /**
     * Reads the model row past the cache on an isolated background provider. Publishes it only when
     * it has never had a `CurrentVersionID` (repairing an `Active` row with no version via `Draft`
     * → `Active`). Respects an administrator's `Draft` (once published), `Paused`, or `Archived`.
     */
    private static async ensurePublished(
        system: UserInfo,
    ): Promise<'Ready' | { Kind: 'Off'; Status: RenewalScoringOffStatus }> {
        return CredentialingServices.InBackground(async (provider) => {
            const model = await provider.GetEntityObject<mjBizAppsSonarScoreModelEntity>(
                SONAR_CACHED_ENTITY_NAMES.ScoreModels,
                system,
            );
            if (!(await model.Load(RenewalLikelihood.ModelID))) {
                throw new Error("The renewal scoring rules are not installed. Push this app's metadata.");
            }

            if (model.Status === 'Paused' || model.Status === 'Archived') {
                return { Kind: 'Off', Status: model.Status };
            }
            if (model.Status === 'Draft' && hasVersion(model.CurrentVersionID)) {
                return { Kind: 'Off', Status: 'Draft' };
            }
            if (model.Status === 'Active' && hasVersion(model.CurrentVersionID)) {
                return 'Ready';
            }

            // Never published (Draft without version) or stuck Active without a version from an
            // earlier run where Sonar's server package was not loaded.
            if (model.Status === 'Active') {
                model.Status = 'Draft';
                if (!(await model.Save())) {
                    throw new Error(
                        model.LatestResult?.CompleteMessage ||
                            'Failed to reset the renewal scoring rules to Draft before publishing.',
                    );
                }
            }

            model.Status = 'Active';
            if (!(await model.Save())) {
                throw new Error(
                    model.LatestResult?.CompleteMessage || 'Failed to publish the renewal scoring rules.',
                );
            }
            if (!hasVersion(model.CurrentVersionID)) {
                throw new Error(
                    "The renewal scoring rules could not be published. Check that BizApps Sonar's server package is loaded.",
                );
            }

            return 'Ready';
        });
    }

    /**
     * Refreshes Sonar's metadata cache before scoring and verifies that the model, its rubric
     * factors, and its score bands are all loaded (Sonar clears all scores if given an empty
     * rubric).
     */
    private static async refreshAndVerifyRules(system: UserInfo): Promise<void> {
        await SonarEngineBase.Instance.Config(true, system);

        const cachedModel = SonarEngineBase.Instance.GetModelById(RenewalLikelihood.ModelID);
        if (cachedModel == null) {
            throw new Error('The renewal scoring model is missing from BizApps Sonar after refreshing its cache.');
        }

        const factors = SonarEngineBase.Instance.GetModelFactorsForModel(RenewalLikelihood.ModelID);
        if (factors.length === 0) {
            throw new Error('The renewal scoring model has no factors in BizApps Sonar after refreshing its cache.');
        }

        const bands = SonarEngineBase.Instance.GetBandsForModel(RenewalLikelihood.ModelID);
        if (bands.length === 0) {
            throw new Error('The renewal scoring model has no score bands in BizApps Sonar after refreshing its cache.');
        }
    }

    /**
     * Confirms every renewal the engine scored persisted with the run's shared `ComputedAt`
     * timestamp; fewer rows carrying the newest timestamp indicates a partial save.
     */
    private static async verifyAllScoresSaved(expectedCount: number, system: UserInfo): Promise<void> {
        const rows = await CredentialingServices.InBackground(async (provider) => {
            const res = await RunView.FromMetadataProvider(provider).RunView<{ ComputedAt: Date | string | null }>(
                {
                    EntityName: SONAR_SCORES_ENTITY,
                    ExtraFilter: `ScoreModelID = '${QuoteSql(RenewalLikelihood.ModelID)}'`,
                    Fields: ['ComputedAt'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
                system,
            );
            if (!res.Success) {
                throw new Error(`Reading renewal scores after recompute failed: ${res.ErrorMessage ?? 'unknown error'}`);
            }
            return res.Results ?? [];
        });

        let newestMs: number | null = null;
        const timestamps: number[] = [];
        for (const row of rows) {
            const parsed = ParseDateOrNull(row.ComputedAt);
            if (parsed == null) {
                continue;
            }
            const ms = parsed.getTime();
            timestamps.push(ms);
            if (newestMs == null || ms > newestMs) {
                newestMs = ms;
            }
        }

        let savedCount = 0;
        if (newestMs != null) {
            for (const ms of timestamps) {
                if (ms === newestMs) {
                    savedCount += 1;
                }
            }
        }

        if (savedCount < expectedCount) {
            throw new Error(`Scored ${savedCount} of ${expectedCount} renewals. The rest keep their old score.`);
        }
    }
}
