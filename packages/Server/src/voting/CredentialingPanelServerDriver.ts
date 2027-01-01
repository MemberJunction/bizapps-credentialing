import type { IEntityDataProvider, IMetadataProvider } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { PanelVotes, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import { CredentialingEntity, type PanelVoteResult } from '@mj-biz-apps/credentialing-core';
import { BaseElectionTypeServerDriver, type ContestResultSummary, type ElectionResultsContext } from '@mj-biz-apps/voting-core-entities-server';
import { CREDENTIALING_PANEL_DRIVER_CLASS, IDEMPOTENCY_KEY, MapContestOutcome } from './PanelVoteMapping.js';

/** What the driver records, resolved from a certified election (pure; unit-tested). */
export interface PanelResultRecord {
    ApplicationID: string;
    ExternalElectionID: string;
    Result: PanelVoteResult;
}

/** Test seam for {@link CredentialingPanelServerDriver}. */
export interface CredentialingPanelDriverSeams {
    /** Replaces `PanelVotes.RecordResult` (unit tests run without a database). */
    RecordResult?: (record: PanelResultRecord, provider: IMetadataProvider) => Promise<void>;
}

function isMetadataProvider(provider: IMetadataProvider | IEntityDataProvider): provider is IMetadataProvider {
    return typeof (provider as Partial<IMetadataProvider>).EntityByName === 'function';
}

/**
 * The `credentialing-panel` election type's server driver. When Voting certifies a panel election it records the
 * Motion's outcome on the Credentialing application the election is anchored to, through
 * `PanelVotes.RecordResult` (idempotent; ignored once the application has left `Committee` or the vote is no
 * longer open). It runs inside Voting's certification transaction, so a refusal rolls the certification back.
 */
@RegisterClass(BaseElectionTypeServerDriver, CREDENTIALING_PANEL_DRIVER_CLASS)
export class CredentialingPanelServerDriver extends BaseElectionTypeServerDriver {
    public static readonly Seams: CredentialingPanelDriverSeams = {};

    /** The panel vote's idempotency key (the stage change that opened the vote) is stored in the election's configuration. */
    public override get ConfigurationKeys(): ReadonlyArray<string> {
        return [IDEMPOTENCY_KEY];
    }

    public override async OnResultsCertified(ctx: ElectionResultsContext): Promise<void> {
        const record = CredentialingPanelServerDriver.ResolveResult({
            ElectionID: ctx.Election.ID,
            PrimaryAnchor: ctx.PrimaryAnchor,
            Results: ctx.Results,
        });
        await CredentialingPanelServerDriver.Record(record, ctx.Provider);
    }

    /** Records `record` as the system user, on the certification's own provider (its transaction). */
    public static async Record(record: PanelResultRecord, provider: IMetadataProvider | IEntityDataProvider): Promise<void> {
        if (!isMetadataProvider(provider)) {
            throw new Error('Recording a panel vote result needs the metadata provider of the certification.');
        }
        if (CredentialingPanelServerDriver.Seams.RecordResult) {
            await CredentialingPanelServerDriver.Seams.RecordResult(record, provider);
            return;
        }
        await PanelVotes.RecordResult(record, SystemUser.Get('Recording a certified BizApps Voting panel vote'), provider);
    }

    /**
     * The application, election and result a certification records. Throws when the election is not a credentialing
     * panel vote's shape (one Motion contest, primary anchor on an application), because then there is nothing to
     * record and certifying it would leave the application's vote open forever.
     */
    public static ResolveResult(ctx: {
        ElectionID: string;
        PrimaryAnchor: ElectionResultsContext['PrimaryAnchor'];
        Results: readonly ContestResultSummary[];
    }): PanelResultRecord {
        const anchor = ctx.PrimaryAnchor;
        if (anchor == null || anchor.EntityName !== CredentialingEntity.Application) {
            throw new Error(`Panel election ${ctx.ElectionID} has no primary anchor on ${CredentialingEntity.Application}.`);
        }
        if (ctx.Results.length !== 1) {
            throw new Error(`Panel election ${ctx.ElectionID} has ${ctx.Results.length} contest results; a panel vote has exactly one.`);
        }
        const result = MapContestOutcome(ctx.Results[0].Outcome);
        if (result == null) {
            throw new Error(`Panel election ${ctx.ElectionID} was decided as an office contest; a panel vote is a Motion.`);
        }
        return { ApplicationID: anchor.RecordID, ExternalElectionID: ctx.ElectionID, Result: result };
    }
}
