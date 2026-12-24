import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
    CompositeKey,
    EntitySaveOptions,
    IMetadataProvider,
    RunViewParams,
    RunViewResult,
    UserInfo,
} from '@memberjunction/core';
import {
    CredentialingEntity,
    NOT_FOUND_REASON,
    type ApplicationStatus,
    type RequestVisitInterviewsInput,
    type ResendVisitInterviewInput,
    type CancelVisitInterviewInput,
    type VisitInterviewStatus,
    type VisitInterviewSendOutcome,
} from '@mj-biz-apps/credentialing-core';
import { MakeUser } from './support/TestDoubles.js';

const APP_ID = 'A1000000-0000-4000-8000-000000000001';
const SUBJECT_ID = 'A2000000-0000-4000-8000-000000000001';
const VERSION_ID = 'A3000000-0000-4000-8000-000000000001';
const OTHER_VERSION_ID = 'A3000000-0000-4000-8000-000000000002';
const PROGRAM_ID = 'A4000000-0000-4000-8000-000000000001';
const TEAM_ID = 'A5000000-0000-4000-8000-000000000001';
const TEAM_B_ID = 'A5000000-0000-4000-8000-000000000002';
const STD_A_ID = 'A6000000-0000-4000-8000-000000000001';
const STD_B_ID = 'A6000000-0000-4000-8000-000000000002';
const STD_ASSESSMENT_ID = 'A6000000-0000-4000-8000-000000000003';
const STD_OTHER_VER_ID = 'A6000000-0000-4000-8000-000000000004';
const STD_UNCONFIGURED_ID = 'A6000000-0000-4000-8000-000000000005';
const RANDOM_ID = 'A9000000-0000-4000-8000-000000000099';

const NOW_ISO = '2027-03-01T12:00:00.000Z';
const FUTURE_DUE_ISO = '2027-03-10T17:00:00.000Z';
const LATER_DUE_ISO = '2027-03-15T17:00:00.000Z';
const PAST_DUE_ISO = '2027-02-20T17:00:00.000Z';

const STAFF = MakeUser('10000000-0000-4000-8000-000000000001', 'staff@accreditor.example', ['Credentialing Staff']);
const OTHER_ORG_STAFF = MakeUser('10000000-0000-4000-8000-000000000002', 'other@rival.example', ['Credentialing Staff']);
const REVIEWER = MakeUser('10000000-0000-4000-8000-000000000003', 'reviewer@peer.example', ['Credentialing Reviewer']);
const APPLICANT = MakeUser('10000000-0000-4000-8000-000000000004', 'applicant@cedargrove.example', ['Credentialing Applicant']);
const SYSTEM = MakeUser('10000000-0000-4000-8000-000000000099', 'system@internal.example');

interface ApplicationRow {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: ApplicationStatus;
    IsHistorical: boolean;
    Kind: 'Initial' | 'Renewal' | 'Monitoring Report' | 'Interim Report' | 'Substantive Change';
    CycleID: string | null;
    StageEnteredAt: Date | null;
    WithdrawnAt: Date | null;
    WithdrawnByUserID: string | null;
    WithdrawalReason: string | null;
    ClosedAt: Date | null;
    ClosedByUserID: string | null;
    CommitteeWindowClosesAt: Date | null;
}

interface ReviewTeamRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    Kind: 'Desk Review' | 'Site Visit' | 'Oral Board';
    Status: 'Active' | 'Complete' | 'Dissolved';
    Name: string;
}

interface StandardRow {
    ID: string;
    ProgramVersionID: string;
    Code: string;
    ResponseType: 'Narrative' | 'Document' | 'Assessment';
}

interface SiteVisitRow {
    ID: string;
    ApplicationID: string;
    ReviewTeamID: string;
    StartsAt: Date;
    EndsAt: Date;
    Format: 'On Site' | 'Virtual' | 'Hybrid';
    Status: 'Planned' | 'Confirmed' | 'Completed' | 'Cancelled';
}

interface InterviewRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    ReviewTeamID: string;
    StandardID: string;
    PersonName: string;
    PersonTitle: string | null;
    PersonEmail: string;
    DueAt: Date;
    Status: VisitInterviewStatus;
    ReadByUserID: string | null;
    ReadAt: Date | null;
    __mj_UpdatedAt: Date;
}

interface StageChangeRow {
    ID: string;
    ApplicationID: string;
    FromStatus: string;
    ToStatus: string;
}

interface UndoEntry {
    Undo: () => void;
}

/** Shared lock table implementing transaction-owned exclusive locks across provider instances. */
class LockManager {
    private readonly held = new Map<string, { owner: object; queue: Array<() => void> }>();

    public async Acquire(resource: string, owner: object): Promise<void> {
        const entry = this.held.get(resource);
        if (entry == null) {
            this.held.set(resource, { owner, queue: [] });
            return;
        }
        if (entry.owner === owner) {
            return;
        }
        await new Promise<void>((resolve) => {
            entry.queue.push(resolve);
        });
        await this.Acquire(resource, owner);
    }

    public ReleaseAll(owner: object): void {
        for (const [resource, entry] of [...this.held.entries()]) {
            if (entry.owner !== owner) {
                continue;
            }
            const next = entry.queue.shift();
            this.held.delete(resource);
            if (next != null) {
                next();
            }
        }
    }

    public ActiveCount(): number {
        return this.held.size;
    }

    public Reset(): void {
        this.held.clear();
    }
}

const locks = new LockManager();

const db = {
    applications: [] as ApplicationRow[],
    reviewTeams: [] as ReviewTeamRow[],
    standards: [] as StandardRow[],
    siteVisits: [] as SiteVisitRow[],
    interviews: [] as InterviewRow[],
    stageChanges: [] as StageChangeRow[],
    siteVisitEnabled: true,
    clockTick: 1,
    idSeq: 1,
    failSaveOnInterviewCount: null as number | null,
    saveCallCount: 0,
    failReadEntities: new Set<string>(),
    failCancelledRead: false,
    logged: [] as string[],
};

function nextUpdatedAt(): Date {
    const base = Date.parse('2027-03-01T10:00:00.000Z');
    const dt = new Date(base + db.clockTick * 1000);
    db.clockTick += 1;
    return dt;
}

function nextUUID(): string {
    const hex = db.idSeq.toString(16).padStart(12, '0');
    db.idSeq += 1;
    return `B0000000-0000-4000-8000-${hex}`.toUpperCase();
}

function recordUndo(provider: FakeSqlProvider, undo: () => void): void {
    provider.ActiveUndoLog?.push({ Undo: undo });
}

function extractEq(filter: string, field: string): string | null {
    const m = new RegExp(`\\b${field}\\s*=\\s*'([^']*)'`, 'i').exec(filter);
    return m ? m[1] : null;
}

function eqId(a: string | null | undefined, b: string | null | undefined): boolean {
    return a != null && b != null && a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Realistic fake entity object that tracks dirtiness, bumps `__mj_UpdatedAt`, and respects `IgnoreDirtyState`. */
class FakeEntityRecord {
    public ID = '';
    public IsSaved = false;
    public EntityInfo = { Name: '' };
    public LatestResult: { CompleteMessage: string } | null = null;
    private readonly fields = new Map<string, { value: unknown; oldValue: unknown; dirty: boolean }>();

    public constructor(
        private readonly entityName: string,
        private readonly providerRef: FakeSqlProvider,
        public readonly ActiveUser: UserInfo,
        initial?: Record<string, unknown>,
    ) {
        this.EntityInfo = { Name: entityName };
        if (initial != null) {
            this.loadFrom(initial);
        }
    }

    public NewRecord(): void {
        this.IsSaved = false;
        this.ID = nextUUID();
        this.fields.clear();
        this.setInitial('ID', this.ID);
    }

    public async InnerLoad(key: CompositeKey): Promise<boolean> {
        const idPair = key.KeyValuePairs.find((p) => p.FieldName === 'ID');
        const id = typeof idPair?.Value === 'string' ? idPair.Value : '';
        if (this.entityName === CredentialingEntity.SiteVisitInterview) {
            if (!canUserReadOrgRows(this.ActiveUser)) return false;
            const row = db.interviews.find((r) => eqId(r.ID, id));
            if (row == null) return false;
            this.loadFrom({ ...row });
            return true;
        }
        if (this.entityName === CredentialingEntity.ReviewTeam) {
            if (!canUserReadOrgRows(this.ActiveUser)) return false;
            const row = db.reviewTeams.find((r) => eqId(r.ID, id));
            if (row == null) return false;
            this.loadFrom({ ...row });
            return true;
        }
        if (this.entityName === CredentialingEntity.Application) {
            const row = db.applications.find((r) => eqId(r.ID, id));
            if (row == null) return false;
            this.loadFrom({ ...row });
            return true;
        }
        return false;
    }

    public Get(name: string): unknown {
        return this.fields.get(name)?.value ?? null;
    }

    public Set(name: string, value: unknown): void {
        const existing = this.fields.get(name);
        if (existing == null) {
            this.fields.set(name, { value, oldValue: null, dirty: true });
            return;
        }
        const same =
            existing.value instanceof Date && value instanceof Date
                ? existing.value.getTime() === value.getTime()
                : existing.value === value;
        if (!same) {
            existing.value = value;
            existing.dirty = true;
        }
    }

    public GetFieldByName(name: string): { Name: string; Dirty: boolean; OldValue: unknown } {
        const entry = this.fields.get(name);
        return { Name: name, Dirty: entry?.dirty ?? false, OldValue: entry?.oldValue ?? null };
    }

    public async Save(options?: EntitySaveOptions): Promise<boolean> {
        const isDirty = !this.IsSaved || [...this.fields.values()].some((f) => f.dirty);
        if (!isDirty && options?.IgnoreDirtyState !== true) {
            return true;
        }

        if (this.entityName === CredentialingEntity.SiteVisitInterview) {
            db.saveCallCount += 1;
            if (db.failSaveOnInterviewCount != null && db.saveCallCount === db.failSaveOnInterviewCount) {
                this.LatestResult = { CompleteMessage: 'Simulated save failure.' };
                return false;
            }
            const updatedAt = nextUpdatedAt();
            const row: InterviewRow = {
                ID: String(this.Get('ID') || this.ID),
                ApplicationID: String(this.Get('ApplicationID')),
                SubjectID: String(this.Get('SubjectID')),
                ReviewTeamID: String(this.Get('ReviewTeamID')),
                StandardID: String(this.Get('StandardID')),
                PersonName: String(this.Get('PersonName')),
                PersonTitle: (this.Get('PersonTitle') as string | null) ?? null,
                PersonEmail: String(this.Get('PersonEmail')),
                DueAt: this.Get('DueAt') instanceof Date ? (this.Get('DueAt') as Date) : new Date(String(this.Get('DueAt'))),
                Status: this.Get('Status') as VisitInterviewStatus,
                ReadByUserID: (this.Get('ReadByUserID') as string | null) ?? null,
                ReadAt: this.Get('ReadAt') instanceof Date ? (this.Get('ReadAt') as Date) : null,
                __mj_UpdatedAt: updatedAt,
            };
            const idx = db.interviews.findIndex((r) => eqId(r.ID, row.ID));
            if (idx >= 0) {
                const prev = {
                    ...db.interviews[idx],
                    DueAt: new Date(db.interviews[idx].DueAt.getTime()),
                    ReadAt: db.interviews[idx].ReadAt ? new Date(db.interviews[idx].ReadAt.getTime()) : null,
                    __mj_UpdatedAt: new Date(db.interviews[idx].__mj_UpdatedAt.getTime()),
                };
                db.interviews[idx] = row;
                recordUndo(this.providerRef, () => {
                    const currentIdx = db.interviews.findIndex((r) => eqId(r.ID, row.ID));
                    if (currentIdx >= 0) db.interviews[currentIdx] = prev;
                });
            } else {
                // Enforce unique constraint (ReviewTeamID, StandardID, PersonEmail) case-insensitively
                const dup = db.interviews.find(
                    (r) =>
                        eqId(r.ReviewTeamID, row.ReviewTeamID) &&
                        eqId(r.StandardID, row.StandardID) &&
                        r.PersonEmail.toLowerCase() === row.PersonEmail.toLowerCase(),
                );
                if (dup != null) {
                    this.LatestResult = { CompleteMessage: 'Duplicate interview row.' };
                    return false;
                }
                db.interviews.push(row);
                recordUndo(this.providerRef, () => {
                    const currentIdx = db.interviews.findIndex((r) => eqId(r.ID, row.ID));
                    if (currentIdx >= 0) db.interviews.splice(currentIdx, 1);
                });
            }
            this.loadFrom({ ...row });
            return true;
        }

        if (this.entityName === CredentialingEntity.ReviewTeam) {
            const id = String(this.Get('ID') || this.ID);
            const idx = db.reviewTeams.findIndex((r) => eqId(r.ID, id));
            if (idx >= 0) {
                const prev = { ...db.reviewTeams[idx] };
                db.reviewTeams[idx] = {
                    ...db.reviewTeams[idx],
                    Status: this.Get('Status') as ReviewTeamRow['Status'],
                };
                recordUndo(this.providerRef, () => {
                    const currentIdx = db.reviewTeams.findIndex((r) => eqId(r.ID, id));
                    if (currentIdx >= 0) db.reviewTeams[currentIdx] = prev;
                });
            }
            this.IsSaved = true;
            return true;
        }

        if (this.entityName === CredentialingEntity.SiteVisit) {
            const id = String(this.Get('ID') || this.ID);
            const idx = db.siteVisits.findIndex((r) => eqId(r.ID, id));
            if (idx >= 0) {
                const prev = { ...db.siteVisits[idx] };
                db.siteVisits[idx] = { ...prev, Status: this.Get('Status') as SiteVisitRow['Status'] };
                recordUndo(this.providerRef, () => {
                    db.siteVisits[idx] = prev;
                });
            }
            this.IsSaved = true;
            return true;
        }

        if (this.entityName === CredentialingEntity.Application) {
            const id = String(this.Get('ID') || this.ID);
            const idx = db.applications.findIndex((r) => eqId(r.ID, id));
            if (idx >= 0) {
                const prev = { ...db.applications[idx] };
                db.applications[idx] = {
                    ...db.applications[idx],
                    Status: this.Get('Status') as ApplicationStatus,
                    StageEnteredAt: (this.Get('StageEnteredAt') as Date | null) ?? null,
                    WithdrawnAt: (this.Get('WithdrawnAt') as Date | null) ?? null,
                    WithdrawnByUserID: (this.Get('WithdrawnByUserID') as string | null) ?? null,
                    WithdrawalReason: (this.Get('WithdrawalReason') as string | null) ?? null,
                    ClosedAt: (this.Get('ClosedAt') as Date | null) ?? null,
                    ClosedByUserID: (this.Get('ClosedByUserID') as string | null) ?? null,
                    CommitteeWindowClosesAt: (this.Get('CommitteeWindowClosesAt') as Date | null) ?? null,
                };
                recordUndo(this.providerRef, () => {
                    const currentIdx = db.applications.findIndex((r) => eqId(r.ID, id));
                    if (currentIdx >= 0) db.applications[currentIdx] = prev;
                });
            }
            this.IsSaved = true;
            return true;
        }

        if (this.entityName === CredentialingEntity.ApplicationStageChange) {
            const addedId = this.ID;
            db.stageChanges.push({
                ID: addedId,
                ApplicationID: String(this.Get('ApplicationID')),
                FromStatus: String(this.Get('FromStatus')),
                ToStatus: String(this.Get('ToStatus')),
            });
            recordUndo(this.providerRef, () => {
                const currentIdx = db.stageChanges.findIndex((r) => eqId(r.ID, addedId));
                if (currentIdx >= 0) db.stageChanges.splice(currentIdx, 1);
            });
            this.IsSaved = true;
            return true;
        }

        // Prevent unused warning on providerRef
        void this.providerRef;
        this.IsSaved = true;
        return true;
    }

    private setInitial(name: string, value: unknown): void {
        this.fields.set(name, { value, oldValue: value, dirty: false });
    }

    private loadFrom(data: Record<string, unknown>): void {
        this.fields.clear();
        for (const [k, v] of Object.entries(data)) {
            this.setInitial(k, v);
        }
        if (typeof data.ID === 'string') {
            this.ID = data.ID;
        }
        this.IsSaved = true;
    }
}

function wrapEntityProxy(record: FakeEntityRecord): FakeEntityRecord {
    return new Proxy(record, {
        get(target, prop, receiver) {
            if (typeof prop === 'string' && !(prop in target)) {
                return target.Get(prop);
            }
            return Reflect.get(target, prop, receiver);
        },
        set(target, prop, value, receiver) {
            if (typeof prop === 'string' && !(prop in target)) {
                target.Set(prop, value);
                return true;
            }
            return Reflect.set(target, prop, value, receiver);
        },
    });
}

function canUserReadOrgRows(user: UserInfo | undefined): boolean {
    if (user == null) return false;
    return user.ID === SYSTEM.ID || user.ID === STAFF.ID;
}

const hoistedProviders = vi.hoisted(() => {
    class DatabaseProviderBase {
        public TransactionDepth = 0;
    }
    class ProviderBase extends DatabaseProviderBase {}
    return { DatabaseProviderBase, ProviderBase };
});

class FakeSqlProvider extends hoistedProviders.ProviderBase {
    public ActiveTxToken: object | null = null;
    public ActiveUndoLog: UndoEntry[] | null = null;

    public async ExecuteSQL(
        sql: string,
        params?: Record<string, unknown>,
    ): Promise<Array<{ Result: number }>> {
        if (sql.includes('sp_getapplock') && typeof params?.LockResource === 'string') {
            if (this.ActiveTxToken == null) {
                throw new Error('sp_getapplock requires an open transaction.');
            }
            await locks.Acquire(params.LockResource, this.ActiveTxToken);
            return [{ Result: 0 }];
        }
        return [];
    }

    public async GetEntityObject<T>(entityName: string, user: UserInfo): Promise<T> {
        return wrapEntityProxy(new FakeEntityRecord(entityName, this, user)) as unknown as T;
    }
}

function runViewQuery(
    p: RunViewParams,
    user: UserInfo | undefined,
    provider: FakeSqlProvider,
): RunViewResult<object> {
    const filter = typeof p.ExtraFilter === 'string' ? p.ExtraFilter : '';
    const fail = (msg: string): RunViewResult<object> => ({
        Success: false,
        Results: [],
        RowCount: 0,
        TotalRowCount: 0,
        ExecutionTime: 0,
        ErrorMessage: msg,
        UserViewRunID: '',
    });
    const ok = (rows: object[]): RunViewResult<object> => ({
        Success: true,
        Results: rows,
        RowCount: rows.length,
        TotalRowCount: rows.length,
        ExecutionTime: 0,
        ErrorMessage: '',
        UserViewRunID: '',
    });

    if (db.failReadEntities.has(p.EntityName)) {
        return fail(`db failure reading ${p.EntityName}`);
    }

    switch (p.EntityName) {
        case CredentialingEntity.ReviewTeam: {
            if (!canUserReadOrgRows(user)) return ok([]);
            const id = extractEq(filter, 'ID');
            const appID = extractEq(filter, 'ApplicationID');
            const rows = db.reviewTeams.filter(
                (t) => (id == null || eqId(t.ID, id)) && (appID == null || eqId(t.ApplicationID, appID)),
            );
            return ok(rows.map((r) => ({ ...r })));
        }
        case CredentialingEntity.Standard: {
            const id = extractEq(filter, 'ID');
            const versionID = extractEq(filter, 'ProgramVersionID');
            const responseType = extractEq(filter, 'ResponseType');
            const rows = db.standards.filter(
                (s) =>
                    (id == null || eqId(s.ID, id)) &&
                    (versionID == null || eqId(s.ProgramVersionID, versionID)) &&
                    (responseType == null || s.ResponseType === responseType),
            );
            return ok(rows.map((r) => ({ ...r })));
        }
        case CredentialingEntity.SiteVisit: {
            const appID = extractEq(filter, 'ApplicationID');
            const teamID = extractEq(filter, 'ReviewTeamID');
            const openOnly = /Status IN \('Planned', 'Confirmed'\)/.test(filter);
            const rows = db.siteVisits.filter(
                (v) =>
                    (appID == null || eqId(v.ApplicationID, appID)) &&
                    (teamID == null || eqId(v.ReviewTeamID, teamID)) &&
                    (!openOnly || v.Status === 'Planned' || v.Status === 'Confirmed'),
            );
            if (p.ResultType === 'entity_object') {
                return ok(rows.map((r) => wrapEntityProxy(new FakeEntityRecord(p.EntityName, provider, user ?? SYSTEM, { ...r }))));
            }
            return ok(rows.map((r) => ({ ...r })));
        }
        case CredentialingEntity.SiteVisitInterview: {
            const status = extractEq(filter, 'Status');
            if (status === 'Cancelled' && db.failCancelledRead) {
                return fail('cancelled read failed with secret rosa.diaz@cedargrove.example');
            }
            // Applicants and other-org staff have no read grant on SiteVisitInterview!
            if (!canUserReadOrgRows(user)) return ok([]);
            const id = extractEq(filter, 'ID');
            const appID = extractEq(filter, 'ApplicationID');
            const teamID = extractEq(filter, 'ReviewTeamID');
            const stdID = extractEq(filter, 'StandardID');
            const matched = db.interviews.filter(
                (r) =>
                    (id == null || eqId(r.ID, id)) &&
                    (appID == null || eqId(r.ApplicationID, appID)) &&
                    (teamID == null || eqId(r.ReviewTeamID, teamID)) &&
                    (stdID == null || eqId(r.StandardID, stdID)) &&
                    (status == null || r.Status === status),
            );
            if (p.ResultType === 'entity_object') {
                return ok(matched.map((r) => wrapEntityProxy(new FakeEntityRecord(p.EntityName, provider, user ?? SYSTEM, { ...r }))));
            }
            return ok(matched.map((r) => ({ ...r })));
        }
        case CredentialingEntity.ProgramVersion: {
            const id = extractEq(filter, 'ID');
            if (eqId(id, VERSION_ID)) {
                return ok([{ ID: VERSION_ID, DecisionMode: 'Passive Window', AIPreReviewOnSubmit: false, FollowUpRequiresCommittee: false }]);
            }
            return ok([]);
        }
        case CredentialingEntity.ProgramVersionStage: {
            return ok(
                db.siteVisitEnabled
                    ? [{ ProgramVersionID: VERSION_ID, StageCode: 'Site Visit', WindowDays: null }]
                    : [],
            );
        }
        case CredentialingEntity.ReviewAssignment:
            return ok([{ ReviewerUserID: REVIEWER.ID }]);
        case CredentialingEntity.ProgramVersionHook:
        case CredentialingEntity.AssessmentResult:
        case CredentialingEntity.DecisionCondition:
            return ok([]);
        default:
            return fail(`unexpected entity ${p.EntityName}`);
    }
}

vi.mock('@memberjunction/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/core')>();
    class RemoteOperationError extends Error {
        public constructor(public Code: string, message: string) {
            super(message);
        }
    }
    interface OpResult {
        Success: boolean;
        ResultCode: string;
        ErrorMessage?: string;
        Output?: object;
    }
    abstract class BaseRemotableOperation {
        protected abstract Authorize(input: object, user: UserInfo): Promise<boolean>;
        protected abstract InternalExecute(input: object, provider: object, user: UserInfo): Promise<object>;
        public async Execute(input: object, options: { provider: object; user: UserInfo }): Promise<OpResult> {
            if (!(await this.Authorize(input, options.user))) {
                return { Success: false, ResultCode: 'FORBIDDEN', ErrorMessage: 'Not authorized' };
            }
            try {
                return {
                    Success: true,
                    ResultCode: 'SUCCESS',
                    Output: await this.InternalExecute(input, options.provider, options.user),
                };
            } catch (err: unknown) {
                return {
                    Success: false,
                    ResultCode: err instanceof RemoteOperationError ? err.Code : 'EXECUTION_ERROR',
                    ErrorMessage: err instanceof Error ? err.message : String(err),
                };
            }
        }
    }
    const RunView = {
        FromMetadataProvider: (provider: FakeSqlProvider) => ({
            RunView: async (params: RunViewParams, user?: UserInfo) => runViewQuery(params, user, provider),
            RunViews: async (params: RunViewParams[], user?: UserInfo) =>
                params.map((p) => runViewQuery(p, user, provider)),
        }),
    };
    const RunInEntityTransaction = async <T>(provider: FakeSqlProvider, work: () => Promise<T>): Promise<T> => {
        const outer = provider.TransactionDepth === 0;
        const undoLog: UndoEntry[] | null = outer ? [] : null;
        const token = outer ? {} : provider.ActiveTxToken;
        provider.TransactionDepth += 1;
        if (outer) {
            provider.ActiveTxToken = token;
            provider.ActiveUndoLog = undoLog;
        }
        try {
            return await work();
        } catch (err: unknown) {
            if (outer && undoLog != null) {
                for (let i = undoLog.length - 1; i >= 0; i -= 1) {
                    undoLog[i].Undo();
                }
            }
            throw err;
        } finally {
            provider.TransactionDepth -= 1;
            if (outer && token != null) {
                provider.ActiveTxToken = null;
                provider.ActiveUndoLog = null;
                locks.ReleaseAll(token);
            }
        }
    };
    return {
        ...actual,
        BaseRemotableOperation,
        RemoteOperationError,
        DatabaseProviderBase: hoistedProviders.DatabaseProviderBase,
        ProviderBase: hoistedProviders.ProviderBase,
        RunView,
        RunInEntityTransaction,
        LogError: (message: string) => {
            db.logged.push(message);
        },
    };
});

vi.mock('@memberjunction/sqlserver-dataprovider', () => ({
    SQLServerDataProvider: FakeSqlProvider,
}));

vi.mock('../guards/SystemUser.js', () => ({
    SystemUser: { Get: () => SYSTEM },
}));

vi.mock('../guards/ReviewAccess.js', async () => {
    const { RemoteOperationError } = await import('@memberjunction/core');
    return {
        ReviewAccess: {
            async Application(applicationID: string, _provider: IMetadataProvider, user: UserInfo) {
                const app = db.applications.find((a) => eqId(a.ID, applicationID));
                if (app == null || user.ID !== STAFF.ID) {
                    throw new RemoteOperationError('REFUSED', NOT_FOUND_REASON);
                }
                return {
                    Application: { ...app },
                    Subject: { ID: app.SubjectID, DisplayName: 'Cedar Grove' },
                    Version: { ID: app.ProgramVersionID, PassiveApprovalWindowDays: 14 },
                    Program: { ID: PROGRAM_ID },
                    Standings: [{ Audience: 'Staff' as const }],
                };
            },
            Require(access: { Standings: Array<{ Audience: string }> }, ...audiences: string[]) {
                const standing = access.Standings.find((s) => audiences.includes(s.Audience));
                if (standing == null) {
                    throw new RemoteOperationError('REFUSED', NOT_FOUND_REASON);
                }
                return standing;
            },
        },
    };
});

vi.mock('../guards/SubjectAccess.js', async () => {
    const { RemoteOperationError } = await import('@memberjunction/core');
    return {
        SubjectAccess: {
            async Application(applicationID: string, provider: IMetadataProvider, user: UserInfo) {
                const app = db.applications.find((a) => eqId(a.ID, applicationID));
                if (app == null || (user.ID !== STAFF.ID && user.ID !== APPLICANT.ID)) {
                    throw new RemoteOperationError('REFUSED', NOT_FOUND_REASON);
                }
                const entity = wrapEntityProxy(
                    new FakeEntityRecord(
                        CredentialingEntity.Application,
                        provider as unknown as FakeSqlProvider,
                        user,
                        { ...app },
                    ),
                );
                return {
                    Application: entity,
                    Subject: { ID: app.SubjectID, DisplayName: 'Cedar Grove' },
                };
            },
            async ActorFor(user: UserInfo) {
                if (user.ID === APPLICANT.ID) return 'Applicant' as const;
                if (user.ID === STAFF.ID) return 'Staff' as const;
                return null;
            },
        },
    };
});

vi.mock('../hooks/HookTriggers.js', () => ({
    HookTriggers: {
        Enqueue: vi.fn(async () => undefined),
        EnqueueWithdrawalCleanup: vi.fn(async () => undefined),
    },
    DurableSteps: {
        Enqueue: vi.fn(async () => undefined),
    },
}));

const siteVisitEffects = vi.hoisted(() => ({
    CancelMeeting: vi.fn(async (_scope: object, _siteVisitID: string): Promise<string | null> => null),
    Queue: vi.fn(async (_scope: object, _event: object): Promise<void> => undefined),
}));

vi.mock('../meetings/SiteVisitMeetings.js', () => ({
    SiteVisitMeetings: { Cancel: siteVisitEffects.CancelMeeting },
}));

vi.mock('../notify/Notifications.js', () => ({
    Notifications: { Queue: siteVisitEffects.Queue },
}));

vi.mock('../renewal/RenewalCycles.js', () => ({
    RenewalCycles: {
        LockCredentialOf: vi.fn(async () => undefined),
        Close: vi.fn(async () => undefined),
    },
}));

const { BaseVisitInterviewProvider } = await import('../visits/BaseVisitInterviewProvider.js');
type VisitInterviewReading = import('../visits/BaseVisitInterviewProvider.js').VisitInterviewReading;
type VisitInterviewResult = import('../visits/BaseVisitInterviewProvider.js').VisitInterviewResult;
const { VisitInterviews } = await import('../visits/VisitInterviews.js');
const { RequestVisitInterviewsServerOperation } = await import(
    '../operations/RequestVisitInterviewsServerOperation.js'
);
const { ResendVisitInterviewServerOperation } = await import(
    '../operations/ResendVisitInterviewServerOperation.js'
);
const { CancelVisitInterviewServerOperation } = await import(
    '../operations/CancelVisitInterviewServerOperation.js'
);
const { WithdrawApplicationServerOperation } = await import(
    '../operations/WithdrawApplicationServerOperation.js'
);
const { CloseApplicationServerOperation } = await import(
    '../operations/CloseApplicationServerOperation.js'
);
const { DissolveReviewTeamServerOperation } = await import(
    '../operations/DissolveReviewTeamServerOperation.js'
);
const { AdvanceApplicationServerOperation } = await import(
    '../operations/AdvanceApplicationServerOperation.js'
);
const { OperationWrite } = await import('../guards/OperationWrite.js');
const { PipelineSeams } = await import('../operations/PipelineSupport.js');
const { IMPORTED_RECORD_REASON } = await import('../guards/AppendOnly.js');

interface ProviderCallObservation {
    Method: string;
    TxDepth: number;
    ActiveLocks: number;
    CommittedInterviewCount: number;
}

class FakeVisitInterviewProvider extends BaseVisitInterviewProvider {
    public TopicIDs: string[] = [STD_A_ID, STD_B_ID];
    public OnTopics?: () => Promise<string[]>;
    public OnSendFirst?: (ids: readonly string[]) => Promise<ReadonlyMap<string, VisitInterviewSendOutcome>>;
    public OnSendAgain?: (id: string) => Promise<VisitInterviewSendOutcome>;
    public OnTurnOffCancelled?: (ids: readonly string[]) => Promise<void>;
    public OnStates?: (ids: readonly string[]) => Promise<ReadonlyMap<string, VisitInterviewReading>>;

    public TopicCalls: string[] = [];
    public SendFirstCalls: string[][] = [];
    public SendAgainCalls: string[] = [];
    public TurnOffCalls: string[][] = [];
    public StatesCalls: string[][] = [];
    public Observations: ProviderCallObservation[] = [];

    private observe(method: string, provider: IMetadataProvider): void {
        const fake = provider as unknown as FakeSqlProvider;
        this.Observations.push({
            Method: method,
            TxDepth: fake.TransactionDepth,
            ActiveLocks: locks.ActiveCount(),
            CommittedInterviewCount: db.interviews.length,
        });
    }

    public async TopicStandardIDs(programVersionID: string, provider: IMetadataProvider): Promise<string[]> {
        this.observe('TopicStandardIDs', provider);
        this.TopicCalls.push(programVersionID);
        if (this.OnTopics != null) {
            return this.OnTopics();
        }
        return [...this.TopicIDs];
    }

    public async SendFirst(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<ReadonlyMap<string, VisitInterviewSendOutcome>> {
        this.observe('SendFirst', provider);
        this.SendFirstCalls.push([...interviewIDs]);
        if (this.OnSendFirst != null) {
            return this.OnSendFirst(interviewIDs);
        }
        return new Map(interviewIDs.map((id) => [id.toLowerCase(), 'Sent' as const]));
    }

    public async SendAgain(
        interviewID: string,
        provider: IMetadataProvider,
    ): Promise<VisitInterviewSendOutcome> {
        this.observe('SendAgain', provider);
        this.SendAgainCalls.push(interviewID);
        if (this.OnSendAgain != null) {
            return this.OnSendAgain(interviewID);
        }
        return 'Sent';
    }

    public async TurnOffCancelled(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<void> {
        this.observe('TurnOffCancelled', provider);
        this.TurnOffCalls.push([...interviewIDs]);
        if (this.OnTurnOffCancelled != null) {
            await this.OnTurnOffCancelled(interviewIDs);
        }
    }

    public async States(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<ReadonlyMap<string, VisitInterviewReading>> {
        this.observe('States', provider);
        this.StatesCalls.push([...interviewIDs]);
        if (this.OnStates != null) {
            return this.OnStates(interviewIDs);
        }
        return new Map(
            interviewIDs.map((id) => [id.toLowerCase(), { State: 'Sent' as const, AnswersReference: null }]),
        );
    }

    public OnResults: (ids: readonly string[]) => Promise<VisitInterviewResult[]> = async () => [];
    public async Results(interviewIDs: readonly string[]): Promise<VisitInterviewResult[]> {
        return this.OnResults(interviewIDs);
    }
}

let sqlProvider: FakeSqlProvider;
let interviewProvider: FakeVisitInterviewProvider;

function asProvider(p: FakeSqlProvider = sqlProvider): IMetadataProvider {
    return p as unknown as IMetadataProvider;
}

function seedInterview(overrides: Partial<InterviewRow> = {}): InterviewRow {
    const row: InterviewRow = {
        ID: nextUUID(),
        ApplicationID: APP_ID,
        SubjectID: SUBJECT_ID,
        ReviewTeamID: TEAM_ID,
        StandardID: STD_A_ID,
        PersonName: 'Rosa Diaz',
        PersonTitle: 'Night Shift Lead',
        PersonEmail: 'rosa.diaz@cedargrove.example',
        DueAt: new Date(FUTURE_DUE_ISO),
        Status: 'Open',
        ReadByUserID: null,
        ReadAt: null,
        __mj_UpdatedAt: nextUpdatedAt(),
        ...overrides,
    };
    db.interviews.push(row);
    return row;
}

function seedVisit(overrides: Partial<SiteVisitRow> = {}): SiteVisitRow {
    const row: SiteVisitRow = {
        ID: nextUUID(),
        ApplicationID: APP_ID,
        ReviewTeamID: TEAM_ID,
        StartsAt: new Date('2027-03-20T14:00:00.000Z'),
        EndsAt: new Date('2027-03-20T17:00:00.000Z'),
        Format: 'On Site',
        Status: 'Completed',
        ...overrides,
    };
    db.siteVisits.push(row);
    return row;
}

function runRequest(
    input: unknown,
    user: UserInfo = STAFF,
    provider: FakeSqlProvider = sqlProvider,
) {
    return new RequestVisitInterviewsServerOperation().Execute(input as RequestVisitInterviewsInput, {
        provider: asProvider(provider),
        user,
    });
}

function runResend(
    input: unknown,
    user: UserInfo = STAFF,
    provider: FakeSqlProvider = sqlProvider,
) {
    return new ResendVisitInterviewServerOperation().Execute(input as ResendVisitInterviewInput, {
        provider: asProvider(provider),
        user,
    });
}

function runCancel(
    input: unknown,
    user: UserInfo = STAFF,
    provider: FakeSqlProvider = sqlProvider,
) {
    return new CancelVisitInterviewServerOperation().Execute(input as CancelVisitInterviewInput, {
        provider: asProvider(provider),
        user,
    });
}

function assertLogsAreClean(forbiddenFragments: readonly string[] = []): void {
    const defaults = [
        'Rosa Diaz',
        'Ben Cole',
        'Maya Lin',
        '@cedargrove.example',
        '@accreditor.example',
        'https://',
        'mj_ml_',
        ...forbiddenFragments,
    ];
    for (const line of db.logged) {
        for (const bad of defaults) {
            expect(line.toLowerCase()).not.toContain(bad.toLowerCase());
        }
    }
}

beforeEach(() => {
    locks.Reset();
    db.applications = [
        {
            ID: APP_ID,
            SubjectID: SUBJECT_ID,
            ProgramVersionID: VERSION_ID,
            Status: 'Site Visit',
            IsHistorical: false,
            Kind: 'Initial',
            CycleID: null,
            StageEnteredAt: new Date('2027-02-01T00:00:00.000Z'),
            WithdrawnAt: null,
            WithdrawnByUserID: null,
            WithdrawalReason: null,
            ClosedAt: null,
            ClosedByUserID: null,
            CommitteeWindowClosesAt: null,
        },
    ];
    db.reviewTeams = [
        {
            ID: TEAM_ID,
            ApplicationID: APP_ID,
            SubjectID: SUBJECT_ID,
            Kind: 'Site Visit',
            Status: 'Active',
            Name: 'Cedar Grove Visit Team',
        },
        {
            ID: TEAM_B_ID,
            ApplicationID: APP_ID,
            SubjectID: SUBJECT_ID,
            Kind: 'Site Visit',
            Status: 'Active',
            Name: 'Second Visit Team',
        },
    ];
    db.standards = [
        { ID: STD_A_ID, ProgramVersionID: VERSION_ID, Code: '4.2', ResponseType: 'Narrative' },
        { ID: STD_B_ID, ProgramVersionID: VERSION_ID, Code: '5.1', ResponseType: 'Document' },
        { ID: STD_ASSESSMENT_ID, ProgramVersionID: VERSION_ID, Code: '6.0', ResponseType: 'Assessment' },
        { ID: STD_OTHER_VER_ID, ProgramVersionID: OTHER_VERSION_ID, Code: '9.9', ResponseType: 'Narrative' },
        { ID: STD_UNCONFIGURED_ID, ProgramVersionID: VERSION_ID, Code: '7.1', ResponseType: 'Narrative' },
    ];
    db.siteVisits = [];
    db.interviews = [];
    db.stageChanges = [];
    db.siteVisitEnabled = true;
    db.clockTick = 1;
    db.idSeq = 1;
    db.failSaveOnInterviewCount = null;
    db.saveCallCount = 0;
    db.failReadEntities.clear();
    db.failCancelledRead = false;
    db.logged = [];

    sqlProvider = new FakeSqlProvider();
    siteVisitEffects.CancelMeeting.mockReset().mockResolvedValue(null);
    siteVisitEffects.Queue.mockReset().mockResolvedValue(undefined);
    interviewProvider = new FakeVisitInterviewProvider();
    VisitInterviews.Seams.OverrideProvider = interviewProvider;
    PipelineSeams.Seams.Now = () => new Date(NOW_ISO);
});

afterEach(() => {
    delete VisitInterviews.Seams.OverrideProvider;
    delete PipelineSeams.Seams.Now;
});

describe('RequestVisitInterviewsServerOperation', () => {
    it('saves every row trimmed in one transaction, commits before calling SendFirst, and matches outcomes by lower-case ID', async () => {
        interviewProvider.OnSendFirst = async (ids) => {
            expect(ids).toHaveLength(2);
            return new Map([
                [ids[0].toLowerCase(), 'Sent'],
                [ids[1].toLowerCase(), 'Failed'],
            ]);
        };

        const res = await runRequest({
            ReviewTeamID: TEAM_ID,
            StandardID: STD_A_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [
                { Name: '  Rosa Diaz  ', Title: '  Shift Lead ', Email: '  Rosa.Diaz@cedargrove.example  ' },
                { Name: 'Ben Cole', Title: '   ', Email: 'ben.cole@cedargrove.example' },
            ],
        });

        expect(res.Success).toBe(true);
        expect(res.Output).toEqual({
            Interviews: [
                { SiteVisitInterviewID: db.interviews[0].ID, Outcome: 'Sent' },
                { SiteVisitInterviewID: db.interviews[1].ID, Outcome: 'Failed' },
            ],
        });
        expect(db.interviews[0]).toMatchObject({
            ApplicationID: APP_ID,
            SubjectID: SUBJECT_ID,
            ReviewTeamID: TEAM_ID,
            StandardID: STD_A_ID,
            PersonName: 'Rosa Diaz',
            PersonTitle: 'Shift Lead',
            PersonEmail: 'Rosa.Diaz@cedargrove.example',
            Status: 'Open',
            ReadByUserID: null,
            ReadAt: null,
        });
        expect(db.interviews[1]).toMatchObject({
            PersonName: 'Ben Cole',
            PersonTitle: null,
            PersonEmail: 'ben.cole@cedargrove.example',
            Status: 'Open',
        });

        const sendObs = interviewProvider.Observations.find((o) => o.Method === 'SendFirst');
        expect(sendObs).toEqual({
            Method: 'SendFirst',
            TxDepth: 0,
            ActiveLocks: 0,
            CommittedInterviewCount: 2,
        });
        const topicObs = interviewProvider.Observations.find((o) => o.Method === 'TopicStandardIDs');
        expect(topicObs?.TxDepth).toBe(0);
    });

    it('tells Superseded apart from Failed and keeps rows when SendFirst throws without logging provider message', async () => {
        interviewProvider.OnSendFirst = async (ids) =>
            new Map([[ids[0].toLowerCase(), 'Superseded']]);
        const superseded = await runRequest({
            ReviewTeamID: TEAM_ID,
            StandardID: STD_A_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [{ Name: 'Rosa Diaz', Title: null, Email: 'rosa.diaz@cedargrove.example' }],
        });
        expect(superseded.Success).toBe(true);
        expect(superseded.Output).toEqual({
            Interviews: [{ SiteVisitInterviewID: db.interviews[0].ID, Outcome: 'Superseded' }],
        });

        interviewProvider.OnSendFirst = async () => {
            throw new TypeError('SECRET_PROVIDER_ERR https://link.example/mj_ml_abc rosa.diaz@cedargrove.example');
        };
        const thrown = await runRequest({
            ReviewTeamID: TEAM_ID,
            StandardID: STD_B_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [{ Name: 'Ben Cole', Title: null, Email: 'ben.cole@cedargrove.example' }],
        });
        expect(thrown.Success).toBe(true);
        expect(thrown.Output).toEqual({
            Interviews: [{ SiteVisitInterviewID: db.interviews[1].ID, Outcome: 'Failed' }],
        });
        expect(db.interviews).toHaveLength(2);
        expect(db.logged.length).toBeGreaterThan(0);
        expect(db.logged[0]).toContain(db.interviews[1].ID);
        expect(db.logged[0]).toContain('TypeError');
        assertLogsAreClean(['SECRET_PROVIDER_ERR']);
    });

    it('rolls back every row and sends nothing when a mid-batch save fails', async () => {
        db.failSaveOnInterviewCount = 2;
        const res = await runRequest({
            ReviewTeamID: TEAM_ID,
            StandardID: STD_A_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [
                { Name: 'Rosa Diaz', Title: null, Email: 'rosa.diaz@cedargrove.example' },
                { Name: 'Ben Cole', Title: null, Email: 'ben.cole@cedargrove.example' },
            ],
        });
        expect(res.Success).toBe(false);
        expect(db.interviews).toHaveLength(0);
        expect(interviewProvider.SendFirstCalls).toHaveLength(0);
    });

    it('refuses when no provider is registered, when TopicStandardIDs throws, or when standard is missing, Assessment, or from another version', async () => {
        VisitInterviews.Seams.OverrideProvider = null;
        const noProv = await runRequest({
            ReviewTeamID: TEAM_ID,
            StandardID: STD_A_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [{ Name: 'Rosa Diaz', Title: null, Email: 'rosa.diaz@cedargrove.example' }],
        });
        expect(noProv).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'Staff interviews are not available here.',
        });

        VisitInterviews.Seams.OverrideProvider = interviewProvider;
        interviewProvider.OnTopics = async () => {
            throw new RangeError('SECRET_TOPICS_FAILURE rosa.diaz@cedargrove.example');
        };
        const topicErr = await runRequest({
            ReviewTeamID: TEAM_ID,
            StandardID: STD_A_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [{ Name: 'Rosa Diaz', Title: null, Email: 'rosa.diaz@cedargrove.example' }],
        });
        expect(topicErr).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'The interview questions could not be checked. Try again in a few minutes.',
        });
        assertLogsAreClean(['SECRET_TOPICS_FAILURE']);
        interviewProvider.OnTopics = undefined;

        // Missing from TopicStandardIDs
        const unconfigured = await runRequest({
            ReviewTeamID: TEAM_ID,
            StandardID: STD_UNCONFIGURED_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [{ Name: 'Rosa Diaz', Title: null, Email: 'rosa.diaz@cedargrove.example' }],
        });
        expect(unconfigured).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'This standard has no staff interview questions set up.',
        });

        // Assessment standard (even if provider mistakenly includes it)
        interviewProvider.TopicIDs = [STD_A_ID, STD_ASSESSMENT_ID, STD_OTHER_VER_ID];
        const assessment = await runRequest({
            ReviewTeamID: TEAM_ID,
            StandardID: STD_ASSESSMENT_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [{ Name: 'Rosa Diaz', Title: null, Email: 'rosa.diaz@cedargrove.example' }],
        });
        expect(assessment).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'This standard has no staff interview questions set up.',
        });

        // Standard from another program version
        const otherVer = await runRequest({
            ReviewTeamID: TEAM_ID,
            StandardID: STD_OTHER_VER_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [{ Name: 'Rosa Diaz', Title: null, Email: 'rosa.diaz@cedargrove.example' }],
        });
        expect(otherVer).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'This standard has no staff interview questions set up.',
        });

        expect(db.interviews).toHaveLength(0);
        expect(interviewProvider.SendFirstCalls).toHaveLength(0);
    });

    it('refuses a duplicate email on the same team and standard regardless of status or case, using the stored row name; allows same person on a second standard', async () => {
        for (const status of ['Open', 'Read', 'Cancelled'] as const) {
            db.interviews = [];
            seedInterview({
                Status: status,
                PersonName: 'Rosa Diaz',
                PersonEmail: 'rosa.diaz@cedargrove.example',
                ReadByUserID: status === 'Read' ? STAFF.ID : null,
                ReadAt: status === 'Read' ? new Date(NOW_ISO) : null,
            });
            const dup = await runRequest({
                ReviewTeamID: TEAM_ID,
                StandardID: STD_A_ID,
                DueAt: FUTURE_DUE_ISO,
                People: [{ Name: 'Different Name', Title: null, Email: 'ROSA.DIAZ@CEDARGROVE.EXAMPLE' }],
            });
            expect(dup).toMatchObject({
                Success: false,
                ResultCode: 'REFUSED',
                ErrorMessage: 'Rosa Diaz has already been asked about this standard. Use Ask again.',
            });
        }

        // Same person on a second standard succeeds -> two rows
        const secondStd = await runRequest({
            ReviewTeamID: TEAM_ID,
            StandardID: STD_B_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [{ Name: 'Rosa Diaz', Title: null, Email: 'rosa.diaz@cedargrove.example' }],
        });
        expect(secondStd.Success).toBe(true);
        expect(db.interviews).toHaveLength(2);
    });

    it('serializes two concurrent requests for the same email so only one row and one send occur', async () => {
        const providerA = new FakeSqlProvider();
        const providerB = new FakeSqlProvider();
        const req = {
            ReviewTeamID: TEAM_ID,
            StandardID: STD_A_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [{ Name: 'Rosa Diaz', Title: null, Email: 'rosa.diaz@cedargrove.example' }],
        };
        const [first, second] = await Promise.all([
            runRequest(req, STAFF, providerA),
            runRequest(req, STAFF, providerB),
        ]);
        const successes = [first, second].filter((r) => r.Success);
        const failures = [first, second].filter((r) => !r.Success);
        expect(successes).toHaveLength(1);
        expect(failures).toHaveLength(1);
        expect(failures[0]).toMatchObject({
            ResultCode: 'REFUSED',
            ErrorMessage: 'Rosa Diaz has already been asked about this standard. Use Ask again.',
        });
        expect(db.interviews).toHaveLength(1);
        expect(interviewProvider.SendFirstCalls).toHaveLength(1);
    });

    it('blocks staff of another organization, reviewers, applicants, and historical applications', async () => {
        const payload = {
            ReviewTeamID: TEAM_ID,
            StandardID: STD_A_ID,
            DueAt: FUTURE_DUE_ISO,
            People: [{ Name: 'Rosa Diaz', Title: null, Email: 'rosa.diaz@cedargrove.example' }],
        };
        expect(await runRequest(payload, OTHER_ORG_STAFF)).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: NOT_FOUND_REASON,
        });
        expect((await runRequest(payload, REVIEWER)).ResultCode).toBe('FORBIDDEN');
        expect((await runRequest(payload, APPLICANT)).ResultCode).toBe('FORBIDDEN');

        db.applications[0].IsHistorical = true;
        expect(await runRequest(payload, STAFF)).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: IMPORTED_RECORD_REASON,
        });
        expect(db.interviews).toHaveLength(0);
    });

    it.each([
        ['null input', null],
        ['missing ReviewTeamID', { StandardID: STD_A_ID, DueAt: FUTURE_DUE_ISO, People: [] }],
        ['non-string ReviewTeamID', { ReviewTeamID: 42, StandardID: STD_A_ID, DueAt: FUTURE_DUE_ISO, People: [] }],
        ['missing StandardID', { ReviewTeamID: TEAM_ID, DueAt: FUTURE_DUE_ISO, People: [] }],
        ['non-string DueAt', { ReviewTeamID: TEAM_ID, StandardID: STD_A_ID, DueAt: 12345, People: [{ Name: 'Rosa', Title: null, Email: 'r@cedargrove.example' }] }],
        ['invalid DueAt string', { ReviewTeamID: TEAM_ID, StandardID: STD_A_ID, DueAt: 'not-a-date', People: [{ Name: 'Rosa', Title: null, Email: 'r@cedargrove.example' }] }],
        ['missing People', { ReviewTeamID: TEAM_ID, StandardID: STD_A_ID, DueAt: FUTURE_DUE_ISO }],
        ['non-array People', { ReviewTeamID: TEAM_ID, StandardID: STD_A_ID, DueAt: FUTURE_DUE_ISO, People: 'nobody' }],
        ['null entry in People', { ReviewTeamID: TEAM_ID, StandardID: STD_A_ID, DueAt: FUTURE_DUE_ISO, People: [null] }],
        ['non-string Name', { ReviewTeamID: TEAM_ID, StandardID: STD_A_ID, DueAt: FUTURE_DUE_ISO, People: [{ Name: 99, Title: null, Email: 'r@cedargrove.example' }] }],
        ['non-string Title', { ReviewTeamID: TEAM_ID, StandardID: STD_A_ID, DueAt: FUTURE_DUE_ISO, People: [{ Name: 'Rosa', Title: 99, Email: 'r@cedargrove.example' }] }],
        ['non-string Email', { ReviewTeamID: TEAM_ID, StandardID: STD_A_ID, DueAt: FUTURE_DUE_ISO, People: [{ Name: 'Rosa', Title: null, Email: null }] }],
    ])('refuses malformed input (%s) without crashing', async (_label, badInput) => {
        const res = await runRequest(badInput);
        expect(res.Success).toBe(false);
        expect(res.ResultCode).toBe('REFUSED');
        expect(interviewProvider.SendFirstCalls).toHaveLength(0);
    });
});

describe('ResendVisitInterviewServerOperation', () => {
    it('reopens Open, Read and Cancelled rows, clears ReadByUserID/ReadAt, always advances __mj_UpdatedAt, and calls SendAgain after commit', async () => {
        for (const startStatus of ['Open', 'Read', 'Cancelled'] as const) {
            db.interviews = [];
            interviewProvider.Observations = [];
            interviewProvider.SendAgainCalls = [];
            const row = seedInterview({
                Status: startStatus,
                DueAt: new Date(FUTURE_DUE_ISO),
                ReadByUserID: startStatus === 'Read' ? STAFF.ID : null,
                ReadAt: startStatus === 'Read' ? new Date(NOW_ISO) : null,
            });
            const beforeUpdatedAt = row.__mj_UpdatedAt.getTime();
            // Even when resending an Open row with the exact same DueAt, IgnoreDirtyState must move __mj_UpdatedAt!
            const nextDue = startStatus === 'Open' ? FUTURE_DUE_ISO : LATER_DUE_ISO;

            const res = await runResend({ SiteVisitInterviewID: row.ID, DueAt: nextDue });
            expect(res).toMatchObject({ Success: true, Output: { Outcome: 'Sent' } });

            const saved = db.interviews[0];
            expect(saved.Status).toBe('Open');
            expect(saved.DueAt.toISOString()).toBe(nextDue);
            expect(saved.ReadByUserID).toBeNull();
            expect(saved.ReadAt).toBeNull();
            expect(saved.__mj_UpdatedAt.getTime()).toBeGreaterThan(beforeUpdatedAt);

            const sendObs = interviewProvider.Observations.find((o) => o.Method === 'SendAgain');
            expect(sendObs).toMatchObject({ Method: 'SendAgain', TxDepth: 0, ActiveLocks: 0 });
        }
    });

    it('returns Failed when SendAgain throws or fails and Superseded when someone else changed it, keeping the committed row and clean logs', async () => {
        const row = seedInterview({ Status: 'Cancelled' });
        interviewProvider.OnSendAgain = async () => {
            throw new Error('SECRET_RESEND_BOOM https://link.example/mj_ml_xyz rosa.diaz@cedargrove.example');
        };
        const thrown = await runResend({ SiteVisitInterviewID: row.ID, DueAt: LATER_DUE_ISO });
        expect(thrown).toMatchObject({ Success: true, Output: { Outcome: 'Failed' } });
        expect(db.interviews[0].Status).toBe('Open');
        expect(db.logged[0]).toContain(row.ID);
        expect(db.logged[0]).toContain('Error');
        assertLogsAreClean(['SECRET_RESEND_BOOM']);

        interviewProvider.OnSendAgain = async () => 'Superseded';
        const sup = await runResend({ SiteVisitInterviewID: row.ID, DueAt: LATER_DUE_ISO });
        expect(sup).toMatchObject({ Success: true, Output: { Outcome: 'Superseded' } });

        interviewProvider.OnSendAgain = async () => 'Failed';
        const failed = await runResend({ SiteVisitInterviewID: row.ID, DueAt: LATER_DUE_ISO });
        expect(failed).toMatchObject({ Success: true, Output: { Outcome: 'Failed' } });
    });

    it('applies CanResend to rows read under the lock: refuses withdrawn app, dissolved team, later stage, and past due date', async () => {
        const row = seedInterview({ Status: 'Open' });

        db.applications[0].Status = 'Withdrawn';
        expect((await runResend({ SiteVisitInterviewID: row.ID, DueAt: LATER_DUE_ISO })).ResultCode).toBe('REFUSED');

        db.applications[0].Status = 'Committee';
        expect((await runResend({ SiteVisitInterviewID: row.ID, DueAt: LATER_DUE_ISO })).ResultCode).toBe('REFUSED');

        db.applications[0].Status = 'Site Visit';
        db.reviewTeams[0].Status = 'Dissolved';
        expect((await runResend({ SiteVisitInterviewID: row.ID, DueAt: LATER_DUE_ISO })).ResultCode).toBe('REFUSED');

        db.reviewTeams[0].Status = 'Active';
        expect(await runResend({ SiteVisitInterviewID: row.ID, DueAt: PAST_DUE_ISO })).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'Choose a due date in the future.',
        });

        expect(interviewProvider.SendAgainCalls).toHaveLength(0);
    });

    it('runs the topic check on Resend (missing provider, topic throw, missing topic, Assessment, other version)', async () => {
        const row = seedInterview();

        VisitInterviews.Seams.OverrideProvider = null;
        expect(await runResend({ SiteVisitInterviewID: row.ID, DueAt: LATER_DUE_ISO })).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'Staff interviews are not available here.',
        });

        VisitInterviews.Seams.OverrideProvider = interviewProvider;
        interviewProvider.TopicIDs = [STD_B_ID];
        expect(await runResend({ SiteVisitInterviewID: row.ID, DueAt: LATER_DUE_ISO })).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'This standard has no staff interview questions set up.',
        });

        const assessRow = seedInterview({ StandardID: STD_ASSESSMENT_ID });
        interviewProvider.TopicIDs = [STD_ASSESSMENT_ID, STD_OTHER_VER_ID];
        expect(await runResend({ SiteVisitInterviewID: assessRow.ID, DueAt: LATER_DUE_ISO })).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'This standard has no staff interview questions set up.',
        });

        const otherVerRow = seedInterview({ StandardID: STD_OTHER_VER_ID });
        expect(await runResend({ SiteVisitInterviewID: otherVerRow.ID, DueAt: LATER_DUE_ISO })).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'This standard has no staff interview questions set up.',
        });
    });

    it('blocks other-org staff, reviewers, applicants, and malformed inputs', async () => {
        const row = seedInterview();
        expect(await runResend({ SiteVisitInterviewID: row.ID, DueAt: LATER_DUE_ISO }, OTHER_ORG_STAFF)).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: NOT_FOUND_REASON,
        });
        expect((await runResend({ SiteVisitInterviewID: row.ID, DueAt: LATER_DUE_ISO }, REVIEWER)).ResultCode).toBe('FORBIDDEN');
        expect((await runResend({ SiteVisitInterviewID: row.ID, DueAt: LATER_DUE_ISO }, APPLICANT)).ResultCode).toBe('FORBIDDEN');

        for (const bad of [
            null,
            {},
            { SiteVisitInterviewID: 123, DueAt: LATER_DUE_ISO },
            { SiteVisitInterviewID: RANDOM_ID, DueAt: LATER_DUE_ISO },
            { SiteVisitInterviewID: row.ID, DueAt: null },
            { SiteVisitInterviewID: row.ID, DueAt: 'bad-date' },
        ]) {
            const res = await runResend(bad);
            expect(res.Success).toBe(false);
            expect(res.ResultCode).toBe('REFUSED');
        }
    });
});

describe('CancelVisitInterviewServerOperation', () => {
    it('cancels an Open interview in any stage, commits before TurnOffCancelled, and returns LinkOff: true', async () => {
        db.applications[0].Status = 'Committee';
        const row = seedInterview({ Status: 'Open' });

        const res = await runCancel({ SiteVisitInterviewID: row.ID });
        expect(res).toEqual({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Status: 'Cancelled', LinkOff: true },
        });
        expect(db.interviews[0].Status).toBe('Cancelled');
        expect(interviewProvider.TurnOffCalls).toEqual([[row.ID]]);
        expect(interviewProvider.Observations[0]).toMatchObject({
            Method: 'TurnOffCancelled',
            TxDepth: 0,
            ActiveLocks: 0,
        });
    });

    it('keeps the cancellation and returns LinkOff: false when TurnOffCancelled throws or no provider is registered', async () => {
        const row1 = seedInterview({ Status: 'Open' });
        interviewProvider.OnTurnOffCancelled = async () => {
            throw new Error('SECRET_REVOKE_ERR https://link.example/mj_ml_123 Rosa Diaz');
        };
        const failedOff = await runCancel({ SiteVisitInterviewID: row1.ID });
        expect(failedOff).toMatchObject({ Success: true, Output: { Status: 'Cancelled', LinkOff: false } });
        expect(db.interviews[0].Status).toBe('Cancelled');
        expect(db.logged[0]).toContain(row1.ID);
        assertLogsAreClean(['SECRET_REVOKE_ERR']);

        const row2 = seedInterview({ Status: 'Open', PersonEmail: 'ben.cole@cedargrove.example' });
        VisitInterviews.Seams.OverrideProvider = null;
        const noProv = await runCancel({ SiteVisitInterviewID: row2.ID });
        expect(noProv).toMatchObject({ Success: true, Output: { Status: 'Cancelled', LinkOff: false } });
        expect(db.interviews[1].Status).toBe('Cancelled');
    });

    it('refuses cancelling Read or already-Cancelled interviews, blocks unauthorized roles, and refuses malformed input', async () => {
        const readRow = seedInterview({ Status: 'Read', ReadByUserID: STAFF.ID, ReadAt: new Date(NOW_ISO) });
        const cancelledRow = seedInterview({ Status: 'Cancelled', PersonEmail: 'ben.cole@cedargrove.example' });
        const openRow = seedInterview({ Status: 'Open', PersonEmail: 'maya.lin@cedargrove.example' });

        for (const r of [readRow, cancelledRow]) {
            expect(await runCancel({ SiteVisitInterviewID: r.ID })).toMatchObject({
                Success: false,
                ResultCode: 'REFUSED',
                ErrorMessage: 'Only an open interview can be cancelled.',
            });
        }
        expect(interviewProvider.TurnOffCalls).toHaveLength(0);

        expect(await runCancel({ SiteVisitInterviewID: openRow.ID }, OTHER_ORG_STAFF)).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: NOT_FOUND_REASON,
        });
        expect((await runCancel({ SiteVisitInterviewID: openRow.ID }, REVIEWER)).ResultCode).toBe('FORBIDDEN');
        expect((await runCancel({ SiteVisitInterviewID: openRow.ID }, APPLICANT)).ResultCode).toBe('FORBIDDEN');

        for (const bad of [null, {}, { SiteVisitInterviewID: 99 }, { SiteVisitInterviewID: RANDOM_ID }]) {
            const res = await runCancel(bad);
            expect(res.Success).toBe(false);
            expect(res.ResultCode).toBe('REFUSED');
        }
    });
});

describe('Withdraw, Close and Dissolve cancel open interviews and turn off links after commit', () => {
    it('applicant withdrawal cancels open interviews, leaves Read ones alone, and succeeds even when TurnOffLinks fails', async () => {
        const openRow = seedInterview({ Status: 'Open' });
        const readRow = seedInterview({
            Status: 'Read',
            PersonEmail: 'ben.cole@cedargrove.example',
            ReadByUserID: STAFF.ID,
            ReadAt: new Date(NOW_ISO),
        });
        interviewProvider.OnTurnOffCancelled = async () => {
            throw new Error('SECRET_WITHDRAW_OFF_ERR rosa.diaz@cedargrove.example');
        };

        const res = await new WithdrawApplicationServerOperation().Execute(
            { ApplicationID: APP_ID, Reason: 'Timing changed.' },
            { provider: asProvider(), user: APPLICANT },
        );

        expect(res.Success).toBe(true);
        expect(db.applications[0].Status).toBe('Withdrawn');
        expect(db.interviews.find((r) => r.ID === openRow.ID)?.Status).toBe('Cancelled');
        expect(db.interviews.find((r) => r.ID === readRow.ID)?.Status).toBe('Read');
        expect(interviewProvider.TurnOffCalls).toEqual([[openRow.ID]]);
        expect(interviewProvider.Observations[0]).toMatchObject({
            Method: 'TurnOffCancelled',
            TxDepth: 0,
            ActiveLocks: 0,
        });
        assertLogsAreClean(['SECRET_WITHDRAW_OFF_ERR']);
    });

    it('CloseApplication cancels open interviews and turns off links after commit without failing on TurnOffLinks error', async () => {
        db.applications[0].Status = 'Decided';
        const openRow = seedInterview({ Status: 'Open' });
        interviewProvider.OnTurnOffCancelled = async () => {
            throw new Error('SECRET_CLOSE_OFF_ERR');
        };

        const res = await new CloseApplicationServerOperation().Execute(
            { ApplicationID: APP_ID, Note: 'Closing.' },
            { provider: asProvider(), user: STAFF },
        );

        expect(res.Success).toBe(true);
        expect(db.applications[0].Status).toBe('Closed');
        expect(db.interviews[0].Status).toBe('Cancelled');
        expect(interviewProvider.TurnOffCalls).toEqual([[openRow.ID]]);
        assertLogsAreClean(['SECRET_CLOSE_OFF_ERR']);
    });

    it('DissolveReviewTeam cancels only that team open interviews and turns off links after commit', async () => {
        const teamAOpen = seedInterview({ ReviewTeamID: TEAM_ID, Status: 'Open' });
        const teamBOpen = seedInterview({
            ReviewTeamID: TEAM_B_ID,
            Status: 'Open',
            PersonEmail: 'ben.cole@cedargrove.example',
        });

        const res = await new DissolveReviewTeamServerOperation().Execute(
            { ReviewTeamID: TEAM_ID },
            { provider: asProvider(), user: STAFF },
        );

        expect(res.Success).toBe(true);
        expect(db.reviewTeams[0].Status).toBe('Dissolved');
        expect(db.interviews.find((r) => r.ID === teamAOpen.ID)?.Status).toBe('Cancelled');
        expect(db.interviews.find((r) => r.ID === teamBOpen.ID)?.Status).toBe('Open');
        expect(interviewProvider.TurnOffCalls).toEqual([[teamAOpen.ID]]);
        expect(interviewProvider.Observations[0]).toMatchObject({
            Method: 'TurnOffCancelled',
            TxDepth: 0,
            ActiveLocks: 0,
        });
    });
});

describe('DissolveReviewTeam cancels the open sessions of the team', () => {
    it('cancels planned and confirmed sessions with their meeting and notice, so the application can leave Site Visit', async () => {
        const planned = seedVisit({ Status: 'Planned' });
        const confirmed = seedVisit({ Status: 'Confirmed', Format: 'Virtual' });
        const completed = seedVisit({ Status: 'Completed' });
        const otherTeam = seedVisit({ ReviewTeamID: TEAM_B_ID, Status: 'Planned' });

        const res = await new DissolveReviewTeamServerOperation().Execute(
            { ReviewTeamID: TEAM_ID },
            { provider: asProvider(), user: STAFF },
        );

        expect(res).toMatchObject({ Success: true });
        const statusOf = (id: string) => db.siteVisits.find((v) => v.ID === id)?.Status;
        expect(statusOf(planned.ID)).toBe('Cancelled');
        expect(statusOf(confirmed.ID)).toBe('Cancelled');
        expect(statusOf(completed.ID)).toBe('Completed');
        expect(statusOf(otherTeam.ID)).toBe('Planned');
        expect(siteVisitEffects.CancelMeeting.mock.calls.map((c) => c[1])).toEqual([planned.ID, confirmed.ID]);
        expect(siteVisitEffects.Queue.mock.calls.map((c) => c[1])).toEqual([
            expect.objectContaining({
                Kind: 'Site visit changed',
                SiteVisitID: planned.ID,
                ActorUserID: STAFF.ID,
                StartsAt: '2027-03-20T14:00:00.000Z',
                Format: 'On Site',
                Status: 'Cancelled',
                ChangeKey: 'cancelled',
                TeamUserIDs: [REVIEWER.ID],
            }),
            expect.objectContaining({ SiteVisitID: confirmed.ID, Format: 'Virtual', Status: 'Cancelled' }),
        ]);

        db.siteVisits = db.siteVisits.filter((v) => v.ID !== otherTeam.ID);
        const moved = await new AdvanceApplicationServerOperation().Execute(
            { ApplicationID: APP_ID, ExpectedStatus: 'Site Visit', To: 'Committee', Note: null },
            { provider: asProvider(), user: STAFF },
        );
        expect(moved).toMatchObject({ Success: true });
    });

    it('rolls back the whole dissolve when a session cannot be cancelled or the sessions cannot be read', async () => {
        const planned = seedVisit({ Status: 'Planned' });
        siteVisitEffects.CancelMeeting.mockRejectedValueOnce(new Error('meeting save failed'));
        const dissolve = () =>
            new DissolveReviewTeamServerOperation().Execute(
                { ReviewTeamID: TEAM_ID },
                { provider: asProvider(), user: STAFF },
            );

        expect((await dissolve()).Success).toBe(false);
        expect(db.reviewTeams[0].Status).toBe('Active');
        expect(db.siteVisits.find((v) => v.ID === planned.ID)?.Status).toBe('Planned');

        db.failReadEntities.add(CredentialingEntity.SiteVisit);
        expect((await dissolve()).Success).toBe(false);
        expect(db.reviewTeams[0].Status).toBe('Active');
    });
});

describe('AdvanceApplicationServerOperation with staff interviews', () => {
    it('never calls the provider when ExpectedStatus is not Site Visit', async () => {
        db.applications[0].Status = 'In Review';
        seedInterview({ Status: 'Open' });

        const res = await new AdvanceApplicationServerOperation().Execute(
            { ApplicationID: APP_ID, ExpectedStatus: 'In Review', To: 'Site Visit', Note: null },
            { provider: asProvider(), user: STAFF },
        );
        expect(res.Success).toBe(true);
        expect(interviewProvider.StatesCalls).toHaveLength(0);
    });

    it('allows advancing out of Site Visit with a Read interview alone and without calling States when none are Open', async () => {
        seedInterview({ Status: 'Read', ReadByUserID: STAFF.ID, ReadAt: new Date(NOW_ISO) });

        const res = await new AdvanceApplicationServerOperation().Execute(
            { ApplicationID: APP_ID, ExpectedStatus: 'Site Visit', To: 'Committee', Note: null },
            { provider: asProvider(), user: STAFF },
        );
        expect(res.Success).toBe(true);
        expect(db.applications[0].Status).toBe('Committee');
        expect(interviewProvider.StatesCalls).toHaveLength(0);
    });

    it('refuses leaving Site Visit when an interview is Open and Finished, and allows when past-due Sent with a completed visit', async () => {
        const openRow = seedInterview({ Status: 'Open', DueAt: new Date(PAST_DUE_ISO) });
        seedVisit();

        interviewProvider.OnStates = async () =>
            new Map([[openRow.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ref-1' }]]);
        const blocked = await new AdvanceApplicationServerOperation().Execute(
            { ApplicationID: APP_ID, ExpectedStatus: 'Site Visit', To: 'Committee', Note: null },
            { provider: asProvider(), user: STAFF },
        );
        expect(blocked).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'Read or cancel every staff interview before moving on.',
        });

        interviewProvider.OnStates = async () =>
            new Map([[openRow.ID.toLowerCase(), { State: 'Sent', AnswersReference: null }]]);
        const allowed = await new AdvanceApplicationServerOperation().Execute(
            { ApplicationID: APP_ID, ExpectedStatus: 'Site Visit', To: 'Committee', Note: null },
            { provider: asProvider(), user: STAFF },
        );
        expect(allowed.Success).toBe(true);
        expect(interviewProvider.Observations.find((o) => o.Method === 'States')).toMatchObject({
            Method: 'States',
            TxDepth: 0,
            ActiveLocks: 0,
        });
    });

    it('refuses with "could not be checked" when a request is committed between Advance two reads', async () => {
        const existingOpen = seedInterview({ Status: 'Open', DueAt: new Date(PAST_DUE_ISO) });
        seedVisit();

        let injected = false;
        interviewProvider.OnStates = async () => {
            if (!injected) {
                injected = true;
                // Commit a brand-new interview right after Advance's pre-transaction read!
                const concurrentProvider = new FakeSqlProvider();
                const reqRes = await runRequest(
                    {
                        ReviewTeamID: TEAM_ID,
                        StandardID: STD_B_ID,
                        DueAt: FUTURE_DUE_ISO,
                        People: [{ Name: 'Ben Cole', Title: null, Email: 'ben.cole@cedargrove.example' }],
                    },
                    STAFF,
                    concurrentProvider,
                );
                expect(reqRes.Success).toBe(true);
            }
            return new Map([[existingOpen.ID.toLowerCase(), { State: 'Sent', AnswersReference: null }]]);
        };

        const res = await new AdvanceApplicationServerOperation().Execute(
            { ApplicationID: APP_ID, ExpectedStatus: 'Site Visit', To: 'Committee', Note: null },
            { provider: asProvider(), user: STAFF },
        );
        expect(res).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'Staff interviews could not be checked. Try again in a few minutes.',
        });
        expect(db.applications[0].Status).toBe('Site Visit');
    });

    it('refuses with "could not be checked" when a resend is committed between Advance two reads', async () => {
        const existingOpen = seedInterview({ Status: 'Open', DueAt: new Date(PAST_DUE_ISO) });
        seedVisit();

        let injected = false;
        interviewProvider.OnStates = async () => {
            if (!injected) {
                injected = true;
                // Commit a resend on the same row right after Advance's pre-transaction read!
                const concurrentProvider = new FakeSqlProvider();
                const resendRes = await runResend(
                    { SiteVisitInterviewID: existingOpen.ID, DueAt: FUTURE_DUE_ISO },
                    STAFF,
                    concurrentProvider,
                );
                expect(resendRes.Success).toBe(true);
            }
            return new Map([[existingOpen.ID.toLowerCase(), { State: 'Sent', AnswersReference: null }]]);
        };

        const res = await new AdvanceApplicationServerOperation().Execute(
            { ApplicationID: APP_ID, ExpectedStatus: 'Site Visit', To: 'Committee', Note: null },
            { provider: asProvider(), user: STAFF },
        );
        expect(res).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'Staff interviews could not be checked. Try again in a few minutes.',
        });
        expect(db.applications[0].Status).toBe('Site Visit');
    });
});

describe('VisitInterviews helpers', () => {
    it('TurnOffLinks skips provider and returns true when no interviews are cancelled; returns false and logs cleanly on read failure or missing provider', async () => {
        expect(await VisitInterviews.TurnOffLinks(APP_ID, asProvider())).toBe(true);
        expect(interviewProvider.TurnOffCalls).toHaveLength(0);

        const cancelled = seedInterview({ Status: 'Cancelled' });
        VisitInterviews.Seams.OverrideProvider = null;
        expect(await VisitInterviews.TurnOffLinks(APP_ID, asProvider())).toBe(false);
        expect(db.logged[0]).toContain(cancelled.ID);

        db.logged = [];
        VisitInterviews.Seams.OverrideProvider = interviewProvider;
        db.failCancelledRead = true;
        expect(await VisitInterviews.TurnOffLinks(APP_ID, asProvider())).toBe(false);
        expect(db.logged[0]).toContain(APP_ID);
        assertLogsAreClean();
    });

    it('CancelOpen throws when its read fails', async () => {
        db.failReadEntities.add(CredentialingEntity.SiteVisitInterview);
        await expect(
            OperationWrite.Run(asProvider(), (scope) => VisitInterviews.CancelOpen(scope, { ApplicationID: APP_ID })),
        ).rejects.toThrow(/Loading open site visit interviews failed/);
    });

    it('Readings skips provider with no Open rows, batches Open rows in one States call, and falls back to Unknown on missing provider, throw, or omitted ID', async () => {
        const readRow = seedInterview({ Status: 'Read' });
        const noOpen = await VisitInterviews.Readings([readRow], asProvider());
        expect(interviewProvider.StatesCalls).toHaveLength(0);
        expect(noOpen.get(readRow.ID.toLowerCase())).toEqual({ State: 'Unknown', AnswersReference: null });

        const openA = seedInterview({ Status: 'Open', PersonEmail: 'a@cedargrove.example' });
        const openB = seedInterview({ Status: 'Open', PersonEmail: 'b@cedargrove.example' });
        interviewProvider.OnStates = async () =>
            new Map([[openA.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ans-1' }]]);
        const partial = await VisitInterviews.Readings([openA, openB, readRow], asProvider());
        expect(interviewProvider.StatesCalls).toEqual([[openA.ID, openB.ID]]);
        expect(partial.get(openA.ID.toLowerCase())).toEqual({ State: 'Finished', AnswersReference: 'ans-1' });
        expect(partial.get(openB.ID.toLowerCase())).toEqual({ State: 'Unknown', AnswersReference: null });

        interviewProvider.OnStates = async () => {
            throw new Error('SECRET_STATES_ERR rosa.diaz@cedargrove.example');
        };
        const failed = await VisitInterviews.Readings([openA], asProvider());
        expect(failed.get(openA.ID.toLowerCase())).toEqual({ State: 'Unknown', AnswersReference: null });
        assertLogsAreClean(['SECRET_STATES_ERR']);

        VisitInterviews.Seams.OverrideProvider = null;
        const missing = await VisitInterviews.Readings([openA], asProvider());
        expect(missing.get(openA.ID.toLowerCase())).toEqual({ State: 'Unknown', AnswersReference: null });
    });

    it('FinishedResults asks once for every interview that is not cancelled and drops malformed entries', async () => {
        const open = seedInterview({ Status: 'Open', PersonEmail: 'a@cedargrove.example' });
        const read = seedInterview({ Status: 'Read', PersonEmail: 'b@cedargrove.example' });
        const cancelled = seedInterview({ Status: 'Cancelled', PersonEmail: 'c@cedargrove.example' });
        const asked: string[][] = [];
        const answer: VisitInterviewResult = { SiteVisitInterviewID: read.ID, AnswersReference: 'ans-1', Answers: [] };
        interviewProvider.OnResults = async (ids) => {
            asked.push([...ids]);
            return [answer, null as unknown as VisitInterviewResult];
        };
        expect(await VisitInterviews.FinishedResults([open, read, cancelled], asProvider())).toEqual({ Finished: [answer], Unavailable: 0 });
        expect(asked).toEqual([[open.ID, read.ID]]);

        expect(await VisitInterviews.FinishedResults([cancelled], asProvider())).toEqual({ Finished: [], Unavailable: 0 });
        expect(asked).toHaveLength(1);
    });

    it('FinishedResults counts read interviews as unavailable without a provider', async () => {
        VisitInterviews.Seams.OverrideProvider = null;
        const open = seedInterview({ Status: 'Open', PersonEmail: 'a@cedargrove.example' });
        const read = seedInterview({ Status: 'Read', PersonEmail: 'b@cedargrove.example' });
        expect(await VisitInterviews.FinishedResults([open, read], asProvider())).toEqual({ Finished: [], Unavailable: 1 });
    });

    it('FinishedResults throws a plain reason when the answers cannot be read, and logs no personal details', async () => {
        const open = seedInterview({ Status: 'Open' });
        interviewProvider.OnResults = async () => {
            throw new Error('SECRET_RESULTS_ERR rosa.diaz@cedargrove.example');
        };
        await expect(VisitInterviews.FinishedResults([open], asProvider())).rejects.toThrow(VisitInterviews.RESULTS_UNAVAILABLE_REASON);
        expect(db.logged[0]).toContain(open.ID);
        assertLogsAreClean(['SECRET_RESULTS_ERR']);
    });
});
