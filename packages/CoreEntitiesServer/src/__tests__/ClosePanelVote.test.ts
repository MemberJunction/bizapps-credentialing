import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { DatabaseProviderStub } from '@memberjunction/unit-testing';
import { NOT_FOUND_REASON, PanelVoteRules, type PanelVoteStatus } from '@mj-biz-apps/credentialing-core';
import { MakeUser } from './support/TestDoubles.js';

const APP = 'A0000000-0000-0000-0000-00000000000A';
const VOTE = 'B0000000-0000-0000-0000-00000000000B';
const OLD_VOTE = 'C0000000-0000-0000-0000-00000000000C';
const STAFF = MakeUser('staff', 'staff@example.test', ['Credentialing Staff']);
const CONFLICTED = MakeUser('conflicted', 'conflicted@example.test', ['Credentialing Staff']);
const FOREIGN = MakeUser('foreign', 'foreign@example.test', ['Credentialing Staff']);
const MEMBER = MakeUser('member', 'member@example.test', ['Credentialing Committee']);
const SYSTEM = MakeUser('system', 'system@example.test');

const state = { appStatus: 'Committee', historical: false, vote: 'Open' as PanelVoteStatus, votes: 1, readFails: false };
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
    const RunView = {
        FromMetadataProvider: () => ({
            RunView: async () => state.readFails
                ? { Success: false, ErrorMessage: 'the database went away', Results: [] }
                : { Success: true, Results: state.votes === 0 ? [] : [{ ID: VOTE, ExternalElectionID: 'election-1', Status: state.vote }] },
        }),
    };
    return {
        BaseRemotableOperation, DatabaseProviderBase, ProviderBase, UserInfo, UserRoleInfo, EntityInfo, RemoteOperationError, RunView,
        LogError: (message: string) => { logged.push(message); },
    };
});

vi.mock('../guards/SystemUser.js', () => ({ SystemUser: { Get: () => SYSTEM } }));
vi.mock('../guards/ReviewAccess.js', async () => {
    const { OperationSupport } = await import('../operations/OperationSupport.js');
    return {
        ReviewAccess: {
            async Application(id: string, _p: object, user: UserInfo) {
                if (id !== APP || user.ID === FOREIGN.ID) OperationSupport.Refuse(NOT_FOUND_REASON);
                return { Application: { ID: APP, Status: state.appStatus, IsHistorical: state.historical }, Subject: { ID: 'subject' }, Version: { DecisionMode: 'Panel Vote' }, Standings: [{ Audience: user.ID === MEMBER.ID ? 'Committee' : 'Staff' }] };
            },
            Require(access: { Standings: Array<{ Audience: string }> }, audience: string) {
                if (!access.Standings.some((s) => s.Audience === audience)) OperationSupport.Refuse(NOT_FOUND_REASON);
            },
            ConflictedUserIDs: async () => new Set([CONFLICTED.ID.toLowerCase()]),
        },
    };
});

const { ClosePanelVoteServerOperation } = await import('../operations/ClosePanelVoteServerOperation.js');
const { PanelVotes } = await import('../panel/PanelVotes.js');
const { BasePanelVoteProvider } = await import('../panel/BasePanelVoteProvider.js');
const { OperationSupport } = await import('../operations/OperationSupport.js');

class FakePanel extends BasePanelVoteProvider {
    public readonly Name = 'Fake';
    public Closed: Array<{ ElectionID: string; Caller: UserInfo }> = [];
    public OnClose: () => void = () => { state.vote = 'Passed'; };
    public TurnoutFails = false;
    public async Open() { return { ExternalElectionID: 'election-1' }; }
    public async Void() { return; }
    public async Turnout() {
        if (this.TurnoutFails) throw new Error('poll book unavailable');
        return { Cast: 2, Eligible: 3 };
    }
    public async CloseAndCertify(electionID: string, caller: UserInfo) {
        this.Closed.push({ ElectionID: electionID, Caller: caller });
        this.OnClose();
    }
}

const provider: IMetadataProvider = new DatabaseProviderStub();
let panel: FakePanel;

function close(user: UserInfo = STAFF, input = { ApplicationID: APP, PanelVoteID: VOTE }) {
    return new ClosePanelVoteServerOperation().Execute(input, { provider, user });
}

beforeEach(() => {
    Object.assign(state, { appStatus: 'Committee', historical: false, vote: 'Open', votes: 1, readFails: false });
    logged.length = 0;
    panel = new FakePanel();
    PanelVotes.Seams.OverrideProvider = panel;
});

describe('Credentialing.ClosePanelVote', () => {
    it('closes the vote as the caller and returns the recorded result', async () => {
        expect((await close()).Output).toEqual({ Result: 'Passed' });
        expect(panel.Closed).toEqual([{ ElectionID: 'election-1', Caller: STAFF }]);
    });

    it('is for staff of the organization: anyone else is told the application was not found, or is not authorized', async () => {
        expect((await close(FOREIGN)).ErrorMessage).toBe(NOT_FOUND_REASON);
        expect((await close(MEMBER)).Success).toBe(false);
        expect((await close(STAFF, { ApplicationID: VOTE, PanelVoteID: VOTE })).ErrorMessage).toBe(NOT_FOUND_REASON);
        expect(panel.Closed).toEqual([]);
    });

    it('refuses staff who have a conflict with the applicant', async () => {
        expect((await close(CONFLICTED)).ErrorMessage).toBe(PanelVoteRules.ConflictedStaffReason);
        expect(panel.Closed).toEqual([]);
    });

    it("refuses a vote that is not the application's current one, or does not exist", async () => {
        expect((await close(STAFF, { ApplicationID: APP, PanelVoteID: OLD_VOTE })).ErrorMessage).toBe(PanelVoteRules.NotCurrentReason);
        state.votes = 0;
        expect((await close()).ErrorMessage).toBe(PanelVoteRules.NotCurrentReason);
        expect(panel.Closed).toEqual([]);
    });

    it('refuses once the application has left the committee, and a historical one', async () => {
        state.appStatus = 'Decided';
        expect((await close()).ErrorMessage).toBe(PanelVoteRules.LeftCommitteeReason);
        Object.assign(state, { appStatus: 'Committee', historical: true });
        expect((await close()).ErrorMessage).toBe(PanelVoteRules.LeftCommitteeReason);
        expect(panel.Closed).toEqual([]);
    });

    it('returns the result already recorded, without closing again', async () => {
        state.vote = 'Failed';
        expect((await close()).Output).toEqual({ Result: 'Failed' });
        expect(panel.Closed).toEqual([]);
    });

    it("logs the voting system's own error, and tells staff what to do instead of showing it", async () => {
        panel.OnClose = () => { throw new Error('poll book unavailable'); };
        expect(await close()).toMatchObject({
            Success: false, ResultCode: 'REFUSED', ErrorMessage: 'The vote could not be closed. Try again; if it keeps happening, tell an administrator.',
        });
        expect(logged).toEqual([`Closing panel vote ${VOTE} failed: poll book unavailable`]);
    });

    it("carries the voting system's reason, and never reports a result that was not recorded", async () => {
        panel.OnClose = () => OperationSupport.Refuse('The challenge window has not ended yet.');
        expect(await close()).toMatchObject({ Success: false, ErrorMessage: 'The challenge window has not ended yet.' });
        panel.OnClose = () => undefined;
        expect(await close()).toMatchObject({ Success: false, ResultCode: 'EXECUTION_ERROR' });
    });
});

describe('PanelVotes.ForStaff', () => {
    const detail = () => PanelVotes.ForStaff({ ApplicationID: APP, DecisionMode: 'Panel Vote' }, provider);

    it('gives the open vote and its turnout only', async () => {
        expect(await detail()).toEqual({ PanelVoteID: VOTE, Status: 'Open', Turnout: { Cast: 2, Eligible: 3 } });
    });

    it('is null without panel votes or before one opens, and has no turnout once decided', async () => {
        expect(await PanelVotes.ForStaff({ ApplicationID: APP, DecisionMode: 'Passive Window' }, provider)).toBeNull();
        state.vote = 'Passed';
        expect(await detail()).toEqual({ PanelVoteID: VOTE, Status: 'Passed', Turnout: null });
        state.votes = 0;
        expect(await detail()).toBeNull();
    });

    it('still opens the application when turnout cannot be read; a failed read of the vote itself fails', async () => {
        panel.TurnoutFails = true;
        expect(await detail()).toEqual({ PanelVoteID: VOTE, Status: 'Open', Turnout: null });
        expect(logged).toEqual([`Reading the turnout of panel vote ${VOTE} failed: poll book unavailable`]);
        state.readFails = true;
        await expect(detail()).rejects.toThrow('the database went away');
    });
});
