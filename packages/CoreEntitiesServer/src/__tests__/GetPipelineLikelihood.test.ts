import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMetadataProvider, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    type GetPipelineOutput,
} from '@mj-biz-apps/credentialing-core';
import { MakeEntityInfo, MakeUser, ViewRows } from './support/TestDoubles.js';

const STAFF = MakeUser('11111111-1111-4000-8000-000000000001', 'staff@example.test', [CREDENTIALING_STAFF_ROLE]);
const SYSTEM = MakeUser('00000000-0000-4000-8000-000000000001', 'system@example.test');

const ORG_A = 'A1111111-1111-4000-8000-000000000001';
const PROGRAM_A = 'B1111111-1111-4000-8000-000000000001';
const PROGRAM_B = 'B2222222-2222-4000-8000-000000000002';
const VERSION_A = 'C1111111-1111-4000-8000-000000000001';
const VERSION_B = 'C2222222-2222-4000-8000-000000000002';
const SUBJECT_A = 'D1111111-1111-4000-8000-000000000001';
const SUBJECT_B = 'D2222222-2222-4000-8000-000000000002';
const SUBJECT_C = 'D3333333-3333-4000-8000-000000000003';
const CRED_A = 'E1111111-1111-4000-8000-000000000001';
const CRED_B = 'E2222222-2222-4000-8000-000000000002';
const CRED_C = 'E3333333-3333-4000-8000-000000000003';
const CYCLE_OPEN_SCORED = 'F1111111-1111-4000-8000-000000000001';
const CYCLE_OPEN_UNSCORED = 'F2222222-2222-4000-8000-000000000002';
const CYCLE_PENDING = 'F3333333-3333-4000-8000-000000000003';
const APP_RENEWAL_A = '10000000-0000-4000-8000-000000000001';
const BAND_LIKELY = '5D2A05CA-BCB9-4B13-88EA-971617A27D76';

const logErrorMock = vi.fn();
let fixtureCycles: Array<{
    ID: string;
    CredentialID: string;
    Status: string;
    WindowOpensOn: string;
    WindowClosesOn: string;
}> = [];
let fixtureCredentials: Array<{
    ID: string;
    SubjectID: string;
    ProgramID: string;
    CredentialNumber: string;
    Status: string;
    ExpiresOn: string;
}> = [];
let fixtureApps: Array<{
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: string;
    Kind: string;
    IsRenewal: boolean;
    CycleID: string | null;
    SubmittedAt: string | null;
    StageEnteredAt: string | null;
    CommitteeWindowClosesAt: string | null;
    DecidedAt: string | null;
    ClosedAt: string | null;
    WithdrawnAt: string | null;
}> = [];
let scoreQueryOverride: ((params: RunViewParams[]) => RunViewResult<unknown>[]) | null = null;
const sonarRunViewsCalls: RunViewParams[][] = [];

const ENTITY_VIEWS = new Map<string, ReturnType<typeof MakeEntityInfo>>([
    [CredentialingEntity.Subject, MakeEntityInfo(CredentialingEntity.Subject, { SchemaName: '__mj_BizAppsCredentialing', BaseView: 'vwSubjects' })],
    [CredentialingEntity.Program, MakeEntityInfo(CredentialingEntity.Program, { SchemaName: '__mj_BizAppsCredentialing', BaseView: 'vwPrograms' })],
    [CredentialingEntity.ProgramVersion, MakeEntityInfo(CredentialingEntity.ProgramVersion, { SchemaName: '__mj_BizAppsCredentialing', BaseView: 'vwProgramVersions' })],
    [CredentialingEntity.Application, MakeEntityInfo(CredentialingEntity.Application, { SchemaName: '__mj_BizAppsCredentialing', BaseView: 'vwApplications' })],
    [CredentialingEntity.Decision, MakeEntityInfo(CredentialingEntity.Decision, { SchemaName: '__mj_BizAppsCredentialing', BaseView: 'vwDecisions' })],
    ['MJ_BizApps_Sonar: Score Models', MakeEntityInfo('MJ_BizApps_Sonar: Score Models', { SchemaName: '__mj_BizAppsSonar', BaseView: 'vwScoreModels' })],
]);

const PROVIDER = {
    EntityByName: (name: string) => ENTITY_VIEWS.get(name),
} as unknown as IMetadataProvider;

function queryEntity(params: RunViewParams): RunViewResult<unknown> {
    switch (params.EntityName) {
        case CredentialingEntity.AccreditingOrganization:
            return ViewRows([{ ID: ORG_A }]);
        case CredentialingEntity.Program:
            return ViewRows([
                { ID: PROGRAM_A, Name: 'Program Alpha' },
                { ID: PROGRAM_B, Name: 'Program Beta' },
            ]);
        case CredentialingEntity.ProgramVersion:
            return ViewRows([
                { ID: VERSION_A, ProgramID: PROGRAM_A, Label: '2026', Status: 'Active', PeerReviewerCount: 2 },
                { ID: VERSION_B, ProgramID: PROGRAM_B, Label: '2026', Status: 'Active', PeerReviewerCount: 2 },
            ]);
        case CredentialingEntity.Subject:
            return ViewRows([
                { ID: SUBJECT_A, DisplayName: 'Harbor Clinic' },
                { ID: SUBJECT_B, DisplayName: 'Summit Clinic' },
                { ID: SUBJECT_C, DisplayName: 'Valley Clinic' },
            ]);
        case CredentialingEntity.Application:
            return ViewRows(fixtureApps);
        case CredentialingEntity.ApplicationClockPause:
            return ViewRows([]);
        case CredentialingEntity.Credential:
            return ViewRows(fixtureCredentials);
        case CredentialingEntity.Cycle:
            return ViewRows(fixtureCycles);
        case CredentialingEntity.NotificationLog:
            return ViewRows([]);
        default:
            return ViewRows([]);
    }
}

vi.mock('@memberjunction/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/core')>();
    return {
        ...actual,
        LogError: (...args: unknown[]) => logErrorMock(...args),
        RunView: {
            FromMetadataProvider: () => ({
                async RunView<T>(params: RunViewParams, _user: UserInfo): Promise<RunViewResult<T>> {
                    return queryEntity(params) as RunViewResult<T>;
                },
                async RunViews(params: RunViewParams[], _user: UserInfo): Promise<RunViewResult<unknown>[]> {
                    const touchesSonar = params.some(
                        (p) => p.EntityName === 'MJ_BizApps_Sonar: Scores' || p.EntityName === 'MJ_BizApps_Sonar: Score Bands',
                    );
                    if (touchesSonar) {
                        sonarRunViewsCalls.push(params);
                        if (scoreQueryOverride != null) {
                            return scoreQueryOverride(params);
                        }
                        return [
                            ViewRows([
                                {
                                    AnchorRecordID: CYCLE_OPEN_SCORED,
                                    NormalizedScore: 100,
                                    BandID: BAND_LIKELY,
                                    ComputedAt: new Date('2026-12-26T05:30:00.000Z'),
                                },
                            ]),
                            ViewRows([{ ID: BAND_LIKELY, Label: 'Likely' }]),
                        ];
                    }
                    return params.map((p) => queryEntity(p));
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

const { GetPipelineServerOperation } = await import('../operations/GetPipelineServerOperation.js');
const { PipelineSeams } = await import('../operations/PipelineSupport.js');
const { RenewalLikelihood } = await import('../renewal/RenewalLikelihood.js');

async function runPipeline(programID: string | null = null): Promise<GetPipelineOutput> {
    const op = new GetPipelineServerOperation();
    const res = await op.ExecuteServer(
        { AccreditingOrganizationID: ORG_A, ProgramID: programID, Page: 1 },
        { provider: PROVIDER, user: STAFF, emitProgress: (): void => undefined },
    );
    expect(res.Success, res.ErrorMessage).toBe(true);
    return res.Output!;
}

beforeEach(() => {
    PipelineSeams.Seams.Now = () => new Date('2026-12-26T12:00:00.000Z');
    logErrorMock.mockReset();
    scoreQueryOverride = null;
    sonarRunViewsCalls.length = 0;

    fixtureCredentials = [
        { ID: CRED_A, SubjectID: SUBJECT_A, ProgramID: PROGRAM_A, CredentialNumber: 'CR-1', Status: 'Active', ExpiresOn: '2027-02-01' },
        { ID: CRED_B, SubjectID: SUBJECT_B, ProgramID: PROGRAM_B, CredentialNumber: 'CR-2', Status: 'Active', ExpiresOn: '2027-02-15' },
        { ID: CRED_C, SubjectID: SUBJECT_C, ProgramID: PROGRAM_A, CredentialNumber: 'CR-3', Status: 'Active', ExpiresOn: '2027-03-01' },
    ];
    fixtureCycles = [
        { ID: CYCLE_OPEN_SCORED, CredentialID: CRED_A, Status: 'Open', WindowOpensOn: '2026-11-01', WindowClosesOn: '2027-02-01' },
        { ID: CYCLE_OPEN_UNSCORED, CredentialID: CRED_B, Status: 'Open', WindowOpensOn: '2026-11-15', WindowClosesOn: '2027-02-15' },
        { ID: CYCLE_PENDING, CredentialID: CRED_C, Status: 'Pending', WindowOpensOn: '2027-01-15', WindowClosesOn: '2027-03-01' },
    ];
    fixtureApps = [
        {
            ID: APP_RENEWAL_A,
            SubjectID: SUBJECT_A,
            ProgramVersionID: VERSION_A,
            Status: 'Submitted',
            Kind: 'Renewal',
            IsRenewal: true,
            CycleID: CYCLE_OPEN_SCORED,
            SubmittedAt: '2026-12-01T00:00:00.000Z',
            StageEnteredAt: '2026-12-01T00:00:00.000Z',
            CommitteeWindowClosesAt: null,
            DecidedAt: null,
            ClosedAt: null,
            WithdrawnAt: null,
        },
    ];
});

afterEach(() => {
    PipelineSeams.Seams.Now = undefined;
    vi.restoreAllMocks();
});

describe('GetPipeline renewal likelihood', () => {
    it('attaches Likelihood only to open renewal rows, leaves unscored null, and never leaks CycleID', async () => {
        const forSpy = vi.spyOn(RenewalLikelihood, 'For');
        const out = await runPipeline();

        expect(out.LikelihoodUnavailable).toBe(false);
        expect(forSpy).toHaveBeenCalledTimes(1);
        expect(forSpy).toHaveBeenCalledWith([CYCLE_OPEN_SCORED, CYCLE_OPEN_UNSCORED], PROVIDER);

        const rowA = out.Renewals.find((r) => r.CredentialID === CRED_A)!;
        const rowB = out.Renewals.find((r) => r.CredentialID === CRED_B)!;
        const rowC = out.Renewals.find((r) => r.CredentialID === CRED_C)!;
        expect(rowA.Likelihood).toEqual({
            Score: 100,
            Label: 'Likely',
            ScoredAt: '2026-12-26T05:30:00.000Z',
        });
        expect(rowB.Likelihood).toBeNull();
        expect(rowC.Likelihood).toBeNull();
        for (const row of out.Renewals) {
            expect('CycleID' in row).toBe(false);
        }
    });

    it('only looks up open renewal cycles of the requested ProgramID', async () => {
        const forSpy = vi.spyOn(RenewalLikelihood, 'For');
        const out = await runPipeline(PROGRAM_A);

        expect(out.LikelihoodUnavailable).toBe(false);
        expect(forSpy).toHaveBeenCalledTimes(1);
        expect(forSpy).toHaveBeenCalledWith([CYCLE_OPEN_SCORED], PROVIDER);
        expect(out.Renewals.map((r) => r.CredentialID)).toEqual([CRED_A, CRED_C]);
    });

    it('makes no score read when there are no open renewal cycles', async () => {
        fixtureCycles = [
            { ID: CYCLE_PENDING, CredentialID: CRED_C, Status: 'Pending', WindowOpensOn: '2027-01-15', WindowClosesOn: '2027-03-01' },
        ];
        fixtureApps = [];

        const forSpy = vi.spyOn(RenewalLikelihood, 'For');
        const out = await runPipeline();

        expect(out.LikelihoodUnavailable).toBe(false);
        expect(forSpy).not.toHaveBeenCalled();
        expect(sonarRunViewsCalls).toHaveLength(0);
    });

    it('keeps the pipeline, nulls every Likelihood, sets LikelihoodUnavailable, and logs when reading scores fails', async () => {
        scoreQueryOverride = () => [
            {
                Success: false,
                Results: [],
                RowCount: 0,
                TotalRowCount: 0,
                ExecutionTime: 0,
                ErrorMessage: 'sonar read failed',
                UserViewRunID: '',
            },
            ViewRows([]),
        ];

        const out = await runPipeline();

        expect(out.Renewals).toHaveLength(3);
        expect(out.LikelihoodUnavailable).toBe(true);
        for (const row of out.Renewals) {
            expect(row.Likelihood).toBeNull();
        }
        expect(logErrorMock).toHaveBeenCalledWith(expect.stringContaining('sonar read failed'));
    });

    it('returns null Likelihood and LikelihoodUnavailable false when cycles are unscored', async () => {
        scoreQueryOverride = () => [ViewRows([]), ViewRows([{ ID: BAND_LIKELY, Label: 'Likely' }])];

        const out = await runPipeline();

        expect(out.Renewals).toHaveLength(3);
        expect(out.LikelihoodUnavailable).toBe(false);
        for (const row of out.Renewals) {
            expect(row.Likelihood).toBeNull();
        }
        expect(logErrorMock).not.toHaveBeenCalled();
    });
});
