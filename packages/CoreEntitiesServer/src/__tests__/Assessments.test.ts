import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CredentialingEntity,
    NOT_FOUND_REASON,
} from '@mj-biz-apps/credentialing-core';
import { Assessments } from '../assessments/Assessments.js';
import { BaseEntity, EntityInfo, UserInfo } from '@memberjunction/core';
import { MJGlobal, UUIDsEqual } from '@memberjunction/global';
import { DatabaseProviderStub } from '@memberjunction/unit-testing';
import { mjBizAppsCredentialingAssessmentResultEntity } from '@mj-biz-apps/credentialing-entities';

const APP_ID = '10000000-0000-0000-0000-000000000001';
const SUBJ_ID = '20000000-0000-0000-0000-000000000001';
const VER_ID = '30000000-0000-0000-0000-000000000001';
const STD_ID = '40000000-0000-0000-0000-000000000001';
const RUBRIC_EVAL_ID = '50000000-0000-0000-0000-000000000001';
const SYSTEM = new UserInfo(null, { ID: '90000000-0000-0000-0000-000000000001', Email: 'system@example.test', UserRoles: [] });
const OTHER_USER = new UserInfo(null, { ID: '90000000-0000-0000-0000-000000000002', Email: 'staff@example.test', UserRoles: [] });

interface FakeResultRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    StandardID: string;
    Source: string;
    ExternalReference: string | null;
    RubricEvaluationID: string | null;
    Score: number | null;
    Passed: boolean;
    RecordedAt: Date;
    RecordedByUserID: string | null;
    HookRunID: string | null;
    IsCurrent: boolean;
    EntityInfo: { Name: string };
    LatestResult: { CompleteMessage: string };
    NewRecord: () => void;
    Save: () => Promise<boolean>;
}

const state = {
    appExists: true,
    appStatus: 'In Review' as string,
    appKind: 'Initial' as string,
    appHistorical: false,
    standardExists: true,
    standardResponseType: 'Assessment' as string,
    scopedStandardIDs: null as Set<string> | null,
    /** Every stored result: the seeded fakes, and the real entities RecordResult saves. */
    results: [] as Array<Pick<FakeResultRow, 'ID' | 'IsCurrent'>>,
    locksTaken: [] as string[],
};

function makeResultEntity(seed?: Partial<FakeResultRow>): FakeResultRow {
    const row: FakeResultRow = {
        ID: seed?.ID ?? `R0000000-0000-0000-0000-00000000000${state.results.length + 1}`,
        ApplicationID: seed?.ApplicationID ?? APP_ID,
        SubjectID: seed?.SubjectID ?? SUBJ_ID,
        StandardID: seed?.StandardID ?? STD_ID,
        Source: seed?.Source ?? 'Caliber',
        ExternalReference: seed?.ExternalReference ?? null,
        RubricEvaluationID: seed?.RubricEvaluationID ?? null,
        Score: seed?.Score ?? null,
        Passed: seed?.Passed ?? false,
        RecordedAt: seed?.RecordedAt ?? new Date('2026-12-08T10:00:00Z'),
        RecordedByUserID: seed?.RecordedByUserID ?? null,
        HookRunID: seed?.HookRunID ?? null,
        IsCurrent: seed?.IsCurrent ?? true,
        EntityInfo: { Name: CredentialingEntity.AssessmentResult },
        LatestResult: { CompleteMessage: '' },
        NewRecord: () => {},
        Save: async () => {
            const idx = state.results.findIndex((r) => UUIDsEqual(r.ID, row.ID));
            if (idx >= 0) {
                state.results[idx] = row;
            } else {
                state.results.push(row);
            }
            return true;
        },
    };
    return row;
}

vi.mock('@memberjunction/global', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/global')>();
    return {
        ...actual,
        RegisterClass: () => () => {},
    };
});

vi.mock('@memberjunction/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/core')>();
    const runView = {
        async RunView(p: { EntityName: string }) {
            if (p.EntityName === CredentialingEntity.Application) {
                return {
                    Success: true,
                    Results: state.appExists
                        ? [{
                              ID: APP_ID,
                              SubjectID: SUBJ_ID,
                              ProgramVersionID: VER_ID,
                              Status: state.appStatus,
                              Kind: state.appKind,
                              IsHistorical: state.appHistorical,
                          }]
                        : [],
                };
            }
            if (p.EntityName === CredentialingEntity.Standard) {
                return {
                    Success: true,
                    Results: state.standardExists
                        ? [{
                              ID: STD_ID,
                              ProgramVersionID: VER_ID,
                              Code: 'A.1',
                              ResponseType: state.standardResponseType,
                          }]
                        : [],
                };
            }
            if (p.EntityName === CredentialingEntity.AssessmentResult) {
                return {
                    Success: true,
                    Results: state.results.filter((r) => r.IsCurrent),
                };
            }
            return { Success: true, Results: [] };
        },
        async RunViews(params: Array<{ EntityName: string }>) {
            return Promise.all(params.map((p) => runView.RunView(p)));
        },
    };
    return {
        ...actual,
        RunInEntityTransaction: async <T>(_provider: object, work: () => Promise<T>): Promise<T> => work(),
        RunView: { FromMetadataProvider: () => runView },
    };
});

vi.mock('../guards/SystemUser.js', () => ({
    SystemUser: { Get: () => SYSTEM },
}));

vi.mock('../guards/AuthoringLock.js', () => ({
    AuthoringLock: {
        ForSubject: async (id: string) => { state.locksTaken.push(`subject:${id}`); },
        ForApplication: async (id: string) => { state.locksTaken.push(`app:${id}`); },
    },
}));

vi.mock('../operations/ApplicationScopeSupport.js', () => ({
    ApplicationScopeSupport: {
        LoadScopedStandardIDs: async () => state.scopedStandardIDs,
    },
}));

/** The Assessment Results columns RecordResult writes, typed as the database declares them. */
const RESULT_FIELDS: Array<{ Name: keyof mjBizAppsCredentialingAssessmentResultEntity & string; Type: string }> = [
    { Name: 'ID', Type: 'uniqueidentifier' },
    { Name: 'ApplicationID', Type: 'uniqueidentifier' },
    { Name: 'SubjectID', Type: 'uniqueidentifier' },
    { Name: 'StandardID', Type: 'uniqueidentifier' },
    { Name: 'Source', Type: 'nvarchar' },
    { Name: 'ExternalReference', Type: 'nvarchar' },
    { Name: 'RubricEvaluationID', Type: 'uniqueidentifier' },
    { Name: 'Score', Type: 'decimal' },
    { Name: 'Passed', Type: 'bit' },
    { Name: 'RecordedAt', Type: 'datetimeoffset' },
    { Name: 'RecordedByUserID', Type: 'uniqueidentifier' },
    { Name: 'HookRunID', Type: 'uniqueidentifier' },
    { Name: 'IsCurrent', Type: 'bit' },
];

/**
 * A real database provider that knows the Assessment Results entity, so RecordResult's GetEntityObject builds the
 * generated entity through MJ's own factory. Saving is answered by the spy in `beforeEach`.
 */
class AssessmentProvider extends DatabaseProviderStub {
    private readonly entityList = [
        new EntityInfo({
            Name: CredentialingEntity.AssessmentResult,
            Fields: RESULT_FIELDS.map((f) => ({ ...f, AllowsNull: true, IsPrimaryKey: f.Name === 'ID' })),
        }),
    ];
    public override get Entities(): EntityInfo[] {
        return this.entityList;
    }
}

function makeProvider(): AssessmentProvider {
    return new AssessmentProvider();
}

MJGlobal.Instance.ClassFactory.Register(BaseEntity, mjBizAppsCredentialingAssessmentResultEntity, CredentialingEntity.AssessmentResult);

describe('Assessments.RecordResult', () => {
    beforeEach(() => {
        state.appExists = true;
        state.appStatus = 'In Review';
        state.appKind = 'Initial';
        state.appHistorical = false;
        state.standardExists = true;
        state.standardResponseType = 'Assessment';
        state.scopedStandardIDs = null;
        state.results = [];
        state.locksTaken = [];
        vi.spyOn(mjBizAppsCredentialingAssessmentResultEntity.prototype, 'Save').mockImplementation(async function (this: mjBizAppsCredentialingAssessmentResultEntity) {
            state.results.push(this);
            return true;
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('refuses a non-system caller with Record not found.', async () => {
        await expect(
            Assessments.RecordResult(
                {
                    ApplicationID: APP_ID,
                    StandardID: STD_ID,
                    Passed: true,
                    Score: 0.9,
                    Source: 'Caliber',
                    ExternalReference: 'EXT-1',
                    RubricEvaluationID: RUBRIC_EVAL_ID,
                },
                OTHER_USER,
                makeProvider(),
            ),
        ).rejects.toThrow(NOT_FOUND_REASON);
    });

    it('refuses historical applications and applications past In Review', async () => {
        state.appHistorical = true;
        await expect(
            Assessments.RecordResult(
                {
                    ApplicationID: APP_ID,
                    StandardID: STD_ID,
                    Passed: true,
                    Score: 0.9,
                    Source: 'Caliber',
                    ExternalReference: null,
                    RubricEvaluationID: null,
                },
                SYSTEM,
                makeProvider(),
            ),
        ).rejects.toThrow('Imported records cannot be changed.');

        state.appHistorical = false;
        for (const status of ['Site Visit', 'Team Report', 'Response to Report', 'Committee', 'Executive Sign-Off', 'Decided', 'Closed', 'Withdrawn']) {
            state.appStatus = status;
            await expect(
                Assessments.RecordResult(
                    {
                        ApplicationID: APP_ID,
                        StandardID: STD_ID,
                        Passed: true,
                        Score: 0.9,
                        Source: 'Caliber',
                        ExternalReference: null,
                        RubricEvaluationID: null,
                    },
                    SYSTEM,
                    makeProvider(),
                ),
            ).rejects.toThrow('Assessment results can only be recorded before an application leaves In Review.');
        }
    });

    it('refuses non-Assessment standards and out-of-range scores', async () => {
        state.standardResponseType = 'Narrative';
        await expect(
            Assessments.RecordResult(
                {
                    ApplicationID: APP_ID,
                    StandardID: STD_ID,
                    Passed: true,
                    Score: 0.8,
                    Source: 'Caliber',
                    ExternalReference: null,
                    RubricEvaluationID: null,
                },
                SYSTEM,
                makeProvider(),
            ),
        ).rejects.toThrow('Only Assessment standards can receive an assessment result.');

        state.standardResponseType = 'Assessment';
        await expect(
            Assessments.RecordResult(
                {
                    ApplicationID: APP_ID,
                    StandardID: STD_ID,
                    Passed: true,
                    Score: 1.5,
                    Source: 'Caliber',
                    ExternalReference: null,
                    RubricEvaluationID: null,
                },
                SYSTEM,
                makeProvider(),
            ),
        ).rejects.toThrow('Score must be between 0 and 1.');
    });

    it('takes locks, marks any prior current result not current, and writes the new current result', async () => {
        const prior = makeResultEntity({ ID: 'R0000000-0000-0000-0000-000000000099', Passed: false, Score: 0.4, IsCurrent: true });
        state.results.push(prior);

        await Assessments.RecordResult(
            {
                ApplicationID: APP_ID,
                StandardID: STD_ID,
                Passed: true,
                Score: 0.88,
                Source: 'Caliber',
                ExternalReference: 'CAL-42',
                RubricEvaluationID: RUBRIC_EVAL_ID,
            },
            SYSTEM,
            makeProvider(),
        );

        expect(state.locksTaken).toEqual([`subject:${SUBJ_ID}`, `app:${APP_ID}`]);
        expect(prior.IsCurrent).toBe(false);
        expect(state.results).toHaveLength(2);
        const created = state.results[1];
        expect(created).toMatchObject({
            ApplicationID: APP_ID,
            SubjectID: SUBJ_ID,
            StandardID: STD_ID,
            Source: 'Caliber',
            ExternalReference: 'CAL-42',
            RubricEvaluationID: RUBRIC_EVAL_ID,
            Score: 0.88,
            Passed: true,
            RecordedByUserID: null,
            HookRunID: null,
            IsCurrent: true,
        });
    });
});
