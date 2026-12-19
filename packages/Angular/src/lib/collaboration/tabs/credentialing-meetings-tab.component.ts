import { ChangeDetectionStrategy, ChangeDetectorRef, Component, type OnChanges, type OnInit, type SimpleChanges, inject } from '@angular/core';
import { RunView, type IMetadataProvider, type IRunViewProvider } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    BaseSpaceTab,
    SpaceMeetingsTabComponent,
    loadSpaceMeetingCards,
    type SpaceMeetingCardItem,
} from '@mj-biz-apps/collaboration-ng-widgets';

/** The Credentialing record a team space is (IsA: the review team's ID is its space's ID). */
export const REVIEW_TEAMS_ENTITY = 'MJ_BizApps_Credentialing: Review Teams';
const MEETING_LINKS_ENTITY = 'MJ_BizApps_Tasks: Meeting Links';
const MEETINGS_ENTITY = 'MJ_BizApps_Tasks: Meetings';

/** A Tasks meeting row, as this tab reads it. */
export interface TeamMeetingRow {
    ID: string;
    Name: string;
    StartsAt: string | Date;
    EndsAt: string | Date;
    TimeZone: string | null;
    Status: string;
    LocationType: string | null;
    Location: string | null;
    VideoJoinURL: string | null;
    Visibility: 'Standard' | 'Private' | null;
}

interface MeetingLinkRow {
    MeetingID: string | null;
}

/** A meeting card for one Tasks meeting row. */
export function TeamMeetingCard(row: TeamMeetingRow): SpaceMeetingCardItem {
    return {
        ID: row.ID,
        Name: row.Name,
        StartsAt: row.StartsAt instanceof Date ? row.StartsAt.toISOString() : String(row.StartsAt),
        EndsAt: row.EndsAt instanceof Date ? row.EndsAt.toISOString() : String(row.EndsAt),
        TimeZone: row.TimeZone ?? 'UTC',
        Status: row.Status || 'Scheduled',
        LocationType: row.LocationType ?? 'Virtual',
        Location: row.Location ?? null,
        VideoJoinURL: row.VideoJoinURL ?? null,
        Visibility: row.Visibility === 'Private' ? 'Private' : 'Standard',
    };
}

/**
 * Merges the cards Collaboration found through the space's own links with the ones linked to the review team: one
 * card per meeting (Collaboration's card wins, since it carries the meeting's chat), ordered by start.
 */
export function MergeTeamMeetingCards(
    spaceCards: readonly SpaceMeetingCardItem[],
    teamCards: readonly SpaceMeetingCardItem[],
): SpaceMeetingCardItem[] {
    const merged: SpaceMeetingCardItem[] = [...spaceCards];
    for (const card of teamCards) {
        if (!merged.some((m) => UUIDsEqual(m.ID, card.ID))) {
            merged.push(card);
        }
    }
    return merged.sort((a, b) => new Date(a.StartsAt).getTime() - new Date(b.StartsAt).getTime());
}

/** The meetings linked to review team `teamID` (`EntityID` = Review Teams, `RecordID` = the team), read as the viewer. */
export async function LoadReviewTeamMeetingCards(
    teamID: string,
    metadata: IMetadataProvider,
    provider: IRunViewProvider,
): Promise<SpaceMeetingCardItem[]> {
    const entity = metadata.EntityByName(REVIEW_TEAMS_ENTITY);
    const id = teamID.trim();
    if (entity == null || id.length === 0) {
        return [];
    }
    const rv = new RunView(provider);
    const links = await rv.RunView<MeetingLinkRow>({
        EntityName: MEETING_LINKS_ENTITY,
        ExtraFilter: `EntityID = '${EscapeSQLString(entity.ID)}' AND RecordID = '${EscapeSQLString(id)}' AND MeetingID IS NOT NULL`,
        Fields: ['MeetingID'],
        ResultType: 'simple',
    });
    if (!links.Success) {
        return [];
    }
    const meetingIDs = [...new Set((links.Results ?? []).map((l) => l.MeetingID).filter((m): m is string => m != null && m.length > 0))];
    if (meetingIDs.length === 0) {
        return [];
    }
    const meetings = await rv.RunView<TeamMeetingRow>({
        EntityName: MEETINGS_ENTITY,
        ExtraFilter: `ID IN (${meetingIDs.map((m) => `'${EscapeSQLString(m)}'`).join(', ')})`,
        Fields: ['ID', 'Name', 'StartsAt', 'EndsAt', 'TimeZone', 'Status', 'LocationType', 'Location', 'VideoJoinURL', 'Visibility'],
        OrderBy: 'StartsAt ASC',
        ResultType: 'simple',
    });
    return meetings.Success ? (meetings.Results ?? []).map(TeamMeetingCard) : [];
}

/**
 * The `meetings` tab of a Credentialing team space (site visit team, oral board): a thin wrapper around
 * Collaboration's `<mjc-space-meetings-tab>`, as BizApps Committees wraps it for a committee. A team's meetings are
 * made by Credentialing when staff schedule a site visit (BizApps Tasks meetings linked to the review team and its
 * space), so the tab lists them and does not offer to schedule one.
 */
@RegisterClass(BaseSpaceTab, 'credentialing:meetings')
@Component({
    selector: 'bizapps-cred-meetings-tab',
    standalone: true,
    imports: [SpaceMeetingsTabComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <mjc-space-meetings-tab
            Title="Team Meetings"
            Subtitle="Site visits and board sessions scheduled for this team"
            [SpaceId]="SpaceId"
            [SpaceTypeCode]="SpaceTypeCode"
            [CanSchedule]="false"
            [CanSeeTeamSide]="true"
            DefaultBand="Team"
            [AllowedBands]="TeamBands"
            [IsLoading]="IsLoading"
            [Meetings]="Meetings"
        />
    `,
    styles: [`:host { display: block; }`],
})
export class CredentialingMeetingsTabComponent extends BaseSpaceTab implements OnInit, OnChanges {
    private readonly cdr = inject(ChangeDetectorRef);
    private loadEpoch = 0;

    /**
     * Team band only, and `CanSeeTeamSide` is always true: the space's tab plan (`CredentialingTabPlan`) shows the
     * Meetings tab only to a Team-band viewer, and each meeting row is read as the viewer, so a Private (team) meeting
     * reaches it only when the meetings' row-level security already admits the viewer. A plugin tab is not handed the
     * caller's seat, so the widget cannot work this out itself.
     */
    public readonly TeamBands: readonly ('Shared' | 'Team')[] = ['Team'];
    public Meetings: SpaceMeetingCardItem[] = [];
    public IsLoading = false;

    public ngOnInit(): void {
        void this.Load();
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (changes['SpaceId'] && !changes['SpaceId'].firstChange) {
            void this.Load();
        }
    }

    /** Loads the team's meetings: those linked to its space and those linked to its review team. */
    public async Load(): Promise<void> {
        const epoch = ++this.loadEpoch;
        const spaceID = (this.SpaceId ?? '').trim();
        if (spaceID.length === 0) {
            this.Meetings = [];
            this.cdr.markForCheck();
            return;
        }
        this.IsLoading = true;
        this.cdr.markForCheck();
        try {
            const [spaceCards, teamCards] = await Promise.all([
                loadSpaceMeetingCards(spaceID, this.RunViewToUse),
                LoadReviewTeamMeetingCards(spaceID, this.ProviderToUse, this.RunViewToUse),
            ]);
            if (epoch !== this.loadEpoch) {
                return;
            }
            this.Meetings = MergeTeamMeetingCards(spaceCards, teamCards);
        } finally {
            if (epoch === this.loadEpoch) {
                this.IsLoading = false;
                this.cdr.markForCheck();
            }
        }
    }
}

/** Tree-shaking anchor, called by the client bootstrap (`LoadBizAppsCredentialingClient`). */
export function LoadCredentialingMeetingsTab(): void {
    void CredentialingMeetingsTabComponent;
}
