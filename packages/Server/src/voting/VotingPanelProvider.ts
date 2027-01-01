import { DatabaseProviderBase, LogError, RunInEntityTransaction, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import {
    AuthoringLock,
    BasePanelVoteProvider,
    COMMON_PEOPLE_ENTITY,
    OperationSupport,
    PersonUserLink,
    QuoteSql,
    SystemUser,
    type PanelVoteOpenInput,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { VotingEngineBase } from '@mj-biz-apps/voting-engine-base';
import { IsTerminal, type mjBizAppsVotingElectionEntity, type VotingCreateElectionInput } from '@mj-biz-apps/voting-entities';
import {
    CertificationEngine,
    ElectionAdministrationEngine,
    IsFailure,
    ResultsEngine,
    TallyEngine,
    VotingAuthorization,
    type EngineResult,
    type VotingContext,
} from '@mj-biz-apps/voting-server';
import {
    CREDENTIALING_PANEL_ELECTION_TYPE,
    IDEMPOTENCY_KEY,
    MapPanelThreshold,
    PanelElectionName,
    ReadIdempotencyKey,
    RosterFilter,
} from './PanelVoteMapping.js';

const ELECTIONS_ENTITY = 'MJ_BizApps_Voting: Elections';
const ANCHORS_ENTITY = 'MJ_BizApps_Voting: Election Anchors';

/** The election columns {@link VotingPanelProvider} reads to find an election it opened earlier. */
type ElectionHeader = Pick<mjBizAppsVotingElectionEntity, 'ID' | 'Status' | 'Configuration'>;

/** Statuses from which `OpenElection` moves an election to Open. */
const OPENABLE: ReadonlySet<ElectionHeader['Status']> = new Set<ElectionHeader['Status']>(['Draft', 'Nominations', 'Ready']);

/** Runs `work` while holding the panel-vote open lock of one application and idempotency key. */
export type OpenLockRunner = <T>(input: Pick<PanelVoteOpenInput, 'ApplicationID' | 'IdempotencyKey'>, work: () => Promise<T>, ctx: VotingContext) => Promise<T>;

/** The steps that take an open election to a certified one. */
export interface PanelClosingSteps {
    Close: (electionID: string, ctx: VotingContext) => Promise<EngineResult<{ Status: string }>>;
    Tally: (electionID: string, ctx: VotingContext) => Promise<EngineResult<{ Status: string }>>;
    Certify: (electionID: string, ctx: VotingContext) => Promise<EngineResult<{ Status: string }>>;
}

const CLOSING_STEPS: PanelClosingSteps = {
    Close: (electionID, ctx) => ElectionAdministrationEngine.Instance.CloseElection(electionID, ctx),
    Tally: (electionID, ctx) => TallyEngine.Instance.Tally(electionID, undefined, ctx),
    Certify: (electionID, ctx) => CertificationEngine.Instance.Certify(electionID, undefined, ctx),
};

/** The step that moves an election on from each status, in order. */
const NEXT_STEP: ReadonlyArray<{ From: ElectionHeader['Status']; Step: keyof PanelClosingSteps }> = [
    { From: 'Open', Step: 'Close' },
    { From: 'Closed', Step: 'Tally' },
    { From: 'Tallied', Step: 'Certify' },
];

/** Test seam: replaces the Voting engine calls (unit tests run without a database). */
export interface VotingPanelProviderSeams {
    UnderOpenLock?: OpenLockRunner;
    Engine?: Pick<ElectionAdministrationEngine, 'CreateElection' | 'OpenElection' | 'CancelElection'>;
    Closing?: PanelClosingSteps;
    Turnout?: (electionID: string, ctx: VotingContext) => Promise<EngineResult<{ Voted: number; Eligible: number }>>;
    HasPerson?: (user: UserInfo, provider: IMetadataProvider) => Promise<boolean>;
    FindByKey?: (applicationID: string, key: string, ctx: VotingContext) => Promise<ElectionHeader | null>;
    LoadElection?: (electionID: string, ctx: VotingContext) => Promise<ElectionHeader | null>;
}

/**
 * Runs panel votes on BizApps Voting. `PanelVotes` opens one when an application enters `Committee` in the
 * Panel Vote decision mode, and resolves its provider through `ClassFactory` under
 * `(BasePanelVoteProvider, 'Panel Vote')`; each vote is a `credentialing-panel` election.
 *
 * Opening, voiding and turnout run as the system user (`system`), which Voting treats as an administrator. Closing runs
 * as the staff member who asked for it: that person signs the result.
 */
@RegisterClass(BasePanelVoteProvider, 'Panel Vote')
export class VotingPanelProvider extends BasePanelVoteProvider {
    public static readonly Seams: VotingPanelProviderSeams = {};

    public readonly Name = 'BizApps Voting';

    /**
     * Opens (or, for a repeated `IdempotencyKey`, finds) the application's secret panel election: one Motion
     * contest at the version's threshold, a roll of exactly the conflict-free committee roster, anchored to the
     * application. Throws when Voting refuses, so the durable open is retried.
     */
    public async Open(input: PanelVoteOpenInput, system: UserInfo, provider: IMetadataProvider): Promise<{ ExternalElectionID: string }> {
        if (input.VoterPersonIDs.length === 0) {
            throw new Error('A panel vote needs at least one voter; the roster is empty.');
        }
        const ctx: VotingContext = { ContextUser: system, Provider: provider };
        // Find-or-create is one step: two concurrent Opens of one key would otherwise both find nothing and both create.
        return this.underOpenLock(input, ctx, async () => {
            const existing = await this.findByKey(input.ApplicationID, input.IdempotencyKey, ctx);
            if (existing != null) {
                if (OPENABLE.has(existing.Status)) {
                    await this.openElection(existing.ID, ctx);
                }
                return { ExternalElectionID: existing.ID };
            }
            const created = this.unwrap(await this.engine().CreateElection(VotingPanelProvider.BuildCreateInput(input), ctx), 'create');
            await this.openElection(created.ElectionID, ctx);
            return { ExternalElectionID: created.ElectionID };
        });
    }

    /**
     * Cancels the election. An election already Cancelled or Certified is final, so voiding it changes nothing
     * (`PanelVotes` ignores a certification on a vote that is no longer open).
     */
    public async Void(externalElectionID: string, system: UserInfo, provider: IMetadataProvider): Promise<void> {
        const ctx: VotingContext = { ContextUser: system, Provider: provider };
        const election = await this.loadElection(externalElectionID, ctx);
        if (election == null) {
            LogError(`VotingPanelProvider.Void: election ${externalElectionID} was not found; nothing to cancel.`);
            return;
        }
        if (IsTerminal(election.Status)) {
            return;
        }
        this.unwrap(await this.engine().CancelElection(election.ID, 'The credentialing panel vote was voided.', ctx), 'cancel');
    }

    public async Turnout(externalElectionID: string, system: UserInfo, provider: IMetadataProvider): Promise<{ Cast: number; Eligible: number }> {
        const read = VotingPanelProvider.Seams.Turnout ?? ((id: string, ctx: VotingContext) => ResultsEngine.Instance.GetTurnout(id, ctx));
        const turnout = this.unwrap(await read(externalElectionID, { ContextUser: system, Provider: provider }), 'count the voters of');
        return { Cast: turnout.Voted, Eligible: turnout.Eligible };
    }

    /**
     * Close, count, certify. Voting checks the administrator role in its operations, not in these engine calls, so it is
     * checked here. Each step starts from the stored status, so an interrupted call, or a second one at the same time,
     * continues instead of failing. `CredentialingPanelServerDriver` records the result inside the certification.
     */
    public async CloseAndCertify(externalElectionID: string, caller: UserInfo, provider: IMetadataProvider): Promise<void> {
        if (!VotingAuthorization.IsAdministrator(caller)) {
            OperationSupport.Refuse('You cannot close a panel vote yet. Ask an administrator for the Voting Administrator role.');
        }
        // Voting asks for this only when certifying, after voting has already ended for good.
        if (!(await (VotingPanelProvider.Seams.HasPerson ?? VotingPanelProvider.hasPerson)(caller, provider))) {
            OperationSupport.Refuse('Your account is not linked to a person record, so you cannot sign the result. Ask an administrator to link it.');
        }
        const ctx: VotingContext = { ContextUser: caller, Provider: provider };
        const steps = VotingPanelProvider.Seams.Closing ?? CLOSING_STEPS;
        let status = await this.closingStatus(externalElectionID, ctx);
        for (const { From, Step } of NEXT_STEP) {
            if (status !== From) {
                continue;
            }
            const result = await steps[Step](externalElectionID, ctx);
            status = await this.closingStatus(externalElectionID, ctx);
            if (status === From) {
                OperationSupport.Refuse(IsFailure(result) ? result.ErrorMessage : 'Your signature is recorded. Another person must also sign this result.');
            }
        }
        if (status !== 'Certified') {
            OperationSupport.Refuse(`This vote cannot be closed while it is ${status}.`);
        }
    }

    private async closingStatus(electionID: string, ctx: VotingContext): Promise<ElectionHeader['Status']> {
        const election = await this.loadElection(electionID, ctx);
        if (election == null) {
            throw new Error(`Panel election ${electionID} was not found.`);
        }
        if (election.Status === 'Cancelled') {
            OperationSupport.Refuse('This vote was cancelled.');
        }
        return election.Status;
    }

    private static async hasPerson(user: UserInfo, provider: IMetadataProvider): Promise<boolean> {
        return (await PersonUserLink.PersonIDForUser(user.ID, provider, SystemUser.Get('Checking who signs a panel vote result'))) != null;
    }

    /** The `CreateElection` input for a panel vote. Public and static so the mapping is unit-tested on its own. */
    public static BuildCreateInput(input: PanelVoteOpenInput): VotingCreateElectionInput {
        return {
            ElectionTypeCode: CREDENTIALING_PANEL_ELECTION_TYPE,
            Name: PanelElectionName(input.ApplicationID),
            Anchors: [{ EntityName: CredentialingEntity.Application, RecordID: input.ApplicationID, Role: 'Subject', IsPrimary: true }],
            EligibilitySource: {
                Code: 'entity-query',
                Settings: { EntityName: COMMON_PEOPLE_ENTITY, ExtraFilter: RosterFilter(input.VoterPersonIDs), PersonIDField: 'ID' },
            },
            Contests: [
                {
                    Name: 'Approve the application',
                    Kind: 'Motion',
                    TallyMethodCode: 'majority',
                    Threshold: MapPanelThreshold(input.Threshold),
                    ThresholdBasis: 'VotesCast',
                    AllowAbstain: true,
                },
            ],
            SecrecyMode: 'Secret',
            ClosesAt: input.ClosesAt.toISOString(),
            Configuration: { [IDEMPOTENCY_KEY]: input.IdempotencyKey },
        };
    }

    private underOpenLock<T>(input: PanelVoteOpenInput, ctx: VotingContext, work: () => Promise<T>): Promise<T> {
        return (VotingPanelProvider.Seams.UnderOpenLock ?? VotingPanelProvider.TakeOpenLock)(input, work, ctx);
    }

    /**
     * The default {@link OpenLockRunner}: opens (or joins) an entity transaction on the context's provider, takes
     * `AuthoringLock.ForPanelVoteOpen` in it and runs `work`, so the lookup, the create and the open commit together.
     * Voting's engine calls join the same transaction (they open nested scopes on the same provider).
     */
    public static async TakeOpenLock<T>(
        input: Pick<PanelVoteOpenInput, 'ApplicationID' | 'IdempotencyKey'>,
        work: () => Promise<T>,
        ctx: VotingContext,
    ): Promise<T> {
        const provider = ctx.Provider;
        if (!(provider instanceof DatabaseProviderBase) || !provider.SupportsEntityTransactions) {
            throw new Error('Opening a panel vote needs a database provider; this call is not running on the server.');
        }
        return RunInEntityTransaction(provider, async () => {
            await AuthoringLock.ForPanelVoteOpen(input.ApplicationID, input.IdempotencyKey, provider, ctx.ContextUser);
            return work();
        });
    }

    private engine(): Pick<ElectionAdministrationEngine, 'CreateElection' | 'OpenElection' | 'CancelElection'> {
        return VotingPanelProvider.Seams.Engine ?? ElectionAdministrationEngine.Instance;
    }

    private async openElection(electionID: string, ctx: VotingContext): Promise<void> {
        this.unwrap(await this.engine().OpenElection(electionID, ctx), 'open');
    }

    private unwrap<T>(result: EngineResult<T>, step: string): T {
        if (IsFailure(result)) {
            throw new Error(`BizApps Voting refused to ${step} the panel election (${result.Code}): ${result.ErrorMessage}`);
        }
        return result.Value;
    }

    /** The credentialing-panel election anchored to `applicationID` whose configuration holds `key`, if one exists. */
    private async findByKey(applicationID: string, key: string, ctx: VotingContext): Promise<ElectionHeader | null> {
        if (VotingPanelProvider.Seams.FindByKey) {
            return VotingPanelProvider.Seams.FindByKey(applicationID, key, ctx);
        }
        await VotingEngineBase.Instance.Config(false, ctx.ContextUser, ctx.Provider);
        const type = VotingEngineBase.Instance.GetElectionTypeByCode(CREDENTIALING_PANEL_ELECTION_TYPE);
        const applications = ctx.Provider.EntityByName(CredentialingEntity.Application);
        if (type == null || applications == null) {
            throw new Error(`The ${type == null ? `Voting election type "${CREDENTIALING_PANEL_ELECTION_TYPE}"` : `entity ${CredentialingEntity.Application}`} is not installed.`);
        }
        const rv = RunView.FromMetadataProvider(ctx.Provider);
        const anchors = await rv.RunView<{ ElectionID: string }>(
            {
                EntityName: ANCHORS_ENTITY,
                ExtraFilter: `EntityID = '${QuoteSql(applications.ID)}' AND RecordID = N'${QuoteSql(applicationID)}'`,
                Fields: ['ElectionID'],
                ResultType: 'simple',
                BypassCache: true,
            },
            ctx.ContextUser,
        );
        if (!anchors.Success) {
            throw new Error(`Reading the application's panel elections failed: ${anchors.ErrorMessage ?? 'unknown error'}`);
        }
        const ids = (anchors.Results ?? []).map((a) => `'${QuoteSql(a.ElectionID)}'`);
        if (ids.length === 0) {
            return null;
        }
        const elections = await rv.RunView<ElectionHeader>(
            {
                EntityName: ELECTIONS_ENTITY,
                ExtraFilter: `ID IN (${ids.join(', ')}) AND ElectionTypeID = '${QuoteSql(type.ID)}'`,
                Fields: ['ID', 'Status', 'Configuration'],
                ResultType: 'simple',
                BypassCache: true,
            },
            ctx.ContextUser,
        );
        if (!elections.Success) {
            throw new Error(`Reading the application's panel elections failed: ${elections.ErrorMessage ?? 'unknown error'}`);
        }
        return (elections.Results ?? []).find((e) => {
            const stored = ReadIdempotencyKey(e.Configuration);
            return stored != null && UUIDsEqual(stored, key);
        }) ?? null;
    }

    private async loadElection(electionID: string, ctx: VotingContext): Promise<ElectionHeader | null> {
        if (VotingPanelProvider.Seams.LoadElection) {
            return VotingPanelProvider.Seams.LoadElection(electionID, ctx);
        }
        const res = await RunView.FromMetadataProvider(ctx.Provider).RunView<ElectionHeader>(
            {
                EntityName: ELECTIONS_ENTITY,
                ExtraFilter: `ID = '${QuoteSql(electionID)}'`,
                Fields: ['ID', 'Status', 'Configuration'],
                MaxRows: 1,
                ResultType: 'simple',
                BypassCache: true,
            },
            ctx.ContextUser,
        );
        if (!res.Success) {
            throw new Error(`Reading panel election ${electionID} failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }
}
