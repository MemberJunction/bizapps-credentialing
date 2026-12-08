import { describe, expect, it, vi } from 'vitest';
import type { IMetadataProvider } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingApplicationStageChangeEntity,
    mjBizAppsCredentialingDecisionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { MakeEntity, MakeUser } from './support/TestDoubles.js';
import { DecisionMoves } from '../decisions/DecisionMoves.js';
import { FormatDateOnlyIso, ProjectApplicantDecision } from '../decisions/DecisionProjection.js';
import type { OperationWriteScope } from '../guards/OperationWrite.js';

describe('FormatDateOnlyIso', () => {
    it('formats dates and ISO timestamps to YYYY-MM-DD in UTC and ignores empty/invalid input', () => {
        expect(FormatDateOnlyIso(null)).toBeNull();
        expect(FormatDateOnlyIso(undefined)).toBeNull();
        expect(FormatDateOnlyIso('   ')).toBeNull();
        expect(FormatDateOnlyIso('not-a-date')).toBeNull();
        expect(FormatDateOnlyIso('2026-11-18T15:30:00.000Z')).toBe('2026-11-18');
        expect(FormatDateOnlyIso(new Date('2027-01-05T00:00:00.000Z'))).toBe('2027-01-05');
    });
});

describe('ProjectApplicantDecision', () => {
    it('returns null unless Status is Signed and Outcome is present', () => {
        expect(ProjectApplicantDecision(null, [], 'Accreditation')).toBeNull();
        expect(
            ProjectApplicantDecision(
                { Status: 'Draft', Outcome: 'Approved', EffectiveDate: '2026-11-18', LetterFileID: 'FILE-1' },
                [{ Body: 'Included rec', IsIncluded: true, Sequence: 1 }],
                'Accreditation',
            ),
        ).toBeNull();
        expect(
            ProjectApplicantDecision(
                { Status: 'With Executive', Outcome: 'Approved', EffectiveDate: '2026-11-18', LetterFileID: null },
                [],
                'Recognition',
            ),
        ).toBeNull();
        expect(
            ProjectApplicantDecision(
                { Status: 'Signed', Outcome: null, EffectiveDate: '2026-11-18', LetterFileID: null },
                [],
                'Recognition',
            ),
        ).toBeNull();
    });

    it('projects Signed decision in program vocabulary with only included recommendations ordered by Sequence', () => {
        const projected = ProjectApplicantDecision(
            {
                Status: 'Signed',
                Outcome: 'Approved',
                EffectiveDate: '2026-12-01T12:00:00.000Z',
                LetterFileID: 'FILE-1',
            },
            [
                { Body: 'Second included', IsIncluded: true, Sequence: 20 },
                { Body: 'Excluded note', IsIncluded: false, Sequence: 5 },
                { Body: 'First included', IsIncluded: true, Sequence: 10 },
            ],
            'Recognition',
        );

        expect(projected).toEqual({
            Outcome: 'Recognized',
            EffectiveDate: '2026-12-01',
            Recommendations: ['First included', 'Second included'],
            HasLetter: true,
        });
    });

    it('sets HasLetter false when LetterFileID is null or whitespace', () => {
        const projected = ProjectApplicantDecision(
            {
                Status: 'Signed',
                Outcome: 'Deferred',
                EffectiveDate: null,
                LetterFileID: '   ',
            },
            [],
            'Certification',
        );

        expect(projected).toEqual({
            Outcome: 'Deferred',
            EffectiveDate: null,
            Recommendations: [],
            HasLetter: false,
        });
    });

    it('uses the program outcome label when provided', () => {
        const projected = ProjectApplicantDecision(
            {
                Status: 'Signed',
                Outcome: 'Approved',
                EffectiveDate: '2026-12-01',
                LetterFileID: 'FILE-2',
            },
            [],
            'Accreditation',
            'Accredited with conditions',
        );

        expect(projected).toEqual({
            Outcome: 'Accredited with conditions',
            EffectiveDate: '2026-12-01',
            Recommendations: [],
            HasLetter: true,
        });
    });
});

interface FakeDecisionMoveHarness {
    scope: OperationWriteScope;
    provider: IMetadataProvider;
    application: mjBizAppsCredentialingApplicationEntity;
    decision: mjBizAppsCredentialingDecisionEntity;
    stageChange: mjBizAppsCredentialingApplicationStageChangeEntity;
    saved: object[];
    cachedParents: Array<{ entity: string; id: string; subjectId: string }>;
}

function makeMoveHarness(
    appStatus: mjBizAppsCredentialingApplicationEntity['Status'],
): FakeDecisionMoveHarness {
    const saved: object[] = [];
    const cachedParents: Array<{ entity: string; id: string; subjectId: string }> = [];
    const stageChange = MakeEntity(mjBizAppsCredentialingApplicationStageChangeEntity, CredentialingEntity.ApplicationStageChange, {
        ApplicationID: '',
        SubjectID: '',
        FromStatus: 'Draft',
        ToStatus: 'Draft',
        ChangedByUserID: null,
        ChangedAt: new Date(0),
        Note: '',
    });

    const provider = new EntitiesOnlyProvider([]);
    vi.spyOn(provider, 'GetEntityObject').mockResolvedValue(stageChange);

    const scope: OperationWriteScope = {
        Provider: provider,
        Save: vi.fn(async (entity) => {
            saved.push(entity);
        }),
        Delete: vi.fn(async () => undefined),
        CacheParentSubject: vi.fn((entity, id, subjectId) => {
            cachedParents.push({ entity, id, subjectId });
        }),
    };

    const application = MakeEntity(mjBizAppsCredentialingApplicationEntity, CredentialingEntity.Application, {
        ID: 'APP-1',
        SubjectID: 'SUB-1',
        Status: appStatus,
        StageEnteredAt: null,
    });

    const decision = MakeEntity(mjBizAppsCredentialingDecisionEntity, CredentialingEntity.Decision, {
        ID: 'DEC-1',
        ApplicationID: 'APP-1',
        Status: 'Draft',
        ReturnedAt: new Date('2026-11-17T00:00:00.000Z'),
    });

    return { scope, provider, application, decision, stageChange, saved, cachedParents };
}

describe('DecisionMoves.SendToExecutive', () => {
    const systemUser = MakeUser('SYS-1');
    const staffUser = MakeUser('STAFF-1');

    it('advances a Committee application to Executive Sign-Off, records one stage change, and moves the decision With Executive', async () => {
        const harness = makeMoveHarness('Committee');
        const now = new Date('2026-11-18T12:00:00.000Z');

        await DecisionMoves.SendToExecutive({
            Scope: harness.scope,
            Provider: harness.provider,
            SystemUser: systemUser,
            ActingUser: staffUser,
            Application: harness.application,
            Decision: harness.decision,
            Actor: { UserID: staffUser.ID },
            Now: now,
        });

        expect(harness.application.Status).toBe('Executive Sign-Off');
        expect(harness.application.StageEnteredAt).toBe(now);
        expect(harness.stageChange.ApplicationID).toBe('APP-1');
        expect(harness.stageChange.SubjectID).toBe('SUB-1');
        expect(harness.stageChange.FromStatus).toBe('Committee');
        expect(harness.stageChange.ToStatus).toBe('Executive Sign-Off');
        expect(harness.stageChange.ChangedByUserID).toBe('STAFF-1');
        expect(harness.stageChange.ChangedAt).toBe(now);
        expect(harness.stageChange.Note).toBeNull();
        expect(harness.decision.Status).toBe('With Executive');
        expect(harness.decision.ReturnedAt).toBeNull();
        expect(harness.saved).toHaveLength(3);
        expect(harness.cachedParents).toEqual([
            { entity: 'MJ_BizApps_Credentialing: Applications', id: 'APP-1', subjectId: 'SUB-1' },
        ]);
    });

    it('records ChangedByUserID as null when Actor is System', async () => {
        const harness = makeMoveHarness('Committee');
        const now = new Date('2026-11-18T12:00:00.000Z');

        await DecisionMoves.SendToExecutive({
            Scope: harness.scope,
            Provider: harness.provider,
            SystemUser: systemUser,
            Application: harness.application,
            Decision: harness.decision,
            Actor: 'System',
            Now: now,
        });

        expect(harness.stageChange.ChangedByUserID).toBeNull();
        expect(harness.decision.Status).toBe('With Executive');
        expect(harness.decision.ReturnedAt).toBeNull();
    });

    it('re-sends from Executive Sign-Off without creating a duplicate stage change', async () => {
        const harness = makeMoveHarness('Executive Sign-Off');
        const now = new Date('2026-11-18T12:00:00.000Z');

        await DecisionMoves.SendToExecutive({
            Scope: harness.scope,
            Provider: harness.provider,
            SystemUser: systemUser,
            ActingUser: staffUser,
            Application: harness.application,
            Decision: harness.decision,
            Actor: { UserID: staffUser.ID },
            Now: now,
        });

        expect(harness.application.Status).toBe('Executive Sign-Off');
        expect(harness.decision.Status).toBe('With Executive');
        expect(harness.decision.ReturnedAt).toBeNull();
        expect(harness.saved).toEqual([harness.decision]);
    });

    it('refuses applications outside Committee or Executive Sign-Off', async () => {
        const harness = makeMoveHarness('In Review');
        await expect(
            DecisionMoves.SendToExecutive({
                Scope: harness.scope,
                Provider: harness.provider,
                SystemUser: systemUser,
                ActingUser: staffUser,
                Application: harness.application,
                Decision: harness.decision,
                Actor: { UserID: staffUser.ID },
                Now: new Date('2026-11-18T12:00:00.000Z'),
            }),
        ).rejects.toThrow('Committee or Executive Sign-Off');
        expect(harness.saved).toHaveLength(0);
    });
});
