import { afterEach, describe, expect, it } from 'vitest';
import { RemoteOperationError, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { CreateReviewAdvanceDriver, ReviewAdvanceDriverBase, type ReviewAdvanceInput } from '@mj-biz-apps/caliber-server';
import type { RecordAssessmentInput } from '@mj-biz-apps/credentialing-core-entities-server';
import { CredentialingReviewAdvanceDriver, CREDENTIALING_REVIEW_ADVANCE_DRIVER } from '../CredentialingReviewAdvanceDriver.js';
import { DecisionEffectOf, MapReviewToResults, type ReviewFacts } from '../ReviewResultMapping.js';

const APP = '22222222-2222-2222-2222-222222222222';
const STD = '44444444-4444-4444-4444-444444444444';
const STD_2 = '66666666-6666-6666-6666-666666666666';
const EVAL = '55555555-5555-5555-5555-555555555555';
const reviewer = { ID: 'reviewer' } as UserInfo;
const provider = {} as IMetadataProvider;

function facts(overrides: Partial<ReviewFacts> = {}): ReviewFacts {
    return { AssessmentID: 'assess-1', RubricEvaluationID: EVAL, OverallScore: 0.8312345, Invites: [{ ApplicationID: APP, StandardID: STD }], ...overrides };
}

function input(disposition: string): ReviewAdvanceInput {
    return {
        assessmentId: 'assess-1', assessmentSessionId: 'session-1', engagementId: null, disposition,
        reviewerUserId: 'reviewer', companyId: null, dispositionOutcomes: [], recordBinding: null,
    };
}

describe('ReviewResultMapping', () => {
    it('maps Advance to pass, Reject to fail, anything else to nothing', () => {
        expect(DecisionEffectOf('Advance')).toBe('pass');
        expect(DecisionEffectOf(' reject ')).toBe('fail');
        expect(DecisionEffectOf('Hold')).toBe('none');
        expect(DecisionEffectOf('Escalate')).toBe('none');
    });

    it('records Advance as a passed interview result with the evaluation, the assessment as reference and a 4-place score', () => {
        expect(MapReviewToResults(facts(), 'Advance')).toEqual<RecordAssessmentInput[]>([{
            ApplicationID: APP, StandardID: STD, Passed: true, Score: 0.8312, Source: 'Interview',
            ExternalReference: 'assess-1', RubricEvaluationID: EVAL,
        }]);
    });

    it('records Reject as failed; the score never decides pass/fail', () => {
        expect(MapReviewToResults(facts({ OverallScore: 0.99 }), 'Reject')[0]?.Passed).toBe(false);
    });

    it('passes no score outside 0..1 and none when Caliber produced none', () => {
        expect(MapReviewToResults(facts({ OverallScore: 87 }), 'Advance')[0]?.Score).toBeNull();
        expect(MapReviewToResults(facts({ OverallScore: null }), 'Advance')[0]?.Score).toBeNull();
    });

    it('records nothing for Hold or for a session this add-on did not invite', () => {
        expect(MapReviewToResults(facts(), 'Hold')).toEqual([]);
        expect(MapReviewToResults(facts({ Invites: [] }), 'Advance')).toEqual([]);
    });

    it('records the decision on every standard invited to the Step, each once', () => {
        const records = MapReviewToResults(facts({ Invites: [
            { ApplicationID: APP, StandardID: STD },
            { ApplicationID: APP, StandardID: STD_2 },
            { ApplicationID: APP.toUpperCase(), StandardID: STD.toUpperCase() },
        ] }), 'Advance');
        expect(records.map((r) => r.StandardID)).toEqual([STD, STD_2]);
        expect(records.every((r) => r.Passed)).toBe(true);
    });
});

describe('CredentialingReviewAdvanceDriver', () => {
    const recorded: RecordAssessmentInput[] = [];
    function wire(f: ReviewFacts | null, record?: (r: RecordAssessmentInput) => Promise<void>): void {
        CredentialingReviewAdvanceDriver.Seams.LoadFacts = async () => ({
            Session: f == null ? null : { StepID: 'step', SubjectEntityName: 'MJ_BizApps_Credentialing: Applications', SubjectID: APP },
            Facts: f,
        });
        CredentialingReviewAdvanceDriver.Seams.RecordResult = record ?? (async (r) => { recorded.push(r); });
    }
    afterEach(() => {
        recorded.length = 0;
        delete CredentialingReviewAdvanceDriver.Seams.LoadFacts;
        delete CredentialingReviewAdvanceDriver.Seams.RecordResult;
    });

    it("is registered for Caliber's ReviewAdvance seam as 'Credentialing'", () => {
        expect(CREDENTIALING_REVIEW_ADVANCE_DRIVER).toBe('Credentialing');
        expect(MJGlobal.Instance.ClassFactory.GetRegistration(ReviewAdvanceDriverBase, 'Credentialing')).not.toBeNull();
        expect(CreateReviewAdvanceDriver('Credentialing')).toBeInstanceOf(CredentialingReviewAdvanceDriver);
    });

    it('records the Advance decision and reports the application as advanced', async () => {
        wire(facts());
        const result = await new CredentialingReviewAdvanceDriver().Advance(input('Advance'), reviewer, provider);
        expect(result).toEqual({ entityName: 'MJ_BizApps_Credentialing: Applications', recordId: APP, outcome: 'advanced', stageId: null, stageName: null, stageSequence: null });
        expect(recorded).toHaveLength(1);
        expect(recorded[0].Passed).toBe(true);
    });

    it('records nothing and reports unchanged on Hold', async () => {
        wire(facts());
        const result = await new CredentialingReviewAdvanceDriver().Advance(input('Hold'), reviewer, provider);
        expect(result.outcome).toBe('unchanged');
        expect(recorded).toEqual([]);
    });

    it('reports none for a session that is not about a Credentialing application or has no invitation', async () => {
        wire(null);
        expect((await new CredentialingReviewAdvanceDriver().Advance(input('Advance'), reviewer, provider)).outcome).toBe('none');
        wire(facts({ Invites: [] }));
        expect((await new CredentialingReviewAdvanceDriver().Advance(input('Advance'), reviewer, provider)).outcome).toBe('none');
    });

    it("reports a Credentialing refusal as unchanged (permanent), not as a failure to retry", async () => {
        wire(facts(), async () => {
            throw new RemoteOperationError('REFUSED', 'This application is past In Review.');
        });
        const result = await new CredentialingReviewAdvanceDriver().Advance(input('Advance'), reviewer, provider);
        expect(result.outcome).toBe('unchanged');
    });

    it('records the decision on both standards when two standards share the Caliber Step', async () => {
        wire(facts({ Invites: [{ ApplicationID: APP, StandardID: STD }, { ApplicationID: APP, StandardID: STD_2 }] }));
        const result = await new CredentialingReviewAdvanceDriver().Advance(input('Reject'), reviewer, provider);
        expect(result.outcome).toBe('advanced');
        expect(recorded.map((r) => [r.StandardID, r.Passed])).toEqual([[STD, false], [STD_2, false]]);
    });

    it('still records the other standards when Credentialing refuses one', async () => {
        wire(facts({ Invites: [{ ApplicationID: APP, StandardID: STD }, { ApplicationID: APP, StandardID: STD_2 }] }), async (r) => {
            if (r.StandardID === STD) throw new RemoteOperationError('REFUSED', 'Not in scope.');
            recorded.push(r);
        });
        const result = await new CredentialingReviewAdvanceDriver().Advance(input('Advance'), reviewer, provider);
        expect(result.outcome).toBe('advanced');
        expect(recorded.map((r) => r.StandardID)).toEqual([STD_2]);
    });

    it("throws any other failure so Caliber's follow-up retries it", async () => {
        wire(facts(), async () => {
            throw new Error('connection reset');
        });
        await expect(new CredentialingReviewAdvanceDriver().Advance(input('Advance'), reviewer, provider)).rejects.toThrow('connection reset');
    });
});
