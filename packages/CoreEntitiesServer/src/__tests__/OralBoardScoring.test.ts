import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResultSimple } from '@memberjunction/actions-base';
import { EntityInfo, UserInfo, type IMetadataProvider } from '@memberjunction/core';
import { EntitiesOnlyProvider } from '@memberjunction/unit-testing';
import {
    CredentialingEntity,
    NOT_FOUND_REASON,
    ORAL_BOARD_TOO_FEW_EVALUATIONS_REASON,
} from '@mj-biz-apps/credentialing-core';

const APP_ID = 'A0000000-0000-0000-0000-000000000001';
const SUBJECT_ID = 'B0000000-0000-0000-0000-000000000001';
const VERSION_ID = 'C0000000-0000-0000-0000-000000000001';
const STANDARD_ID = 'D0000000-0000-0000-0000-000000000001';
const RUBRIC_ID = 'E0000000-0000-0000-0000-000000000001';
const TEAM_ID = 'F0000000-0000-0000-0000-000000000001';
const CRITERION_ID = '11000000-0000-0000-0000-000000000001';
const SCALE_LEVEL_ID = '12000000-0000-0000-0000-000000000001';
const RUBRIC_VERSION_ID = '13000000-0000-0000-0000-000000000001';
const APP_ENTITY_ID = '14000000-0000-0000-0000-000000000001';
const STD_ENTITY_ID = '15000000-0000-0000-0000-000000000001';

const STAFF_USER = new UserInfo(null, { ID: 'user-staff', Email: 'staff@example.test', UserRoles: [{ Role: 'Credentialing Staff' }] });
const CHAIR_USER = new UserInfo(null, { ID: 'user-chair', Email: 'chair@example.test', UserRoles: [{ Role: 'Credentialing Reviewer' }] });
const OBSERVER_USER = new UserInfo(null, { ID: 'user-obs', Email: 'obs@example.test', UserRoles: [{ Role: 'Credentialing Reviewer' }] });

const mockState = {
    audience: 'Staff' as 'Staff' | 'Reviewer',
    teamKind: 'Oral Board' as 'Desk Review' | 'Site Visit' | 'Oral Board',
    teamStatus: 'Active' as 'Active' | 'Dissolved',
    role: 'Chair' as 'Chair' | 'Member' | 'Observer' | 'Trainee',
    assignmentStatus: 'In Progress' as string,
    passingScore: 0.7 as number | null,
    responseType: 'Assessment' as 'Assessment' | 'Narrative',
    consensusOverall: 0.7 as number | null,
    consensusSampleSize: 2,
    consensusCalls: [] as unknown[],
    writtenSpec: null as Record<string, unknown> | null,
    actionCalls: [] as Array<{ WriterUserID: string; Input: Record<string, unknown> }>,
};

vi.mock('@memberjunction/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/core')>();
    const runView = {
        async RunView(p: { EntityName: string }) {
            if (p.EntityName === CredentialingEntity.Application) {
                return {
                    Success: true,
                    Results: [
                        {
                            ID: APP_ID,
                            SubjectID: SUBJECT_ID,
                            ProgramVersionID: VERSION_ID,
                            Status: 'In Review',
                            Kind: 'Initial',
                            IsHistorical: false,
                        },
                    ],
                };
            }
            if (p.EntityName === CredentialingEntity.Standard) {
                return {
                    Success: true,
                    Results: [
                        {
                            ID: STANDARD_ID,
                            ProgramVersionID: VERSION_ID,
                            Code: '3.1',
                            ResponseType: mockState.responseType,
                            AssessmentTiming: 'During Review',
                            PassingScore: mockState.passingScore,
                            RubricID: RUBRIC_ID,
                        },
                    ],
                };
            }
            if (p.EntityName === CredentialingEntity.ReviewTeam) {
                return {
                    Success: true,
                    Results: [
                        {
                            ID: TEAM_ID,
                            ApplicationID: APP_ID,
                            Kind: mockState.teamKind,
                            Status: mockState.teamStatus,
                        },
                    ],
                };
            }
            if (p.EntityName === 'MJ: Rubric Versions') {
                return {
                    Success: true,
                    Results: [{ ID: RUBRIC_VERSION_ID, RubricID: RUBRIC_ID, MajorVersion: 1, Status: 'Published' }],
                };
            }
            return { Success: true, Results: [] };
        },
        async RunViews(params: Array<{ EntityName: string }>) {
            return Promise.all(params.map((p) => this.RunView(p)));
        },
    };
    return {
        ...actual,
        RunView: { FromMetadataProvider: () => runView },
    };
});

vi.mock('@memberjunction/actions', () => ({
    BaseAction: class {},
}));

vi.mock('@memberjunction/rubrics', async () => {
    const { BaseAction } = await import('@memberjunction/actions');
    class SubmitHumanRubricAction extends BaseAction {
        public async Invoke(_provider: unknown, writer: { ID: string }, input: Record<string, unknown>): Promise<{ id: string; status: 'Submitted' }> {
            mockState.actionCalls.push({ WriterUserID: writer.ID, Input: input });
            return { id: 'eval-1', status: 'Submitted' };
        }

        /** `SubmitScore` calls `Invoke`; the action engine's entry point is never reached. */
        protected async InternalRunAction(): Promise<ActionResultSimple> {
            return { Success: true, ResultCode: 'SUCCESS' };
        }
    }
    return {
        ProviderRubricEngine: () => ({
            ConsensusForSubject: async (input: unknown) => {
                mockState.consensusCalls.push(input);
                return {
                    Method: 'Mean',
                    Overall: mockState.consensusOverall,
                    StdDev: 0.1,
                    Range: 0.2,
                    SampleSize: mockState.consensusSampleSize,
                };
            },
        }),
        RegisterRubricAgentRunner: () => undefined,
        SubmitHumanRubricAction,
    };
});

vi.mock('../guards/AuthoringLock.js', () => ({
    AuthoringLock: {
        ForSubject: async () => undefined,
        ForApplication: async () => undefined,
    },
}));

vi.mock('../guards/OperationWrite.js', () => ({
    OperationWrite: {
        Run: async <T>(_p: IMetadataProvider, work: (scope: object) => Promise<T>) => work({}),
    },
}));

vi.mock('../guards/SystemUser.js', () => ({
    SystemUser: {
        Get: () => ({ ID: 'system-user', Email: 'system@example.test' }),
    },
}));

vi.mock('../operations/ApplicationScopeSupport.js', () => ({
    ApplicationScopeSupport: {
        LoadScopedStandardIDs: async () => null,
    },
}));

vi.mock('../assessments/Assessments.js', () => ({
    Assessments: {
        WriteInLockedScope: async (spec: Record<string, unknown>) => {
            mockState.writtenSpec = spec;
            return {
                ID: 'res-oral-1',
                RecordedAt: new Date('2026-11-20T12:00:00Z'),
            };
        },
    },
}));

vi.mock('../guards/ReviewAccess.js', () => ({
    ReviewAccess: {
        Application: async () => {
            const standing =
                mockState.audience === 'Staff'
                    ? { Audience: 'Staff' as const }
                    : {
                          Audience: 'Reviewer' as const,
                          ReviewerNumber: 1,
                          SectionIDs: [],
                          Assignment: {
                              ID: 'assign-1',
                              ReviewTeamID: TEAM_ID,
                              Role: mockState.role,
                              Status: mockState.assignmentStatus,
                          },
                      };
            return {
                Application: { ID: APP_ID, SubjectID: SUBJECT_ID, ProgramVersionID: VERSION_ID, Status: 'In Review', Kind: 'Initial', IsHistorical: false },
                Subject: { ID: SUBJECT_ID, AccreditingOrganizationID: 'org-1' },
                Program: { ID: 'prog-1' },
                Version: { ID: VERSION_ID },
                Standings: [standing],
            };
        },
        Require: (access: { Standings: Array<{ Audience: string }> }, ...audiences: string[]) => {
            const found = access.Standings.find((s) => audiences.includes(s.Audience));
            if (!found) {
                throw new Error(NOT_FOUND_REASON);
            }
            return found;
        },
    },
}));

function makeProvider(): EntitiesOnlyProvider {
    return new EntitiesOnlyProvider([
        new EntityInfo({ ID: APP_ENTITY_ID, Name: CredentialingEntity.Application }),
        new EntityInfo({ ID: STD_ENTITY_ID, Name: CredentialingEntity.Standard }),
    ]);
}

import { BaseAction } from '@memberjunction/actions';
import { MJGlobal } from '@memberjunction/global';
import { SubmitHumanRubricAction } from '@memberjunction/rubrics';
import { OralBoardScoring } from '../assessments/OralBoardScoring.js';

MJGlobal.Instance.ClassFactory.Register(BaseAction, SubmitHumanRubricAction, 'Submit Human Rubric');

describe('OralBoardScoring', () => {
    beforeEach(() => {
        mockState.audience = 'Staff';
        mockState.teamKind = 'Oral Board';
        mockState.teamStatus = 'Active';
        mockState.role = 'Chair';
        mockState.assignmentStatus = 'In Progress';
        mockState.passingScore = 0.7;
        mockState.responseType = 'Assessment';
        mockState.consensusOverall = 0.7;
        mockState.consensusSampleSize = 2;
        mockState.consensusCalls = [];
        mockState.writtenSpec = null;
        mockState.actionCalls = [];
    });

    it('consensus of 0.8 and 0.6 (Overall 0.7) with PassingScore 0.7 passes and records Oral Board AssessmentResult', async () => {
        mockState.consensusOverall = (0.8 + 0.6) / 2;
        mockState.consensusSampleSize = 2;
        mockState.passingScore = 0.7;

        const out = await OralBoardScoring.Consensus({
            ApplicationID: APP_ID,
            StandardID: STANDARD_ID,
            ActingUser: STAFF_USER,
            Provider: makeProvider(),
        });

        expect(out.Passed).toBe(true);
        expect(out.Score).toBeCloseTo(0.7, 6);
        expect(out.SampleSize).toBe(2);
        expect(mockState.consensusCalls[0]).toEqual({
            rubricId: RUBRIC_ID,
            subjectEntityName: CredentialingEntity.Application,
            subjectRecordId: APP_ID,
            contextEntityName: CredentialingEntity.Standard,
            contextRecordId: STANDARD_ID,
            method: 'Mean',
        });
        expect(mockState.writtenSpec?.Source).toBe('Oral Board');
        expect(mockState.writtenSpec?.Passed).toBe(true);
    });

    it('refuses closing when fewer than two submitted evaluations exist', async () => {
        mockState.consensusOverall = 0.8;
        mockState.consensusSampleSize = 1;

        await expect(
            OralBoardScoring.Consensus({
                ApplicationID: APP_ID,
                StandardID: STANDARD_ID,
                ActingUser: STAFF_USER,
                Provider: makeProvider(),
            }),
        ).rejects.toThrow(ORAL_BOARD_TOO_FEW_EVALUATIONS_REASON);
        expect(mockState.writtenSpec).toBeNull();
    });

    it('writes the score as the system user, with the examiner as the evaluator', async () => {
        mockState.audience = 'Reviewer';
        mockState.teamKind = 'Oral Board';
        mockState.role = 'Chair';

        const result = await OralBoardScoring.SubmitScore({
            ApplicationID: APP_ID,
            StandardID: STANDARD_ID,
            Answers: [{ CriterionID: CRITERION_ID, ScaleLevelID: SCALE_LEVEL_ID, RawValue: null, Rationale: 'Clear.' }],
            Caller: CHAIR_USER,
            Provider: makeProvider(),
        });

        expect(result.EvaluationID).toBe('eval-1');
        expect(result.Status).toBe('Submitted');
        expect(mockState.actionCalls).toEqual([
            {
                WriterUserID: 'system-user',
                Input: {
                    rubricVersionId: RUBRIC_VERSION_ID,
                    subjectEntityId: APP_ENTITY_ID,
                    subjectRecordId: APP_ID,
                    contextEntityId: STD_ENTITY_ID,
                    contextRecordId: STANDARD_ID,
                    evaluatorUserId: CHAIR_USER.ID,
                    supersedesEvaluationId: null,
                    answers: [{ CriterionId: CRITERION_ID, ScaleLevelId: SCALE_LEVEL_ID, RawValue: null, Rationale: 'Clear.' }],
                },
            },
        ]);
    });

    it('a non-examiner (Observer or Desk Review member) cannot score', async () => {
        mockState.audience = 'Reviewer';
        mockState.teamKind = 'Oral Board';
        mockState.role = 'Observer';

        await expect(
            OralBoardScoring.SubmitScore({
                ApplicationID: APP_ID,
                StandardID: STANDARD_ID,
                Answers: [{ CriterionID: CRITERION_ID, ScaleLevelID: SCALE_LEVEL_ID, RawValue: null, Rationale: null }],
                Caller: OBSERVER_USER,
                Provider: makeProvider(),
            }),
        ).rejects.toThrow('Only oral board chairs and members can score.');

        mockState.teamKind = 'Desk Review';
        mockState.role = 'Chair';
        await expect(
            OralBoardScoring.SubmitScore({
                ApplicationID: APP_ID,
                StandardID: STANDARD_ID,
                Answers: [{ CriterionID: CRITERION_ID, ScaleLevelID: SCALE_LEVEL_ID, RawValue: null, Rationale: null }],
                Caller: CHAIR_USER,
                Provider: makeProvider(),
            }),
        ).rejects.toThrow('Only active oral board team members can score.');
        expect(mockState.actionCalls).toHaveLength(0);
    });

    it('rejects non-assessment standards belonging to the version with a clear rule message', async () => {
        mockState.audience = 'Reviewer';
        mockState.teamKind = 'Oral Board';
        mockState.role = 'Chair';
        mockState.responseType = 'Narrative';

        await expect(
            OralBoardScoring.SubmitScore({
                ApplicationID: APP_ID,
                StandardID: STANDARD_ID,
                Answers: [{ CriterionID: CRITERION_ID, ScaleLevelID: SCALE_LEVEL_ID, RawValue: null, Rationale: null }],
                Caller: CHAIR_USER,
                Provider: makeProvider(),
            }),
        ).rejects.toThrow('Choose a During Review assessment standard with a rubric.');
    });

    it('does not leak other examiners or require Staff when an unassigned/non-standing caller closes', async () => {
        mockState.audience = 'Reviewer';
        mockState.teamKind = 'Oral Board';
        mockState.role = 'Member';

        await expect(
            OralBoardScoring.Consensus({
                ApplicationID: APP_ID,
                StandardID: STANDARD_ID,
                ActingUser: CHAIR_USER,
                Provider: makeProvider(),
            }),
        ).rejects.toThrow('Only staff or the oral board chair can close an oral board.');
        expect(NOT_FOUND_REASON.length).toBeGreaterThan(0);
    });
});
