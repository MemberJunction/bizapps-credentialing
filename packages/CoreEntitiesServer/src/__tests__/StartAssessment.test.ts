import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { DatabaseProviderStub } from '@memberjunction/unit-testing';
import type { AssessmentSessionState, StartAssessmentInput, StartAssessmentOutput } from '@mj-biz-apps/credentialing-core';
import { MakeUser } from './support/TestDoubles.js';

const APP = 'A0000000-0000-0000-0000-00000000000A';
const STD = 'B0000000-0000-0000-0000-00000000000B';
const VERSION = 'C0000000-0000-0000-0000-00000000000C';
const RANDOM = 'D0000000-0000-0000-0000-00000000000D';
const NOT_FOUND_SENTENCE = 'Record not found.';
const LINK: StartAssessmentOutput = { Url: 'https://api.example.test/interview?ct=secret', ExpiresAt: '2026-12-24T00:00:00.000Z', ReturnWithinMinutes: 10 };

const CANDIDATE = MakeUser('candidate', 'candidate@example.test', ['Credentialing Applicant']);
const OTHER = MakeUser('other', 'other@example.test', ['Credentialing Applicant']);
const STAFF = MakeUser('staff', 'staff@example.test', ['Credentialing Staff']);
const BOTH = MakeUser('both', 'both@example.test', ['Credentialing Staff', 'Credentialing Applicant']);
const SYSTEM = MakeUser('system', 'system@example.test');

interface ViewParams { EntityName: string; ExtraFilter: string }

const state = { status: 'In Review', historical: false, responseType: 'Assessment', timing: 'During Review' as string | null, results: 0, readFails: false };
const logged: string[] = [];

vi.mock('@memberjunction/core', async (importOriginal) => {
    const { UserInfo, UserRoleInfo, EntityInfo, ProviderBase, DatabaseProviderBase } = await importOriginal<typeof import('@memberjunction/core')>();
    class RemoteOperationError extends Error {
        constructor(public Code: string, message: string) { super(message); }
    }
    interface Result { Success: boolean; ResultCode: string; ErrorMessage?: string; Output?: object }
    abstract class BaseRemotableOperation {
        protected abstract Authorize(input: object, user: UserInfo): Promise<boolean>;
        protected abstract InternalExecute(input: object, provider: object, user: UserInfo): Promise<object>;
        async Execute(input: object, options: { provider: object; user: UserInfo }): Promise<Result> {
            if (!(await this.Authorize(input, options.user))) return { Success: false, ResultCode: 'FORBIDDEN', ErrorMessage: 'Not authorized' };
            try {
                return { Success: true, ResultCode: 'SUCCESS', Output: await this.InternalExecute(input, options.provider, options.user) };
            } catch (err) {
                return { Success: false, ResultCode: err instanceof RemoteOperationError ? err.Code : 'EXECUTION_ERROR', ErrorMessage: err instanceof Error ? err.message : String(err) };
            }
        }
    }
    const answer = (p: ViewParams) => {
        if (state.readFails) return { Success: false, ErrorMessage: 'the database went away', Results: [] };
        if (/Standards$/.test(p.EntityName)) {
            const hit = p.ExtraFilter.includes(STD) && p.ExtraFilter.includes(VERSION);
            return { Success: true, Results: hit ? [{ ID: STD, ResponseType: state.responseType, AssessmentTiming: state.timing }] : [] };
        }
        return { Success: true, Results: Array.from({ length: state.results }, (_, i) => ({ ID: `result-${i}` })) };
    };
    const RunView = { FromMetadataProvider: () => ({ RunViews: async (params: ViewParams[]) => params.map(answer) }) };
    return {
        BaseRemotableOperation, DatabaseProviderBase, ProviderBase, UserInfo, UserRoleInfo, EntityInfo, RemoteOperationError, RunView,
        LogError: (message: string) => { logged.push(message); },
    };
});

vi.mock('../guards/SystemUser.js', () => ({ SystemUser: { Get: () => SYSTEM } }));

vi.mock('../guards/SubjectAccess.js', async () => {
    const { RemoteOperationError } = await import('@memberjunction/core');
    return {
        SubjectAccess: {
            /** The caller's row filter: the candidate and organization staff read the application; nobody else does. */
            async Application(id: string, _p: object, user: UserInfo) {
                if (id !== APP || user.ID === OTHER.ID) throw new RemoteOperationError('REFUSED', NOT_FOUND_SENTENCE);
                return { Application: { ID: APP, ProgramVersionID: VERSION, Status: state.status, IsHistorical: state.historical }, Subject: { ID: 'subject' } };
            },
            async ActorFor(user: UserInfo) {
                return user.ID === CANDIDATE.ID ? 'Applicant' : 'Staff';
            },
        },
    };
});

const { StartAssessmentServerOperation } = await import('../operations/StartAssessmentServerOperation.js');
const { OperationSupport } = await import('../operations/OperationSupport.js');
const { AssessmentSessions, BaseAssessmentSessionProvider } = await import('../assessments/BaseAssessmentSessionProvider.js');

class FakeSessions extends BaseAssessmentSessionProvider {
    public Started: StartAssessmentInput[] = [];
    public constructor(private readonly states: () => ReadonlyMap<string, AssessmentSessionState>) { super(); }
    public async States(): Promise<ReadonlyMap<string, AssessmentSessionState>> { return this.states(); }
    public OnStart: () => void = () => undefined;
    public async Start(input: StartAssessmentInput): Promise<StartAssessmentOutput> {
        this.Started.push(input);
        this.OnStart();
        return LINK;
    }
    public async ReviewReferences(): Promise<ReadonlyMap<string, string>> { return new Map([...this.states().keys()].map((id) => [id, 'review-1'])); }
}

const provider: IMetadataProvider = new DatabaseProviderStub();
let sessions: FakeSessions;

function run(user: UserInfo = CANDIDATE, input: StartAssessmentInput = { ApplicationID: APP, StandardID: STD, Continue: true }) {
    return new StartAssessmentServerOperation().Execute(input, { provider, user });
}

beforeEach(() => {
    Object.assign(state, { status: 'In Review', historical: false, responseType: 'Assessment', timing: 'During Review', results: 0, readFails: false });
    logged.length = 0;
    sessions = new FakeSessions(() => new Map([[STD.toLowerCase(), 'Ready']]));
    AssessmentSessions.Seams.OverrideProvider = sessions;
});
afterEach(() => { delete AssessmentSessions.Seams.OverrideProvider; });

describe('Credentialing.StartAssessment', () => {
    it("gives the application's own candidate the link", async () => {
        const result = await run();
        expect(result.Output).toEqual(LINK);
        expect(sessions.Started).toEqual([{ ApplicationID: APP, StandardID: STD, Continue: true }]);
    });

    it.each([
        ['staff who also hold the applicant role', BOTH, APP, STD],
        ['another applicant', OTHER, APP, STD],
        ['a random application', CANDIDATE, RANDOM, STD],
        ['a random standard', CANDIDATE, APP, RANDOM],
        ['a malformed standard', CANDIDATE, APP, "x' OR 1=1 --"],
    ])('answers %s with the same not-found refusal and starts nothing', async (_who, user, applicationID, standardID) => {
        const result = await run(user, { ApplicationID: applicationID, StandardID: standardID, Continue: false });
        expect(result.Success).toBe(false);
        expect(result.ErrorMessage).toBe(NOT_FOUND_SENTENCE);
        expect(sessions.Started).toEqual([]);
    });

    it('forbids staff', async () => {
        expect((await run(STAFF)).ResultCode).toBe('FORBIDDEN');
        expect(sessions.Started).toEqual([]);
    });

    it('refuses at the wrong stage, with a result recorded, and when finished', async () => {
        state.status = 'Committee';
        expect((await run()).ErrorMessage).toBe('This assessment is not open at this stage of the application.');
        state.status = 'In Review';
        state.results = 1;
        expect((await run()).ErrorMessage).toBe('This assessment already has a result.');
        state.results = 0;
        AssessmentSessions.Seams.OverrideProvider = sessions = new FakeSessions(() => new Map([[STD.toLowerCase(), 'Awaiting Review']]));
        expect((await run()).ErrorMessage).toBe('You have finished this assessment. Staff are reviewing it.');
        expect(sessions.Started).toEqual([]);
    });

    it('says so when the standard is answered in the application, not taken as an assessment', async () => {
        state.responseType = 'Narrative';
        expect((await run()).ErrorMessage).toBe('This standard is not an assessment.');
        expect(sessions.Started).toEqual([]);
    });

    it('says the assessment is not ready when nothing runs it, or no invitation went out', async () => {
        AssessmentSessions.Seams.OverrideProvider = null;
        expect((await run()).ErrorMessage).toBe('This assessment is not ready to take online yet.');
        AssessmentSessions.Seams.OverrideProvider = new FakeSessions(() => new Map());
        expect((await run()).ErrorMessage).toBe('This assessment is not ready to take online yet.');
    });

    it('lets the applicant back into one in progress', async () => {
        AssessmentSessions.Seams.OverrideProvider = new FakeSessions(() => new Map([[STD.toLowerCase(), 'In Progress']]));
        expect((await run()).Output).toEqual(LINK);
    });

    it("logs an assessment system's own error, and tells the applicant what to do instead of showing it", async () => {
        const sentence = "This assessment could not be opened. Try again; if it keeps happening, tell the program's staff.";
        sessions.OnStart = () => { throw new Error('service user svc@example.test is missing'); };
        expect(await run()).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: sentence });
        AssessmentSessions.Seams.OverrideProvider = new FakeSessions(() => { throw new Error('sessions unavailable'); });
        expect(await run()).toMatchObject({ Success: false, ResultCode: 'REFUSED', ErrorMessage: sentence });
        expect(logged).toEqual([
            `Opening the assessment of standard ${STD} on application ${APP} failed: service user svc@example.test is missing`,
            `Opening the assessment of standard ${STD} on application ${APP} failed: sessions unavailable`,
        ]);
    });

    it('passes on a refusal the assessment system wrote for the applicant', async () => {
        sessions.OnStart = () => OperationSupport.Refuse('No attempts are left.');
        expect((await run()).ErrorMessage).toBe('No attempts are left.');
        expect(logged).toEqual([]);
    });

    it('fails, rather than treating it as empty, when a read fails', async () => {
        state.readFails = true;
        const result = await run();
        expect(result.ResultCode).toBe('EXECUTION_ERROR');
        expect(result.ErrorMessage).toContain('the database went away');
    });
});

describe('AssessmentSessions.StatesForScreen', () => {
    it('returns the provider states, and none without a provider', async () => {
        expect([...(await AssessmentSessions.StatesForScreen(APP, provider))]).toEqual([[STD.toLowerCase(), 'Ready']]);
        AssessmentSessions.Seams.OverrideProvider = null;
        expect((await AssessmentSessions.StatesForScreen(APP, provider)).size).toBe(0);
    });

    it('logs a failed read and offers no start, so the application still opens', async () => {
        AssessmentSessions.Seams.OverrideProvider = new FakeSessions(() => { throw new Error('sessions unavailable'); });
        expect((await AssessmentSessions.StatesForScreen(APP, provider)).size).toBe(0);
        expect(logged).toEqual([`Reading the online assessments of application ${APP} failed: sessions unavailable`]);
    });
});

describe('AssessmentSessions.ReviewsForScreen', () => {
    it('lists each finished assessment staff can open, and none without a provider', async () => {
        expect(await AssessmentSessions.ReviewsForScreen(APP, provider)).toEqual([{ StandardID: STD.toLowerCase(), Reference: 'review-1' }]);
        AssessmentSessions.Seams.OverrideProvider = null;
        expect(await AssessmentSessions.ReviewsForScreen(APP, provider)).toEqual([]);
    });

    it('logs a failed read and lists none, so the application still opens', async () => {
        AssessmentSessions.Seams.OverrideProvider = new FakeSessions(() => { throw new Error('reviews unavailable'); });
        expect(await AssessmentSessions.ReviewsForScreen(APP, provider)).toEqual([]);
        expect(logged).toEqual([`Reading the finished assessments of application ${APP} failed: reviews unavailable`]);
    });
});
