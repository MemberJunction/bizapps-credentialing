import { LogError, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString } from '@memberjunction/global';
import type { RenewalLikelihoodScore } from '@mj-biz-apps/credentialing-core';
import { RecomputeOrchestrator } from '@mj-biz-apps/sonar-engine';
import {
    SONAR_CACHED_ENTITY_NAMES,
    SonarEngineBase,
    type mjBizAppsSonarScoreModelEntity,
} from '@mj-biz-apps/sonar-entities';
import { SystemUser } from '../guards/SystemUser.js';
import { IsoStringOrNull, ParseDateOrNull } from '../operations/PipelineSupport.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { SweepClaims } from './SweepClaim.js';

/** The step name of the renewal scoring run marker (`SweepRun.StepName`). */
export const RENEWAL_SCORES_CLAIM_STEP = 'renewal-scores';

/** Entity name for Sonar's persisted score rows. */
const SONAR_SCORES_ENTITY = 'MJ_BizApps_Sonar: Scores';

/** Maximum number of cycle IDs included in a single `AnchorRecordID IN (...)` filter. */
const SCORE_ID_CHUNK_SIZE = 200;

interface RawScoreLookupRow {
    AnchorRecordID: string | null;
    NormalizedScore: number | null;
    BandID: string | null;
    ComputedAt: Date | string | null;
}

interface RawBandLabelRow {
    ID: string;
    Label: string | null;
}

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
     * Reads the current renewal likelihood score and band label for each given cycle ID in a single
     * `RunViews` batch as the system user. Keyed by lowercase cycle ID. Makes no read for an empty
     * list, omits rows without a finite score, valid band label, or readable timestamp, and throws
     * when any query fails.
     */
    public static async For(
        cycleIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<ReadonlyMap<string, RenewalLikelihoodScore>> {
        const seen = new Set<string>();
        const uniqueIDs: string[] = [];
        for (const id of cycleIDs) {
            if (id.length === 0) continue;
            const key = id.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            uniqueIDs.push(id);
        }
        if (uniqueIDs.length === 0) {
            return new Map();
        }

        const models = provider.EntityByName(SONAR_CACHED_ENTITY_NAMES.ScoreModels);
        if (models == null) {
            throw new Error(`Reading renewal scores needs entity ${SONAR_CACHED_ENTITY_NAMES.ScoreModels}, which is not registered.`);
        }
        const modelsView = `[${models.SchemaName}].[${models.BaseView}]`;
        const escapedModelID = EscapeSQLString(RenewalLikelihood.ModelID);
        const queries: RunViewParams[] = [];
        for (let i = 0; i < uniqueIDs.length; i += SCORE_ID_CHUNK_SIZE) {
            const chunkList = uniqueIDs
                .slice(i, i + SCORE_ID_CHUNK_SIZE)
                .map((id) => `'${EscapeSQLString(id)}'`)
                .join(', ');
            queries.push({
                EntityName: SONAR_SCORES_ENTITY,
                ExtraFilter: `ScoreModelID = '${escapedModelID}' AND AnchorRecordID IN (${chunkList})`,
                Fields: ['AnchorRecordID', 'NormalizedScore', 'BandID', 'ComputedAt'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            });
        }
        queries.push({
            EntityName: SONAR_CACHED_ENTITY_NAMES.ScoreBands,
            ExtraFilter: `BandSetID IN (SELECT m.BandSetID FROM ${modelsView} m WHERE m.ID = '${escapedModelID}')`,
            Fields: ['ID', 'Label'],
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        });

        const system = SystemUser.Get('Reading renewal scores for the Pipeline');
        const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(queries, system);
        if (results.length !== queries.length) {
            throw new Error(`Reading renewal scores failed: expected ${queries.length} results, got ${results.length}.`);
        }
        for (const res of results) {
            if (res == null || !res.Success) {
                throw new Error(`Reading renewal scores failed: ${res?.ErrorMessage || 'unknown error'}`);
            }
        }

        const bandLabels = new Map<string, string>();
        for (const band of (results[results.length - 1].Results ?? []) as RawBandLabelRow[]) {
            const label = typeof band.Label === 'string' ? band.Label.trim() : '';
            if (band.ID != null && label.length > 0) {
                bandLabels.set(band.ID.toLowerCase(), label);
            }
        }

        const scores = new Map<string, RenewalLikelihoodScore>();
        for (let i = 0; i < results.length - 1; i += 1) {
            for (const row of (results[i].Results ?? []) as RawScoreLookupRow[]) {
                if (row.AnchorRecordID == null || row.AnchorRecordID.length === 0) {
                    continue;
                }
                if (typeof row.NormalizedScore !== 'number' || !Number.isFinite(row.NormalizedScore)) {
                    continue;
                }
                if (row.BandID == null) {
                    continue;
                }
                const label = bandLabels.get(row.BandID.toLowerCase());
                if (label == null) {
                    continue;
                }
                const scoredAt = IsoStringOrNull(row.ComputedAt);
                if (scoredAt == null) {
                    continue;
                }
                scores.set(row.AnchorRecordID.toLowerCase(), {
                    Score: Math.round(row.NormalizedScore),
                    Label: label,
                    ScoredAt: scoredAt,
                });
            }
        }

        return scores;
    }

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
            const startedAt = new Date();
            const runResult = await orchestrator.recompute(RenewalLikelihood.ModelID, now, system);
            if (runResult.status !== 'Succeeded') {
                throw new Error(
                    `BizApps Sonar recompute run ${runResult.runId} ended with status '${runResult.status}'.`,
                );
            }

            if (runResult.recordsScored > 0) {
                await RenewalLikelihood.verifyAllScoresSaved(runResult.recordsScored, startedAt, system);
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
     * Confirms every renewal the engine scored persisted during this run by counting rows whose
     * `ComputedAt` is at or after `startedAt` (captured from the real clock right before
     * `recompute`, matching `ScorePersister`'s in-process `new Date()` stamp). Rows with a null,
     * unreadable, or earlier `ComputedAt` do not count as saved.
     */
    private static async verifyAllScoresSaved(
        expectedCount: number,
        startedAt: Date,
        system: UserInfo,
    ): Promise<void> {
        const rows = await CredentialingServices.InBackground(async (provider) => {
            const res = await RunView.FromMetadataProvider(provider).RunView<{ ComputedAt: Date | string | null }>(
                {
                    EntityName: SONAR_SCORES_ENTITY,
                    ExtraFilter: `ScoreModelID = '${EscapeSQLString(RenewalLikelihood.ModelID)}'`,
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

        const startedMs = startedAt.getTime();
        let savedCount = 0;
        for (const row of rows) {
            const parsed = ParseDateOrNull(row.ComputedAt);
            if (parsed != null && parsed.getTime() >= startedMs) {
                savedCount += 1;
            }
        }

        if (savedCount < expectedCount) {
            throw new Error(`Scored ${savedCount} of ${expectedCount} renewals. The rest keep their old score.`);
        }
    }
}
