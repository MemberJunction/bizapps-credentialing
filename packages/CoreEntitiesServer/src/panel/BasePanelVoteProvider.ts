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
}
