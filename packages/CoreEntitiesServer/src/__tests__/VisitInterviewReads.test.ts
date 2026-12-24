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
    STALE_RECORD_REASON,
    type ApplicationDetail,
    type ApplicationStatus,
    type GetMySubjectsOutput,
    type GetVisitInterviewsOutput,
    type MarkVisitInterviewReadOutput,
    type ObservationView,
    type VisitInterviewAnswer,
    type VisitInterviewStatus,
    type VisitInterviewSendOutcome,
} from '@mj-biz-apps/credentialing-core';
import { MakeUser } from './support/TestDoubles.js';

const APP_ID = 'C1000000-0000-4000-8000-000000000001';
const APP_2_ID = 'C1000000-0000-4000-8000-000000000002';
const SUBJECT_ID = 'C2000000-0000-4000-8000-000000000001';
const VERSION_ID = 'C3000000-0000-4000-8000-000000000001';
const OTHER_VERSION_ID = 'C3000000-0000-4000-8000-000000000002';
const PROGRAM_ID = 'C4000000-0000-4000-8000-000000000001';
const TEAM_VISIT_1_ID = 'C5000000-0000-4000-8000-000000000001';
const TEAM_VISIT_2_ID = 'C5000000-0000-4000-8000-000000000002';
const TEAM_DESK_ID = 'C5000000-0000-4000-8000-000000000003';
const SEC_1_ID = 'C6000000-0000-4000-8000-000000000001';
const SEC_2_ID = 'C6000000-0000-4000-8000-000000000002';
const SEC_ELIG_ID = 'C6000000-0000-4000-8000-000000000003';
const SEC_OTHER_VER_ID = 'C6000000-0000-4000-8000-000000000004';
const STD_1_ID = 'C7000000-0000-4000-8000-000000000001';
const STD_2_ID = 'C7000000-0000-4000-8000-000000000002';
const STD_ELIG_ID = 'C7000000-0000-4000-8000-000000000003';
const STD_ASSESSMENT_ID = 'C7000000-0000-4000-8000-000000000004';
const STD_OTHER_VER_ID = 'C7000000-0000-4000-8000-000000000005';
const PARENT_OBS_ID = 'C8000000-0000-4000-8000-000000000001';
const RANDOM_ID = 'C9000000-0000-4000-8000-000000000099';

const NOW_ISO = '2027-03-05T12:00:00.000Z';
const FUTURE_DUE_ISO = '2027-03-10T17:00:00.000Z';
const PAST_DUE_ISO = '2027-03-01T17:00:00.000Z';

const STAFF = MakeUser('20000000-0000-4000-8000-000000000001', 'staff@accreditor.example', ['Credentialing Staff']);
const STAFF_AND_REVIEWER = MakeUser('20000000-0000-4000-8000-000000000002', 'dual@accreditor.example', [
    'Credentialing Staff',
    'Credentialing Reviewer',
]);
const VISITING_REVIEWER = MakeUser('20000000-0000-4000-8000-000000000003', 'lena@peer.example', ['Credentialing Reviewer']);
const OTHER_TEAM_REVIEWER = MakeUser('20000000-0000-4000-8000-000000000004', 'sam@peer.example', ['Credentialing Reviewer']);
const UNATTESTED_REVIEWER = MakeUser('20000000-0000-4000-8000-000000000005', 'unattested@peer.example', ['Credentialing Reviewer']);
const DESK_REVIEWER = MakeUser('20000000-0000-4000-8000-000000000006', 'desk@peer.example', ['Credentialing Reviewer']);
const NO_TEAM_REVIEWER = MakeUser('20000000-0000-4000-8000-000000000007', 'solo@peer.example', ['Credentialing Reviewer']);
const COMMITTEE = MakeUser('20000000-0000-4000-8000-000000000008', 'committee@accreditor.example', ['Credentialing Committee']);
const APPLICANT = MakeUser('20000000-0000-4000-8000-000000000009', 'applicant@cedargrove.example', ['Credentialing Applicant']);
const SIGNATORY = MakeUser('20000000-0000-4000-8000-000000000010', 'signatory@accreditor.example', ['Credentialing Committee']);
const OTHER_ORG_STAFF = MakeUser('20000000-0000-4000-8000-000000000011', 'other@rival.example', ['Credentialing Staff']);
const SYSTEM = MakeUser('20000000-0000-4000-8000-000000000099', 'system@internal.example');

interface ApplicationRow {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: ApplicationStatus;
    IsHistorical: boolean;
    Kind: 'Initial' | 'Renewal' | 'Monitoring Report' | 'Interim Report' | 'Substantive Change';
    CycleID: string | null;
    IsRenewal: boolean;
    SubmittedAt: Date | null;
    StageEnteredAt: Date | null;
    CommitteeWindowClosesAt: Date | null;
    DecidedAt: Date | null;
    ClosedAt: Date | null;
    WithdrawnAt: Date | null;
    WithdrawalReason: string | null;
    SubmissionDispatchNote: string | null;
    AttestedAt: Date | null;
    AttestationOfficerName: string | null;
    AttestationOfficerRole: string | null;
    AttestationApprovalDate: Date | null;
    AttestationStatement: string | null;
    __mj_CreatedAt: Date;
}

interface ReviewTeamRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    Kind: 'Desk Review' | 'Site Visit' | 'Oral Board';
    Status: 'Active' | 'Complete' | 'Dissolved';
    Name: string;
}

interface SectionRow {
    ID: string;
    ProgramVersionID: string;
    Number: string;
    Name: string;
    Description: string | null;
    Sequence: number;
}

interface StandardRow {
    ID: string;
    ProgramVersionID: string;
    SectionID: string;
    Code: string;
    Statement: string;
    Guidance: string | null;
    ResponseType: 'Narrative' | 'Document' | 'Assessment';
    AssessmentTiming: 'Before Submission' | 'During Review' | null;
    PassingScore: number | null;
    RubricID: string | null;
    IntakeMode: string;
    IsEligibility: boolean;
    IsNewForVersion: boolean;
    EvidenceHint: string | null;
    LineageKey: string;
    Sequence: number;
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

interface ObservationRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    StandardID: string | null;
    AuthorType: 'Human' | 'Agent';
    AuthorUserID: string | null;
    AuthorUser: string | null;
    AgentName: string | null;
    ObservationType: 'Comment' | 'Finding';
    Severity: 'Low' | 'Medium' | 'High';
    Confidence: number | null;
    Body: string;
    Reasoning: string | null;
    Lane: 'Internal' | 'With Applicant';
    Status: 'Open' | 'Resolved';
    ParentObservationID: string | null;
    IsBoardAction: boolean;
    IsAutomatedResult: boolean;
    IsImported: boolean;
    IsSuperseded: boolean;
    ReviewRunID: string | null;
    EvaluationRunID: string | null;
    EvidenceDocumentID: string | null;
    Excerpt: string | null;
    StartOffset: number | null;
    EndOffset: number | null;
    ExpectedValue: string | null;
    FoundValue: string | null;
    __mj_CreatedAt: Date;
}

interface UndoEntry {
    Undo: () => void;
}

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

    public Reset(): void {
        this.held.clear();
    }
}

const locks = new LockManager();

const db = {
    applications: [] as ApplicationRow[],
    reviewTeams: [] as ReviewTeamRow[],
    sections: [] as SectionRow[],
    standards: [] as StandardRow[],
    interviews: [] as InterviewRow[],
    observations: [] as ObservationRow[],
    siteVisitEnabled: true,
    clockTick: 1,
    idSeq: 1,
    savedByUser: new Map<string, string>(),
    interviewQueryCount: 0,
    logged: [] as string[],
};

function nextUpdatedAt(): Date {
    const base = Date.parse('2027-03-05T10:00:00.000Z');
    const dt = new Date(base + db.clockTick * 1000);
    db.clockTick += 1;
    return dt;
}

function nextUUID(): string {
    const hex = db.idSeq.toString(16).padStart(12, '0');
    db.idSeq += 1;
    return `D0000000-0000-4000-8000-${hex}`.toUpperCase();
}

function eqId(a: string | null | undefined, b: string | null | undefined): boolean {
    return a != null && b != null && a.trim().toLowerCase() === b.trim().toLowerCase();
}

function extractEq(filter: string, field: string): string | null {
    const m = new RegExp(`\\b${field}\\s*=\\s*'([^']*)'`, 'i').exec(filter);
    return m ? m[1] : null;
}

function extractInList(filter: string, field: string): string[] | null {
    const m = new RegExp(`\\b${field}\\s+IN\\s*\\(([^)]+)\\)`, 'i').exec(filter);
    if (!m) return null;
    const vals: string[] = [];
    const re = /'([^']*)'/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(m[1])) != null) {
        vals.push(match[1]);
    }
    return vals;
}

function canUserReadOrgRows(user: UserInfo): boolean {
    return user.ID === STAFF.ID || user.ID === STAFF_AND_REVIEWER.ID || user.ID === SYSTEM.ID;
}

function recordUndo(provider: FakeSqlProvider, undo: () => void): void {
    provider.ActiveUndoLog?.push({ Undo: undo });
}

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
        if (this.entityName === CredentialingEntity.ReviewObservation) {
            const row = db.observations.find((r) => eqId(r.ID, id));
            if (row == null) return false;
            this.loadFrom({ ...row });
            return true;
        }
        return false;
    }

    public get Fields(): Array<{ Name: string; Value: unknown; OldValue: unknown; Dirty: boolean }> {
        return [...this.fields.entries()].map(([Name, state]) => ({
            Name,
            Value: state.value,
            OldValue: state.oldValue,
            Dirty: state.dirty,
        }));
    }

    public Get(name: string): unknown {
        return this.fields.get(name)?.value;
    }

    public Set(name: string, value: unknown): void {
        const prev = this.fields.get(name);
        if (prev == null) {
            this.fields.set(name, { value, oldValue: undefined, dirty: true });
        } else {
            this.fields.set(name, { value, oldValue: prev.oldValue, dirty: prev.value !== value });
        }
        if (name === 'ID' && typeof value === 'string') {
            this.ID = value;
        }
    }

    public async Save(options?: EntitySaveOptions): Promise<boolean> {
        if (this.entityName === CredentialingEntity.SiteVisitInterview) {
            if (!canUserReadOrgRows(this.ActiveUser)) {
                this.LatestResult = { CompleteMessage: 'Caller does not have update permission on Site Visit Interviews.' };
                return false;
            }
            const existingIdx = db.interviews.findIndex((r) => eqId(r.ID, this.ID));
            if (existingIdx < 0) {
                this.LatestResult = { CompleteMessage: NOT_FOUND_REASON };
                return false;
            }
            const anyDirty = [...this.fields.values()].some((f) => f.dirty);
            if (!anyDirty && !options?.IgnoreDirtyState) {
                return true;
            }
            const prev = { ...db.interviews[existingIdx] };
            const updated: InterviewRow = {
                ...prev,
                Status: this.Get('Status') as VisitInterviewStatus,
                DueAt: this.Get('DueAt') instanceof Date ? (this.Get('DueAt') as Date) : new Date(String(this.Get('DueAt'))),
                ReadByUserID: (this.Get('ReadByUserID') as string | null) ?? null,
                ReadAt: this.Get('ReadAt') == null ? null : (this.Get('ReadAt') as Date),
                __mj_UpdatedAt: nextUpdatedAt(),
            };
            db.interviews[existingIdx] = updated;
            db.savedByUser.set(updated.ID.toLowerCase(), this.ActiveUser.ID);
            this.loadFrom({ ...updated });
            recordUndo(this.providerRef, () => {
                db.interviews[existingIdx] = prev;
            });
            return true;
        }
        if (this.entityName === CredentialingEntity.ReviewObservation) {
            const row: ObservationRow = {
                ID: this.ID || nextUUID(),
                ApplicationID: String(this.Get('ApplicationID') ?? ''),
                SubjectID: String(this.Get('SubjectID') ?? ''),
                StandardID: (this.Get('StandardID') as string | null) ?? null,
                AuthorType: (this.Get('AuthorType') as 'Human' | 'Agent') ?? 'Human',
                AuthorUserID: (this.Get('AuthorUserID') as string | null) ?? null,
                AuthorUser: null,
                AgentName: (this.Get('AgentName') as string | null) ?? null,
                ObservationType: (this.Get('ObservationType') as 'Comment' | 'Finding') ?? 'Comment',
                Severity: (this.Get('Severity') as 'Low' | 'Medium' | 'High') ?? 'Low',
                Confidence: (this.Get('Confidence') as number | null) ?? null,
                Body: String(this.Get('Body') ?? ''),
                Reasoning: (this.Get('Reasoning') as string | null) ?? null,
                Lane: (this.Get('Lane') as 'Internal' | 'With Applicant') ?? 'Internal',
                Status: (this.Get('Status') as 'Open' | 'Resolved') ?? 'Open',
                ParentObservationID: (this.Get('ParentObservationID') as string | null) ?? null,
                IsBoardAction: Boolean(this.Get('IsBoardAction')),
                IsAutomatedResult: Boolean(this.Get('IsAutomatedResult')),
                IsImported: Boolean(this.Get('IsImported')),
                IsSuperseded: Boolean(this.Get('IsSuperseded')),
                ReviewRunID: null,
                EvaluationRunID: null,
                EvidenceDocumentID: null,
                Excerpt: null,
                StartOffset: null,
                EndOffset: null,
                ExpectedValue: null,
                FoundValue: null,
                __mj_CreatedAt: new Date(NOW_ISO),
            };
            db.observations.push(row);
            db.savedByUser.set(row.ID.toLowerCase(), this.ActiveUser.ID);
            this.loadFrom({ ...row });
            recordUndo(this.providerRef, () => {
                const idx = db.observations.findIndex((o) => eqId(o.ID, row.ID));
                if (idx >= 0) db.observations.splice(idx, 1);
            });
            return true;
        }
        return true;
    }

    private setInitial(name: string, value: unknown): void {
        this.fields.set(name, { value, oldValue: value, dirty: false });
    }

    private loadFrom(values: Record<string, unknown>): void {
        this.fields.clear();
        for (const [k, v] of Object.entries(values)) {
            this.setInitial(k, v);
        }
        if (typeof values.ID === 'string') {
            this.ID = values.ID;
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

const hoistedProviders = vi.hoisted(() => {
    class ProviderBase {}
    class DatabaseProviderBase extends ProviderBase {
        public TransactionDepth = 0;
        public ActiveTxToken: object | null = null;
        public ActiveUndoLog: UndoEntry[] | null = null;
    }
    return { ProviderBase, DatabaseProviderBase };
});

class FakeSqlProvider extends hoistedProviders.DatabaseProviderBase {
    public EntityByName(name: string): { ID: string; SchemaName: string; BaseView: string } | undefined {
        const views: Record<string, string> = {
            [CredentialingEntity.Application]: 'vwApplications',
            [CredentialingEntity.Standard]: 'vwStandards',
            [CredentialingEntity.StandardResponse]: 'vwStandardResponses',
            [CredentialingEntity.ApplicationDocument]: 'vwApplicationDocuments',
            [CredentialingEntity.Decision]: 'vwDecisions',
            [CredentialingEntity.SiteVisitInterview]: 'vwSiteVisitInterviews',
        };
        const base = views[name];
        return base != null ? { ID: `E-${name}`, SchemaName: '__mj_BizAppsCredentialing', BaseView: base } : undefined;
    }

    public async GetEntityObject(entityName: string, user: UserInfo): Promise<FakeEntityRecord> {
        return wrapEntityProxy(new FakeEntityRecord(entityName, this, user));
    }

    public async ExecuteSQL(sql: string, params?: Record<string, unknown>): Promise<Array<{ Result: number }>> {
        if (sql.includes('sp_getapplock') && typeof params?.LockResource === 'string') {
            if (this.ActiveTxToken == null) {
                throw new Error('sp_getapplock requires an open transaction.');
            }
            await locks.Acquire(params.LockResource, this.ActiveTxToken);
            return [{ Result: 0 }];
        }
        return [];
    }
}

function ok<T>(rows: T[]): RunViewResult<T> {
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

function runViewQuery(p: RunViewParams, user: UserInfo | undefined): RunViewResult<unknown> {
    const filter = typeof p.ExtraFilter === 'string' ? p.ExtraFilter : '';
    switch (p.EntityName) {
        case CredentialingEntity.Subject: {
            return ok([{ ID: SUBJECT_ID, DisplayName: 'Cedar Grove', SubjectType: 'Organization' }]);
        }
        case CredentialingEntity.Application: {
            return ok(
                db.applications
                    .filter((a) => !a.IsHistorical)
                    .map((a) => ({ ...a })),
            );
        }
        case CredentialingEntity.ProgramVersion: {
            return ok([
                {
                    ID: VERSION_ID,
                    ProgramID: PROGRAM_ID,
                    Label: '2027',
                    DecisionMode: 'Passive Window',
                    AIPreReviewOnSubmit: false,
                    FollowUpRequiresCommittee: false,
                },
            ]);
        }
        case CredentialingEntity.Program: {
            return ok([
                {
                    ID: PROGRAM_ID,
                    Name: 'Cedar Accreditation',
                    SubjectNoun: 'pool',
                    AccreditingOrganization: 'Accrediting Body A',
                },
            ]);
        }
        case CredentialingEntity.ProgramVersionStage: {
            return ok(
                db.siteVisitEnabled
                    ? [{ ProgramVersionID: VERSION_ID, StageCode: 'Site Visit', WindowDays: null }]
                    : [],
            );
        }
        case CredentialingEntity.Section: {
            const verID = extractEq(filter, 'ProgramVersionID');
            const matched = db.sections.filter((s) => (verID == null ? true : eqId(s.ProgramVersionID, verID)));
            return ok(matched.map((s) => ({ ...s })));
        }
        case CredentialingEntity.Standard: {
            const id = extractEq(filter, 'ID');
            const verID = extractEq(filter, 'ProgramVersionID');
            const verIn = extractInList(filter, 'ProgramVersionID');
            const matched = db.standards.filter(
                (s) =>
                    (id == null ? true : eqId(s.ID, id)) &&
                    (verID == null ? true : eqId(s.ProgramVersionID, verID)) &&
                    (verIn == null ? true : verIn.some((v) => eqId(v, s.ProgramVersionID))),
            );
            return ok(matched.map((s) => ({ ...s })));
        }
        case CredentialingEntity.ReviewTeam: {
            const id = extractEq(filter, 'ID');
            const appID = extractEq(filter, 'ApplicationID');
            const kind = extractEq(filter, 'Kind');
            const matched = db.reviewTeams.filter(
                (t) =>
                    (id == null ? true : eqId(t.ID, id)) &&
                    (appID == null ? true : eqId(t.ApplicationID, appID)) &&
                    (kind == null ? true : t.Kind === kind),
            );
            return ok(matched.map((t) => ({ ...t })));
        }
        case CredentialingEntity.SiteVisitInterview: {
            db.interviewQueryCount += 1;
            if (user != null && !canUserReadOrgRows(user)) {
                return {
                    Success: false,
                    Results: [],
                    RowCount: 0,
                    TotalRowCount: 0,
                    ExecutionTime: 0,
                    ErrorMessage: 'Permission denied on Site Visit Interviews',
                    UserViewRunID: '',
                };
            }
            const id = extractEq(filter, 'ID');
            const appID = extractEq(filter, 'ApplicationID');
            const appIn = extractInList(filter, 'ApplicationID');
            const teamID = extractEq(filter, 'ReviewTeamID');
            const stdID = extractEq(filter, 'StandardID');
            const excludeCancelled = /Status\s*<>\s*'Cancelled'/i.test(filter);
            const matched = db.interviews.filter(
                (r) =>
                    (id == null ? true : eqId(r.ID, id)) &&
                    (appID == null ? true : eqId(r.ApplicationID, appID)) &&
                    (appIn == null ? true : appIn.some((a) => eqId(a, r.ApplicationID))) &&
                    (teamID == null ? true : eqId(r.ReviewTeamID, teamID)) &&
                    (stdID == null ? true : eqId(r.StandardID, stdID)) &&
                    (!excludeCancelled || r.Status !== 'Cancelled'),
            );
            // Respect Fields projection so tests verify no PersonEmail leaks from unrequested columns.
            const fields = p.Fields;
            return ok(
                matched.map((r) => {
                    if (fields == null || fields.length === 0) return { ...r };
                    const projected: Record<string, unknown> = {};
                    const src = r as unknown as Record<string, unknown>;
                    for (const f of fields) {
                        projected[f] = src[f];
                    }
                    return projected;
                }),
            );
        }
        case CredentialingEntity.ReviewAssignment: {
            return ok([
                { ID: 'RA-1', ReviewerUserID: VISITING_REVIEWER.ID, ReviewerNumber: 1, Status: 'Active', ReviewerUser: 'Lena', DueAt: null, ConflictAttestedAt: NOW_ISO, ReviewTeamID: TEAM_VISIT_1_ID, Role: 'Member' },
                { ID: 'RA-2', ReviewerUserID: OTHER_TEAM_REVIEWER.ID, ReviewerNumber: 2, Status: 'Active', ReviewerUser: 'Sam', DueAt: null, ConflictAttestedAt: NOW_ISO, ReviewTeamID: TEAM_VISIT_2_ID, Role: 'Member' },
            ]);
        }
        default:
            return ok([]);
    }
}

vi.mock('@memberjunction/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/core')>();
    class RemoteOperationError extends Error {
        public constructor(public readonly ResultCode: string, message: string) {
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
                    ResultCode: err instanceof RemoteOperationError ? err.ResultCode : 'EXECUTION_ERROR',
                    ErrorMessage: err instanceof Error ? err.message : String(err),
                };
            }
        }
    }
    const RunView = {
        FromMetadataProvider: () => ({
            RunView: async (params: RunViewParams, user?: UserInfo) => runViewQuery(params, user),
            RunViews: async (params: RunViewParams[], user?: UserInfo) =>
                params.map((p) => runViewQuery(p, user)),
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

vi.mock('../assessments/BaseAssessmentSessionProvider.js', () => ({
    AssessmentSessions: {
        ReviewsForScreen: vi.fn(async () => []),
    },
}));

vi.mock('../panel/PanelVotes.js', () => ({
    PanelVotes: {
        ForStaff: vi.fn(async () => null),
    },
}));

vi.mock('../operations/RenewalBanners.js', () => ({
    RenewalBanners: {
        For: vi.fn(async () => new Map()),
    },
}));

vi.mock('../guards/ReviewAccess.js', async () => {
    const { RemoteOperationError } = await import('@memberjunction/core');
    return {
        ReviewAccess: {
            async Application(applicationID: string, _provider: IMetadataProvider, user: UserInfo) {
                const app = db.applications.find((a) => eqId(a.ID, applicationID));
                if (app == null || user == null) {
                    throw new RemoteOperationError('REFUSED', NOT_FOUND_REASON);
                }
                const standings: Array<Record<string, unknown>> = [];
                if (user.ID === STAFF.ID) {
                    standings.push({ Audience: 'Staff' });
                } else if (user.ID === STAFF_AND_REVIEWER.ID) {
                    standings.push({ Audience: 'Staff' });
                    standings.push({
                        Audience: 'Reviewer',
                        Assignment: {
                            ID: 'RA-DUAL',
                            Status: 'Active',
                            ReviewTeamID: TEAM_VISIT_1_ID,
                            ConflictAttestedAt: null,
                            Role: 'Member',
                        },
                        SectionIDs: [SEC_1_ID],
                        ReviewerNumber: 9,
                    });
                } else if (user.ID === VISITING_REVIEWER.ID) {
                    standings.push({
                        Audience: 'Reviewer',
                        Assignment: {
                            ID: 'RA-VISIT-1',
                            Status: 'Active',
                            ReviewTeamID: TEAM_VISIT_1_ID,
                            ConflictAttestedAt: new Date(NOW_ISO),
                            Role: 'Member',
                        },
                        SectionIDs: [SEC_1_ID],
                        ReviewerNumber: 1,
                    });
                } else if (user.ID === OTHER_TEAM_REVIEWER.ID) {
                    standings.push({
                        Audience: 'Reviewer',
                        Assignment: {
                            ID: 'RA-VISIT-2',
                            Status: 'Active',
                            ReviewTeamID: TEAM_VISIT_2_ID,
                            ConflictAttestedAt: new Date(NOW_ISO),
                            Role: 'Member',
                        },
                        SectionIDs: [SEC_1_ID],
                        ReviewerNumber: 2,
                    });
                } else if (user.ID === UNATTESTED_REVIEWER.ID) {
                    standings.push({
                        Audience: 'Reviewer',
                        Assignment: {
                            ID: 'RA-UNATTESTED',
                            Status: 'Active',
                            ReviewTeamID: TEAM_VISIT_1_ID,
                            ConflictAttestedAt: null,
                            Role: 'Member',
                        },
                        SectionIDs: [SEC_1_ID],
                        ReviewerNumber: 3,
                    });
                } else if (user.ID === DESK_REVIEWER.ID) {
                    standings.push({
                        Audience: 'Reviewer',
                        Assignment: {
                            ID: 'RA-DESK',
                            Status: 'Active',
                            ReviewTeamID: TEAM_DESK_ID,
                            ConflictAttestedAt: new Date(NOW_ISO),
                            Role: 'Member',
                        },
                        SectionIDs: [SEC_1_ID],
                        ReviewerNumber: 4,
                    });
                } else if (user.ID === NO_TEAM_REVIEWER.ID) {
                    standings.push({
                        Audience: 'Reviewer',
                        Assignment: {
                            ID: 'RA-SOLO',
                            Status: 'Active',
                            ReviewTeamID: null,
                            ConflictAttestedAt: new Date(NOW_ISO),
                            Role: 'Member',
                        },
                        SectionIDs: [SEC_1_ID],
                        ReviewerNumber: 5,
                    });
                } else if (user.ID === COMMITTEE.ID) {
                    standings.push({ Audience: 'Committee' });
                } else if (user.ID === APPLICANT.ID) {
                    standings.push({ Audience: 'Applicant' });
                } else if (user.ID === SIGNATORY.ID) {
                    standings.push({ Audience: 'Signatory', Title: 'Executive Director' });
                }
                if (standings.length === 0) {
                    throw new RemoteOperationError('REFUSED', NOT_FOUND_REASON);
                }
                return {
                    Application: { ...app },
                    Subject: { ID: app.SubjectID, DisplayName: 'Cedar Grove', SubjectType: 'Organization' },
                    Version: {
                        ID: app.ProgramVersionID,
                        Label: '2027',
                        DecisionMode: 'Passive Window',
                        PassiveApprovalWindowDays: 14,
                        PeerReviewerCount: 2,
                        RequiresGoverningBodyAttestation: false,
                        AgentObservationsVisibleToReviewers: true,
                    },
                    Program: {
                        ID: PROGRAM_ID,
                        Name: 'Cedar Accreditation',
                        AccreditingOrganization: 'Accrediting Body A',
                        SubjectNoun: 'pool',
                    },
                    Standings: standings,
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

const { BaseVisitInterviewProvider } = await import('../visits/BaseVisitInterviewProvider.js');
type VisitInterviewReading = import('../visits/BaseVisitInterviewProvider.js').VisitInterviewReading;
type VisitInterviewResult = import('../visits/BaseVisitInterviewProvider.js').VisitInterviewResult;
const { VisitInterviews } = await import('../visits/VisitInterviews.js');
const { PipelineSeams } = await import('../operations/PipelineSupport.js');
const { IMPORTED_RECORD_REASON } = await import('../guards/AppendOnly.js');
const { GetVisitInterviewsServerOperation } = await import('../operations/GetVisitInterviewsServerOperation.js');
const { MarkVisitInterviewReadServerOperation } = await import('../operations/MarkVisitInterviewReadServerOperation.js');
const { GetApplicationDetailServerOperation } = await import('../operations/GetApplicationDetailServerOperation.js');
const { GetMySubjectsServerOperation } = await import('../operations/GetMySubjectsServerOperation.js');
const { PostObservationServerOperation } = await import('../operations/PostObservationServerOperation.js');

class FakeVisitInterviewProvider extends BaseVisitInterviewProvider {
    public TopicCalls: string[] = [];
    public StatesCalls: string[][] = [];
    public ResultsCalls: string[][] = [];

    public OnTopics: (versionID: string) => Promise<string[]> = async () => [STD_1_ID, STD_2_ID];
    public OnStates: (ids: readonly string[]) => Promise<ReadonlyMap<string, VisitInterviewReading>> = async (ids) =>
        new Map(ids.map((id) => [id.toLowerCase(), { State: 'Sent', AnswersReference: null }]));
    public OnResults: (ids: readonly string[]) => Promise<VisitInterviewResult[]> = async () => [];

    public override async TopicStandardIDs(programVersionID: string): Promise<string[]> {
        this.TopicCalls.push(programVersionID);
        return this.OnTopics(programVersionID);
    }
    public override async SendFirst(interviewIDs: readonly string[]): Promise<ReadonlyMap<string, VisitInterviewSendOutcome>> {
        return new Map(interviewIDs.map((id) => [id.toLowerCase(), 'Sent']));
    }
    public override async SendAgain(): Promise<VisitInterviewSendOutcome> {
        return 'Sent';
    }
    public override async TurnOffCancelled(): Promise<void> {}
    public override async States(interviewIDs: readonly string[]): Promise<ReadonlyMap<string, VisitInterviewReading>> {
        this.StatesCalls.push([...interviewIDs]);
        return this.OnStates(interviewIDs);
    }
    public override async Results(interviewIDs: readonly string[]): Promise<VisitInterviewResult[]> {
        this.ResultsCalls.push([...interviewIDs]);
        return this.OnResults(interviewIDs);
    }
}

let sqlProvider: FakeSqlProvider;
let interviewProvider: FakeVisitInterviewProvider;
const originalNow = PipelineSeams.Now;

function asProvider(p: FakeSqlProvider = sqlProvider): IMetadataProvider {
    return p as unknown as IMetadataProvider;
}

function seedApplication(overrides: Partial<ApplicationRow> = {}): ApplicationRow {
    const row: ApplicationRow = {
        ID: APP_ID,
        SubjectID: SUBJECT_ID,
        ProgramVersionID: VERSION_ID,
        Status: 'Site Visit',
        IsHistorical: false,
        Kind: 'Initial',
        CycleID: null,
        IsRenewal: false,
        SubmittedAt: new Date('2027-02-01T12:00:00.000Z'),
        StageEnteredAt: new Date('2027-03-01T12:00:00.000Z'),
        CommitteeWindowClosesAt: null,
        DecidedAt: null,
        ClosedAt: null,
        WithdrawnAt: null,
        WithdrawalReason: null,
        SubmissionDispatchNote: null,
        AttestedAt: null,
        AttestationOfficerName: null,
        AttestationOfficerRole: null,
        AttestationApprovalDate: null,
        AttestationStatement: null,
        __mj_CreatedAt: new Date('2027-01-15T12:00:00.000Z'),
        ...overrides,
    };
    db.applications.push(row);
    return row;
}

function seedInterview(overrides: Partial<InterviewRow> = {}): InterviewRow {
    const row: InterviewRow = {
        ID: nextUUID(),
        ApplicationID: APP_ID,
        SubjectID: SUBJECT_ID,
        ReviewTeamID: TEAM_VISIT_1_ID,
        StandardID: STD_2_ID,
        PersonName: 'Rosa Diaz',
        PersonTitle: 'Charge Nurse',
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

function sampleAnswers(note = 'Confirmed drill schedule'): VisitInterviewAnswer[] {
    return [
        {
            Point: 'Knows where the emergency cart is',
            Level: 'Consistent',
            LevelRank: 2,
            Note: note,
            Quotes: ['It sits by the east nurse station.'],
        },
    ];
}

function assertLogsAreClean(extraForbidden: string[] = []): void {
    const forbidden = [
        'Rosa',
        'Diaz',
        'Ben',
        'Cole',
        'rosa.diaz@cedargrove.example',
        'ben.cole@cedargrove.example',
        '@cedargrove.example',
        ...extraForbidden,
    ];
    for (const line of db.logged) {
        for (const word of forbidden) {
            expect(line).not.toContain(word);
        }
    }
}

beforeEach(() => {
    locks.Reset();
    db.applications = [];
    db.reviewTeams = [
        { ID: TEAM_VISIT_1_ID, ApplicationID: APP_ID, SubjectID: SUBJECT_ID, Kind: 'Site Visit', Status: 'Active', Name: 'Cedar Grove Visit Team' },
        { ID: TEAM_VISIT_2_ID, ApplicationID: APP_ID, SubjectID: SUBJECT_ID, Kind: 'Site Visit', Status: 'Active', Name: 'Second Visit Team' },
        { ID: TEAM_DESK_ID, ApplicationID: APP_ID, SubjectID: SUBJECT_ID, Kind: 'Desk Review', Status: 'Active', Name: 'Desk Team' },
    ];
    db.sections = [
        { ID: SEC_2_ID, ProgramVersionID: VERSION_ID, Number: '2', Name: 'Safety', Description: null, Sequence: 2 },
        { ID: SEC_1_ID, ProgramVersionID: VERSION_ID, Number: '1', Name: 'Governance', Description: null, Sequence: 1 },
        { ID: SEC_ELIG_ID, ProgramVersionID: VERSION_ID, Number: '0', Name: 'Eligibility', Description: null, Sequence: 3 },
        { ID: SEC_OTHER_VER_ID, ProgramVersionID: OTHER_VERSION_ID, Number: '1', Name: 'Other', Description: null, Sequence: 1 },
    ];
    db.standards = [
        {
            ID: STD_2_ID,
            ProgramVersionID: VERSION_ID,
            SectionID: SEC_2_ID,
            Code: '4.2',
            Statement: 'Emergency drills are run on every shift.',
            Guidance: null,
            ResponseType: 'Narrative',
            AssessmentTiming: null,
            PassingScore: null,
            RubricID: null,
            IntakeMode: 'Manual',
            IsEligibility: false,
            IsNewForVersion: false,
            EvidenceHint: null,
            LineageKey: 'lin-4.2',
            Sequence: 2,
        },
        {
            ID: STD_1_ID,
            ProgramVersionID: VERSION_ID,
            SectionID: SEC_1_ID,
            Code: '1.1',
            Statement: 'Board reviews policies each year.',
            Guidance: null,
            ResponseType: 'Narrative',
            AssessmentTiming: null,
            PassingScore: null,
            RubricID: null,
            IntakeMode: 'Manual',
            IsEligibility: false,
            IsNewForVersion: false,
            EvidenceHint: null,
            LineageKey: 'lin-1.1',
            Sequence: 1,
        },
        {
            ID: STD_ELIG_ID,
            ProgramVersionID: VERSION_ID,
            SectionID: SEC_ELIG_ID,
            Code: '0.1',
            Statement: 'Organization holds an active license.',
            Guidance: null,
            ResponseType: 'Document',
            AssessmentTiming: null,
            PassingScore: null,
            RubricID: null,
            IntakeMode: 'Manual',
            IsEligibility: true,
            IsNewForVersion: false,
            EvidenceHint: null,
            LineageKey: 'lin-0.1',
            Sequence: 1,
        },
        {
            ID: STD_ASSESSMENT_ID,
            ProgramVersionID: VERSION_ID,
            SectionID: SEC_1_ID,
            Code: '1.2',
            Statement: 'Applicant completes oral assessment.',
            Guidance: null,
            ResponseType: 'Assessment',
            AssessmentTiming: 'During Review',
            PassingScore: 80,
            RubricID: null,
            IntakeMode: 'Manual',
            IsEligibility: false,
            IsNewForVersion: false,
            EvidenceHint: null,
            LineageKey: 'lin-1.2',
            Sequence: 2,
        },
        {
            ID: STD_OTHER_VER_ID,
            ProgramVersionID: OTHER_VERSION_ID,
            SectionID: SEC_OTHER_VER_ID,
            Code: '9.9',
            Statement: 'Other version standard.',
            Guidance: null,
            ResponseType: 'Narrative',
            AssessmentTiming: null,
            PassingScore: null,
            RubricID: null,
            IntakeMode: 'Manual',
            IsEligibility: false,
            IsNewForVersion: false,
            EvidenceHint: null,
            LineageKey: 'lin-9.9',
            Sequence: 1,
        },
    ];
    db.interviews = [];
    db.observations = [];
    db.siteVisitEnabled = true;
    db.clockTick = 1;
    db.idSeq = 1;
    db.savedByUser.clear();
    db.interviewQueryCount = 0;
    db.logged = [];

    seedApplication();
    sqlProvider = new FakeSqlProvider();
    interviewProvider = new FakeVisitInterviewProvider();
    VisitInterviews.Seams.OverrideProvider = interviewProvider;
    PipelineSeams.Now = () => new Date(NOW_ISO);
});

afterEach(() => {
    delete VisitInterviews.Seams.OverrideProvider;
    PipelineSeams.Now = originalNow;
    locks.Reset();
});

describe('GetVisitInterviewsServerOperation', () => {
    it('enforces access rules: staff sees all visiting teams, dual-standing gets staff, visiting reviewer sees only own team across sections, everyone else gets NOT_FOUND', async () => {
        const ivTeam1 = seedInterview({
            ReviewTeamID: TEAM_VISIT_1_ID,
            StandardID: STD_2_ID, // Section 2, outside reviewer's assigned Section 1
            PersonName: 'Rosa Diaz',
            PersonEmail: 'rosa.diaz@cedargrove.example',
        });
        const ivTeam2 = seedInterview({
            ReviewTeamID: TEAM_VISIT_2_ID,
            StandardID: STD_1_ID,
            PersonName: 'Ben Cole',
            PersonEmail: 'ben.cole@cedargrove.example',
        });
        const op = new GetVisitInterviewsServerOperation();

        const staffRes = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(staffRes.Success).toBe(true);
        const staffOut = staffRes.Output as GetVisitInterviewsOutput;
        expect(staffOut.Interviews.map((i) => i.SiteVisitInterviewID)).toEqual([ivTeam2.ID, ivTeam1.ID]);

        const dualRes = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF_AND_REVIEWER });
        expect(dualRes.Success).toBe(true);
        expect((dualRes.Output as GetVisitInterviewsOutput).Interviews).toHaveLength(2);

        const revRes = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: VISITING_REVIEWER });
        expect(revRes.Success).toBe(true);
        const revOut = revRes.Output as GetVisitInterviewsOutput;
        expect(revOut.Interviews.map((i) => i.SiteVisitInterviewID)).toEqual([ivTeam1.ID]);
        expect(revOut.Interviews[0].StandardCode).toBe('4.2');
        expect(revOut.Interviews[0].StandardStatement).toBe('Emergency drills are run on every shift.');

        for (const denied of [UNATTESTED_REVIEWER, DESK_REVIEWER, NO_TEAM_REVIEWER, COMMITTEE, APPLICANT, SIGNATORY, OTHER_ORG_STAFF]) {
            const res = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: denied });
            expect(res).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });
        }

        const missingRes = await op.Execute({ ApplicationID: RANDOM_ID }, { provider: asProvider(), user: STAFF });
        expect(missingRes).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });
    });

    it('keeps dissolved Site Visit team interviews readable for staff and for its own attested reviewers', async () => {
        db.reviewTeams[0].Status = 'Dissolved';
        const iv = seedInterview({ Status: 'Read' });
        interviewProvider.OnResults = async () => [
            { SiteVisitInterviewID: iv.ID, AnswersReference: 'ans-1', Answers: sampleAnswers() },
        ];
        const op = new GetVisitInterviewsServerOperation();

        const staffRes = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(staffRes.Success).toBe(true);
        expect((staffRes.Output as GetVisitInterviewsOutput).Interviews).toHaveLength(1);

        const revRes = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: VISITING_REVIEWER });
        expect(revRes.Success).toBe(true);
        expect((revRes.Output as GetVisitInterviewsOutput).Interviews).toHaveLength(1);
    });

    it('returns an empty list without calling the provider when there are no interviews', async () => {
        const op = new GetVisitInterviewsServerOperation();
        const res = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: VISITING_REVIEWER });
        expect(res).toEqual({ Success: true, ResultCode: 'SUCCESS', Output: { Interviews: [] } });
        expect(interviewProvider.StatesCalls).toHaveLength(0);
        expect(interviewProvider.ResultsCalls).toHaveLength(0);
    });

    it('orders by standard sequence then person name, never returns email, skips Cancelled in Results, and pairs AnswersReference from Results when newer answers arrive between States and Results', async () => {
        const ivElig = seedInterview({
            StandardID: STD_ELIG_ID,
            PersonName: 'Zara Patel',
            PersonEmail: 'zara.patel@cedargrove.example',
            Status: 'Cancelled',
        });
        const ivStd1B = seedInterview({
            StandardID: STD_1_ID,
            PersonName: 'Rosa Diaz',
            PersonEmail: 'rosa.diaz@cedargrove.example',
            Status: 'Open',
        });
        const ivStd1A = seedInterview({
            StandardID: STD_1_ID,
            PersonName: 'Ben Cole',
            PersonEmail: 'ben.cole@cedargrove.example',
            Status: 'Open',
        });
        const ivStd2 = seedInterview({
            StandardID: STD_2_ID,
            PersonName: 'Alex Kim',
            PersonEmail: 'alex.kim@cedargrove.example',
            Status: 'Read',
        });

        interviewProvider.OnStates = async () =>
            new Map([
                [ivStd1B.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ans-old' }],
                [ivStd1A.ID.toLowerCase(), { State: 'In Progress', AnswersReference: null }],
            ]);
        interviewProvider.OnResults = async () => [
            { SiteVisitInterviewID: ivStd1B.ID, AnswersReference: 'ans-new', Answers: sampleAnswers('Newer finished interview') },
            { SiteVisitInterviewID: ivStd2.ID, AnswersReference: 'ans-read', Answers: sampleAnswers('Read answers') },
        ];

        const op = new GetVisitInterviewsServerOperation();
        const res = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(res.Success).toBe(true);
        const out = res.Output as GetVisitInterviewsOutput;

        // Eligibility section (0.1) first, then Section 1 (1.1: Ben before Rosa), then Section 2 (4.2)
        expect(out.Interviews.map((i) => `${i.StandardCode}:${i.PersonName}`)).toEqual([
            '0.1:Zara Patel',
            '1.1:Ben Cole',
            '1.1:Rosa Diaz',
            '4.2:Alex Kim',
        ]);

        // Results asked once, only for non-cancelled interviews
        expect(interviewProvider.ResultsCalls).toHaveLength(1);
        expect(interviewProvider.ResultsCalls[0].sort()).toEqual([ivStd1A.ID, ivStd1B.ID, ivStd2.ID].sort());

        // Cancelled -> null answers & ref
        expect(out.Interviews[0]).toMatchObject({ Label: 'Cancelled', Answers: null, AnswersReference: null });
        // Open + In Progress -> null answers & ref
        expect(out.Interviews[1]).toMatchObject({ Label: 'In progress', Answers: null, AnswersReference: null });
        // Open + Finished -> AnswersReference comes from Results ('ans-new'), matching the newer answers
        expect(out.Interviews[2]).toMatchObject({
            Label: 'Finished',
            AnswersReference: 'ans-new',
            Answers: sampleAnswers('Newer finished interview'),
        });
        // Read -> newest finished answers
        expect(out.Interviews[3]).toMatchObject({
            Label: 'Read',
            AnswersReference: 'ans-read',
            Answers: sampleAnswers('Read answers'),
        });

        // No email anywhere in output
        const serialized = JSON.stringify(out);
        expect(serialized).not.toContain('@cedargrove.example');
        expect(serialized).not.toContain('PersonEmail');
    });

    it('keeps the earlier answers readable while a new link is out or a new interview is running', async () => {
        const sent = seedInterview({ Status: 'Open', PersonName: 'Alex Kim', PersonEmail: 'alex@cedargrove.example' });
        const running = seedInterview({ Status: 'Open', PersonName: 'Ben Cole', PersonEmail: 'ben.cole@cedargrove.example' });
        const first = seedInterview({ Status: 'Open', PersonName: 'Cara Wu', PersonEmail: 'cara@cedargrove.example' });
        interviewProvider.OnStates = async () =>
            new Map([
                [sent.ID.toLowerCase(), { State: 'Sent', AnswersReference: 'ans-sent' }],
                [running.ID.toLowerCase(), { State: 'In Progress', AnswersReference: 'ans-running' }],
                [first.ID.toLowerCase(), { State: 'Sent', AnswersReference: null }],
            ]);
        interviewProvider.OnResults = async () => [
            { SiteVisitInterviewID: sent.ID, AnswersReference: 'ans-sent', Answers: sampleAnswers('Earlier answers of Alex') },
            { SiteVisitInterviewID: running.ID, AnswersReference: 'ans-running', Answers: sampleAnswers('Earlier answers of Ben') },
        ];
        const op = new GetVisitInterviewsServerOperation();
        const res = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(res.Success).toBe(true);
        expect((res.Output as GetVisitInterviewsOutput).Interviews).toEqual([
            expect.objectContaining({
                PersonName: 'Alex Kim',
                Label: 'Sent',
                AnswersReference: 'ans-sent',
                Answers: sampleAnswers('Earlier answers of Alex'),
            }),
            expect.objectContaining({
                PersonName: 'Ben Cole',
                Label: 'In progress',
                AnswersReference: 'ans-running',
                Answers: sampleAnswers('Earlier answers of Ben'),
            }),
            expect.objectContaining({ PersonName: 'Cara Wu', Label: 'Sent', AnswersReference: null, Answers: null }),
        ]);

        interviewProvider.OnResults = async () => [];
        const missing = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(missing).toMatchObject({
            Success: false,
            ErrorMessage: 'The interviews could not be read. Try again in a few minutes.',
        });
    });

    it('fails with the unavailable sentence when Results throws or omits a finished/read interview, and logs cleanly', async () => {
        const iv = seedInterview({ Status: 'Open' });
        interviewProvider.OnStates = async () =>
            new Map([[iv.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ans-1' }]]);
        interviewProvider.OnResults = async () => {
            throw new Error('SECRET_RESULTS_ERR rosa.diaz@cedargrove.example');
        };
        const op = new GetVisitInterviewsServerOperation();
        const threw = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(threw).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'The interviews could not be read. Try again in a few minutes.',
        });
        assertLogsAreClean(['SECRET_RESULTS_ERR']);

        db.logged = [];
        interviewProvider.OnResults = async () => [];
        const missing = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(missing).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'The interviews could not be read. Try again in a few minutes.',
        });
        assertLogsAreClean();

        // Also when a Read row is omitted by Results
        db.interviews = [];
        db.logged = [];
        seedInterview({ Status: 'Read', PersonName: 'Rosa Diaz' });
        interviewProvider.OnResults = async () => [];
        const missingRead = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(missingRead).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'The interviews could not be read. Try again in a few minutes.',
        });
        assertLogsAreClean();
    });

    it('returns Status unavailable when States fails without failing the operation, and handles missing provider (Open ok, Read fails)', async () => {
        const openIv = seedInterview({ Status: 'Open', PersonName: 'Rosa Diaz' });
        interviewProvider.OnStates = async () => {
            throw new Error('SECRET_STATES_FAIL rosa.diaz@cedargrove.example');
        };
        interviewProvider.OnResults = async () => [];
        const op = new GetVisitInterviewsServerOperation();

        const statesFailed = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(statesFailed.Success).toBe(true);
        expect((statesFailed.Output as GetVisitInterviewsOutput).Interviews).toEqual([
            expect.objectContaining({
                SiteVisitInterviewID: openIv.ID,
                Label: 'Status unavailable',
                Answers: null,
                AnswersReference: null,
            }),
        ]);
        assertLogsAreClean(['SECRET_STATES_FAIL']);

        VisitInterviews.Seams.OverrideProvider = null;
        const noProviderOpen = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(noProviderOpen.Success).toBe(true);
        expect((noProviderOpen.Output as GetVisitInterviewsOutput).Interviews[0]).toMatchObject({
            Label: 'Status unavailable',
            Answers: null,
            AnswersReference: null,
        });

        seedInterview({ Status: 'Read', PersonName: 'Ben Cole', PersonEmail: 'ben.cole@cedargrove.example' });
        const noProviderRead = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(noProviderRead).toMatchObject({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: 'The interviews could not be read. Try again in a few minutes.',
        });

        // All cancelled with no provider succeeds without calling Results
        db.interviews = [];
        const cancelledOnly = seedInterview({ Status: 'Cancelled', PersonName: 'Rosa Diaz' });
        const noProviderCancelled = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(noProviderCancelled.Success).toBe(true);
        expect((noProviderCancelled.Output as GetVisitInterviewsOutput).Interviews).toEqual([
            expect.objectContaining({
                SiteVisitInterviewID: cancelledOnly.ID,
                Label: 'Cancelled',
                Answers: null,
                AnswersReference: null,
            }),
        ]);
    });

    it('refuses malformed input for GetVisitInterviews', async () => {
        const op = new GetVisitInterviewsServerOperation();
        for (const bad of [null, undefined, {}, { ApplicationID: '' }, { ApplicationID: 'not-a-uuid' }, { ApplicationID: 123 }]) {
            const res = await op.Execute(bad as never, { provider: asProvider(), user: STAFF });
            expect(res).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });
        }
    });
});

describe('MarkVisitInterviewReadServerOperation', () => {
    it('marks a Finished interview read as Staff (saved as user) and as attested visiting Reviewer (saved as system), setting ReadByUserID from caller', async () => {
        const iv1 = seedInterview({ Status: 'Open', PersonName: 'Rosa Diaz' });
        const iv2 = seedInterview({ Status: 'Open', PersonName: 'Ben Cole', PersonEmail: 'ben.cole@cedargrove.example' });
        interviewProvider.OnStates = async () =>
            new Map([
                [iv1.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ref-1' }],
                [iv2.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ref-2' }],
            ]);
        const op = new MarkVisitInterviewReadServerOperation();

        const staffRes = await op.Execute(
            { SiteVisitInterviewID: iv1.ID, AnswersReference: 'ref-1' },
            { provider: asProvider(), user: STAFF },
        );
        expect(staffRes).toEqual({ Success: true, ResultCode: 'SUCCESS', Output: { Label: 'Read' } as MarkVisitInterviewReadOutput });
        expect(db.interviews.find((r) => r.ID === iv1.ID)).toMatchObject({
            Status: 'Read',
            ReadByUserID: STAFF.ID,
            ReadAt: new Date(NOW_ISO),
        });
        expect(db.savedByUser.get(iv1.ID.toLowerCase())).toBe(STAFF.ID);

        const revRes = await op.Execute(
            { SiteVisitInterviewID: iv2.ID, AnswersReference: 'ref-2' },
            { provider: asProvider(), user: VISITING_REVIEWER },
        );
        expect(revRes).toEqual({ Success: true, ResultCode: 'SUCCESS', Output: { Label: 'Read' } });
        expect(db.interviews.find((r) => r.ID === iv2.ID)).toMatchObject({
            Status: 'Read',
            ReadByUserID: VISITING_REVIEWER.ID,
            ReadAt: new Date(NOW_ISO),
        });
        expect(db.savedByUser.get(iv2.ID.toLowerCase())).toBe(SYSTEM.ID);
    });

    it('refuses unauthorized callers identically to a missing interview, and refuses imported applications', async () => {
        const iv = seedInterview({ Status: 'Open', ReviewTeamID: TEAM_VISIT_1_ID });
        interviewProvider.OnStates = async () =>
            new Map([[iv.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ref-1' }]]);
        const op = new MarkVisitInterviewReadServerOperation();

        for (const denied of [
            OTHER_TEAM_REVIEWER,
            UNATTESTED_REVIEWER,
            DESK_REVIEWER,
            NO_TEAM_REVIEWER,
            COMMITTEE,
            APPLICANT,
            SIGNATORY,
            OTHER_ORG_STAFF,
        ]) {
            const res = await op.Execute(
                { SiteVisitInterviewID: iv.ID, AnswersReference: 'ref-1' },
                { provider: asProvider(), user: denied },
            );
            expect(res).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });
        }

        const missing = await op.Execute(
            { SiteVisitInterviewID: RANDOM_ID, AnswersReference: 'ref-1' },
            { provider: asProvider(), user: STAFF },
        );
        expect(missing).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });

        db.applications[0].IsHistorical = true;
        const imported = await op.Execute(
            { SiteVisitInterviewID: iv.ID, AnswersReference: 'ref-1' },
            { provider: asProvider(), user: STAFF },
        );
        expect(imported).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: IMPORTED_RECORD_REASON });
    });

    it('refuses non-Finished states, already-Read rows, mismatched/empty AnswersReference, and malformed inputs', async () => {
        const op = new MarkVisitInterviewReadServerOperation();

        const sentIv = seedInterview({ Status: 'Open' });
        interviewProvider.OnStates = async () =>
            new Map([[sentIv.ID.toLowerCase(), { State: 'Sent', AnswersReference: null }]]);
        expect(
            await op.Execute({ SiteVisitInterviewID: sentIv.ID, AnswersReference: 'ref-1' }, { provider: asProvider(), user: STAFF }),
        ).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: 'Only a finished interview can be marked as read.' });

        const readIv = seedInterview({ Status: 'Read', ReadByUserID: STAFF.ID, ReadAt: new Date(NOW_ISO) });
        expect(
            await op.Execute({ SiteVisitInterviewID: readIv.ID, AnswersReference: 'ref-1' }, { provider: asProvider(), user: STAFF }),
        ).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: 'Only a finished interview can be marked as read.' });

        const finIv = seedInterview({ Status: 'Open' });
        interviewProvider.OnStates = async () =>
            new Map([[finIv.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ref-newest' }]]);
        expect(
            await op.Execute({ SiteVisitInterviewID: finIv.ID, AnswersReference: 'ref-old' }, { provider: asProvider(), user: STAFF }),
        ).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: STALE_RECORD_REASON });
        expect(
            await op.Execute({ SiteVisitInterviewID: finIv.ID, AnswersReference: '   ' }, { provider: asProvider(), user: STAFF }),
        ).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: STALE_RECORD_REASON });

        interviewProvider.OnStates = async () =>
            new Map([[finIv.ID.toLowerCase(), { State: 'Finished', AnswersReference: '' }]]);
        expect(
            await op.Execute({ SiteVisitInterviewID: finIv.ID, AnswersReference: '' }, { provider: asProvider(), user: STAFF }),
        ).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: STALE_RECORD_REASON });

        for (const bad of [null, undefined, {}, { SiteVisitInterviewID: 'bad', AnswersReference: 'ref' }]) {
            const res = await op.Execute(bad as never, { provider: asProvider(), user: STAFF });
            expect(res).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });
        }
        interviewProvider.OnStates = async () =>
            new Map([[finIv.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ref-newest' }]]);
        const nonStringRef = await op.Execute(
            { SiteVisitInterviewID: finIv.ID, AnswersReference: 42 as unknown as string },
            { provider: asProvider(), user: STAFF },
        );
        expect(nonStringRef).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: STALE_RECORD_REASON });
    });

    it('refuses with STALE_RECORD_REASON when a resend commits between state check and lock, and when two people mark the same interview concurrently', async () => {
        const iv = seedInterview({ Status: 'Open' });
        interviewProvider.OnStates = async () => {
            // Simulate a Resend committing between reading the row/state and taking the transaction lock
            iv.__mj_UpdatedAt = nextUpdatedAt();
            return new Map([[iv.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ref-1' }]]);
        };
        const op = new MarkVisitInterviewReadServerOperation();
        const afterResend = await op.Execute(
            { SiteVisitInterviewID: iv.ID, AnswersReference: 'ref-1' },
            { provider: asProvider(), user: STAFF },
        );
        expect(afterResend).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: STALE_RECORD_REASON });
        expect(iv.Status).toBe('Open');

        // Two callers racing on the same interview: synchronize both before the lock so both pass pre-lock checks
        const ivRace = seedInterview({ Status: 'Open' });
        let statesBarrierCount = 0;
        let releaseBarrier!: () => void;
        const barrier = new Promise<void>((resolve) => {
            releaseBarrier = resolve;
        });
        interviewProvider.OnStates = async () => {
            statesBarrierCount += 1;
            if (statesBarrierCount === 2) {
                releaseBarrier();
            }
            await barrier;
            return new Map([[ivRace.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ref-race' }]]);
        };

        const p1 = new FakeSqlProvider();
        const p2 = new FakeSqlProvider();
        const [r1, r2] = await Promise.all([
            op.Execute({ SiteVisitInterviewID: ivRace.ID, AnswersReference: 'ref-race' }, { provider: asProvider(p1), user: STAFF }),
            op.Execute({ SiteVisitInterviewID: ivRace.ID, AnswersReference: 'ref-race' }, { provider: asProvider(p2), user: VISITING_REVIEWER }),
        ]);
        const outcomes = [r1, r2];
        expect(outcomes.filter((r) => r.Success)).toHaveLength(1);
        expect(outcomes.filter((r) => !r.Success)).toEqual([
            expect.objectContaining({ ResultCode: 'REFUSED', ErrorMessage: STALE_RECORD_REASON }),
        ]);
    });
});

describe('GetApplicationDetailServerOperation', () => {
    it('returns VisitInterviews (all including Cancelled, labelled, ordered, no answers or emails) and VisitInterviewTopics (excluding Assessment, screen order)', async () => {
        const ivCancelled = seedInterview({
            StandardID: STD_2_ID,
            PersonName: 'Ben Cole',
            PersonEmail: 'ben.cole@cedargrove.example',
            Status: 'Cancelled',
        });
        const ivFinished = seedInterview({
            StandardID: STD_1_ID,
            PersonName: 'Rosa Diaz',
            PersonEmail: 'rosa.diaz@cedargrove.example',
            Status: 'Open',
        });
        interviewProvider.OnStates = async () =>
            new Map([[ivFinished.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ref-1' }]]);
        // Provider returns Assessment standard too — must be filtered out
        interviewProvider.OnTopics = async () => [STD_2_ID, STD_ASSESSMENT_ID, STD_ELIG_ID, STD_1_ID];

        const op = new GetApplicationDetailServerOperation();
        const res = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(res.Success).toBe(true);
        const detail = res.Output as ApplicationDetail;

        expect(detail.VisitInterviews).toEqual([
            {
                SiteVisitInterviewID: ivFinished.ID,
                ReviewTeamID: TEAM_VISIT_1_ID,
                StandardID: STD_1_ID,
                StandardCode: '1.1',
                StandardStatement: 'Board reviews policies each year.',
                PersonName: 'Rosa Diaz',
                PersonTitle: 'Charge Nurse',
                DueAt: FUTURE_DUE_ISO,
                Label: 'Finished',
            },
            {
                SiteVisitInterviewID: ivCancelled.ID,
                ReviewTeamID: TEAM_VISIT_1_ID,
                StandardID: STD_2_ID,
                StandardCode: '4.2',
                StandardStatement: 'Emergency drills are run on every shift.',
                PersonName: 'Ben Cole',
                PersonTitle: 'Charge Nurse',
                DueAt: FUTURE_DUE_ISO,
                Label: 'Cancelled',
            },
        ]);
        expect(detail.VisitInterviewTopics).toEqual([
            { StandardID: STD_ELIG_ID, Code: '0.1', Statement: 'Organization holds an active license.' },
            { StandardID: STD_1_ID, Code: '1.1', Statement: 'Board reviews policies each year.' },
            { StandardID: STD_2_ID, Code: '4.2', Statement: 'Emergency drills are run on every shift.' },
        ]);
        expect(interviewProvider.ResultsCalls).toHaveLength(0);

        const serialized = JSON.stringify(detail);
        expect(serialized).not.toContain('@cedargrove.example');
        expect(serialized).not.toContain('PersonEmail');
        expect(serialized).not.toContain('AnswersReference');
    });

    it('skips TopicStandardIDs when Site Visit is disabled or no active Site Visit team exists, and still opens when Topics or States fails or no provider exists', async () => {
        const op = new GetApplicationDetailServerOperation();

        db.siteVisitEnabled = false;
        const disabledRes = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(disabledRes.Success).toBe(true);
        expect((disabledRes.Output as ApplicationDetail).VisitInterviewTopics).toEqual([]);
        expect((disabledRes.Output as ApplicationDetail).VisitInterviewTopicsUnavailable).toBe(false);
        expect(interviewProvider.TopicCalls).toHaveLength(0);
        expect(interviewProvider.StatesCalls).toHaveLength(0);

        db.siteVisitEnabled = true;
        db.reviewTeams.forEach((t) => {
            if (t.Kind === 'Site Visit') t.Status = 'Dissolved';
        });
        const noActiveTeamRes = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(noActiveTeamRes.Success).toBe(true);
        expect((noActiveTeamRes.Output as ApplicationDetail).VisitInterviewTopics).toEqual([]);
        expect(interviewProvider.TopicCalls).toHaveLength(0);

        // Restore active Site Visit team and simulate Topics + States failure
        db.reviewTeams[0].Status = 'Active';
        const openIv = seedInterview({ Status: 'Open' });
        interviewProvider.OnTopics = async () => {
            throw new Error('SECRET_TOPICS_ERR rosa.diaz@cedargrove.example');
        };
        interviewProvider.OnStates = async () => {
            throw new Error('SECRET_STATES_ERR rosa.diaz@cedargrove.example');
        };
        const failedRes = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(failedRes.Success).toBe(true);
        const failedDetail = failedRes.Output as ApplicationDetail;
        expect(failedDetail.VisitInterviewTopics).toEqual([]);
        expect(failedDetail.VisitInterviewTopicsUnavailable).toBe(true);
        expect(failedDetail.VisitInterviews).toEqual([
            expect.objectContaining({ SiteVisitInterviewID: openIv.ID, Label: 'Status unavailable' }),
        ]);
        expect(db.logged.some((line) => line.includes(VERSION_ID))).toBe(true);
        assertLogsAreClean(['SECRET_TOPICS_ERR', 'SECRET_STATES_ERR']);

        db.logged = [];
        VisitInterviews.Seams.OverrideProvider = null;
        const noProvRes = await op.Execute({ ApplicationID: APP_ID }, { provider: asProvider(), user: STAFF });
        expect(noProvRes.Success).toBe(true);
        expect((noProvRes.Output as ApplicationDetail).VisitInterviewTopics).toEqual([]);
        expect((noProvRes.Output as ApplicationDetail).VisitInterviewTopicsUnavailable).toBe(false);
        expect((noProvRes.Output as ApplicationDetail).VisitInterviews[0].Label).toBe('Status unavailable');
    });
});

describe('GetMySubjectsServerOperation', () => {
    it('returns only { PersonName, Finished } without Cancelled, batches one rows read and one States call across all applications, and maps every state accurately', async () => {
        seedApplication({ ID: APP_2_ID });

        const ivRead = seedInterview({ ApplicationID: APP_ID, PersonName: 'Alex Kim', PersonEmail: 'alex@cedargrove.example', Status: 'Read' });
        const ivFinished = seedInterview({ ApplicationID: APP_ID, PersonName: 'Ben Cole', PersonEmail: 'ben.cole@cedargrove.example', Status: 'Open' });
        const ivSent = seedInterview({ ApplicationID: APP_ID, PersonName: 'Cara Wu', PersonEmail: 'cara@cedargrove.example', Status: 'Open' });
        const ivPastDue = seedInterview({ ApplicationID: APP_ID, PersonName: 'Dan Ray', PersonEmail: 'dan@cedargrove.example', Status: 'Open', DueAt: new Date(PAST_DUE_ISO) });
        const ivUnavailable = seedInterview({ ApplicationID: APP_2_ID, PersonName: 'Eva Moss', PersonEmail: 'eva@cedargrove.example', Status: 'Open' });
        const ivInProgress = seedInterview({ ApplicationID: APP_2_ID, PersonName: 'Fay Lee', PersonEmail: 'fay@cedargrove.example', Status: 'Open' });
        const ivNotSent = seedInterview({ ApplicationID: APP_2_ID, PersonName: 'Gus Hale', PersonEmail: 'gus@cedargrove.example', Status: 'Open' });
        const ivSending = seedInterview({ ApplicationID: APP_2_ID, PersonName: 'Hana Cho', PersonEmail: 'hana@cedargrove.example', Status: 'Open' });
        const ivScoring = seedInterview({ ApplicationID: APP_2_ID, PersonName: 'Ian Park', PersonEmail: 'ian@cedargrove.example', Status: 'Open' });
        const ivFailed = seedInterview({ ApplicationID: APP_2_ID, PersonName: 'Joy Bell', PersonEmail: 'joy@cedargrove.example', Status: 'Open' });
        seedInterview({ ApplicationID: APP_ID, PersonName: 'Cancelled Person', PersonEmail: 'cancelled@cedargrove.example', Status: 'Cancelled' });

        interviewProvider.OnStates = async () =>
            new Map([
                [ivFinished.ID.toLowerCase(), { State: 'Finished', AnswersReference: 'ref-1' }],
                [ivSent.ID.toLowerCase(), { State: 'Sent', AnswersReference: null }],
                [ivPastDue.ID.toLowerCase(), { State: 'Sent', AnswersReference: null }],
                [ivUnavailable.ID.toLowerCase(), { State: 'Unknown', AnswersReference: null }],
                [ivInProgress.ID.toLowerCase(), { State: 'In Progress', AnswersReference: null }],
                [ivNotSent.ID.toLowerCase(), { State: 'Not Sent', AnswersReference: null }],
                [ivSending.ID.toLowerCase(), { State: 'Sending', AnswersReference: null }],
                [ivScoring.ID.toLowerCase(), { State: 'Scoring', AnswersReference: null }],
                [ivFailed.ID.toLowerCase(), { State: 'Failed', AnswersReference: null }],
            ]);

        const op = new GetMySubjectsServerOperation();
        const res = await op.Execute({}, { provider: asProvider(), user: APPLICANT });
        expect(res.Success).toBe(true);
        const out = res.Output as GetMySubjectsOutput;

        expect(db.interviewQueryCount).toBe(1);
        expect(interviewProvider.StatesCalls).toHaveLength(1);
        expect(interviewProvider.StatesCalls[0].sort()).toEqual(
            [ivFinished.ID, ivSent.ID, ivPastDue.ID, ivUnavailable.ID, ivInProgress.ID, ivNotSent.ID, ivSending.ID, ivScoring.ID, ivFailed.ID].sort(),
        );
        expect(interviewProvider.ResultsCalls).toHaveLength(0);

        const app1 = out.Subjects[0].Applications.find((a) => a.ApplicationID === APP_ID)!;
        const app2 = out.Subjects[0].Applications.find((a) => a.ApplicationID === APP_2_ID)!;
        expect(app1.VisitInterviews).toEqual([
            { PersonName: 'Alex Kim', Finished: true },
            { PersonName: 'Ben Cole', Finished: true },
            { PersonName: 'Cara Wu', Finished: false },
            { PersonName: 'Dan Ray', Finished: false },
        ]);
        expect(app2.VisitInterviews).toEqual([
            { PersonName: 'Eva Moss', Finished: null },
            { PersonName: 'Fay Lee', Finished: false },
            { PersonName: 'Gus Hale', Finished: false },
            { PersonName: 'Hana Cho', Finished: false },
            { PersonName: 'Ian Park', Finished: false },
            { PersonName: 'Joy Bell', Finished: false },
        ]);

        // Exact keys only — no email, no standard, no answer, no label, no interview ID
        for (const app of [app1, app2]) {
            for (const item of app.VisitInterviews ?? []) {
                expect(Object.keys(item).sort()).toEqual(['Finished', 'PersonName']);
            }
        }
        const serialized = JSON.stringify(out);
        expect(serialized).not.toContain('@cedargrove.example');
        expect(serialized).not.toContain(STD_2_ID);
        expect(serialized).not.toContain('4.2');
        expect(serialized).not.toContain(ivRead.ID);
        expect(serialized).not.toContain('Cancelled Person');
    });

    it('skips States when no interview rows exist, and returns Finished: null when States throws', async () => {
        const op = new GetMySubjectsServerOperation();
        const emptyRes = await op.Execute({}, { provider: asProvider(), user: APPLICANT });
        expect(emptyRes.Success).toBe(true);
        expect((emptyRes.Output as GetMySubjectsOutput).Subjects[0].Applications[0].VisitInterviews).toEqual([]);
        expect(interviewProvider.StatesCalls).toHaveLength(0);

        seedInterview({ Status: 'Open', PersonName: 'Rosa Diaz' });
        interviewProvider.OnStates = async () => {
            throw new Error('SECRET_MY_SUBJECTS_ERR rosa.diaz@cedargrove.example');
        };
        const failedRes = await op.Execute({}, { provider: asProvider(), user: APPLICANT });
        expect(failedRes.Success).toBe(true);
        expect((failedRes.Output as GetMySubjectsOutput).Subjects[0].Applications[0].VisitInterviews).toEqual([
            { PersonName: 'Rosa Diaz', Finished: null },
        ]);
        assertLogsAreClean(['SECRET_MY_SUBJECTS_ERR']);
    });
});

describe('PostObservationServerOperation — visiting-team interview scope', () => {
    it('allows a new note by an attested visiting-team reviewer outside their sections when their team has an Open or Read interview on that standard', async () => {
        seedInterview({ ReviewTeamID: TEAM_VISIT_1_ID, StandardID: STD_2_ID, Status: 'Open' });
        const op = new PostObservationServerOperation();

        const openRes = await op.Execute(
            { ApplicationID: APP_ID, StandardID: STD_2_ID, Body: 'Staff on night shift described a different drill schedule.' },
            { provider: asProvider(), user: VISITING_REVIEWER },
        );
        expect(openRes.Success).toBe(true);
        expect((openRes.Output as ObservationView).Body).toContain('night shift');
        expect(db.observations).toHaveLength(1);
        expect(db.observations[0].StandardID).toBe(STD_2_ID);

        db.interviews[0].Status = 'Read';
        const readRes = await op.Execute(
            { ApplicationID: APP_ID, StandardID: STD_2_ID, Body: 'Follow-up note after marking read.' },
            { provider: asProvider(), user: VISITING_REVIEWER },
        );
        expect(readRes.Success).toBe(true);
        expect(db.observations).toHaveLength(2);
    });

    it('refuses with the exact NOT_FOUND_REASON when only Cancelled interview, another team interview, reply, unattested reviewer, Desk Review team, or another version standard', async () => {
        const op = new PostObservationServerOperation();

        // 1. Only a Cancelled interview on STD_2_ID for reviewer's team
        seedInterview({ ReviewTeamID: TEAM_VISIT_1_ID, StandardID: STD_2_ID, Status: 'Cancelled' });
        const cancelledOnly = await op.Execute(
            { ApplicationID: APP_ID, StandardID: STD_2_ID, Body: 'Note on cancelled only' },
            { provider: asProvider(), user: VISITING_REVIEWER },
        );
        expect(cancelledOnly).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });

        // 2. Another team's Open interview on STD_2_ID
        seedInterview({ ReviewTeamID: TEAM_VISIT_2_ID, StandardID: STD_2_ID, Status: 'Open', PersonEmail: 'other@cedargrove.example' });
        const otherTeam = await op.Execute(
            { ApplicationID: APP_ID, StandardID: STD_2_ID, Body: 'Note on other team interview' },
            { provider: asProvider(), user: VISITING_REVIEWER },
        );
        expect(otherTeam).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });

        // 3. Active interview on STD_2_ID for TEAM_VISIT_1_ID, but this is a REPLY (not a new note)
        seedInterview({ ReviewTeamID: TEAM_VISIT_1_ID, StandardID: STD_2_ID, Status: 'Open', PersonEmail: 'active@cedargrove.example' });
        db.observations.push({
            ID: PARENT_OBS_ID,
            ApplicationID: APP_ID,
            SubjectID: SUBJECT_ID,
            StandardID: STD_2_ID,
            AuthorType: 'Human',
            AuthorUserID: STAFF.ID,
            AuthorUser: 'Staff',
            AgentName: null,
            ObservationType: 'Comment',
            Severity: 'Low',
            Confidence: null,
            Body: 'Parent note on section 2',
            Reasoning: null,
            Lane: 'Internal',
            Status: 'Open',
            ParentObservationID: null,
            IsBoardAction: false,
            IsAutomatedResult: false,
            IsImported: false,
            IsSuperseded: false,
            ReviewRunID: null,
            EvaluationRunID: null,
            EvidenceDocumentID: null,
            Excerpt: null,
            StartOffset: null,
            EndOffset: null,
            ExpectedValue: null,
            FoundValue: null,
            __mj_CreatedAt: new Date(NOW_ISO),
        });
        const replyRes = await op.Execute(
            { ApplicationID: APP_ID, StandardID: STD_2_ID, ParentObservationID: PARENT_OBS_ID, Body: 'Reply outside sections' },
            { provider: asProvider(), user: VISITING_REVIEWER },
        );
        expect(replyRes).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });

        // 4. Reviewer who has not attested (even though on TEAM_VISIT_1_ID with Open interview)
        const unattested = await op.Execute(
            { ApplicationID: APP_ID, StandardID: STD_2_ID, Body: 'Unattested note' },
            { provider: asProvider(), user: UNATTESTED_REVIEWER },
        );
        expect(unattested).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });

        // 5. Desk Review team (even if an interview row somehow referenced it)
        seedInterview({ ReviewTeamID: TEAM_DESK_ID, StandardID: STD_2_ID, Status: 'Open', PersonEmail: 'desk@cedargrove.example' });
        const deskRes = await op.Execute(
            { ApplicationID: APP_ID, StandardID: STD_2_ID, Body: 'Desk team note' },
            { provider: asProvider(), user: DESK_REVIEWER },
        );
        expect(deskRes).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });

        // 6. Standard belonging to another program version (even if an interview row referenced it)
        seedInterview({ ReviewTeamID: TEAM_VISIT_1_ID, StandardID: STD_OTHER_VER_ID, Status: 'Open', PersonEmail: 'otherver@cedargrove.example' });
        const otherVerRes = await op.Execute(
            { ApplicationID: APP_ID, StandardID: STD_OTHER_VER_ID, Body: 'Other version standard note' },
            { provider: asProvider(), user: VISITING_REVIEWER },
        );
        expect(otherVerRes).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON });
    });
});
