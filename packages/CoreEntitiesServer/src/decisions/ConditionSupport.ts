import { RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, UUIDsEqual } from '@memberjunction/global';
import {
    ConditionRules,
    CredentialingEntity,
    type ConditionStatus,
    type DecisionConditionView,
} from '@mj-biz-apps/credentialing-core';
import { IsoStringOrNull } from '../operations/PipelineSupport.js';
import { FormatDateOnlyIso } from './DecisionProjection.js';

export interface RawConditionRow {
    ID: string;
    DecisionID: string;
    SubjectID: string;
    Sequence: number;
    Body: string;
    DueOn: Date | string;
    Status: ConditionStatus;
    MonitoringApplicationID: string | null;
    ResolvedByUserID: string | null;
    ResolvedByUser: string | null;
    ResolvedAt: Date | string | null;
    ResolutionNote: string | null;
}

export interface RawConditionStandardRow {
    ID: string;
    DecisionConditionID: string;
    StandardLineageKey: string;
}

export interface RawConditionDecisionRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    Status: string;
}

export interface RawConditionApplicationRow {
    ID: string;
    ProgramVersionID: string;
    CycleID: string | null;
}

export interface RawConditionSubjectRow {
    ID: string;
    DisplayName: string;
}

export interface RawConditionVersionRow {
    ID: string;
    ProgramID: string;
}

export interface RawConditionProgramRow {
    ID: string;
    Name: string;
}

export interface RawConditionStandardCodeRow {
    ID: string;
    ProgramVersionID: string;
    Code: string;
    LineageKey: string;
}

export interface RawConditionCredentialRow {
    ID: string;
    SubjectID: string;
    ProgramID: string;
    IssuingApplicationID: string | null;
    CredentialNumber: string;
    IssuedOn: Date | string;
}

export interface RawConditionCycleRow {
    ID: string;
    CredentialID: string;
}

export interface ConditionProjectionContext {
    DecisionsByID: ReadonlyMap<string, RawConditionDecisionRow>;
    AppsByID: ReadonlyMap<string, RawConditionApplicationRow>;
    SubjectsByID: ReadonlyMap<string, RawConditionSubjectRow>;
    VersionsByID: ReadonlyMap<string, RawConditionVersionRow>;
    ProgramsByID: ReadonlyMap<string, RawConditionProgramRow>;
    CredentialsByAppID: ReadonlyMap<string, RawConditionCredentialRow>;
    StandardCodeByVersionAndLineage: ReadonlyMap<string, string>;
    TodayIso: string;
}

export function VersionLineageKey(versionID: string, lineageKey: string): string {
    return `${versionID.toLowerCase()}|${lineageKey.toLowerCase()}`;
}

/**
 * Loads `DecisionConditionView[]` for a known list of condition rows, joining decision, application,
 * subject, program, credential, and standard codes in batched `RunViews` queries.
 */
export async function HydrateConditionViews(
    conditions: readonly RawConditionRow[],
    provider: IMetadataProvider,
    user: UserInfo,
    today: Date = new Date(),
): Promise<DecisionConditionView[]> {
    if (conditions.length === 0) {
        return [];
    }
    const rv = RunView.FromMetadataProvider(provider);
    const condIDList = conditions.map((c) => `'${EscapeSQLString(c.ID)}'`).join(', ');
    const decisionIDList = [...new Set(conditions.map((c) => `'${EscapeSQLString(c.DecisionID)}'`).values())].join(', ');
    const subjectIDList = [...new Set(conditions.map((c) => `'${EscapeSQLString(c.SubjectID)}'`).values())].join(', ');

    const firstBatch = await rv.RunViews<unknown>(
        [
            {
                EntityName: CredentialingEntity.DecisionConditionStandard,
                ExtraFilter: `DecisionConditionID IN (${condIDList})`,
                Fields: ['ID', 'DecisionConditionID', 'StandardLineageKey'],
                OrderBy: '__mj_CreatedAt ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Decision,
                ExtraFilter: `ID IN (${decisionIDList})`,
                Fields: ['ID', 'ApplicationID', 'SubjectID', 'Status'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Subject,
                ExtraFilter: `ID IN (${subjectIDList})`,
                Fields: ['ID', 'DisplayName'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Credential,
                ExtraFilter: `SubjectID IN (${subjectIDList})`,
                Fields: ['ID', 'SubjectID', 'ProgramID', 'IssuingApplicationID', 'CredentialNumber', 'IssuedOn'],
                OrderBy: 'IssuedOn DESC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Cycle,
                ExtraFilter: `SubjectID IN (${subjectIDList})`,
                Fields: ['ID', 'CredentialID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ],
        user,
    );
    const failed1 = firstBatch.find((r) => !r.Success);
    if (failed1 != null) {
        throw new Error(`Loading condition details failed: ${failed1.ErrorMessage ?? 'unknown error'}`);
    }

    const condStds = firstBatch[0].Results as RawConditionStandardRow[];
    const decisions = firstBatch[1].Results as RawConditionDecisionRow[];
    const subjects = firstBatch[2].Results as RawConditionSubjectRow[];
    const credentials = firstBatch[3].Results as RawConditionCredentialRow[];
    const cycles = firstBatch[4].Results as RawConditionCycleRow[];

    const appIDList = [...new Set(decisions.map((d) => `'${EscapeSQLString(d.ApplicationID)}'`))].join(', ') || 'NULL';
    const appsRes = await rv.RunView<RawConditionApplicationRow>(
        {
            EntityName: CredentialingEntity.Application,
            ExtraFilter: `ID IN (${appIDList})`,
            Fields: ['ID', 'ProgramVersionID', 'CycleID'],
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        },
        user,
    );
    if (!appsRes.Success) {
        throw new Error(`Loading condition applications failed: ${appsRes.ErrorMessage ?? 'unknown error'}`);
    }
    const apps = appsRes.Results ?? [];
    const versionIDList = [...new Set(apps.map((a) => `'${EscapeSQLString(a.ProgramVersionID)}'`))].join(', ') || 'NULL';

    const secondBatch = await rv.RunViews<unknown>(
        [
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ID IN (${versionIDList})`,
                Fields: ['ID', 'ProgramID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: `ProgramVersionID IN (${versionIDList})`,
                Fields: ['ID', 'ProgramVersionID', 'Code', 'LineageKey'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ],
        user,
    );
    const failed2 = secondBatch.find((r) => !r.Success);
    if (failed2 != null) {
        throw new Error(`Loading condition versions failed: ${failed2.ErrorMessage ?? 'unknown error'}`);
    }
    const versions = secondBatch[0].Results as RawConditionVersionRow[];
    const standards = secondBatch[1].Results as RawConditionStandardCodeRow[];
    const programIDList = [...new Set(versions.map((v) => `'${EscapeSQLString(v.ProgramID)}'`))].join(', ') || 'NULL';

    const progRes = await rv.RunView<RawConditionProgramRow>(
        {
            EntityName: CredentialingEntity.Program,
            ExtraFilter: `ID IN (${programIDList})`,
            Fields: ['ID', 'Name'],
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple',
        },
        user,
    );
    if (!progRes.Success) {
        throw new Error(`Loading condition programs failed: ${progRes.ErrorMessage ?? 'unknown error'}`);
    }
    const programs = progRes.Results ?? [];

    const credentialsByID = new Map(credentials.map((c) => [c.ID.toLowerCase(), c]));
    const cyclesByID = new Map(cycles.map((c) => [c.ID.toLowerCase(), c]));
    const credentialsByAppID = new Map<string, RawConditionCredentialRow>();
    for (const app of apps) {
        const direct = credentials.find(
            (c) => c.IssuingApplicationID != null && UUIDsEqual(c.IssuingApplicationID, app.ID),
        );
        if (direct != null) {
            credentialsByAppID.set(app.ID.toLowerCase(), direct);
            continue;
        }
        if (app.CycleID != null) {
            const cycle = cyclesByID.get(app.CycleID.toLowerCase());
            const cred = cycle != null ? credentialsByID.get(cycle.CredentialID.toLowerCase()) : undefined;
            if (cred != null) {
                credentialsByAppID.set(app.ID.toLowerCase(), cred);
            }
        }
    }

    const stdsByCondID = new Map<string, string[]>();
    for (const row of condStds) {
        const key = row.DecisionConditionID.toLowerCase();
        const list = stdsByCondID.get(key) ?? [];
        list.push(row.StandardLineageKey);
        stdsByCondID.set(key, list);
    }

    const stdCodeMap = new Map<string, string>();
    for (const s of standards) {
        stdCodeMap.set(VersionLineageKey(s.ProgramVersionID, s.LineageKey), s.Code);
    }

    const ctx: ConditionProjectionContext = {
        DecisionsByID: new Map(decisions.map((d) => [d.ID.toLowerCase(), d])),
        AppsByID: new Map(apps.map((a) => [a.ID.toLowerCase(), a])),
        SubjectsByID: new Map(subjects.map((s) => [s.ID.toLowerCase(), s])),
        VersionsByID: new Map(versions.map((v) => [v.ID.toLowerCase(), v])),
        ProgramsByID: new Map(programs.map((p) => [p.ID.toLowerCase(), p])),
        CredentialsByAppID: credentialsByAppID,
        StandardCodeByVersionAndLineage: stdCodeMap,
        TodayIso: FormatDateOnlyIso(today) ?? today.toISOString().slice(0, 10),
    };

    return conditions.map((c) => ProjectDecisionConditionView(c, stdsByCondID.get(c.ID.toLowerCase()) ?? [], ctx));
}

export function ProjectDecisionConditionView(
    cond: RawConditionRow,
    lineageKeys: readonly string[],
    ctx: ConditionProjectionContext,
): DecisionConditionView {
    const decision = ctx.DecisionsByID.get(cond.DecisionID.toLowerCase());
    const app = decision != null ? ctx.AppsByID.get(decision.ApplicationID.toLowerCase()) : undefined;
    const subject = ctx.SubjectsByID.get(cond.SubjectID.toLowerCase());
    const version = app != null ? ctx.VersionsByID.get(app.ProgramVersionID.toLowerCase()) : undefined;
    const program = version != null ? ctx.ProgramsByID.get(version.ProgramID.toLowerCase()) : undefined;
    const credential = app != null ? ctx.CredentialsByAppID.get(app.ID.toLowerCase()) : undefined;
    const dueOn = FormatDateOnlyIso(cond.DueOn) ?? '';
    const codes: string[] = [];
    if (app != null) {
        for (const lk of lineageKeys) {
            const code = ctx.StandardCodeByVersionAndLineage.get(VersionLineageKey(app.ProgramVersionID, lk));
            if (code != null && !codes.includes(code)) {
                codes.push(code);
            }
        }
    }
    return {
        ConditionID: cond.ID,
        DecisionID: cond.DecisionID,
        ApplicationID: decision?.ApplicationID ?? '',
        SubjectID: cond.SubjectID,
        SubjectName: subject?.DisplayName ?? '',
        ProgramName: program?.Name ?? '',
        CredentialID: credential?.ID ?? null,
        CredentialNumber: credential?.CredentialNumber ?? null,
        Sequence: cond.Sequence,
        Body: cond.Body,
        DueOn: dueOn,
        Status: cond.Status,
        IsOverdue: ConditionRules.IsOverdue({ Status: cond.Status, DueOn: dueOn }, ctx.TodayIso),
        MonitoringApplicationID: cond.MonitoringApplicationID ?? null,
        ResolvedByName: cond.ResolvedByUser?.trim() || null,
        ResolvedAt: IsoStringOrNull(cond.ResolvedAt),
        ResolutionNote: cond.ResolutionNote ?? null,
        StandardLineageKeys: [...lineageKeys],
        StandardCodes: codes,
    };
}

/** Shared `DecisionCondition` select fields. */
export const DECISION_CONDITION_VIEW_FIELDS: string[] = [
    'ID',
    'DecisionID',
    'SubjectID',
    'Sequence',
    'Body',
    'DueOn',
    'Status',
    'MonitoringApplicationID',
    'ResolvedByUserID',
    'ResolvedByUser',
    'ResolvedAt',
    'ResolutionNote',
];

export function ConditionRunViewParams(extraFilter: string, orderBy = 'DueOn ASC, Sequence ASC'): RunViewParams {
    return {
        EntityName: CredentialingEntity.DecisionCondition,
        ExtraFilter: extraFilter,
        Fields: DECISION_CONDITION_VIEW_FIELDS,
        OrderBy: orderBy,
        IgnoreMaxRows: true,
        SkipTotalRowCount: true,
        ResultType: 'simple',
    };
}
