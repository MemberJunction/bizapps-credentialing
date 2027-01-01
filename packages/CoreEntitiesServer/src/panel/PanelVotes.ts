import { CompositeKey, LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, MJGlobal, UUIDsEqual } from '@memberjunction/global';
import {
    CommitteeWindowRules,
    CREDENTIALING_AUTOMATION_ROLE,
    CredentialingEntity,
    NOT_FOUND_REASON,
    PanelVoteRules,
    type DetailPanelVoteView,
    type DocketPanelVoteView,
    type PanelVoteResult,
    type PanelVoteThreshold,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingPanelVoteEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { PersonUserLink } from '../guards/PersonUserLink.js';
import { ReviewAccess, type Standing } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { Notifications } from '../notify/Notifications.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { BasePanelVoteProvider } from './BasePanelVoteProvider.js';

type PanelVoteEntity = mjBizAppsCredentialingPanelVoteEntity;
type ApplicationEntity = mjBizAppsCredentialingApplicationEntity;

const MEMBERSHIPS_ENTITY = 'Committees: Memberships';
const TERMS_ENTITY = 'Committees: Terms';
const PANEL_VOTE_KEY = 'Panel Vote';

const VALID_PANEL_RESULTS: ReadonlySet<string> = new Set<PanelVoteResult>(['Passed', 'Failed', 'Tied', 'Void']);

/** Test seams for {@link PanelVotes}. */
export interface PanelVoteSeams {
    /** Overrides ClassFactory lookup for `BasePanelVoteProvider` in tests (`null` simulates none registered). */
    OverrideProvider?: BasePanelVoteProvider | null;
    /** Awaited after `BasePanelVoteProvider.Open` returns and before the `PanelVote` insert transaction. */
    AfterOpenBeforeInsert?: (context: {
        ApplicationID: string;
        StageChangeID: string;
        ExternalElectionID: string;
    }) => Promise<void> | void;
    /** Optional hook to simulate a crash right after `Open` returns before the `PanelVote` insert. */
    AfterOpenFail?: (context: {
        ApplicationID: string;
        StageChangeID: string;
        ExternalElectionID: string;
    }) => Promise<void> | void;
}

interface StageChangeHeader {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    ToStatus: string;
}

interface AppHeader {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: ApplicationEntity['Status'];
    IsHistorical: boolean | number;
    CommitteeWindowClosesAt: Date | string | null;
}

interface VersionHeader {
    ID: string;
    ProgramID: string;
    CommitteeID: string | null;
    DecisionMode: 'Passive Window' | 'Panel Vote';
    PanelVoteThreshold: PanelVoteThreshold;
    PassiveApprovalWindowDays: number;
}

interface SubjectHeader {
    ID: string;
    DisplayName: string;
}

interface ProgramHeader {
    ID: string;
    Name: string;
}

interface MembershipPersonRow {
    PersonID: string | null;
}

type LatestVote = Pick<PanelVoteEntity, 'ID' | 'ExternalElectionID' | 'Status'>;

interface OpenPrepared {
    ApplicationID: string;
    SubjectID: string;
    StageChangeID: string;
    Title: string;
    VoterPersonIDs: string[];
    Threshold: PanelVoteThreshold;
    ClosesAt: Date;
    Provider: BasePanelVoteProvider;
}

export type OpenForStageChangeOutcome =
    | { Outcome: 'Opened'; PanelVoteID: string; ExternalElectionID: string }
    | { Outcome: 'AlreadyOpen'; PanelVoteID: string; ExternalElectionID: string }
    | { Outcome: 'EmptyRoster' }
    | { Outcome: 'Skipped' }
    | { Outcome: 'VoidedAfterRace'; ExternalElectionID: string };

/**
 * Core server coordinator for the `Panel Vote` decision mode extension point (layering plan Task 33).
 */
export class PanelVotes {
    public static readonly Seams: PanelVoteSeams = {};

    /** True when a `BasePanelVoteProvider` subclass is registered (or provided by the test seam). */
    public static IsProviderRegistered(): boolean {
        if (PanelVotes.Seams.OverrideProvider !== undefined) {
            return PanelVotes.Seams.OverrideProvider != null;
        }
        return MJGlobal.Instance.ClassFactory.GetRegistration(BasePanelVoteProvider, PANEL_VOTE_KEY) != null;
    }

    /** Instantiates the registered `BasePanelVoteProvider`, or returns `null` when none is registered. */
    public static GetProvider(): BasePanelVoteProvider | null {
        if (PanelVotes.Seams.OverrideProvider !== undefined) {
            return PanelVotes.Seams.OverrideProvider;
        }
        if (MJGlobal.Instance.ClassFactory.GetRegistration(BasePanelVoteProvider, PANEL_VOTE_KEY) == null) {
            return null;
        }
        return MJGlobal.Instance.ClassFactory.CreateInstance<BasePanelVoteProvider>(BasePanelVoteProvider, PANEL_VOTE_KEY);
    }

    /**
     * Returns the conflict-free Common Person IDs of active members on `committeeID`
     * (`Committees: Memberships` as `ReviewAccess.IsCommitteeMember` reads them, minus `ConflictedUserIDs`).
     */
    public static async GetRoster(
        subjectID: string,
        committeeID: string | null,
        provider: IMetadataProvider,
    ): Promise<string[]> {
        if (!IsValidUUID(subjectID) || committeeID == null || !IsValidUUID(committeeID)) {
            return [];
        }
        const system = SystemUser.Get('Reading panel vote committee roster');
        const termsInfo = provider.EntityByName(TERMS_ENTITY);
        if (termsInfo == null) {
            throw new Error(`PanelVotes needs the entity ${TERMS_ENTITY}, and this server's metadata does not hold it.`);
        }
        const termsView = `[${termsInfo.SchemaName}].[${termsInfo.BaseView}]`;
        const memberRes = await RunView.FromMetadataProvider(provider).RunView<MembershipPersonRow>(
            {
                EntityName: MEMBERSHIPS_ENTITY,
                ExtraFilter:
                    `Status = 'Active' AND (EndDate IS NULL OR EndDate >= CAST(GETUTCDATE() AS DATE)) ` +
                    `AND PersonID IS NOT NULL ` +
                    `AND TermID IN (SELECT t.ID FROM ${termsView} t WHERE t.ParentID = '${EscapeSQLString(committeeID)}' AND t.Status = 'Active')`,
                Fields: ['PersonID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!memberRes.Success) {
            throw new Error(`Reading committee memberships failed: ${memberRes.ErrorMessage ?? 'unknown error'}`);
        }

        const uniquePersonIDs: string[] = [];
        const seen = new Set<string>();
        for (const row of memberRes.Results ?? []) {
            if (row.PersonID == null || !IsValidUUID(row.PersonID)) {
                continue;
            }
            const lower = row.PersonID.toLowerCase();
            if (!seen.has(lower)) {
                seen.add(lower);
                uniquePersonIDs.push(row.PersonID);
            }
        }
        if (uniquePersonIDs.length === 0) {
            return [];
        }

        const [conflictedUsers, usersByPerson] = await Promise.all([
            ReviewAccess.ConflictedUserIDs(subjectID, provider),
            PersonUserLink.UserIDsForPeople(uniquePersonIDs, provider, system),
        ]);

        return uniquePersonIDs.filter((personID) => {
            const linkedUserID = usersByPerson.get(personID.toLowerCase());
            return linkedUserID == null || !conflictedUsers.has(linkedUserID.toLowerCase());
        });
    }

    /**
     * Durable entry handler for `Credentialing: Open Panel Vote` when an application enters `Committee`.
     * Idempotent on `stageChangeID` (passed as `IdempotencyKey` to `BasePanelVoteProvider.Open`).
     */
    public static async OpenForStageChange(
        stageChangeID: string,
        provider: IMetadataProvider,
        caller: UserInfo,
    ): Promise<OpenForStageChangeOutcome> {
        const system = SystemUser.Get('Opening committee panel vote');
        const isAuthorized =
            UUIDsEqual(caller.ID, system.ID) || OperationSupport.HoldsRole(caller, CREDENTIALING_AUTOMATION_ROLE);
        if (!isAuthorized) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (!IsValidUUID(stageChangeID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initialChange = await PanelVotes.loadStageChange(stageChangeID, provider, system);
        if (initialChange == null || initialChange.ToStatus !== 'Committee') {
            return { Outcome: 'Skipped' };
        }

        const check1 = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initialChange.SubjectID, provider, system);
            await AuthoringLock.ForApplication(initialChange.ApplicationID, provider, system);

            const app = await PanelVotes.loadAppHeader(initialChange.ApplicationID, provider, system);
            if (app == null || Boolean(app.IsHistorical) || app.Status !== 'Committee') {
                return { Kind: 'Done' as const, Result: { Outcome: 'Skipped' as const } };
            }

            const [version, latestChange, existingOpen, subject] = await Promise.all([
                PanelVotes.loadVersionHeader(app.ProgramVersionID, provider, system),
                PanelVotes.loadLatestStageChange(app.ID, provider, system),
                PanelVotes.loadOpenVote(app.ID, provider, system),
                PanelVotes.loadSubjectHeader(app.SubjectID, provider, system),
            ]);

            if (version == null || version.DecisionMode !== 'Panel Vote') {
                return { Kind: 'Done' as const, Result: { Outcome: 'Skipped' as const } };
            }
            if (latestChange == null || !UUIDsEqual(latestChange.ID, stageChangeID)) {
                return { Kind: 'Done' as const, Result: { Outcome: 'Skipped' as const } };
            }
            if (existingOpen != null) {
                return {
                    Kind: 'Done' as const,
                    Result: {
                        Outcome: 'AlreadyOpen' as const,
                        PanelVoteID: existingOpen.ID,
                        ExternalElectionID: existingOpen.ExternalElectionID,
                    },
                };
            }

            const panelProvider = PanelVotes.GetProvider();
            if (panelProvider == null) {
                throw new Error(PanelVoteRules.NoProviderActivationReason);
            }

            const roster = await PanelVotes.GetRoster(app.SubjectID, version.CommitteeID, provider);
            if (roster.length === 0) {
                await Notifications.Queue(scope, {
                    Kind: 'Panel vote empty roster',
                    ApplicationID: app.ID,
                    ActorUserID: system.ID,
                    StageChangeID: stageChangeID,
                });
                return { Kind: 'Done' as const, Result: { Outcome: 'EmptyRoster' as const } };
            }

            const program = await PanelVotes.loadProgramHeader(version.ProgramID, provider, system);
            const now = new Date();
            const closesAt =
                ParseDateOrNull(app.CommitteeWindowClosesAt) ??
                CommitteeWindowRules.ClosesAt(now, version.PassiveApprovalWindowDays);
            const title = `${program?.Name ?? 'Credentialing'} — ${subject?.DisplayName ?? app.ID}`;

            const prepared: OpenPrepared = {
                ApplicationID: app.ID,
                SubjectID: app.SubjectID,
                StageChangeID: stageChangeID,
                Title: title,
                VoterPersonIDs: roster,
                Threshold: version.PanelVoteThreshold ?? 'Majority',
                ClosesAt: closesAt,
                Provider: panelProvider,
            };
            return { Kind: 'Open' as const, Prepared: prepared };
        });

        if (check1.Kind === 'Done') {
            return check1.Result;
        }

        const { Prepared } = check1;
        const opened = await Prepared.Provider.Open(
            {
                ApplicationID: Prepared.ApplicationID,
                IdempotencyKey: Prepared.StageChangeID,
                Title: Prepared.Title,
                VoterPersonIDs: Prepared.VoterPersonIDs,
                Threshold: Prepared.Threshold,
                ClosesAt: Prepared.ClosesAt,
            },
            system,
            provider,
        );

        await PanelVotes.Seams.AfterOpenBeforeInsert?.({
            ApplicationID: Prepared.ApplicationID,
            StageChangeID: Prepared.StageChangeID,
            ExternalElectionID: opened.ExternalElectionID,
        });
        await PanelVotes.Seams.AfterOpenFail?.({
            ApplicationID: Prepared.ApplicationID,
            StageChangeID: Prepared.StageChangeID,
            ExternalElectionID: opened.ExternalElectionID,
        });

        const check2 = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(Prepared.SubjectID, provider, system);
            await AuthoringLock.ForApplication(Prepared.ApplicationID, provider, system);

            const [app, latestChange, existingOpen] = await Promise.all([
                PanelVotes.loadAppHeader(Prepared.ApplicationID, provider, system),
                PanelVotes.loadLatestStageChange(Prepared.ApplicationID, provider, system),
                PanelVotes.loadOpenVote(Prepared.ApplicationID, provider, system),
            ]);
            const version = app != null ? await PanelVotes.loadVersionHeader(app.ProgramVersionID, provider, system) : null;
            const stillEligible =
                app != null &&
                !Boolean(app.IsHistorical) &&
                app.Status === 'Committee' &&
                version != null &&
                version.DecisionMode === 'Panel Vote' &&
                latestChange != null &&
                UUIDsEqual(latestChange.ID, Prepared.StageChangeID);

            if (!stillEligible) {
                return { Kind: 'VoidJustOpened' as const };
            }
            if (existingOpen != null) {
                return {
                    Kind: 'AlreadyOpen' as const,
                    PanelVoteID: existingOpen.ID,
                    ExternalElectionID: existingOpen.ExternalElectionID,
                };
            }

            const vote = await OperationSupport.NewRecord<PanelVoteEntity>(
                provider,
                CredentialingEntity.PanelVote,
                system,
            );
            vote.ApplicationID = Prepared.ApplicationID;
            vote.SubjectID = Prepared.SubjectID;
            vote.ProviderName = Prepared.Provider.Name;
            vote.ExternalElectionID = opened.ExternalElectionID;
            vote.Status = 'Open';
            vote.OpenedAt = new Date();
            vote.RecordedAt = null;
            await scope.Save(vote);

            return {
                Kind: 'Inserted' as const,
                PanelVoteID: vote.ID,
                ExternalElectionID: opened.ExternalElectionID,
            };
        });

        if (check2.Kind === 'VoidJustOpened') {
            await Prepared.Provider.Void(opened.ExternalElectionID, system, provider);
            return { Outcome: 'VoidedAfterRace', ExternalElectionID: opened.ExternalElectionID };
        }
        if (check2.Kind === 'AlreadyOpen') {
            return {
                Outcome: 'AlreadyOpen',
                PanelVoteID: check2.PanelVoteID,
                ExternalElectionID: check2.ExternalElectionID,
            };
        }
        return {
            Outcome: 'Opened',
            PanelVoteID: check2.PanelVoteID,
            ExternalElectionID: check2.ExternalElectionID,
        };
    }

    /**
     * Voids any open `PanelVote` on a `Withdrawn` or `Closed` application and calls the registered
     * provider's `Void` method. Called from `HookRuns.CleanUpAfterWithdrawal`.
     */
    public static async VoidOpenForApplication(
        applicationID: string,
        provider: IMetadataProvider,
        caller: UserInfo,
    ): Promise<number> {
        const system = SystemUser.Get('Voiding open panel votes on application withdrawal or close');
        if (!UUIDsEqual(caller.ID, system.ID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (!IsValidUUID(applicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initial = await PanelVotes.loadAppHeader(applicationID, provider, system);
        if (initial == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (initial.Status !== 'Withdrawn' && initial.Status !== 'Closed') {
            return 0;
        }

        const openVotes = await OperationWrite.Run(provider, async () => {
            await AuthoringLock.ForSubject(initial.SubjectID, provider, system);
            await AuthoringLock.ForApplication(initial.ID, provider, system);
            return PanelVotes.loadAllOpenVotes(initial.ID, provider, system);
        });
        if (openVotes.length === 0) {
            return 0;
        }

        const panelProvider = PanelVotes.GetProvider();
        if (panelProvider != null) {
            for (const vote of openVotes) {
                await panelProvider.Void(vote.ExternalElectionID, system, provider);
            }
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.SubjectID, provider, system);
            await AuthoringLock.ForApplication(initial.ID, provider, system);

            const freshOpen = await PanelVotes.loadAllOpenVotes(initial.ID, provider, system);
            const now = new Date();
            let voided = 0;
            for (const vote of freshOpen) {
                vote.Status = 'Void';
                vote.RecordedAt = now;
                await scope.Save(vote);
                voided++;
            }
            return voided;
        });
    }

    /**
     * Server-only method (never exposed as a remotable operation) called when an election is
     * certified, to record a panel vote's result. Idempotent; ignores results when the application has
     * left `Committee` or the vote is no longer `Open`.
     */
    public static async RecordResult(
        input: { ApplicationID: string; ExternalElectionID: string; Result: PanelVoteResult },
        system: UserInfo,
        provider: IMetadataProvider,
    ): Promise<void> {
        const expectedSystem = SystemUser.Get('Recording certified panel vote result');
        if (system == null || !UUIDsEqual(system.ID, expectedSystem.ID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (!IsValidUUID(input.ApplicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const externalID = input.ExternalElectionID?.trim() ?? '';
        if (!externalID) {
            OperationSupport.Refuse('ExternalElectionID is required.');
        }
        if (!VALID_PANEL_RESULTS.has(input.Result)) {
            OperationSupport.Refuse('Result must be Passed, Failed, Tied, or Void.');
        }

        const initial = await PanelVotes.loadAppHeader(input.ApplicationID, provider, system);
        if (initial == null) {
            return;
        }

        await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.SubjectID, provider, system);
            await AuthoringLock.ForApplication(initial.ID, provider, system);

            const app = await PanelVotes.loadAppHeader(initial.ID, provider, system);
            if (app == null || Boolean(app.IsHistorical) || app.Status !== 'Committee') {
                return;
            }

            const vote = await PanelVotes.loadVoteByExternalID(app.ID, externalID, provider, system);
            if (vote == null || vote.Status !== 'Open') {
                return;
            }

            vote.Status = input.Result;
            vote.RecordedAt = new Date();
            await scope.Save(vote);

            if (input.Result === 'Failed' || input.Result === 'Tied') {
                await Notifications.Queue(scope, {
                    Kind: 'Panel vote did not pass',
                    ApplicationID: app.ID,
                    ActorUserID: system.ID,
                    PanelVoteID: vote.ID,
                    Result: input.Result,
                });
            }
        });
    }

    /** The vote a committee member sees on the docket; null for anyone else and for programs without panel votes. */
    public static async ForDocket(
        application: { ApplicationID: string; DecisionMode: VersionHeader['DecisionMode']; Standings: readonly Pick<Standing, 'Audience'>[] },
        provider: IMetadataProvider,
    ): Promise<DocketPanelVoteView | null> {
        if (application.DecisionMode !== 'Panel Vote' || !application.Standings.some((s) => s.Audience === 'Committee')) {
            return null;
        }
        const vote = await PanelVotes.LatestVote(application.ApplicationID, provider);
        return vote == null ? null : { ExternalElectionID: vote.ExternalElectionID, Status: vote.Status };
    }

    /** The vote staff see on the application; null for programs without panel votes and before one opens. */
    public static async ForStaff(
        application: { ApplicationID: string; DecisionMode: VersionHeader['DecisionMode'] },
        provider: IMetadataProvider,
    ): Promise<DetailPanelVoteView | null> {
        if (application.DecisionMode !== 'Panel Vote') {
            return null;
        }
        const vote = await PanelVotes.LatestVote(application.ApplicationID, provider);
        return vote == null
            ? null
            : { PanelVoteID: vote.ID, Status: vote.Status, Turnout: vote.Status === 'Open' ? await PanelVotes.turnoutOf(vote, provider) : null };
    }

    /** A failed read is logged and gives null: the application still opens. */
    private static async turnoutOf(vote: LatestVote, provider: IMetadataProvider): Promise<DetailPanelVoteView['Turnout']> {
        try {
            const system = SystemUser.Get('Reading the turnout of a panel vote');
            return (await PanelVotes.GetProvider()?.Turnout(vote.ExternalElectionID, system, provider)) ?? null;
        } catch (err: unknown) {
            LogError(`Reading the turnout of panel vote ${vote.ID} failed: ${err instanceof Error ? err.message : String(err)}`);
            return null;
        }
    }

    /** The application's most recently opened vote. Callers authorize the user first. */
    public static async LatestVote(applicationID: string, provider: IMetadataProvider): Promise<LatestVote | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<LatestVote>(
            {
                EntityName: CredentialingEntity.PanelVote,
                ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}'`,
                Fields: ['ID', 'ExternalElectionID', 'Status'],
                OrderBy: 'OpenedAt DESC, __mj_CreatedAt DESC',
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            SystemUser.Get("Reading an application's latest panel vote"),
        );
        if (!res.Success) {
            throw new Error(`Could not load the latest panel vote: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async loadStageChange(
        stageChangeID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<StageChangeHeader | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<StageChangeHeader>(
            {
                EntityName: CredentialingEntity.ApplicationStageChange,
                ExtraFilter: `ID = '${EscapeSQLString(stageChangeID)}'`,
                Fields: ['ID', 'ApplicationID', 'SubjectID', 'ToStatus'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load stage change: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async loadLatestStageChange(
        applicationID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<{ ID: string } | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
            {
                EntityName: CredentialingEntity.ApplicationStageChange,
                ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}'`,
                Fields: ['ID'],
                OrderBy: 'ChangedAt DESC, __mj_CreatedAt DESC',
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load latest stage change: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async loadAppHeader(
        applicationID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<AppHeader | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<AppHeader>(
            {
                EntityName: CredentialingEntity.Application,
                ExtraFilter: `ID = '${EscapeSQLString(applicationID)}'`,
                Fields: ['ID', 'SubjectID', 'ProgramVersionID', 'Status', 'IsHistorical', 'CommitteeWindowClosesAt'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load application: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async loadVersionHeader(
        versionID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<VersionHeader | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<VersionHeader>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ID = '${EscapeSQLString(versionID)}'`,
                Fields: ['ID', 'ProgramID', 'CommitteeID', 'DecisionMode', 'PanelVoteThreshold', 'PassiveApprovalWindowDays'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load program version: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async loadSubjectHeader(
        subjectID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<SubjectHeader | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<SubjectHeader>(
            {
                EntityName: CredentialingEntity.Subject,
                ExtraFilter: `ID = '${EscapeSQLString(subjectID)}'`,
                Fields: ['ID', 'DisplayName'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load subject: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async loadProgramHeader(
        programID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<ProgramHeader | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<ProgramHeader>(
            {
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `ID = '${EscapeSQLString(programID)}'`,
                Fields: ['ID', 'Name'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load program: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async loadOpenVote(
        applicationID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<{ ID: string; ExternalElectionID: string } | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string; ExternalElectionID: string }>(
            {
                EntityName: CredentialingEntity.PanelVote,
                ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}' AND Status = 'Open'`,
                Fields: ['ID', 'ExternalElectionID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load open panel vote: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async loadAllOpenVotes(
        applicationID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<PanelVoteEntity[]> {
        const res = await RunView.FromMetadataProvider(provider).RunView<PanelVoteEntity>(
            {
                EntityName: CredentialingEntity.PanelVote,
                ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}' AND Status = 'Open'`,
                ResultType: 'entity_object',
                BypassCache: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load open panel votes: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return res.Results ?? [];
    }

    private static async loadVoteByExternalID(
        applicationID: string,
        externalElectionID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<PanelVoteEntity | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<PanelVoteEntity>(
            {
                EntityName: CredentialingEntity.PanelVote,
                ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}' AND ExternalElectionID = N'${EscapeSQLString(externalElectionID)}'`,
                OrderBy: 'OpenedAt DESC, __mj_CreatedAt DESC',
                MaxRows: 1,
                ResultType: 'entity_object',
                BypassCache: true,
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load panel vote: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }
}
