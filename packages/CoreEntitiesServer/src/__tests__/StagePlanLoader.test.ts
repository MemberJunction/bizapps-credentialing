import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserInfo } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { MakeUser } from './support/TestDoubles.js';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';

const VERSION_A = 'A0000000-0000-0000-0000-000000000001';
const VERSION_B = 'A0000000-0000-0000-0000-000000000002';

interface VersionRow {
    ID: string;
    DecisionMode: 'Passive Window' | 'Panel Vote';
    AIPreReviewOnSubmit: boolean | number;
    FollowUpRequiresCommittee?: boolean | number;
}

interface StageRow {
    ProgramVersionID: string;
    StageCode: 'Screening' | 'Site Visit' | 'Team Report' | 'Response to Report' | 'Executive Sign-Off';
    WindowDays: number | null;
}

const db = {
    versions: [] as VersionRow[],
    stages: [] as StageRow[],
    lastContextUsers: [] as UserInfo[],
};

const systemUser = MakeUser('SYS-1', 'system@example.test');
const callerUser = MakeUser('USR-1', 'applicant@example.test');

interface ViewParams {
    EntityName: string;
    ExtraFilter: string;
    Fields?: string[];
}

vi.mock('@memberjunction/global', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@memberjunction/global')>()),
    RegisterClass: () => () => {},
    IsValidUUID: (v: string | null | undefined) =>
        v != null && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
    UUIDsEqual: (a: string | null | undefined, b: string | null | undefined) =>
        a != null && b != null && a.toLowerCase() === b.toLowerCase(),
    EscapeSQLString: (s: string) => s.replace(/'/g, "''"),
}));

vi.mock('@memberjunction/generic-database-provider', () => ({
    UserCache: {
        Instance: {
            GetSystemUser: () => systemUser,
        },
    },
}));

vi.mock('@memberjunction/core', async (importOriginal) => {
    // The real user and provider classes, so the test hands the loader real instances.
    const { UserInfo, UserRoleInfo, EntityInfo, ProviderBase, DatabaseProviderBase } = await importOriginal<typeof import('@memberjunction/core')>();
    class BaseEntity {}
    class BaseRemotableOperation {}
    const runView = {
        async RunViews(params: ViewParams[], user: UserInfo) {
            db.lastContextUsers.push(user);
            return params.map((p) => {
                if (p.EntityName === CredentialingEntity.ProgramVersion) {
                    const matched = db.versions.filter((v) => p.ExtraFilter.toLowerCase().includes(v.ID.toLowerCase()));
                    return { Success: true, Results: matched };
                }
                if (p.EntityName === CredentialingEntity.ProgramVersionStage) {
                    const matched = db.stages.filter((s) =>
                        p.ExtraFilter.toLowerCase().includes(s.ProgramVersionID.toLowerCase()),
                    );
                    return { Success: true, Results: matched };
                }
                return { Success: false, Results: [], ErrorMessage: `unexpected entity ${p.EntityName}` };
            });
        },
    };
    return {
        BaseEntity,
        BaseRemotableOperation,
        ProviderBase,
        DatabaseProviderBase,
        UserInfo,
        UserRoleInfo,
        EntityInfo,
        LogError: vi.fn(),
        RunView: { FromMetadataProvider: () => runView },
    };
});

const { StagePlanLoader } = await import('../stages/StagePlanLoader.js');

describe('StagePlanLoader', () => {
    const provider = new EntitiesOnlyProvider([]);

    beforeEach(() => {
        db.versions = [];
        db.stages = [];
        db.lastContextUsers = [];
    });

    it('loads a version stage plan as SystemUser on the passed provider', async () => {
        db.versions = [{ ID: VERSION_A, DecisionMode: 'Panel Vote', AIPreReviewOnSubmit: 0, FollowUpRequiresCommittee: 1 }];
        db.stages = [
            { ProgramVersionID: VERSION_A, StageCode: 'Site Visit', WindowDays: null },
            { ProgramVersionID: VERSION_A, StageCode: 'Team Report', WindowDays: null },
            { ProgramVersionID: VERSION_A, StageCode: 'Response to Report', WindowDays: 21 },
        ];

        const plan = await StagePlanLoader.ForVersion(VERSION_A, provider, callerUser);

        expect(db.lastContextUsers).toEqual([systemUser]);
        expect(plan.Enabled).toEqual(new Set(['Site Visit', 'Team Report', 'Response to Report']));
        expect(plan.ResponseWindowDays).toBe(21);
        expect(plan.DecisionMode).toBe('Panel Vote');
        expect(plan.AIPreReviewOnSubmit).toBe(false);
        expect(plan.FollowUpRequiresCommittee).toBe(true);
    });

    it('loads an application stage plan via ProgramVersionID', async () => {
        db.versions = [{ ID: VERSION_B, DecisionMode: 'Passive Window', AIPreReviewOnSubmit: 1 }];
        db.stages = [{ ProgramVersionID: VERSION_B, StageCode: 'Screening', WindowDays: null }];

        const plan = await StagePlanLoader.ForApplication({ ProgramVersionID: VERSION_B }, provider, callerUser);

        expect(plan.Enabled).toEqual(new Set(['Screening']));
        expect(plan.ResponseWindowDays).toBeNull();
        expect(plan.DecisionMode).toBe('Passive Window');
        expect(plan.AIPreReviewOnSubmit).toBe(true);
    });

    it('batch-loads plans for multiple versions keyed by lower-case ID', async () => {
        db.versions = [
            { ID: VERSION_A, DecisionMode: 'Passive Window', AIPreReviewOnSubmit: 1 },
            { ID: VERSION_B, DecisionMode: 'Panel Vote', AIPreReviewOnSubmit: 0 },
        ];
        db.stages = [
            { ProgramVersionID: VERSION_A, StageCode: 'Screening', WindowDays: null },
            { ProgramVersionID: VERSION_B, StageCode: 'Executive Sign-Off', WindowDays: null },
        ];

        const plans = await StagePlanLoader.ForVersions([VERSION_A, VERSION_B], provider, callerUser);

        expect(plans.get(VERSION_A.toLowerCase())?.Enabled).toEqual(new Set(['Screening']));
        expect(plans.get(VERSION_B.toLowerCase())?.Enabled).toEqual(new Set(['Executive Sign-Off']));
        expect(plans.get(VERSION_B.toLowerCase())?.DecisionMode).toBe('Panel Vote');
    });

    it('throws when the version ID is invalid or missing', async () => {
        await expect(StagePlanLoader.ForVersion('not-a-uuid', provider, callerUser)).rejects.toThrow();
        await expect(StagePlanLoader.ForVersion(VERSION_A, provider, callerUser)).rejects.toThrow();
    });
});
