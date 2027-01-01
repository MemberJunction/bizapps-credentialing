import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { MJGlobal } from '@memberjunction/global';
import { BaseSpaceTab, type SpaceMeetingCardItem } from '@mj-biz-apps/collaboration-ng-widgets';
import {
    CredentialingMeetingsTabComponent,
    LoadCredentialingMeetingsTab,
    MergeTeamMeetingCards,
    TeamMeetingCard,
} from '../credentialing-meetings-tab.component';

function card(id: string, startsAt: string, name = id): SpaceMeetingCardItem {
    return { ID: id, Name: name, StartsAt: startsAt, EndsAt: startsAt, Status: 'Scheduled' };
}

describe('TeamMeetingCard', () => {
    it('maps a Tasks meeting row, dates to ISO and blanks to defaults', () => {
        expect(
            TeamMeetingCard({
                ID: 'M-1',
                Name: 'Site visit: Acme',
                StartsAt: new Date('2027-01-10T14:00:00Z'),
                EndsAt: '2027-01-10T18:00:00.000Z',
                TimeZone: null,
                Status: '',
                LocationType: 'InPerson',
                Location: '1 Main St',
                VideoJoinURL: null,
                Visibility: 'Private',
            }),
        ).toEqual({
            ID: 'M-1',
            Name: 'Site visit: Acme',
            StartsAt: '2027-01-10T14:00:00.000Z',
            EndsAt: '2027-01-10T18:00:00.000Z',
            TimeZone: 'UTC',
            Status: 'Scheduled',
            LocationType: 'InPerson',
            Location: '1 Main St',
            VideoJoinURL: null,
            Visibility: 'Private',
        });
    });
});

describe('MergeTeamMeetingCards', () => {
    it('keeps one card per meeting, the space card first, ordered by start', () => {
        const merged = MergeTeamMeetingCards(
            [card('aaaaaaaa-0000-0000-0000-000000000002', '2027-03-01T00:00:00Z', 'from space')],
            [
                card('AAAAAAAA-0000-0000-0000-000000000002', '2027-03-01T00:00:00Z', 'from team'),
                card('AAAAAAAA-0000-0000-0000-000000000001', '2027-01-01T00:00:00Z'),
            ],
        );
        expect(merged.map((m) => m.Name)).toEqual(['AAAAAAAA-0000-0000-0000-000000000001', 'from space']);
    });
});

describe('credentialing:meetings registration', () => {
    it('registers the tab under its key and keeps it through the loader', () => {
        LoadCredentialingMeetingsTab();
        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(BaseSpaceTab, 'credentialing:meetings');
        expect(reg?.SubClass).toBe(CredentialingMeetingsTabComponent);
    });
});
