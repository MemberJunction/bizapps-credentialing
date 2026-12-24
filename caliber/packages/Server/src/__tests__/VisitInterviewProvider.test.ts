import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IMetadataProvider } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { DEFAULT_EVAL_GIVE_UP_AGE_MS } from '@mj-biz-apps/caliber-server';
import { VisitInterviewRules } from '@mj-biz-apps/credentialing-core';
import { BaseVisitInterviewProvider, VISIT_INTERVIEW_PROVIDER_KEY } from '@mj-biz-apps/credentialing-core-entities-server';
import {
    VisitInterviewProvider,
    type VisitAssessmentRow,
    type VisitInterviewDueRow,
    type VisitInviteReadRow,
    type VisitScopeReadRow,
    type VisitSessionReadRow,
    type VisitTopicData,
} from '../VisitInterviewProvider.js';
import type { RubricCriterionRow, RubricEvaluationScoreRow, RubricScaleLevelRow } from '../VisitInterviewResults.js';

const IV_1 = '10000000-0000-4000-8000-000000000001';
const IV_2 = '10000000-0000-4000-8000-000000000002';
const IV_UNKNOWN = '10000000-0000-4000-8000-999999999999';
const VER_1 = '20000000-0000-4000-8000-000000000001';
const STD_1 = '30000000-0000-4000-8000-000000000001';
const STD_2 = '30000000-0000-4000-8000-000000000002';
const STD_3 = '30000000-0000-4000-8000-000000000003';
const STD_ASSESS = '30000000-0000-4000-8000-000000000004';
const STEP_ONE = '40000000-0000-4000-8000-000000000001';
const STEP_MANY = '40000000-0000-4000-8000-000000000002';
const STEP_NULL = '40000000-0000-4000-8000-000000000003';

const provider = {} as IMetadataProvider;

const NOW_ISO = '2027-01-15T12:00:00.000Z';
let nowMs = new Date(NOW_ISO).getTime();

let topics: VisitTopicData;
let protocols: Map<string, { maxAttempts: number | null; maxDurationSeconds: number | null }>;
let dueRows: VisitInterviewDueRow[];
let invites: VisitInviteReadRow[];
let sessions: VisitSessionReadRow[];
let scopes: VisitScopeReadRow[];
let assessments: VisitAssessmentRow[];
let evalScores: RubricEvaluationScoreRow[];
let criteria: RubricCriterionRow[];
let scaleLevels: RubricScaleLevelRow[];
let readCount: number;

function atOffset(ms: number): Date {
    return new Date(nowMs + ms);
}

beforeEach(() => {
    nowMs = new Date(NOW_ISO).getTime();
    readCount = 0;
    topics = {
        Standards: [
            { ID: STD_1, ResponseType: 'Narrative' },
            { ID: STD_2, ResponseType: 'Document' },
            { ID: STD_3, ResponseType: 'Narrative' },
            { ID: STD_ASSESS, ResponseType: 'Assessment' },
        ],
        Mappings: [
            { StandardID: STD_1, CaliberStepID: STEP_ONE },
            { StandardID: STD_2, CaliberStepID: STEP_MANY },
            { StandardID: STD_3, CaliberStepID: STEP_NULL },
            { StandardID: STD_ASSESS, CaliberStepID: STEP_ONE },
        ],
    };
    protocols = new Map([
        [STEP_ONE.toLowerCase(), { maxAttempts: 1, maxDurationSeconds: 900 }],
        [STEP_MANY.toLowerCase(), { maxAttempts: 2, maxDurationSeconds: 900 }],
        [STEP_NULL.toLowerCase(), { maxAttempts: null, maxDurationSeconds: null }],
    ]);
    dueRows = [{ ID: IV_1, DueAt: atOffset(3_600_000), UpdatedAt: atOffset(-86_400_000) }];
    invites = [];
    sessions = [];
    scopes = [];
    assessments = [];
    evalScores = [];
    criteria = [];
    scaleLevels = [];

    VisitInterviewProvider.Seams.Now = () => new Date(nowMs);
    VisitInterviewProvider.Seams.LoadTopicData = async () => {
        readCount++;
        return topics;
    };
    VisitInterviewProvider.Seams.ResolveProtocol = async (stepID) => {
        const p = protocols.get(stepID.toLowerCase());
        if (p == null) {
            throw new Error(`Step ${stepID} could not be resolved`);
        }
        return p;
    };
    VisitInterviewProvider.Seams.LoadStateData = async () => {
        readCount++;
        return { Interviews: dueRows, Invites: invites, Sessions: sessions, Scopes: scopes };
    };
    VisitInterviewProvider.Seams.LoadResultData = async () => {
        readCount++;
        return {
            Invites: invites,
            Sessions: sessions,
            Assessments: assessments,
            Scores: evalScores,
            Criteria: criteria,
            ScaleLevels: scaleLevels,
        };
    };
});

afterEach(() => {
    for (const key of Object.keys(VisitInterviewProvider.Seams) as Array<keyof typeof VisitInterviewProvider.Seams>) {
        delete VisitInterviewProvider.Seams[key];
    }
});

describe('VisitInterviewProvider registration', () => {
    it('registers as BaseVisitInterviewProvider under VISIT_INTERVIEW_PROVIDER_KEY', () => {
        const instance = MJGlobal.Instance.ClassFactory.CreateInstance<BaseVisitInterviewProvider>(
            BaseVisitInterviewProvider,
            VISIT_INTERVIEW_PROVIDER_KEY,
        );
        expect(instance).toBeInstanceOf(VisitInterviewProvider);
    });
});

describe('VisitInterviewProvider.TopicStandardIDs', () => {
    it('returns non-Assessment mapped standards whose Step resolves MaxAttempts = 1', async () => {
        const ids = await new VisitInterviewProvider().TopicStandardIDs(VER_1, provider);
        expect(ids).toEqual([STD_1]);
    });

    it('throws when a mapped Step cannot be resolved', async () => {
        protocols.delete(STEP_ONE.toLowerCase());
        const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await expect(new VisitInterviewProvider().TopicStandardIDs(VER_1, provider)).rejects.toThrow('could not be resolved');
        expect(logged.mock.calls.flat().join(' ')).toContain(STEP_ONE);
        logged.mockRestore();
    });

    it('throws when reading topic data fails', async () => {
        VisitInterviewProvider.Seams.LoadTopicData = async () => {
            throw new Error('DB read failed');
        };
        await expect(new VisitInterviewProvider().TopicStandardIDs(VER_1, provider)).rejects.toThrow('DB read failed');
    });
});

describe('VisitInterviewProvider.States', () => {
    it('returns an empty map for empty IDs without reading', async () => {
        const result = await new VisitInterviewProvider().States([], provider);
        expect(result.size).toBe(0);
        expect(readCount).toBe(0);
    });

    it('throws when a read fails rather than returning Not Sent', async () => {
        VisitInterviewProvider.Seams.LoadStateData = async () => {
            throw new Error('sessions unavailable');
        };
        await expect(new VisitInterviewProvider().States([IV_1], provider)).rejects.toThrow('sessions unavailable');
    });

    it('returns an entry keyed by lower-case ID for every asked ID, including upper-case and unknown IDs', async () => {
        const result = await new VisitInterviewProvider().States([IV_1.toUpperCase(), IV_UNKNOWN.toUpperCase()], provider);
        expect(result.get(IV_1.toLowerCase())).toEqual({ State: 'Not Sent', AnswersReference: null });
        expect(result.get(IV_UNKNOWN.toLowerCase())).toEqual({ State: 'Not Sent', AnswersReference: null });
    });

    it('follows every row of the state decision table in priority order', async () => {
        const inv1: VisitInviteReadRow = {
            ID: 'inv-1',
            SiteVisitInterviewID: IV_1,
            InviteScopeID: 'scope-1',
            SentAt: atOffset(-60_000),
            CreatedAt: atOffset(-60_000),
        };
        invites = [inv1];
        scopes = [{ ID: 'scope-1', SubjectID: 'inv-1', Status: 'Active' }];

        // Row 5: SentAt set, active link, not yet due -> Sent
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Sent',
            AnswersReference: null,
        });

        // Row 1: Active session returnable -> In Progress
        sessions = [{ ID: 's1', SubjectID: 'inv-1', Status: 'Active', ResumeTokenExpiresAt: atOffset(60_000), CompletedAt: null, CreatedAt: atOffset(-10_000) }];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'In Progress',
            AnswersReference: null,
        });

        // Row 1: Active session with no return limit yet -> In Progress
        sessions = [{ ID: 's1', SubjectID: 'inv-1', Status: 'Active', ResumeTokenExpiresAt: null, CompletedAt: null, CreatedAt: atOffset(-10_000) }];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'In Progress',
            AnswersReference: null,
        });

        // Row 2: Active session past return time -> Scoring
        sessions = [{ ID: 's1', SubjectID: 'inv-1', Status: 'Active', ResumeTokenExpiresAt: atOffset(-1), CompletedAt: null, CreatedAt: atOffset(-10_000) }];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Scoring',
            AnswersReference: null,
        });

        // Row 2: Completed session younger than DEFAULT_EVAL_GIVE_UP_AGE_MS -> Scoring
        sessions = [{ ID: 's1', SubjectID: 'inv-1', Status: 'Completed', ResumeTokenExpiresAt: null, CompletedAt: atOffset(-(DEFAULT_EVAL_GIVE_UP_AGE_MS - 1000)), CreatedAt: atOffset(-DEFAULT_EVAL_GIVE_UP_AGE_MS) }];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Scoring',
            AnswersReference: null,
        });

        // Row 7: Completed session at or older than DEFAULT_EVAL_GIVE_UP_AGE_MS -> Failed
        sessions = [{ ID: 's1', SubjectID: 'inv-1', Status: 'Completed', ResumeTokenExpiresAt: null, CompletedAt: atOffset(-DEFAULT_EVAL_GIVE_UP_AGE_MS), CreatedAt: atOffset(-DEFAULT_EVAL_GIVE_UP_AGE_MS - 1000) }];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Failed',
            AnswersReference: null,
        });

        // Row 3: Evaluated session -> Finished with AnswersReference
        sessions = [{ ID: 's-eval', SubjectID: 'inv-1', Status: 'Evaluated', ResumeTokenExpiresAt: null, CompletedAt: atOffset(-5000), CreatedAt: atOffset(-10_000) }];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Finished',
            AnswersReference: 's-eval',
        });

        // Row 4: SentAt null, under 5 minutes old -> Sending; >= 5 minutes old -> Not Sent
        sessions = [];
        invites = [{ ID: 'inv-1', SiteVisitInterviewID: IV_1, InviteScopeID: null, SentAt: null, CreatedAt: atOffset(-(5 * 60_000 - 1)) }];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Sending',
            AnswersReference: null,
        });
        invites = [{ ID: 'inv-1', SiteVisitInterviewID: IV_1, InviteScopeID: null, SentAt: null, CreatedAt: atOffset(-(5 * 60_000)) }];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Not Sent',
            AnswersReference: null,
        });

        // Row 8: SentAt set, link active, past due -> Sent (which Label turns into Did not take part)
        dueRows = [{ ID: IV_1, DueAt: atOffset(-1000), UpdatedAt: atOffset(-86_400_000) }];
        invites = [inv1];
        scopes = [{ ID: 'scope-1', SubjectID: 'inv-1', Status: 'Active' }];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Sent',
            AnswersReference: null,
        });

        // Row 9: SentAt set, link revoked -> Not Sent
        scopes = [{ ID: 'scope-1', SubjectID: 'inv-1', Status: 'Revoked' }];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Not Sent',
            AnswersReference: null,
        });
    });

    it('treats Pending and Failed sessions as no session (failed then active, failed then finished, failed then past due)', async () => {
        invites = [{ ID: 'inv-1', SiteVisitInterviewID: IV_1, InviteScopeID: 'scope-1', SentAt: atOffset(-60_000), CreatedAt: atOffset(-60_000) }];
        scopes = [{ ID: 'scope-1', SubjectID: 'inv-1', Status: 'Active' }];

        // Failed then Active -> In Progress
        sessions = [
            { ID: 's-fail', SubjectID: 'inv-1', Status: 'Failed', ResumeTokenExpiresAt: null, CompletedAt: null, CreatedAt: atOffset(-50_000) },
            { ID: 's-act', SubjectID: 'inv-1', Status: 'Active', ResumeTokenExpiresAt: atOffset(60_000), CompletedAt: null, CreatedAt: atOffset(-10_000) },
        ];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())?.State).toBe('In Progress');

        // Failed then Evaluated -> Finished
        sessions = [
            { ID: 's-fail', SubjectID: 'inv-1', Status: 'Failed', ResumeTokenExpiresAt: null, CompletedAt: null, CreatedAt: atOffset(-50_000) },
            { ID: 's-eval', SubjectID: 'inv-1', Status: 'Evaluated', ResumeTokenExpiresAt: null, CompletedAt: atOffset(-5000), CreatedAt: atOffset(-10_000) },
        ];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Finished',
            AnswersReference: 's-eval',
        });

        // Failed then past due -> Sent (Did not take part)
        dueRows = [{ ID: IV_1, DueAt: atOffset(-1000), UpdatedAt: atOffset(-86_400_000) }];
        sessions = [
            { ID: 's-fail', SubjectID: 'inv-1', Status: 'Failed', ResumeTokenExpiresAt: null, CompletedAt: null, CreatedAt: atOffset(-50_000) },
            { ID: 's-pend', SubjectID: 'inv-1', Status: 'Pending', ResumeTokenExpiresAt: null, CompletedAt: null, CreatedAt: atOffset(-40_000) },
        ];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Sent',
            AnswersReference: null,
        });
    });

    it('keeps earlier AnswersReference while a new link is out, and returns to Finished on lapse or failed email (from Finished or Read)', async () => {
        invites = [
            { ID: 'inv-1', SiteVisitInterviewID: IV_1, InviteScopeID: 'scope-1', SentAt: atOffset(-7_200_000), CreatedAt: atOffset(-7_200_000) },
            { ID: 'inv-2', SiteVisitInterviewID: IV_1, InviteScopeID: 'scope-2', SentAt: atOffset(-3_600_000), CreatedAt: atOffset(-3_600_000) },
        ];
        scopes = [
            { ID: 'scope-1', SubjectID: 'inv-1', Status: 'Revoked' },
            { ID: 'scope-2', SubjectID: 'inv-2', Status: 'Active' },
        ];
        sessions = [
            { ID: 's-old-eval', SubjectID: 'inv-1', Status: 'Evaluated', ResumeTokenExpiresAt: null, CompletedAt: atOffset(-6_000_000), CreatedAt: atOffset(-6_500_000) },
        ];

        // While new link is still due -> Sent, but AnswersReference still points to s-old-eval
        dueRows = [{ ID: IV_1, DueAt: atOffset(3_600_000), UpdatedAt: atOffset(-86_400_000) }];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Sent',
            AnswersReference: 's-old-eval',
        });

        // After new link lapses past due -> returns to Finished with s-old-eval (Row 6 beats Row 8)
        dueRows = [{ ID: IV_1, DueAt: atOffset(-1000), UpdatedAt: atOffset(-86_400_000) }];
        const lapsed = (await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())!;
        expect(lapsed).toEqual({ State: 'Finished', AnswersReference: 's-old-eval' });
        // And Credentialing's Label rule gives 'Finished' (when Open after Resend from either Finished or Read).
        expect(VisitInterviewRules.Label({ Status: 'Open', State: lapsed.State, DueAt: atOffset(-1000), Now: new Date(nowMs) })).toBe('Finished');

        // If new email failed (stale pending row >= 5 min old, or deleted) -> Finished with s-old-eval
        invites = [
            { ID: 'inv-1', SiteVisitInterviewID: IV_1, InviteScopeID: 'scope-1', SentAt: atOffset(-7_200_000), CreatedAt: atOffset(-7_200_000) },
            { ID: 'inv-2', SiteVisitInterviewID: IV_1, InviteScopeID: null, SentAt: null, CreatedAt: atOffset(-400_000) },
        ];
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Finished',
            AnswersReference: 's-old-eval',
        });
    });

    it('does not take the link of an earlier request for the current one', async () => {
        invites = [
            { ID: 'inv-1', SiteVisitInterviewID: IV_1, InviteScopeID: 'scope-1', SentAt: atOffset(-3_600_000), CreatedAt: atOffset(-3_600_000) },
        ];
        scopes = [{ ID: 'scope-1', SubjectID: 'inv-1', Status: 'Active' }];
        const read = async () =>
            (await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())!;

        // Sent again a second ago, and the new link has not been claimed (or claiming it failed).
        dueRows = [{ ID: IV_1, DueAt: atOffset(3_600_000), UpdatedAt: atOffset(-1000) }];
        expect(await read()).toEqual({ State: 'Not Sent', AnswersReference: null });

        // Past the new due date it still says the email failed, never "Did not take part".
        dueRows = [{ ID: IV_1, DueAt: atOffset(-500), UpdatedAt: atOffset(-1000) }];
        const late = await read();
        expect(late.State).toBe('Not Sent');
        expect(
            VisitInterviewRules.Label({ Status: 'Open', State: late.State, DueAt: atOffset(-500), Now: new Date(nowMs) }),
        ).toBe('Email failed');

        // An unsent earlier claim does not hide the buttons behind "Sending".
        invites = [{ ...invites[0], SentAt: null, CreatedAt: atOffset(-60_000) }];
        expect((await read()).State).toBe('Not Sent');

        // Earlier answers stay available, and someone being interviewed on the earlier link still shows.
        sessions = [{ ID: 's1', SubjectID: 'inv-1', Status: 'Evaluated', ResumeTokenExpiresAt: null, CompletedAt: atOffset(-40_000), CreatedAt: atOffset(-50_000) }];
        expect(await read()).toEqual({ State: 'Finished', AnswersReference: 's1' });
        sessions = [{ ID: 's1', SubjectID: 'inv-1', Status: 'Active', ResumeTokenExpiresAt: null, CompletedAt: null, CreatedAt: atOffset(-50_000) }];
        expect((await read()).State).toBe('In Progress');

        // An invite made at the moment of the request, or later, belongs to it.
        sessions = [];
        invites = [{ ...invites[0], SentAt: atOffset(-1000), CreatedAt: atOffset(-1000) }];
        dueRows = [{ ID: IV_1, DueAt: atOffset(3_600_000), UpdatedAt: atOffset(-1000) }];
        expect((await read()).State).toBe('Sent');
    });

    it('follows the person session after a crash between mail and saving SentAt', async () => {
        invites = [{ ID: 'inv-1', SiteVisitInterviewID: IV_1, InviteScopeID: 'scope-1', SentAt: null, CreatedAt: atOffset(-600_000) }];
        scopes = [{ ID: 'scope-1', SubjectID: 'inv-1', Status: 'Active' }];
        sessions = [{ ID: 's1', SubjectID: 'inv-1', Status: 'Active', ResumeTokenExpiresAt: atOffset(60_000), CompletedAt: null, CreatedAt: atOffset(-1000) }];

        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'In Progress',
            AnswersReference: null,
        });
    });

    it('breaks ties for the newest invite by ID when __mj_CreatedAt is identical', async () => {
        const sameTime = atOffset(-60_000);
        invites = [
            { ID: '50000000-0000-4000-8000-000000000002', SiteVisitInterviewID: IV_1, InviteScopeID: 'sc-2', SentAt: null, CreatedAt: sameTime },
            { ID: '50000000-0000-4000-8000-000000000001', SiteVisitInterviewID: IV_1, InviteScopeID: 'sc-1', SentAt: sameTime, CreatedAt: sameTime },
        ];
        scopes = [{ ID: 'sc-1', SubjectID: '50000000-0000-4000-8000-000000000001', Status: 'Active' }];
        // ID ...0002 > ...0001, so ...0002 is newest (SentAt null, under 5 min old -> Sending).
        expect((await new VisitInterviewProvider().States([IV_1], provider)).get(IV_1.toLowerCase())).toEqual({
            State: 'Sending',
            AnswersReference: null,
        });
    });
});

describe('VisitInterviewProvider.Results', () => {
    const RV = 'rv-1';
    const SCALE = 'scale-1';

    beforeEach(() => {
        criteria = [
            { ID: 'c1', RubricVersionID: RV, ParentID: null, Key: 'cart', Name: 'Emergency cart', NodeType: 'Criterion', ScaleID: SCALE, Sequence: 1 },
        ];
        scaleLevels = [
            { ID: 'l0', ScaleID: SCALE, Label: 'Low', NormalizedValue: 0, Sequence: 1 },
            { ID: 'l1', ScaleID: SCALE, Label: 'High', NormalizedValue: 1, Sequence: 2 },
        ];
    });

    it('returns an empty array for empty IDs without reading', async () => {
        expect(await new VisitInterviewProvider().Results([], provider)).toEqual([]);
        expect(readCount).toBe(0);
    });

    it('returns the newest finished interview, and the earlier one until the new one finishes, with matching AnswersReference', async () => {
        invites = [
            { ID: 'inv-1', SiteVisitInterviewID: IV_1, InviteScopeID: 'sc-1', SentAt: atOffset(-7_200_000), CreatedAt: atOffset(-7_200_000) },
            { ID: 'inv-2', SiteVisitInterviewID: IV_1, InviteScopeID: 'sc-2', SentAt: atOffset(-100_000), CreatedAt: atOffset(-100_000) },
        ];
        scopes = [
            { ID: 'sc-1', SubjectID: 'inv-1', Status: 'Revoked' },
            { ID: 'sc-2', SubjectID: 'inv-2', Status: 'Active' },
        ];
        sessions = [
            { ID: 'sess-1', SubjectID: 'inv-1', Status: 'Evaluated', ResumeTokenExpiresAt: null, CompletedAt: atOffset(-6_000_000), CreatedAt: atOffset(-6_500_000) },
            { ID: 'sess-2', SubjectID: 'inv-2', Status: 'Active', ResumeTokenExpiresAt: atOffset(60_000), CompletedAt: null, CreatedAt: atOffset(-10_000) },
        ];
        assessments = [
            {
                ID: 'a-1',
                AssessmentSessionID: 'sess-1',
                RubricVersionID: RV,
                RubricEvaluationID: 'eval-1',
                Evidence: JSON.stringify([{ criterionKey: 'cart', quote: 'First quote', turnIndex: 1 }]),
                CreatedAt: atOffset(-5_900_000),
            },
        ];
        evalScores = [
            { EvaluationID: 'eval-1', CriterionID: 'c1', ScaleLevelID: 'l0', RawValue: null, IsNotApplicable: false, Rationale: 'First note' },
        ];

        const prov = new VisitInterviewProvider();
        const stateBefore = (await prov.States([IV_1.toUpperCase()], provider)).get(IV_1.toLowerCase())!;
        const resultsBefore = await prov.Results([IV_1.toUpperCase(), IV_2, IV_UNKNOWN], provider);
        expect(resultsBefore).toHaveLength(1);
        expect(resultsBefore[0].AnswersReference).toBe(stateBefore.AnswersReference);
        expect(resultsBefore[0].AnswersReference).toBe('sess-1');
        expect(resultsBefore[0].Answers).toEqual([
            { Point: 'Emergency cart', Level: 'Low', LevelRank: 0, Note: 'First note', Quotes: ['First quote'] },
        ]);

        // Now the new interview finishes!
        sessions[1] = { ID: 'sess-2', SubjectID: 'inv-2', Status: 'Evaluated', ResumeTokenExpiresAt: null, CompletedAt: atOffset(-1000), CreatedAt: atOffset(-10_000) };
        assessments.push({
            ID: 'a-2',
            AssessmentSessionID: 'sess-2',
            RubricVersionID: RV,
            RubricEvaluationID: 'eval-2',
            Evidence: JSON.stringify([{ criterionKey: 'cart', quote: 'Second quote', turnIndex: 1 }]),
            CreatedAt: atOffset(-500),
        });
        evalScores.push({ EvaluationID: 'eval-2', CriterionID: 'c1', ScaleLevelID: 'l1', RawValue: null, IsNotApplicable: false, Rationale: 'Second note' });

        const stateAfter = (await prov.States([IV_1], provider)).get(IV_1.toLowerCase())!;
        const resultsAfter = await prov.Results([IV_1], provider);
        expect(resultsAfter[0].AnswersReference).toBe(stateAfter.AnswersReference);
        expect(resultsAfter[0].AnswersReference).toBe('sess-2');
        expect(resultsAfter[0].Answers).toEqual([
            { Point: 'Emergency cart', Level: 'High', LevelRank: 1, Note: 'Second note', Quotes: ['Second quote'] },
        ]);
    });

    it('returns empty Answers when the completed assessment has no rubric evaluation', async () => {
        invites = [{ ID: 'inv-1', SiteVisitInterviewID: IV_1, InviteScopeID: 'sc-1', SentAt: atOffset(-10_000), CreatedAt: atOffset(-10_000) }];
        sessions = [{ ID: 'sess-1', SubjectID: 'inv-1', Status: 'Evaluated', ResumeTokenExpiresAt: null, CompletedAt: atOffset(-5000), CreatedAt: atOffset(-8000) }];
        assessments = [{ ID: 'a-1', AssessmentSessionID: 'sess-1', RubricVersionID: null, RubricEvaluationID: null, Evidence: null, CreatedAt: atOffset(-4000) }];

        const results = await new VisitInterviewProvider().Results([IV_1], provider);
        expect(results).toEqual([{ SiteVisitInterviewID: IV_1, AnswersReference: 'sess-1', Answers: [] }]);
    });

    it('throws when an Evaluated session has no Completed assessment', async () => {
        invites = [{ ID: 'inv-1', SiteVisitInterviewID: IV_1, InviteScopeID: 'sc-1', SentAt: atOffset(-10_000), CreatedAt: atOffset(-10_000) }];
        sessions = [{ ID: 'sess-1', SubjectID: 'inv-1', Status: 'Evaluated', ResumeTokenExpiresAt: null, CompletedAt: atOffset(-5000), CreatedAt: atOffset(-8000) }];
        assessments = [];

        await expect(new VisitInterviewProvider().Results([IV_1], provider)).rejects.toThrow('no completed assessment');
    });

    it('throws when a completed assessment has a RubricEvaluationID whose rubric has no criteria rows', async () => {
        invites = [{ ID: 'inv-1', SiteVisitInterviewID: IV_1, InviteScopeID: 'sc-1', SentAt: atOffset(-10_000), CreatedAt: atOffset(-10_000) }];
        sessions = [{ ID: 'sess-1', SubjectID: 'inv-1', Status: 'Evaluated', ResumeTokenExpiresAt: null, CompletedAt: atOffset(-5000), CreatedAt: atOffset(-8000) }];
        assessments = [{ ID: 'a-1', AssessmentSessionID: 'sess-1', RubricVersionID: RV, RubricEvaluationID: 'eval-1', Evidence: null, CreatedAt: atOffset(-4000) }];
        criteria = [];

        await expect(new VisitInterviewProvider().Results([IV_1], provider)).rejects.toThrow('no rubric criteria');

        // A rubric with only Group nodes and no Criterion nodes also throws.
        criteria = [{ ID: 'g1', RubricVersionID: RV, ParentID: null, Key: 'grp', Name: 'Group only', NodeType: 'Group', ScaleID: null, Sequence: 1 }];
        await expect(new VisitInterviewProvider().Results([IV_1], provider)).rejects.toThrow('no rubric criteria');
    });

    it('throws when a read fails', async () => {
        VisitInterviewProvider.Seams.LoadResultData = async () => {
            throw new Error('assessments read failed');
        };
        await expect(new VisitInterviewProvider().Results([IV_1], provider)).rejects.toThrow('assessments read failed');
    });
});
