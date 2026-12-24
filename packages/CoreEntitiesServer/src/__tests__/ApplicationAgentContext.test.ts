import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EntityInfo, UserInfo, type RunViewParams } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { UserCache } from '@memberjunction/generic-database-provider';
import type { AgentContextParams } from '@mj-biz-apps/collaboration-core-entities-server';
import { mjBizAppsCollaborationSpaceEntity, mjBizAppsCollaborationSpaceTypeEntity } from '@mj-biz-apps/collaboration-entities';
import { CREDENTIALING_SPACE_TYPES, CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import {
    BuildApplicationAgentContext,
    HasSharedViewer,
    REVIEWER_CONFIDENTIALITY_INSTRUCTION,
    SHARED_VIEWER_INSTRUCTION,
    type ApplicationAgentSnapshot,
} from '../collaboration/ApplicationAgentContext.js';
import { CredentialingSpaceServerDriver } from '../collaboration/CredentialingSpaceServerDriver.js';
import { MakeEntity, ViewRows } from './support/TestDoubles.js';

const SYSTEM_USER_ID = 'ECAFCCEC-6A37-EF11-86D4-000D3A4E707E';
const STAFF_USER_ID = '11111111-1111-1111-1111-111111111111';
const APPLICANT_USER_ID = '22222222-2222-2222-2222-222222222222';
const APP_ID = 'AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA';
const PANEL_ID = 'DDDDDDDD-DDDD-DDDD-DDDD-DDDDDDDDDDDD';
const VERSION_ID = 'BBBBBBBB-BBBB-BBBB-BBBB-BBBBBBBBBBBB';
const PROGRAM_ID = 'CCCCCCCC-CCCC-CCCC-CCCC-CCCCCCCCCCCC';
const DECISION_ID = 'EEEEEEEE-EEEE-EEEE-EEEE-EEEEEEEEEEEE';

const systemUser = new UserInfo(undefined, { ID: SYSTEM_USER_ID, Email: 'system@example.test', Name: 'System', UserRoles: [] });
const staffUser = new UserInfo(undefined, { ID: STAFF_USER_ID, Email: 'staff@example.test', Name: 'Staff', UserRoles: [] });

function snapshot(): ApplicationAgentSnapshot {
    return {
        SpaceName: 'Acme Clinic — Clinic Accreditation',
        SpaceTypeCode: 'credential-application',
        Application: {
            ID: APP_ID,
            Name: 'Acme Clinic — Clinic Accreditation',
            Status: 'In Review',
            Kind: 'Initial',
            IsRenewal: false,
            ProgramVersionID: VERSION_ID,
            SubmittedAt: '2026-11-01T10:00:00Z',
            StageEnteredAt: '2026-11-20T10:00:00Z',
            CommitteeWindowClosesAt: '2027-01-15T00:00:00Z',
            DecidedAt: null,
        },
        ProgramName: 'Clinic Accreditation',
        VersionLabel: '2026',
        OpenChecks: [{ Name: 'Sanctions screen', StageCode: 'Submitted', Result: 'Needs Review', Summary: 'Possible match on the board list' }],
        Conditions: [{ Body: 'Adopt an infection-control policy', DueOn: '2027-02-01', Status: 'Open' }],
        Reviewers: [{ ReviewerNumber: 1, ReviewerUser: 'Dr. Jane Reviewer', Status: 'In Progress', Role: 'Chair', DueAt: '2026-12-20T00:00:00Z' }],
        StaffTasks: [{ Name: 'Call the clinic', Instructions: 'Ask about the license', Note: 'Owner was evasive', DueAt: '2026-12-10T00:00:00Z' }],
        OpenPause: { Reason: 'Awaiting insurance certificate', PausedAt: '2026-11-25T00:00:00Z' },
    };
}

describe('BuildApplicationAgentContext', () => {
    it('gives Team viewers the full context: reviewers, staff tasks, check details and every due date', () => {
        const result = BuildApplicationAgentContext(snapshot(), false);
        const data = result.contextData ?? {};
        expect(data['status']).toBe('In Review');
        expect(data['stage']).toBe('In Review');
        expect(data['program']).toBe('Clinic Accreditation');
        expect(data['redactedForSharedBand']).toBe(false);
        expect(JSON.stringify(data)).toContain('Dr. Jane Reviewer');
        expect(JSON.stringify(data)).toContain('Owner was evasive');
        expect(JSON.stringify(data)).toContain('Possible match on the board list');
        expect(data['dueDates']).toEqual([
            { label: 'Condition due', on: '2027-02-01' },
            { label: 'Committee window closes', on: '2027-01-15' },
            { label: 'Reviewer 1 review due', on: '2026-12-20' },
            { label: 'Staff task due: Call the clinic', on: '2026-12-10' },
        ]);
        expect(result.instructions).toContain(REVIEWER_CONFIDENTIALITY_INSTRUCTION);
        expect(result.instructions).not.toContain(SHARED_VIEWER_INSTRUCTION);
    });

    it('redacts every Team-only fact when a Shared viewer is present', () => {
        const result = BuildApplicationAgentContext(snapshot(), true);
        const text = JSON.stringify(result);
        for (const secret of ['Dr. Jane Reviewer', 'Chair', 'Owner was evasive', 'Call the clinic', 'Possible match', 'Sanctions screen', 'Awaiting insurance', 'Committee window']) {
            expect(text).not.toContain(secret);
        }
        const data = result.contextData ?? {};
        expect(data['redactedForSharedBand']).toBe(true);
        expect(data['status']).toBe('In Review');
        expect(data['program']).toBe('Clinic Accreditation');
        expect(data['openCheckCount']).toBe(1);
        expect(data['clockPaused']).toBe(true);
        expect(data['conditions']).toEqual([{ body: 'Adopt an infection-control policy', dueOn: '2027-02-01', status: 'Open' }]);
        expect(data['dueDates']).toEqual([{ label: 'Condition due', on: '2027-02-01' }]);
        expect(result.instructions).toContain(REVIEWER_CONFIDENTIALITY_INSTRUCTION);
        expect(result.instructions).toContain(SHARED_VIEWER_INSTRUCTION);
    });

    it('HasSharedViewer is true when any viewer is Shared', () => {
        expect(HasSharedViewer({ a: 'Team', b: 'Shared' })).toBe(true);
        expect(HasSharedViewer({ a: 'Team' })).toBe(false);
        expect(HasSharedViewer({})).toBe(false);
        expect(HasSharedViewer(null)).toBe(false);
    });
});

describe('CredentialingSpaceServerDriver.BuildAgentContext', () => {
    let reads: { entity: string; user: string | undefined }[];
    let provider: EntitiesOnlyProvider;

    const rows: Record<string, object[]> = {
        'MJ_BizApps_Collaboration: Spaces': [{ ParentID: APP_ID }],
        [CredentialingEntity.Application]: [snapshot().Application],
        [CredentialingEntity.ApplicationCheck]: snapshot().OpenChecks,
        [CredentialingEntity.Decision]: [{ ID: DECISION_ID }],
        [CredentialingEntity.ApplicationClockPause]: [snapshot().OpenPause as object],
        [CredentialingEntity.ProgramVersion]: [{ Label: '2026', ProgramID: PROGRAM_ID }],
        [CredentialingEntity.Program]: [{ Name: 'Clinic Accreditation' }],
        [CredentialingEntity.DecisionCondition]: snapshot().Conditions,
        [CredentialingEntity.ReviewAssignment]: snapshot().Reviewers,
        [CredentialingEntity.StaffTask]: snapshot().StaffTasks,
    };

    function params(spaceId: string, code: string, viewerBands: Record<string, 'Team' | 'Shared'>, parentId: string | null = null): AgentContextParams {
        const space = MakeEntity(mjBizAppsCollaborationSpaceEntity, 'MJ_BizApps_Collaboration: Spaces', { ID: spaceId, Name: 'Acme Clinic — Clinic Accreditation', ParentID: parentId });
        const spaceType = MakeEntity(mjBizAppsCollaborationSpaceTypeEntity, 'MJ_BizApps_Collaboration: Space Types', { Code: code, Name: code });
        return {
            actingUser: staffUser,
            provider,
            space,
            spaceType,
            configuration: {
                Settings: { StorageAccountID: null, Chats: { WhoCanStart: 'Anyone', AgentReplyMode: 'MentionOnly', HistoryOnAdd: 'None' }, Agents: { ListMode: 'Extend' }, Extensions: {} },
                Audience: 'StaffAndParticipants',
                Grants: { Agent: [], Action: [], Query: [], View: [], Dashboard: [], Component: [], KnowledgeSource: [] },
                DefaultAgentGrantID: null,
                DataReach: [],
                Chain: [],
                ReplacedKinds: [],
            },
            effectiveRules: { Chats: { WhoCanStart: 'Anyone', AgentReplyMode: 'MentionOnly', HistoryOnAdd: 'None' }, Agents: { ListMode: 'Extend' }, Extensions: {} },
            chatId: 'chat-1',
            viewerBands,
        };
    }

    beforeEach(() => {
        vi.spyOn(UserCache.Instance, 'GetSystemUser').mockReturnValue(systemUser);
        provider = new EntitiesOnlyProvider([new EntityInfo({ ID: '90000000-0000-0000-0000-000000000001', Name: CredentialingEntity.Application })]);
        reads = [];
        vi.spyOn(provider, 'RunView').mockImplementation(async (p: RunViewParams, user?: UserInfo) => {
            reads.push({ entity: p.EntityName ?? '', user: user?.ID });
            return ViewRows(rows[p.EntityName ?? ''] ?? []);
        });
    });

    afterEach(() => vi.restoreAllMocks());

    it('reads as the asking user and gives a Team-only chat the full context', async () => {
        const result = await new CredentialingSpaceServerDriver().BuildAgentContext(params(APP_ID, CREDENTIALING_SPACE_TYPES.Application, { [STAFF_USER_ID]: 'Team' }));
        expect(JSON.stringify(result)).toContain('Dr. Jane Reviewer');
        expect(result.contextData?.['program']).toBe('Clinic Accreditation');
        expect(reads.filter((r) => r.entity !== 'MJ_BizApps_Collaboration: Spaces').every((r) => r.user === STAFF_USER_ID)).toBe(true);
    });

    it('redacts and never reads reviewer or staff-task rows when an applicant is in the chat', async () => {
        const result = await new CredentialingSpaceServerDriver().BuildAgentContext(
            params(APP_ID, CREDENTIALING_SPACE_TYPES.Application, { [STAFF_USER_ID]: 'Team', [APPLICANT_USER_ID]: 'Shared' }),
        );
        expect(JSON.stringify(result)).not.toContain('Dr. Jane Reviewer');
        expect(result.contextData?.['redactedForSharedBand']).toBe(true);
        expect(reads.map((r) => r.entity)).not.toContain(CredentialingEntity.ReviewAssignment);
        expect(reads.map((r) => r.entity)).not.toContain(CredentialingEntity.StaffTask);
    });

    it('resolves the review panel to its application', async () => {
        const result = await new CredentialingSpaceServerDriver().BuildAgentContext(params(PANEL_ID, CREDENTIALING_SPACE_TYPES.ReviewPanel, { [STAFF_USER_ID]: 'Team' }, APP_ID));
        expect(result.contextData?.['applicationId']).toBe(APP_ID);
    });

    it('gives nothing when the application cannot be read', async () => {
        rows[CredentialingEntity.Application] = [];
        try {
            const result = await new CredentialingSpaceServerDriver().BuildAgentContext(params(APP_ID, CREDENTIALING_SPACE_TYPES.Application, { [STAFF_USER_ID]: 'Team' }));
            expect(result).toEqual({ instructions: [], contextData: {} });
        } finally {
            rows[CredentialingEntity.Application] = [snapshot().Application];
        }
    });
});
