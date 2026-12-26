import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMetadataProvider, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import {
    buildAggregateExpression,
    compileFilter,
    compileFilterInline,
    NormalizationEngine,
    parseRelationshipPath,
    RecomputeOrchestrator,
    resolveNormalizationSpec,
    resolveRelatedExistsSource,
    ScoringEngine,
    type CompositeFilterDescriptor,
    type FactorResult,
    type NormalizationMethod,
    type RelatedExistsEntity,
    type ScoreBandDef,
    type WeightedFactor,
} from '@mj-biz-apps/sonar-engine';
import {
    mjBizAppsSonarModelFactorEntity,
    mjBizAppsSonarScoreBandEntity,
    mjBizAppsSonarScoreModelEntity,
    SonarEngineBase,
} from '@mj-biz-apps/sonar-entities';
import { MakeEntity, MakeUser } from './support/TestDoubles.js';

const SYSTEM = MakeUser('00000000-0000-4000-8000-000000000001', 'system@example.test');
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

interface MetadataRecord<T> {
    fields: T;
    primaryKey: { ID: string };
}

function readMetadata<T>(relativePath: string): MetadataRecord<T>[] {
    const raw = readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');
    return JSON.parse(raw) as MetadataRecord<T>[];
}

// ─── Fake model, run marker, and score store for Recompute tests ─────────────

interface FakeModelState {
    exists: boolean;
    Status: mjBizAppsSonarScoreModelEntity['Status'];
    CurrentVersionID: string | null;
    BandSetID: string | null;
    saveError: string | null;
    publishCreatesVersion: boolean;
    saveHistory: Array<{ Status: mjBizAppsSonarScoreModelEntity['Status'] }>;
}

const modelState: FakeModelState = {
    exists: true,
    Status: 'Draft',
    CurrentVersionID: null,
    BandSetID: '9AF8D393-7293-4FC0-B408-DF72035929D4',
    saveError: null,
    publishCreatesVersion: true,
    saveHistory: [],
};

let scoreRows: Array<{ ComputedAt: Date | string | null }> = [];
let scoreReadError: string | null = null;
let modelLoadCount = 0;
let scoreReadCount = 0;
let runViewsHandler: ((params: RunViewParams[], user: UserInfo) => Promise<RunViewResult<unknown>[]>) | null = null;
const runViewsCalls: RunViewParams[][] = [];

class FakeScoreModelEntity {
    public ID = '';
    public Status: mjBizAppsSonarScoreModelEntity['Status'] = 'Draft';
    public CurrentVersionID: string | null = null;
    public BandSetID: string | null = null;
    public LatestResult: { CompleteMessage: string } | null = null;

    public async Load(id: string): Promise<boolean> {
        modelLoadCount += 1;
        if (!modelState.exists) {
            return false;
        }
        this.ID = id;
        this.Status = modelState.Status;
        this.CurrentVersionID = modelState.CurrentVersionID;
        this.BandSetID = modelState.BandSetID;
        return true;
    }

    public async Save(): Promise<boolean> {
        const previousStatus = modelState.Status;
        modelState.saveHistory.push({ Status: this.Status });
        if (modelState.saveError != null) {
            this.LatestResult = { CompleteMessage: modelState.saveError };
            return false;
        }
        modelState.Status = this.Status;
        // Mirror ScoreModelEntityServer: creates a version only when transitioning into Active
        if (previousStatus !== 'Active' && this.Status === 'Active' && modelState.publishCreatesVersion) {
            const versionID = `VER-${modelState.saveHistory.length}`;
            this.CurrentVersionID = versionID;
            modelState.CurrentVersionID = versionID;
        }
        return true;
    }
}

const logErrorMock = vi.fn();

vi.mock('@memberjunction/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/core')>();
    return {
        ...actual,
        LogError: (...args: unknown[]) => logErrorMock(...args),
        RunView: {
            FromMetadataProvider: () => ({
                async RunView<T>(params: RunViewParams, _user: UserInfo): Promise<RunViewResult<T>> {
                    if (params.EntityName === 'MJ_BizApps_Sonar: Scores') {
                        scoreReadCount += 1;
                        if (scoreReadError != null) {
                            return {
                                Success: false,
                                Results: [],
                                RowCount: 0,
                                TotalRowCount: 0,
                                ExecutionTime: 0,
                                ErrorMessage: scoreReadError,
                                UserViewRunID: '',
                            };
                        }
                        return {
                            Success: true,
                            Results: scoreRows as unknown as T[],
                            RowCount: scoreRows.length,
                            TotalRowCount: scoreRows.length,
                            ExecutionTime: 0,
                            ErrorMessage: '',
                            UserViewRunID: '',
                        };
                    }
                    return {
                        Success: false,
                        Results: [],
                        RowCount: 0,
                        TotalRowCount: 0,
                        ExecutionTime: 0,
                        ErrorMessage: `Unexpected entity ${params.EntityName}`,
                        UserViewRunID: '',
                    };
                },
                async RunViews(params: RunViewParams[], user: UserInfo): Promise<RunViewResult<unknown>[]> {
                    runViewsCalls.push(params);
                    if (runViewsHandler == null) {
                        throw new Error('Unexpected RunViews call in test.');
                    }
                    return runViewsHandler(params, user);
                },
            }),
        },
    };
});

vi.mock('../guards/SystemUser.js', () => ({
    SystemUser: {
        Get: () => SYSTEM,
    },
}));

const { CredentialingServices } = await import('../services/CredentialingServices.js');
const { SweepClaims } = await import('../renewal/SweepClaim.js');
const { RenewalLikelihood, RENEWAL_SCORES_CLAIM_STEP } = await import('../renewal/RenewalLikelihood.js');

function registerFakeProviders(): void {
    const fakeProvider = {
        async GetEntityObject<T>(_entityName: string, _user: UserInfo): Promise<T> {
            return new FakeScoreModelEntity() as unknown as T;
        },
    } as unknown as IMetadataProvider;

    CredentialingServices.Register({
        Providers: {
            Create: async () => fakeProvider,
            Release: async () => undefined,
        },
    });
}

function makeFakeMarker(stepName: string) {
    return { RowID: 'ROW-1', StepName: stepName, Slot: 'running', ClaimID: 'CLAIM-1' };
}

function setValidSonarCache(): {
    configSpy: ReturnType<typeof vi.spyOn>;
    getModelSpy: ReturnType<typeof vi.spyOn>;
    getFactorsSpy: ReturnType<typeof vi.spyOn>;
    getBandsSpy: ReturnType<typeof vi.spyOn>;
} {
    const configSpy = vi.spyOn(SonarEngineBase.Instance, 'Config').mockResolvedValue(undefined);
    const getModelSpy = vi.spyOn(SonarEngineBase.Instance, 'GetModelById').mockReturnValue(
        MakeEntity(mjBizAppsSonarScoreModelEntity, 'MJ_BizApps_Sonar: Score Models', {
            ID: RenewalLikelihood.ModelID,
            BandSetID: modelState.BandSetID,
            Status: modelState.Status,
            CurrentVersionID: modelState.CurrentVersionID,
        }),
    );
    const getFactorsSpy = vi.spyOn(SonarEngineBase.Instance, 'GetModelFactorsForModel').mockReturnValue([
        MakeEntity(mjBizAppsSonarModelFactorEntity, 'MJ_BizApps_Sonar: Model Factors', {
            ID: 'MF-1',
            ScoreModelID: RenewalLikelihood.ModelID,
            FactorID: 'F-1',
            Weight: 40,
        }),
    ]);
    const getBandsSpy = vi.spyOn(SonarEngineBase.Instance, 'GetBandsForModel').mockReturnValue([
        MakeEntity(mjBizAppsSonarScoreBandEntity, 'MJ_BizApps_Sonar: Score Bands', {
            ID: 'B-1',
            Label: 'Unlikely',
            MinScore: 0,
            MaxScore: 25,
        }),
    ]);
    return { configSpy, getModelSpy, getFactorsSpy, getBandsSpy };
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T05:30:00Z'));
    modelState.exists = true;
    modelState.Status = 'Draft';
    modelState.CurrentVersionID = null;
    modelState.BandSetID = '9AF8D393-7293-4FC0-B408-DF72035929D4';
    modelState.saveError = null;
    modelState.publishCreatesVersion = true;
    modelState.saveHistory = [];
    scoreRows = [];
    scoreReadError = null;
    modelLoadCount = 0;
    scoreReadCount = 0;
    runViewsHandler = null;
    runViewsCalls.length = 0;
    logErrorMock.mockReset();
    RenewalLikelihood.Seams.ClaimStepName = undefined;
    registerFakeProviders();
});

afterEach(() => {
    RenewalLikelihood.Seams.ClaimStepName = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
});

// ─── 1. Shipped metadata validated with Sonar's own parsers & engines ────────

describe('shipped renewal scoring metadata', () => {
    it('matches RenewalLikelihood.ModelID, omits Status, and wires the record process scope', () => {
        const models = readMetadata<Record<string, unknown>>('metadata/score-models/.score-models.json');
        expect(models).toHaveLength(1);
        expect(models[0].primaryKey.ID).toBe(RenewalLikelihood.ModelID);
        expect(models[0].fields).not.toHaveProperty('Status');
        expect(models[0].fields.Slug).toBe('credentialing-renewal-likelihood');
        expect(models[0].fields.CombineStrategy).toBe('WeightedSum');
        expect(models[0].fields.RecomputeMode).toBe('OnDemand');

        const processes = readMetadata<Record<string, unknown>>('metadata/record-processes/.score-renewals.json');
        expect(processes).toHaveLength(1);
        expect(processes[0].fields.Name).toBe('Credentialing: Score Renewals');
        expect(processes[0].fields.ScopeFilter).toBe(`ID = '${RenewalLikelihood.ModelID}'`);
        expect(processes[0].fields.CronExpression).toBe('0 30 5 * * *');
        expect(processes[0].fields.BatchSize).toBe(1);
    });

    it('compiles PopulationFilter through Sonar filter and related-exists resolvers', () => {
        const models = readMetadata<{ PopulationFilter: string }>('metadata/score-models/.score-models.json');
        const parsed = JSON.parse(models[0].fields.PopulationFilter) as CompositeFilterDescriptor;

        const cycleEntity: RelatedExistsEntity = {
            ID: 'CYCLE-ENTITY',
            Name: 'MJ_BizApps_Credentialing: Cycles',
            SchemaName: '__mj_BizAppsCredentialing',
            BaseTable: 'Cycle',
            PrimaryKeys: [{ Name: 'ID' }],
            Fields: [
                { Name: 'ID', RelatedEntityID: null, IsVirtual: false },
                { Name: 'Status', RelatedEntityID: null, IsVirtual: false },
            ],
        };
        const appEntity: RelatedExistsEntity = {
            ID: 'APP-ENTITY',
            Name: 'MJ_BizApps_Credentialing: Applications',
            SchemaName: '__mj_BizAppsCredentialing',
            BaseTable: 'Application',
            PrimaryKeys: [{ Name: 'ID' }],
            Fields: [
                { Name: 'ID', RelatedEntityID: null, IsVirtual: false },
                { Name: 'CycleID', RelatedEntityID: 'CYCLE-ENTITY', IsVirtual: false },
                { Name: 'SubmittedAt', RelatedEntityID: null, IsVirtual: false },
                { Name: 'Status', RelatedEntityID: null, IsVirtual: false },
                { Name: '__mj_CreatedAt', RelatedEntityID: null, IsVirtual: false },
            ],
        };

        const sql = compileFilterInline(parsed, ['ID', 'Status'], {
            relatedResolver: (node) =>
                resolveRelatedExistsSource(
                    cycleEntity,
                    node.relatedEntity === appEntity.Name ? appEntity : undefined,
                    node,
                ),
        });
        expect(sql).toBe(
            "([Status] = 'Open' AND [ID] IN (SELECT sx0.[CycleID] FROM [__mj_BizAppsCredentialing].[Application] sx0 WHERE sx0.[CycleID] IS NOT NULL))",
        );
    });

    it('parses RelationshipPath, FilterExpression, Aggregation, NormalizationParamsJSON, and tiles bands 0-100', () => {
        const related = readMetadata<{ Alias: string; RelationshipPath: string }>(
            'metadata/score-model-related-entities/.score-model-related-entities.json',
        );
        const appRel = related.find((r) => r.fields.Alias === 'Applications');
        const respRel = related.find((r) => r.fields.Alias === 'Standard Responses');
        expect(appRel).toBeDefined();
        expect(respRel).toBeDefined();
        expect(parseRelationshipPath(appRel!.fields.RelationshipPath)).toEqual([]);
        expect(parseRelationshipPath(respRel!.fields.RelationshipPath)).toEqual([{ fks: ['ApplicationID'], entity: undefined }]);

        interface FactorFields {
            Name: string;
            SourceRelatedEntityID: string;
            FilterExpression?: string;
            Aggregation: string;
            AggregateFieldName?: string;
            NormalizationMethod: NormalizationMethod;
            NormalizationParamsJSON?: string;
            OutputMin: number;
            OutputMax: number;
            HigherIsBetter: boolean;
        }
        const factors = readMetadata<FactorFields>('metadata/score-factors/.score-factors.json');
        const modelFactors = readMetadata<{ FactorID: string; Weight: number; MissingDataPolicy: string }>(
            'metadata/score-model-factors/.score-model-factors.json',
        );
        const bands = readMetadata<{ Label: string; MinScore: number; MaxScore: number; Severity: number; ColorHex?: string }>(
            'metadata/score-bands/.score-bands.json',
        );

        // Bands: no ColorHex, Unlikely most severe, half-open 0-100 tiling
        for (const band of bands) {
            expect(band.fields.ColorHex).toBeUndefined();
        }
        const byLabel = new Map(bands.map((b) => [b.fields.Label, b]));
        expect(byLabel.get('Unlikely')!.fields.Severity).toBeGreaterThan(byLabel.get('Uncertain')!.fields.Severity);
        expect(byLabel.get('Uncertain')!.fields.Severity).toBeGreaterThan(byLabel.get('Likely')!.fields.Severity);

        const sortedBands = [...bands].sort((a, b) => a.fields.MinScore - b.fields.MinScore);
        expect(sortedBands[0].fields.MinScore).toBe(0);
        expect(sortedBands[sortedBands.length - 1].fields.MaxScore).toBe(100);
        for (let i = 1; i < sortedBands.length; i++) {
            expect(sortedBands[i].fields.MinScore).toBe(sortedBands[i - 1].fields.MaxScore);
        }

        // Validate each factor's filter, aggregate expression, and normalization spec via Sonar's parsers
        const appCols = ['ID', 'CycleID', 'SubmittedAt', 'Status', '__mj_CreatedAt'];
        const respCols = ['ID', 'ApplicationID', 'Status'];

        for (const f of factors) {
            const cols = f.fields.SourceRelatedEntityID === appRel!.primaryKey.ID ? appCols : respCols;
            if (f.fields.FilterExpression) {
                const compiled = compileFilter(
                    JSON.parse(f.fields.FilterExpression) as CompositeFilterDescriptor,
                    cols,
                    '[leaf]',
                );
                expect(compiled.clause).toBeTruthy();
            }
            const aggSql = buildAggregateExpression(
                f.fields.Aggregation,
                f.fields.AggregateFieldName ?? null,
                cols,
                '[leaf]',
            );
            expect(aggSql).toBeTruthy();

            const spec = resolveNormalizationSpec({
                NormalizationMethod: f.fields.NormalizationMethod,
                OutputMin: f.fields.OutputMin,
                OutputMax: f.fields.OutputMax,
                HigherIsBetter: f.fields.HigherIsBetter,
                NormalizationParamsJSON: f.fields.NormalizationParamsJSON ?? null,
            });
            expect(spec.method).toBe(f.fields.NormalizationMethod);
        }

        // Run Sonar's real NormalizationEngine + ScoringEngine on the shipped rubric for every score scenario
        const normalizer = new NormalizationEngine();
        const scorer = new ScoringEngine();
        const submittedFactor = factors.find((f) => f.fields.Name === 'Submitted')!;
        const startedFactor = factors.find((f) => f.fields.Name === 'Started')!;
        const timeLeftFactor = factors.find((f) => f.fields.Name === 'Time left')!;

        const scenarios: Array<{ id: string; submitted: boolean; started: boolean; days: number; expectedScore: number; expectedBand: string }> = [
            { id: 's-100', submitted: true, started: true, days: 30, expectedScore: 100, expectedBand: 'Likely' },
            { id: 's-70', submitted: true, started: true, days: 150, expectedScore: 70, expectedBand: 'Likely' },
            { id: 's-60', submitted: false, started: true, days: 30, expectedScore: 60, expectedBand: 'Uncertain' },
            { id: 's-30', submitted: false, started: false, days: 60, expectedScore: 30, expectedBand: 'Uncertain' },
            { id: 's-15', submitted: false, started: false, days: 61, expectedScore: 15, expectedBand: 'Unlikely' },
            { id: 's-15b', submitted: false, started: false, days: 120, expectedScore: 15, expectedBand: 'Unlikely' },
            { id: 's-0', submitted: false, started: false, days: 121, expectedScore: 0, expectedBand: 'Unlikely' },
        ];

        const makeResults = (fn: (s: (typeof scenarios)[number]) => number | null): Map<string, FactorResult> => {
            const map = new Map<string, FactorResult>();
            for (const s of scenarios) {
                const raw = fn(s);
                if (raw !== null) {
                    map.set(s.id, { rawValue: raw, normalizedContribution: null, hadData: true, explanation: null });
                }
            }
            return map;
        };

        const weighted: WeightedFactor[] = [
            { factor: submittedFactor, results: makeResults((s) => (s.submitted ? 1 : null)) },
            { factor: startedFactor, results: makeResults((s) => (s.started ? 1 : null)) },
            { factor: timeLeftFactor, results: makeResults((s) => s.days) },
        ].map(({ factor, results }) => {
            normalizer.normalize(
                resolveNormalizationSpec({
                    NormalizationMethod: factor.fields.NormalizationMethod,
                    OutputMin: factor.fields.OutputMin,
                    OutputMax: factor.fields.OutputMax,
                    HigherIsBetter: factor.fields.HigherIsBetter,
                    NormalizationParamsJSON: factor.fields.NormalizationParamsJSON ?? null,
                }),
                results,
            );
            const mf = modelFactors.find((m) => m.fields.FactorID === factor.primaryKey.ID)!;
            return {
                factorId: factor.primaryKey.ID,
                modelFactorId: mf.primaryKey.ID,
                weight: mf.fields.Weight,
                missingDataPolicy: mf.fields.MissingDataPolicy as 'Zero',
                outputMin: factor.fields.OutputMin,
                outputMax: factor.fields.OutputMax,
                results,
            };
        });

        const bandDefs: ScoreBandDef[] = bands.map((b) => ({
            bandId: b.primaryKey.ID,
            label: b.fields.Label,
            minScore: b.fields.MinScore,
            maxScore: b.fields.MaxScore,
        }));

        const scores = scorer.score(
            { scaleMin: 0, scaleMax: 100, bands: bandDefs },
            weighted,
            scenarios.map((s) => s.id),
        );

        for (const s of scenarios) {
            const scored = scores.get(s.id);
            expect(scored?.normalizedScore).toBe(s.expectedScore);
            expect(scored?.bandLabel).toBe(s.expectedBand);
        }
    });
});

// ─── 2. RenewalLikelihood.Recompute behavior ─────────────────────────────────

describe('RenewalLikelihood.Recompute', () => {
    it('throws a clear error when CredentialingServices has no Providers registered', async () => {
        CredentialingServices.Register({ Providers: undefined });
        await expect(RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'))).rejects.toThrow(
            /Providers service is not registered/,
        );
    });

    it('publishes a model that was never published, then scores it, and does not save again on the next call', async () => {
        const now = new Date('2026-12-26T05:30:00Z');
        const computedAt = new Date('2026-12-26T05:30:05Z');
        modelState.Status = 'Draft';
        modelState.CurrentVersionID = null;
        scoreRows = [{ ComputedAt: computedAt }, { ComputedAt: computedAt }];

        const startSpy = vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        const endSpy = vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
        setValidSonarCache();
        const recomputeSpy = vi
            .spyOn(RecomputeOrchestrator.prototype, 'recompute')
            .mockResolvedValue({ runId: 'RUN-1', status: 'Succeeded', recordsScored: 2 });

        const first = await RenewalLikelihood.Recompute(now);
        expect(first).toEqual({ Kind: 'Scored', Count: 2 });
        expect(startSpy).toHaveBeenCalledWith(RENEWAL_SCORES_CLAIM_STEP, now);
        expect(modelState.saveHistory).toEqual([{ Status: 'Active' }]);
        expect(modelState.CurrentVersionID).toBe('VER-1');
        expect(recomputeSpy).toHaveBeenCalledWith(RenewalLikelihood.ModelID, now, SYSTEM);
        expect(endSpy).toHaveBeenCalledTimes(1);

        // Next call: already Active with CurrentVersionID -> no save
        const second = await RenewalLikelihood.Recompute(now);
        expect(second).toEqual({ Kind: 'Scored', Count: 2 });
        expect(modelState.saveHistory).toEqual([{ Status: 'Active' }]);
        expect(recomputeSpy).toHaveBeenCalledTimes(2);
    });

    it('repairs a model that is Active with no version by saving Draft then Active, then scores it', async () => {
        const now = new Date('2026-12-26T05:30:00Z');
        const computedAt = new Date('2026-12-26T05:30:05Z');
        modelState.Status = 'Active';
        modelState.CurrentVersionID = null;
        scoreRows = [{ ComputedAt: computedAt }];

        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
        setValidSonarCache();
        const recomputeSpy = vi
            .spyOn(RecomputeOrchestrator.prototype, 'recompute')
            .mockResolvedValue({ runId: 'RUN-1', status: 'Succeeded', recordsScored: 1 });

        const outcome = await RenewalLikelihood.Recompute(now);
        expect(outcome).toEqual({ Kind: 'Scored', Count: 1 });
        expect(modelState.saveHistory).toEqual([{ Status: 'Draft' }, { Status: 'Active' }]);
        expect(modelState.CurrentVersionID).toBeTruthy();
        expect(recomputeSpy).toHaveBeenCalledTimes(1);
    });

    it.each([
        { Status: 'Draft' as const, CurrentVersionID: 'VER-1' },
        { Status: 'Paused' as const, CurrentVersionID: 'VER-1' },
        { Status: 'Archived' as const, CurrentVersionID: 'VER-1' },
        { Status: 'Paused' as const, CurrentVersionID: null },
        { Status: 'Archived' as const, CurrentVersionID: null },
    ])('leaves an off model alone ($Status, version=$CurrentVersionID)', async ({ Status, CurrentVersionID }) => {
        modelState.Status = Status;
        modelState.CurrentVersionID = CurrentVersionID;

        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        const endSpy = vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
        const { configSpy } = setValidSonarCache();
        const recomputeSpy = vi.spyOn(RecomputeOrchestrator.prototype, 'recompute');

        const outcome = await RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'));
        expect(outcome).toEqual({ Kind: 'Off', Status });
        expect(modelState.saveHistory).toEqual([]);
        expect(configSpy).not.toHaveBeenCalled();
        expect(recomputeSpy).not.toHaveBeenCalled();
        expect(endSpy).toHaveBeenCalledTimes(1);
    });

    it('fails with the save message when publishing save fails and does not call the engine', async () => {
        modelState.Status = 'Draft';
        modelState.CurrentVersionID = null;
        modelState.saveError = 'A model needs at least one factor before it can be published.';

        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        const endSpy = vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
        setValidSonarCache();
        const recomputeSpy = vi.spyOn(RecomputeOrchestrator.prototype, 'recompute');

        await expect(RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'))).rejects.toThrow(
            'A model needs at least one factor before it can be published.',
        );
        expect(recomputeSpy).not.toHaveBeenCalled();
        expect(endSpy).toHaveBeenCalledTimes(1);
    });

    it('fails when publishing leaves CurrentVersionID empty and does not call the engine', async () => {
        modelState.Status = 'Draft';
        modelState.CurrentVersionID = null;
        modelState.publishCreatesVersion = false;

        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        const endSpy = vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
        setValidSonarCache();
        const recomputeSpy = vi.spyOn(RecomputeOrchestrator.prototype, 'recompute');

        await expect(RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'))).rejects.toThrow(
            "The renewal scoring rules could not be published. Check that BizApps Sonar's server package is loaded.",
        );
        expect(recomputeSpy).not.toHaveBeenCalled();
        expect(endSpy).toHaveBeenCalledTimes(1);
    });

    it('fails when the rules are not installed', async () => {
        modelState.exists = false;

        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        const endSpy = vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
        const recomputeSpy = vi.spyOn(RecomputeOrchestrator.prototype, 'recompute');

        await expect(RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'))).rejects.toThrow(
            "The renewal scoring rules are not installed. Push this app's metadata.",
        );
        expect(recomputeSpy).not.toHaveBeenCalled();
        expect(endSpy).toHaveBeenCalledTimes(1);
    });

    it("refreshes the engine's cache on every run", async () => {
        modelState.Status = 'Active';
        modelState.CurrentVersionID = 'VER-1';
        scoreRows = [];

        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
        const { configSpy } = setValidSonarCache();
        const order: string[] = [];
        configSpy.mockImplementation(async () => {
            order.push('config');
        });
        vi.spyOn(RecomputeOrchestrator.prototype, 'recompute').mockImplementation(async () => {
            order.push('recompute');
            return { runId: 'RUN-1', status: 'Succeeded', recordsScored: 0 };
        });

        const outcome = await RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'));
        expect(outcome).toEqual({ Kind: 'Scored', Count: 0 });
        expect(configSpy).toHaveBeenCalledWith(true, SYSTEM);
        expect(order).toEqual(['config', 'recompute']);
        expect(scoreReadCount).toBe(0);
    });

    it.each(['model', 'factors', 'bands'] as const)(
        'never scores with no rules when the refreshed cache is missing %s',
        async (missing) => {
            modelState.Status = 'Active';
            modelState.CurrentVersionID = 'VER-1';

            vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
            vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
            const { getModelSpy, getFactorsSpy, getBandsSpy } = setValidSonarCache();
            if (missing === 'model') getModelSpy.mockReturnValue(undefined);
            if (missing === 'factors') getFactorsSpy.mockReturnValue([]);
            if (missing === 'bands') getBandsSpy.mockReturnValue([]);
            const recomputeSpy = vi.spyOn(RecomputeOrchestrator.prototype, 'recompute');

            await expect(RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'))).rejects.toThrow(/BizApps Sonar/);
            expect(recomputeSpy).not.toHaveBeenCalled();
        },
    );

    it('reports a partial save as a failure', async () => {
        modelState.Status = 'Active';
        modelState.CurrentVersionID = 'VER-1';
        const older = new Date('2026-12-25T05:30:00Z');
        const current = new Date('2026-12-26T05:30:05Z');
        scoreRows = [
            ...Array.from({ length: 10 }, () => ({ ComputedAt: current })),
            { ComputedAt: older },
            { ComputedAt: older },
        ];

        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        const endSpy = vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
        setValidSonarCache();
        vi.spyOn(RecomputeOrchestrator.prototype, 'recompute').mockResolvedValue({
            runId: 'RUN-1',
            status: 'Succeeded',
            recordsScored: 12,
        });

        await expect(RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'))).rejects.toThrow(
            'Scored 10 of 12 renewals. The rest keep their old score.',
        );
        expect(endSpy).toHaveBeenCalledTimes(1);
    });

    it('a run that ends with a Failed status is a failure and still ends the run marker', async () => {
        modelState.Status = 'Active';
        modelState.CurrentVersionID = 'VER-1';
        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        const endSpy = vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
        setValidSonarCache();
        vi.spyOn(RecomputeOrchestrator.prototype, 'recompute').mockResolvedValue({
            runId: 'RUN-1',
            status: 'Failed',
            recordsScored: 0,
        });

        await expect(RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'))).rejects.toThrow(
            "BizApps Sonar recompute run RUN-1 ended with status 'Failed'.",
        );
        expect(endSpy).toHaveBeenCalledTimes(1);
    });

    it('a run in which every save failed is a failure', async () => {
        modelState.Status = 'Active';
        modelState.CurrentVersionID = 'VER-1';
        const yesterday = new Date('2026-12-25T05:30:00Z');
        scoreRows = Array.from({ length: 12 }, () => ({ ComputedAt: yesterday }));

        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        const endSpy = vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
        setValidSonarCache();
        vi.spyOn(RecomputeOrchestrator.prototype, 'recompute').mockResolvedValue({
            runId: 'RUN-1',
            status: 'Succeeded',
            recordsScored: 12,
        });

        await expect(RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'))).rejects.toThrow(
            'Scored 0 of 12 renewals. The rest keep their old score.',
        );
        expect(endSpy).toHaveBeenCalledTimes(1);
    });

    it('ignores null and unreadable ComputedAt values and compares against the real clock rather than as-of', async () => {
        modelState.Status = 'Active';
        modelState.CurrentVersionID = 'VER-1';
        const runTime = new Date('2026-12-26T05:30:00Z');
        scoreRows = [
            { ComputedAt: runTime },
            { ComputedAt: null },
            { ComputedAt: 'not-a-date' },
        ];

        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        vi.spyOn(SweepClaims, 'EndRun').mockResolvedValue(undefined);
        setValidSonarCache();
        vi.spyOn(RecomputeOrchestrator.prototype, 'recompute')
            .mockResolvedValueOnce({ runId: 'RUN-1', status: 'Succeeded', recordsScored: 3 })
            .mockResolvedValueOnce({ runId: 'RUN-2', status: 'Succeeded', recordsScored: 1 });

        // Only the 1 row with a valid ComputedAt >= startedAt counts; null and unreadable do not.
        await expect(RenewalLikelihood.Recompute(new Date('2027-01-25T05:30:00Z'))).rejects.toThrow(
            'Scored 1 of 3 renewals. The rest keep their old score.',
        );

        // With a future as-of date, a row stamped at the real clock (startedAt) still counts as saved.
        scoreRows = [{ ComputedAt: runTime }];
        expect(await RenewalLikelihood.Recompute(new Date('2027-01-25T05:30:00Z'))).toEqual({
            Kind: 'Scored',
            Count: 1,
        });
    });

    it('a second caller does nothing while a run is in progress', async () => {
        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(null);
        const endSpy = vi.spyOn(SweepClaims, 'EndRun');
        const { configSpy } = setValidSonarCache();
        const recomputeSpy = vi.spyOn(RecomputeOrchestrator.prototype, 'recompute');

        const outcome = await RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'));
        expect(outcome).toEqual({ Kind: 'In Progress' });
        expect(modelLoadCount).toBe(0);
        expect(modelState.saveHistory).toEqual([]);
        expect(configSpy).not.toHaveBeenCalled();
        expect(recomputeSpy).not.toHaveBeenCalled();
        expect(endSpy).not.toHaveBeenCalled();
    });

    it('a failed run can be retried at once', async () => {
        modelState.Status = 'Active';
        modelState.CurrentVersionID = 'VER-1';
        const computedAt = new Date('2026-12-26T05:30:05Z');
        scoreRows = [{ ComputedAt: computedAt }];

        let held = false;
        vi.spyOn(SweepClaims, 'StartRun').mockImplementation(async (stepName) => {
            if (held) return null;
            held = true;
            return makeFakeMarker(stepName);
        });
        vi.spyOn(SweepClaims, 'EndRun').mockImplementation(async () => {
            held = false;
        });
        setValidSonarCache();
        vi.spyOn(RecomputeOrchestrator.prototype, 'recompute')
            .mockRejectedValueOnce(new Error('transient timeout'))
            .mockResolvedValueOnce({ runId: 'RUN-2', status: 'Succeeded', recordsScored: 1 });

        const now = new Date('2026-12-26T05:30:00Z');
        await expect(RenewalLikelihood.Recompute(now)).rejects.toThrow('transient timeout');
        expect(held).toBe(false);

        const retry = await RenewalLikelihood.Recompute(now);
        expect(retry).toEqual({ Kind: 'Scored', Count: 1 });
        expect(held).toBe(false);
    });

    it('a model switched back on is scored at once', async () => {
        modelState.Status = 'Paused';
        modelState.CurrentVersionID = 'VER-1';
        const computedAt = new Date('2026-12-26T05:30:05Z');
        scoreRows = [{ ComputedAt: computedAt }];

        let held = false;
        vi.spyOn(SweepClaims, 'StartRun').mockImplementation(async (stepName) => {
            if (held) return null;
            held = true;
            return makeFakeMarker(stepName);
        });
        vi.spyOn(SweepClaims, 'EndRun').mockImplementation(async () => {
            held = false;
        });
        setValidSonarCache();
        vi.spyOn(RecomputeOrchestrator.prototype, 'recompute').mockResolvedValue({
            runId: 'RUN-1',
            status: 'Succeeded',
            recordsScored: 1,
        });

        const now = new Date('2026-12-26T05:30:00Z');
        expect(await RenewalLikelihood.Recompute(now)).toEqual({ Kind: 'Off', Status: 'Paused' });
        expect(held).toBe(false);

        modelState.Status = 'Active';
        expect(await RenewalLikelihood.Recompute(now)).toEqual({ Kind: 'Scored', Count: 1 });
    });

    it('a failure to end the marker does not hide the run result or error, and logs it', async () => {
        modelState.Status = 'Active';
        modelState.CurrentVersionID = 'VER-1';
        const computedAt = new Date('2026-12-26T05:30:05Z');
        scoreRows = [{ ComputedAt: computedAt }];

        vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(makeFakeMarker(RENEWAL_SCORES_CLAIM_STEP));
        vi.spyOn(SweepClaims, 'EndRun').mockRejectedValue(new Error('marker delete failed'));
        setValidSonarCache();
        const recomputeSpy = vi
            .spyOn(RecomputeOrchestrator.prototype, 'recompute')
            .mockResolvedValueOnce({ runId: 'RUN-1', status: 'Succeeded', recordsScored: 1 })
            .mockRejectedValueOnce(new Error('scoring failed'));

        const now = new Date('2026-12-26T05:30:00Z');
        const outcome = await RenewalLikelihood.Recompute(now);
        expect(outcome).toEqual({ Kind: 'Scored', Count: 1 });
        expect(logErrorMock).toHaveBeenCalledWith(expect.stringContaining('marker delete failed'));

        logErrorMock.mockReset();
        await expect(RenewalLikelihood.Recompute(now)).rejects.toThrow('scoring failed');
        expect(logErrorMock).toHaveBeenCalledWith(expect.stringContaining('marker delete failed'));
        expect(recomputeSpy).toHaveBeenCalledTimes(2);
    });

    it('uses RenewalLikelihood.Seams.ClaimStepName when set', async () => {
        RenewalLikelihood.Seams.ClaimStepName = 'test-renewal-scores';
        const startSpy = vi.spyOn(SweepClaims, 'StartRun').mockResolvedValue(null);

        const outcome = await RenewalLikelihood.Recompute(new Date('2026-12-26T05:30:00Z'));
        expect(outcome).toEqual({ Kind: 'In Progress' });
        expect(startSpy).toHaveBeenCalledWith('test-renewal-scores', expect.any(Date));
    });
});

// ─── 3. RenewalLikelihood.For batch read behavior ────────────────────────────

describe('RenewalLikelihood.For', () => {
    const provider = {
        EntityByName: (name: string) =>
            name === 'MJ_BizApps_Sonar: Score Models'
                ? { SchemaName: '__mj_BizAppsSonar', BaseView: 'vwScoreModels' }
                : undefined,
    } as unknown as IMetadataProvider;
    const BAND_LIKELY = '5D2A05CA-BCB9-4B13-88EA-971617A27D76';
    const BAND_UNCERTAIN = '6C2FA743-CCA2-4461-A174-C75D403EA258';

    function okResult<T>(rows: T[]): RunViewResult<T> {
        return {
            Success: true,
            Results: rows,
            RowCount: rows.length,
            TotalRowCount: rows.length,
            ExecutionTime: 0,
            ErrorMessage: '',
            UserViewRunID: '',
        };
    }

    function failResult(message: string): RunViewResult<unknown> {
        return {
            Success: false,
            Results: [],
            RowCount: 0,
            TotalRowCount: 0,
            ExecutionTime: 0,
            ErrorMessage: message,
            UserViewRunID: '',
        };
    }

    it('returns the score, label and ISO time for each cycle keyed by lowercase ID', async () => {
        const cycleA = 'A1111111-1111-1111-1111-111111111111';
        const cycleB = 'b2222222-2222-2222-2222-222222222222';
        const dateA = new Date('2026-12-26T05:30:05.000Z');
        const dateBString = '2026-12-26T06:00:00.000Z';

        runViewsHandler = async (queries, user) => {
            expect(user).toBe(SYSTEM);
            expect(queries).toHaveLength(2);
            expect(queries[0].EntityName).toBe('MJ_BizApps_Sonar: Scores');
            expect(queries[0].IgnoreMaxRows).toBe(true);
            expect(queries[0].ExtraFilter).toContain(`ScoreModelID = '${RenewalLikelihood.ModelID}'`);
            expect(queries[0].ExtraFilter).toContain(`'${cycleA}'`);
            expect(queries[0].ExtraFilter).toContain(`'${cycleB}'`);
            expect(queries[1].EntityName).toBe('MJ_BizApps_Sonar: Score Bands');
            expect(queries[1].Fields).toEqual(['ID', 'Label']);
            expect(queries[1].ExtraFilter).toBe(
                `BandSetID IN (SELECT m.BandSetID FROM [__mj_BizAppsSonar].[vwScoreModels] m WHERE m.ID = '${RenewalLikelihood.ModelID}')`,
            );
            return [
                okResult([
                    { AnchorRecordID: cycleA, NormalizedScore: 70, BandID: BAND_LIKELY.toLowerCase(), ComputedAt: dateA },
                    { AnchorRecordID: cycleB.toUpperCase(), NormalizedScore: 55, BandID: BAND_UNCERTAIN, ComputedAt: dateBString },
                ]),
                okResult([
                    { ID: BAND_LIKELY, Label: 'Likely' },
                    { ID: BAND_UNCERTAIN.toLowerCase(), Label: 'Uncertain' },
                ]),
            ];
        };

        const map = await RenewalLikelihood.For([cycleA, cycleB], provider);
        expect(runViewsCalls).toHaveLength(1);
        expect(map.get(cycleA.toLowerCase())).toEqual({
            Score: 70,
            Label: 'Likely',
            ScoredAt: '2026-12-26T05:30:05.000Z',
        });
        expect(map.get(cycleB.toLowerCase())).toEqual({
            Score: 55,
            Label: 'Uncertain',
            ScoredAt: '2026-12-26T06:00:00.000Z',
        });
    });

    it('rounds the score to a whole number and keeps the stored band label', async () => {
        const cycleA = 'A1111111-1111-1111-1111-111111111111';
        const cycleB = 'B2222222-2222-2222-2222-222222222222';
        runViewsHandler = async () => [
            okResult([
                { AnchorRecordID: cycleA, NormalizedScore: 69.6, BandID: BAND_LIKELY, ComputedAt: '2026-12-26T05:30:00.000Z' },
                { AnchorRecordID: cycleB, NormalizedScore: 64.6, BandID: BAND_UNCERTAIN, ComputedAt: '2026-12-26T05:30:00.000Z' },
            ]),
            okResult([
                { ID: BAND_LIKELY, Label: 'Likely' },
                { ID: BAND_UNCERTAIN, Label: 'Uncertain' },
            ]),
        ];

        const map = await RenewalLikelihood.For([cycleA, cycleB], provider);
        expect(map.get(cycleA.toLowerCase())?.Score).toBe(70);
        expect(map.get(cycleA.toLowerCase())?.Label).toBe('Likely');
        expect(map.get(cycleB.toLowerCase())?.Score).toBe(65);
        expect(map.get(cycleB.toLowerCase())?.Label).toBe('Uncertain');
    });

    it('reads nothing for an empty list', async () => {
        const untouchedProvider = new Proxy({} as IMetadataProvider, {
            get() {
                throw new Error('Provider must not be touched for empty cycle IDs.');
            },
        });
        const map = await RenewalLikelihood.For([], untouchedProvider);
        expect(map.size).toBe(0);
        expect(runViewsCalls).toHaveLength(0);
    });

    it('reads any number of cycles in one RunViews call split into filters of at most 200', async () => {
        const ids = Array.from(
            { length: 450 },
            (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
        );
        runViewsHandler = async (queries) => {
            expect(queries).toHaveLength(4);
            const scoreQueries = queries.slice(0, 3);
            const counts = scoreQueries.map((q) => {
                const filter = typeof q.ExtraFilter === 'string' ? q.ExtraFilter : '';
                return filter.match(/'00000000-/g)?.length ?? 0;
            });
            expect(counts).toEqual([200, 200, 50]);
            for (const q of scoreQueries) {
                expect(q.EntityName).toBe('MJ_BizApps_Sonar: Scores');
                expect(q.IgnoreMaxRows).toBe(true);
            }
            expect(queries[3].EntityName).toBe('MJ_BizApps_Sonar: Score Bands');
            return [okResult([]), okResult([]), okResult([]), okResult([{ ID: BAND_LIKELY, Label: 'Likely' }])];
        };

        const map = await RenewalLikelihood.For(ids, provider);
        expect(runViewsCalls).toHaveLength(1);
        expect(map.size).toBe(0);
    });

    it('throws and reads nothing when the score model entity is not registered', async () => {
        const withoutSonar = { EntityByName: () => undefined } as unknown as IMetadataProvider;
        await expect(
            RenewalLikelihood.For(['11111111-1111-4000-8000-000000000001'], withoutSonar),
        ).rejects.toThrow('MJ_BizApps_Sonar: Score Models, which is not registered');
        expect(runViewsCalls).toHaveLength(0);
    });

    it('deduplicates IDs case-insensitively and preserves original DB casing with SQL escaping', async () => {
        const rawID = "A1111111-1111-1111-1111-1111111111'1";
        runViewsHandler = async (queries) => {
            const filter = typeof queries[0].ExtraFilter === 'string' ? queries[0].ExtraFilter : '';
            expect(filter).toContain("'A1111111-1111-1111-1111-1111111111''1'");
            expect(filter.match(/A1111111/gi)).toHaveLength(1);
            return [okResult([]), okResult([])];
        };

        await RenewalLikelihood.For([rawID, rawID.toLowerCase()], provider);
        expect(runViewsCalls).toHaveLength(1);
    });

    it('omits score rows with no number, missing or blank band, or unreadable date', async () => {
        const ids = [
            '11111111-1111-4000-8000-000000000001',
            '11111111-1111-4000-8000-000000000002',
            '11111111-1111-4000-8000-000000000003',
            '11111111-1111-4000-8000-000000000004',
            '11111111-1111-4000-8000-000000000005',
            '11111111-1111-4000-8000-000000000006',
            '11111111-1111-4000-8000-000000000007',
        ];
        runViewsHandler = async () => [
            okResult([
                { AnchorRecordID: ids[0], NormalizedScore: null, BandID: BAND_LIKELY, ComputedAt: '2026-12-26T05:30:00.000Z' },
                { AnchorRecordID: ids[1], NormalizedScore: Number.NaN, BandID: BAND_LIKELY, ComputedAt: '2026-12-26T05:30:00.000Z' },
                { AnchorRecordID: ids[2], NormalizedScore: 70, BandID: null, ComputedAt: '2026-12-26T05:30:00.000Z' },
                { AnchorRecordID: ids[3], NormalizedScore: 70, BandID: '99999999-9999-4000-8000-000000000099', ComputedAt: '2026-12-26T05:30:00.000Z' },
                { AnchorRecordID: ids[4], NormalizedScore: 70, BandID: BAND_UNCERTAIN, ComputedAt: '2026-12-26T05:30:00.000Z' },
                { AnchorRecordID: ids[5], NormalizedScore: 70, BandID: BAND_LIKELY, ComputedAt: null },
                { AnchorRecordID: ids[6], NormalizedScore: 70, BandID: BAND_LIKELY, ComputedAt: '2026-12-26T05:30:00.000Z' },
            ]),
            okResult([
                { ID: BAND_LIKELY, Label: 'Likely' },
                { ID: BAND_UNCERTAIN, Label: '   ' },
            ]),
        ];

        const map = await RenewalLikelihood.For(ids, provider);
        expect(map.size).toBe(1);
        expect(map.get(ids[6].toLowerCase())).toEqual({
            Score: 70,
            Label: 'Likely',
            ScoredAt: '2026-12-26T05:30:00.000Z',
        });
    });

    it('throws when the scores read fails', async () => {
        runViewsHandler = async () => [
            failResult('scores table unavailable'),
            okResult([{ ID: BAND_LIKELY, Label: 'Likely' }]),
        ];

        await expect(
            RenewalLikelihood.For(['11111111-1111-4000-8000-000000000001'], provider),
        ).rejects.toThrow('scores table unavailable');
    });

    it('throws when the bands read fails', async () => {
        runViewsHandler = async () => [
            okResult([]),
            failResult('bands table unavailable'),
        ];

        await expect(
            RenewalLikelihood.For(['11111111-1111-4000-8000-000000000001'], provider),
        ).rejects.toThrow('bands table unavailable');
    });

    it('throws when RunViews returns fewer results than queries', async () => {
        runViewsHandler = async () => [okResult([])];

        await expect(
            RenewalLikelihood.For(['11111111-1111-4000-8000-000000000001'], provider),
        ).rejects.toThrow(/expected 2 results, got 1/);
    });
});
