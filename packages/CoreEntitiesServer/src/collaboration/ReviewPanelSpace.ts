import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString } from '@memberjunction/global';
import { EnsureSpaceForRecord } from '@mj-biz-apps/collaboration-core-entities-server';
import { CREDENTIALING_SPACE_TYPES, CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { SpaceOwnerSeat } from './SpaceOwnerSeat.js';

const SPACES_ENTITY = 'MJ_BizApps_Collaboration: Spaces';

/** The anchor role that ties a review panel to its application (a panel is the one derived space still anchored). */
export const REVIEW_PANEL_ANCHOR_ROLE = 'review-panel';

interface NameRow {
    Name: string;
}

/** The name of an application's review panel, from its application space's name. */
export function ReviewPanelSpaceName(applicationSpaceName: string): string {
    return `${applicationSpaceName.trim()} (Review Panel)`.slice(0, 200);
}

/**
 * The review panel of an application: the `review-panel` child of the application space, which every review team
 * space sits under. It is not a record of its own, so it stays anchored to the application (role `review-panel`).
 */
export class ReviewPanelSpace {
    /**
     * Returns the ID of the review panel of `applicationID`, creating it when missing. Runs under the application lock,
     * so a team saved before any panel exists and the roster reconcile create one panel between them; the lock is the
     * caller's transaction's (re-entrant when the caller already holds it). The system user's owner seat on the
     * application space is ensured first: Collaboration lets only an owner of a space create a child of it.
     */
    public static async Ensure(applicationID: string, system: UserInfo, provider: IMetadataProvider): Promise<string> {
        await AuthoringLock.ForApplication(applicationID, provider, system);
        await SpaceOwnerSeat.Ensure(applicationID, system, provider);
        const panel = await EnsureSpaceForRecord({
            typeCode: CREDENTIALING_SPACE_TYPES.ReviewPanel,
            entityName: CredentialingEntity.Application,
            recordId: applicationID,
            spaceName: ReviewPanelSpaceName(await ReviewPanelSpace.applicationSpaceName(applicationID, system, provider)),
            anchorRole: REVIEW_PANEL_ANCHOR_ROLE,
            inheritsMembership: false,
            contextUser: system,
            provider,
        });
        return panel.ID;
    }

    /** The name of the application's own space (its ID is the application's). */
    private static async applicationSpaceName(applicationID: string, system: UserInfo, provider: IMetadataProvider): Promise<string> {
        const res = await RunView.FromMetadataProvider(provider).RunView<NameRow>(
            { EntityName: SPACES_ENTITY, ExtraFilter: `ID = '${EscapeSQLString(applicationID)}'`, Fields: ['Name'], MaxRows: 1, ResultType: 'simple' },
            system,
        );
        const name = res.Success ? res.Results[0]?.Name : undefined;
        if (name == null) {
            throw new Error(`The space of application ${applicationID} could not be read${res.Success ? '' : `: ${res.ErrorMessage}`}.`);
        }
        return name;
    }
}
