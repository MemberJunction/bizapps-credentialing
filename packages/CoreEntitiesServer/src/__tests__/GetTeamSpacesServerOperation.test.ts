import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserInfo, type RunViewParams } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { CREDENTIALING_SPACE_TYPES } from '@mj-biz-apps/credentialing-core';
import { GetTeamSpacesServerOperation } from '../operations/GetTeamSpacesServerOperation.js';
import { ViewRows } from './support/TestDoubles.js';

const SYSTEM = new UserInfo(null, { ID: 'ECAFCCEC-6A37-EF11-86D4-000D3A4E707E', Email: 'system@example.test', UserRoles: [] });
const STAFF_ID = '11111111-1111-1111-1111-111111111111';

const APP_ID = 'AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA';
const PANEL_ID = 'DDDDDDDD-DDDD-DDDD-DDDD-DDDDDDDDDDDD';
const DESK_TEAM_ID = 'EEEEEEEE-EEEE-EEEE-EEEE-EEEEEEEEEEE1';
const VISIT_TEAM_ID = 'EEEEEEEE-EEEE-EEEE-EEEE-EEEEEEEEEEE2';
const OTHER_APP_ID = 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF';

const TYPE_IDS: Readonly<Record<string, string>> = {
    [CREDENTIALING_SPACE_TYPES.Application]: '10000000-0000-0000-0000-000000000001',
    [CREDENTIALING_SPACE_TYPES.ReviewPanel]: '10000000-0000-0000-0000-000000000002',
    [CREDENTIALING_SPACE_TYPES.DeskReviewTeam]: '10000000-0000-0000-0000-000000000003',
    [CREDENTIALING_SPACE_TYPES.SiteVisitTeam]: '10000000-0000-0000-0000-000000000004',
    [CREDENTIALING_SPACE_TYPES.OralBoard]: '10000000-0000-0000-0000-000000000005',
};

interface SpaceRow {
    ID: string;
    Name: string;
    SpaceTypeID: string;
    ParentID: string | null;
}

const SPACES: SpaceRow[] = [
    { ID: APP_ID, Name: 'Northfield — Accreditation', SpaceTypeID: TYPE_IDS[CREDENTIALING_SPACE_TYPES.Application], ParentID: null },
    { ID: PANEL_ID, Name: 'Review panel', SpaceTypeID: TYPE_IDS[CREDENTIALING_SPACE_TYPES.ReviewPanel], ParentID: APP_ID },
    { ID: DESK_TEAM_ID, Name: 'Desk review', SpaceTypeID: TYPE_IDS[CREDENTIALING_SPACE_TYPES.DeskReviewTeam], ParentID: PANEL_ID },
    { ID: VISIT_TEAM_ID, Name: 'North visit', SpaceTypeID: TYPE_IDS[CREDENTIALING_SPACE_TYPES.SiteVisitTeam], ParentID: PANEL_ID },
    { ID: OTHER_APP_ID, Name: 'Other application', SpaceTypeID: TYPE_IDS[CREDENTIALING_SPACE_TYPES.Application], ParentID: null },
];

/** Evaluates the operation's `ID = …`, `ParentID = …` and `ParentID IN (…)` filters over {@link SPACES}. */
function spacesMatching(filter: string): SpaceRow[] {
    const ids = (pattern: RegExp): string[] => [...filter.matchAll(pattern)].flatMap((m) => m[1].split(',').map((v) => v.trim().replace(/'/g, '').toLowerCase()));
    const byID = ids(/(?:^|\s)ID = ('[^']+')/g);
    const byParent = [...ids(/ParentID = ('[^']+')/g), ...ids(/ParentID IN \(([^)]+)\)/g)];
    return SPACES.filter((s) => byID.includes(s.ID.toLowerCase()) || (s.ParentID != null && byParent.includes(s.ParentID.toLowerCase())));
}

describe('GetTeamSpacesServerOperation.ListSeatedSpaces', () => {
    let provider: EntitiesOnlyProvider;
    let reads: string[];
    let seatedOn: string[];

    beforeEach(() => {
        provider = new EntitiesOnlyProvider([]);
        reads = [];
        seatedOn = [];
        vi.spyOn(provider, 'RunView').mockImplementation(async (params: RunViewParams) => {
            const name = params.EntityName ?? '';
            const filter = typeof params.ExtraFilter === 'string' ? params.ExtraFilter : '';
            reads.push(name);
            if (name === 'MJ_BizApps_Collaboration: Space Types') {
                return ViewRows(Object.entries(TYPE_IDS).map(([Code, ID]) => ({ ID, Code })));
            }
            if (name === 'MJ_BizApps_Collaboration: Spaces') {
                return ViewRows(spacesMatching(filter));
            }
            if (name === 'MJ_BizApps_Collaboration: Space Members') {
                return ViewRows(seatedOn.filter((id) => filter.toLowerCase().includes(id.toLowerCase())).map((SpaceID) => ({ SpaceID })));
            }
            return ViewRows([]);
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('reads the application space by its id, the panel as its child and the teams under the panel, with no anchors', async () => {
        seatedOn = [APP_ID, PANEL_ID, DESK_TEAM_ID, VISIT_TEAM_ID, OTHER_APP_ID];

        const spaces = await GetTeamSpacesServerOperation.ListSeatedSpaces(APP_ID, STAFF_ID, provider, SYSTEM);

        expect(spaces).toEqual([
            { SpaceID: APP_ID, Kind: 'Application', Name: 'Northfield — Accreditation' },
            { SpaceID: PANEL_ID, Kind: 'Review panel', Name: 'Review panel' },
            { SpaceID: DESK_TEAM_ID, Kind: 'Desk review team', Name: 'Desk review' },
            { SpaceID: VISIT_TEAM_ID, Kind: 'Site visit team', Name: 'North visit' },
        ]);
        expect(reads).not.toContain('MJ_BizApps_Collaboration: Space Anchors');
    });

    it('lists only the spaces the caller is seated on', async () => {
        seatedOn = [VISIT_TEAM_ID];

        const spaces = await GetTeamSpacesServerOperation.ListSeatedSpaces(APP_ID, STAFF_ID, provider, SYSTEM);

        expect(spaces.map((s) => s.SpaceID)).toEqual([VISIT_TEAM_ID]);
    });

    it('an application with no panel yet lists its own space alone', async () => {
        seatedOn = [OTHER_APP_ID];

        const spaces = await GetTeamSpacesServerOperation.ListSeatedSpaces(OTHER_APP_ID, STAFF_ID, provider, SYSTEM);

        expect(spaces).toEqual([{ SpaceID: OTHER_APP_ID, Kind: 'Application', Name: 'Other application' }]);
    });
});
