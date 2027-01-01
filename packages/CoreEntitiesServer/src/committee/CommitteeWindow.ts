import { CompositeKey, LogError, RunView } from '@memberjunction/core';
import { IsValidUUID } from '@memberjunction/global';
import {
    CommitteeWindowRules,
    CredentialingEntity,
    RequiredTextRule,
    type DecisionMode,
    type PanelVoteStatus,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingDecisionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { StageGates } from '../hooks/StageGates.js';
import { Notifications } from '../notify/Notifications.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { CredentialingServices, type SendToExecutiveMove } from '../services/CredentialingServices.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';

/** Test seams for {@link CommitteeWindow}. */
export interface CommitteeWindowSeams {
    /** Clock override for deterministic checks. */
    Now?: () => Date;
    /** Awaited while `AdvanceDue` holds the subject and application locks, after re-reading state. */
    WhileHoldingLock?: (applicationID: string) => Promise<void>;
    /** Restricts `AdvanceDue` to specific application IDs (used by isolated checks). */
    OnlyApplicationIDs?: readonly string[];
}

/** Counts returned by one {@link CommitteeWindow.AdvanceDue} pass. */
export interface AdvanceDueCounts {
    SentToExecutive: number;
    ReadyToRecord: number;
    Waiting: number;
}

/** Lightweight candidate row read without locks before deciding whether an application is due. */
export interface CommitteeCandidate {
    ApplicationID: string;
    SubjectID: string;
    CommitteeWindowClosesAt: Date | null;
}

/** Freshly loaded state of one application under its subject and application locks. */
export interface CommitteeAppState {
    ApplicationID: string;
    Status: mjBizAppsCredentialingApplicationEntity['Status'];
    CommitteeWindowClosesAt: Date | null;
    RequiresExecutiveApproval: boolean;
    OpenObjections: number;
    Decision: {
        Status: mjBizAppsCredentialingDecisionEntity['Status'];
        Outcome: string | null;
        LetterText: string | null;
    } | null;
    /** False when a blocking `Committee` gate hook has not passed (defaults true when omitted in unit mocks). */
    GateAllowed?: boolean;
    /** Stage plan decision mode (defaults to `'Passive Window'` when omitted in unit mocks). */
    DecisionMode?: DecisionMode;
    /** Latest panel vote status for the application when `DecisionMode` is `'Panel Vote'`. */
    PanelVoteStatus?: PanelVoteStatus | null;
    /** Executes the registered SendToExecutive transition if available; returns false when unregistered. */
    SendToExecutive(now: Date): Promise<boolean>;
}

/** Data adapter used by {@link CommitteeWindowWorker} so unit tests run without SQL Server. */
export interface CommitteeWindowData {
    ListCommitteeApplications(onlyApplicationIDs?: readonly string[] | null): Promise<CommitteeCandidate[]>;
    UnderApplicationLock<T>(
        candidate: CommitteeCandidate,
        work: (state: CommitteeAppState) => Promise<T>,
    ): Promise<T>;
}

interface RawCandidateRow {
    ID: string;
    SubjectID: string;
    CommitteeWindowClosesAt: Date | string | null;
}

interface RawIDRow {
    ID: string;
}

interface RawPanelVoteRow {
    ID: string;
    Status: PanelVoteStatus;
}

type AdvanceOutcome = 'SentToExecutive' | 'ReadyToRecord' | 'Waiting';

/**
 * SQL Server implementation of {@link CommitteeWindowData}: reads candidates without locks, then
 * processes each due application on an isolated provider under `ForSubject` -> `ForApplication`.
 */
export class DatabaseCommitteeWindowData implements CommitteeWindowData {
    public constructor(private readonly sendToExecutive: () => SendToExecutiveMove | null) {}

    public async ListCommitteeApplications(onlyApplicationIDs?: readonly string[] | null): Promise<CommitteeCandidate[]> {
        const ids = onlyApplicationIDs?.filter((id) => IsValidUUID(id)) ?? null;
        if (ids != null && ids.length === 0) {
            return [];
        }
        const idFilter = ids != null ? ` AND ID IN (${ids.map((id) => `'${id}'`).join(', ')})` : '';
        const system = SystemUser.Get('Listing applications in the committee stage');
        const rows = await CredentialingServices.InBackground(async (provider) => {
            const res = await RunView.FromMetadataProvider(provider).RunView<RawCandidateRow>(
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `Status = 'Committee' AND IsHistorical = 0${idFilter}`,
                    Fields: ['ID', 'SubjectID', 'CommitteeWindowClosesAt'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                system,
            );
            if (!res.Success) {
                throw new Error(`Listing committee applications failed: ${res.ErrorMessage ?? 'unknown error'}`);
            }
            return res.Results ?? [];
        });
        return rows.map((r) => ({
            ApplicationID: r.ID,
            SubjectID: r.SubjectID,
            CommitteeWindowClosesAt: ParseDateOrNull(r.CommitteeWindowClosesAt),
        }));
    }

    public UnderApplicationLock<T>(
        candidate: CommitteeCandidate,
        work: (state: CommitteeAppState) => Promise<T>,
    ): Promise<T> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                const system = SystemUser.Get('Checking committee passive approval window');
                await AuthoringLock.ForSubject(candidate.SubjectID, provider, system);
                await AuthoringLock.ForApplication(candidate.ApplicationID, provider, system);

                const app = await provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                    CredentialingEntity.Application,
                    system,
                );
                if (!(await app.InnerLoad(CompositeKey.FromID(candidate.ApplicationID)))) {
                    throw new Error(`Committee application ${candidate.ApplicationID} could not be loaded under lock.`);
                }

                const rv = RunView.FromMetadataProvider(provider);
                const [plan, gateCheck, [objectionRes, decisionRes, voteRes]] = await Promise.all([
                    StagePlanLoader.ForApplication(app, provider, system),
                    StageGates.Check(app.ID, app.ProgramVersionID, 'Committee', provider, system),
                    rv.RunViews<unknown>(
                        [
                            {
                                EntityName: CredentialingEntity.CommitteeObjection,
                                ExtraFilter: `ApplicationID = '${app.ID}' AND Status = 'Open'`,
                                Fields: ['ID'],
                                IgnoreMaxRows: true,
                                SkipTotalRowCount: true,
                                ResultType: 'simple',
                            },
                            {
                                EntityName: CredentialingEntity.Decision,
                                ExtraFilter: `ApplicationID = '${app.ID}'`,
                                MaxRows: 1,
                                SkipTotalRowCount: true,
                                ResultType: 'entity_object',
                            },
                            {
                                EntityName: CredentialingEntity.PanelVote,
                                ExtraFilter: `ApplicationID = '${app.ID}'`,
                                Fields: ['ID', 'Status'],
                                OrderBy: 'OpenedAt DESC, __mj_CreatedAt DESC',
                                MaxRows: 1,
                                SkipTotalRowCount: true,
                                BypassCache: true,
                                ResultType: 'simple',
                            },
                        ],
                        system,
                    ),
                ]);
                if (!objectionRes.Success || !decisionRes.Success || !voteRes.Success) {
                    const errMsg =
                        objectionRes.ErrorMessage || decisionRes.ErrorMessage || voteRes.ErrorMessage || 'unknown error';
                    throw new Error(`Reading committee window state failed: ${errMsg}`);
                }

                const openObjections = (objectionRes.Results as RawIDRow[]).length;
                const decision = (decisionRes.Results as mjBizAppsCredentialingDecisionEntity[])[0] ?? null;
                const latestVote = (voteRes.Results as RawPanelVoteRow[])[0] ?? null;
                if (
                    plan.DecisionMode === 'Panel Vote' &&
                    app.Status === 'Committee' &&
                    latestVote != null &&
                    (latestVote.Status === 'Failed' || latestVote.Status === 'Tied')
                ) {
                    await Notifications.Queue(scope, {
                        Kind: 'Panel vote did not pass',
                        ApplicationID: app.ID,
                        ActorUserID: system.ID,
                        PanelVoteID: latestVote.ID,
                        Result: latestVote.Status,
                    });
                }

                return work({
                    ApplicationID: app.ID,
                    Status: app.Status,
                    CommitteeWindowClosesAt: ParseDateOrNull(app.CommitteeWindowClosesAt),
                    RequiresExecutiveApproval: plan.Enabled.has('Executive Sign-Off'),
                    OpenObjections: openObjections,
                    DecisionMode: plan.DecisionMode,
                    PanelVoteStatus: latestVote?.Status ?? null,
                    Decision: decision
                        ? {
                              Status: decision.Status,
                              Outcome: decision.Outcome ?? null,
                              LetterText: decision.LetterText ?? null,
                          }
                        : null,
                    GateAllowed: gateCheck.Allowed,
                    SendToExecutive: async (at: Date): Promise<boolean> => {
                        const move = this.sendToExecutive();
                        if (move == null || decision == null) {
                            return false;
                        }
                        await move({
                            Scope: scope,
                            Provider: provider,
                            SystemUser: system,
                            Application: app,
                            Decision: decision,
                            Actor: 'System',
                            Now: at,
                        });
                        return true;
                    },
                });
            }),
        );
    }
}

/**
 * Evaluates and advances applications whose committee passive-approval window has closed.
 * Separated from static singletons so unit tests can exercise all branches without a database.
 */
export class CommitteeWindowWorker {
    public constructor(
        private readonly data: CommitteeWindowData,
        private readonly seams: CommitteeWindowSeams = {},
    ) {}

    public async AdvanceDue(now: Date): Promise<AdvanceDueCounts> {
        const candidates = await this.data.ListCommitteeApplications(this.seams.OnlyApplicationIDs);
        const counts: AdvanceDueCounts = { SentToExecutive: 0, ReadyToRecord: 0, Waiting: 0 };

        for (const candidate of candidates) {
            if (candidate.CommitteeWindowClosesAt == null || now.getTime() < candidate.CommitteeWindowClosesAt.getTime()) {
                counts.Waiting += 1;
                continue;
            }
            try {
                const outcome = await this.processOne(candidate, now);
                counts[outcome] += 1;
            } catch (err: unknown) {
                LogError(
                    `CommitteeWindow: advancing application ${candidate.ApplicationID} failed: ${err instanceof Error ? err.message : String(err)}`,
                );
            }
        }
        return counts;
    }

    private processOne(candidate: CommitteeCandidate, now: Date): Promise<AdvanceOutcome> {
        return this.data.UnderApplicationLock(candidate, async (state) => {
            await this.seams.WhileHoldingLock?.(candidate.ApplicationID);

            const decisionHasOutcomeAndLetter =
                state.Decision != null &&
                !RequiredTextRule.IsBlank(state.Decision.Outcome) &&
                !RequiredTextRule.IsBlank(state.Decision.LetterText);

            const next = CommitteeWindowRules.Next({
                ApplicationStatus: state.Status,
                Now: now,
                ClosesAt: state.CommitteeWindowClosesAt,
                OpenObjections: state.OpenObjections,
                DecisionStatus: state.Decision?.Status ?? null,
                DecisionHasOutcomeAndLetter: decisionHasOutcomeAndLetter,
                RequiresExecutiveApproval: state.RequiresExecutiveApproval,
                DecisionMode: state.DecisionMode,
                PanelVoteStatus: state.PanelVoteStatus,
            });

            if (next.Step === 'Wait' || state.GateAllowed === false) {
                return 'Waiting';
            }
            if (next.Step === 'Ready To Record') {
                return 'ReadyToRecord';
            }

            const moved = await state.SendToExecutive(now);
            return moved ? 'SentToExecutive' : 'Waiting';
        });
    }
}

/**
 * Passive-approval window sweep and shared clock/test seams (plan Task 12).
 */
export class CommitteeWindow {
    public static readonly Seams: CommitteeWindowSeams = {};

    /** Current time from the active seam or wall clock. */
    public static Now(): Date {
        return CommitteeWindow.Seams.Now?.() ?? new Date();
    }

    /**
     * Evaluates every application at `Committee`: advances those whose window has closed with no open
     * objections and a drafted decision on versions requiring executive approval (once Task 13's move
     * is registered), and writes nothing for all others.
     */
    /**
     * The `Credentialing: Advance Committee Window` step for one application: the same evaluation as
     * {@link AdvanceDue}, under the same subject and application locks, so a staff move and the schedule never
     * both advance it.
     */
    public static AdvanceApplication(applicationID: string, now: Date = CommitteeWindow.Now()): Promise<AdvanceDueCounts> {
        if (!CredentialingServices.IsRegistered('Providers')) {
            return Promise.resolve({ SentToExecutive: 0, ReadyToRecord: 0, Waiting: 0 });
        }
        const worker = new CommitteeWindowWorker(
            new DatabaseCommitteeWindowData(() => CredentialingServices.SendToExecutiveHook()),
            { ...CommitteeWindow.Seams, OnlyApplicationIDs: [applicationID] },
        );
        return worker.AdvanceDue(now);
    }

    public static async AdvanceDue(now: Date = CommitteeWindow.Now()): Promise<AdvanceDueCounts> {
        if (!CredentialingServices.IsRegistered('Providers')) {
            return { SentToExecutive: 0, ReadyToRecord: 0, Waiting: 0 };
        }
        const worker = new CommitteeWindowWorker(
            new DatabaseCommitteeWindowData(() => CredentialingServices.SendToExecutiveHook()),
            CommitteeWindow.Seams,
        );
        return worker.AdvanceDue(now);
    }
}
