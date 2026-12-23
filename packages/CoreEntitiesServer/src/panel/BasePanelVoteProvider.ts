import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import type { PanelVoteThreshold } from '@mj-biz-apps/credentialing-core';

/** Input passed to {@link BasePanelVoteProvider.Open} when an application enters `Committee`. */
export interface PanelVoteOpenInput {
    ApplicationID: string;
    IdempotencyKey: string;
    Title: string;
    VoterPersonIDs: readonly string[];
    Threshold: PanelVoteThreshold;
    ClosesAt: Date;
}

/**
 * What `PanelVotes` needs from a voting system. `@mj-biz-apps/credentialing-server` registers
 * `VotingPanelProvider` (BizApps Voting) with `@RegisterClass(BasePanelVoteProvider, 'Panel Vote')`.
 */
export abstract class BasePanelVoteProvider {
    public abstract readonly Name: string;

    public abstract Open(
        input: PanelVoteOpenInput,
        system: UserInfo,
        provider: IMetadataProvider,
    ): Promise<{ ExternalElectionID: string }>;

    public abstract Void(
        externalElectionID: string,
        system: UserInfo,
        provider: IMetadataProvider,
    ): Promise<void>;

    /** How many of the eligible voters have voted. Never who, or how. */
    public abstract Turnout(
        externalElectionID: string,
        system: UserInfo,
        provider: IMetadataProvider,
    ): Promise<{ Cast: number; Eligible: number }>;

    /**
     * Ends voting, counts, and certifies the result as `caller`, who must be allowed to run votes. Continues where an
     * interrupted call stopped, and does nothing once certified. Refuses with the voting system's own reason.
     */
    public abstract CloseAndCertify(
        externalElectionID: string,
        caller: UserInfo,
        provider: IMetadataProvider,
    ): Promise<void>;
}
