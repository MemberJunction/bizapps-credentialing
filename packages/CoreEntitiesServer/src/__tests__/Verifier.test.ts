import { beforeEach, describe, expect, it } from 'vitest';
import { UserInfo } from '@memberjunction/core';
import { RESPONSE_VERIFIER_AGENT, STANDARDS_REVIEWER_AGENT } from '@mj-biz-apps/credentialing-core';
import type { BindingEvaluationResult } from '../bindings/HostQueryEvaluator.js';
import { VerifierWorker, type VerifierData, type VerifierRunRecord, type VerifierSource, type VerifierStandard } from '../bindings/Verifier.js';
import type { DiscrepancyDraft } from '../review/ObservationWriter.js';
import type { EquivalenceJudge, EquivalenceResult } from '../services/CredentialingServices.js';
import { UUIDsEqual } from '@memberjunction/global';

const APP = 'A0000000-0000-4000-8000-0000000000A1';
const SUBJECT = '50000000-0000-4000-8000-000000000001';
const VERSION = '70000000-0000-4000-8000-000000000001';
const SECTION_ONE = '5E000000-0000-4000-8000-000000000001';
const SECTION_TWO = '5E000000-0000-4000-8000-000000000002';
const RUN_ONE = 'B1000000-0000-4000-8000-000000000001';
const RUN_TWO = 'B1000000-0000-4000-8000-000000000002';
const PROMPT_RUN = 'F0000000-0000-4000-8000-000000000001';
const SYSTEM = new UserInfo(undefined, { ID: 'U0000000-0000-4000-8000-000000000001', Name: 'system' });

function stdID(n: number): string {
    return `51000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

function srcID(n: number): string {
    return `52000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

interface StoredObservation {
    ID: string;
    StandardID: string;
    AgentName: string;
    Body: string;
    Confidence: number | null;
    ExpectedValue: string | null;
    FoundValue: string | null;
    AIPromptRunID: string | null;
    ReviewRunID: string;
    IsSuperseded: boolean;
}

class MemoryVerifierData implements VerifierData {
    public ApplicationStatus: VerifierRunRecord['ApplicationStatus'] = 'In Review';
    public IsHistorical = false;
    public ProgramVersionID = VERSION;
    public Standards: VerifierStandard[] = [];
    public Sources: VerifierSource[] = [];
    public ConfirmedByStandard = new Map<string, string | null>();
    public HostResults = new Map<string, BindingEvaluationResult>();
    public DocResults = new Map<string, string | null>();
    public Observations: StoredObservation[] = [];
    public PriorSourcesEvaluated = 0;
    private nextObs = 1;

    public async LoadScope(run: VerifierRunRecord): Promise<{
        Reviewable: boolean;
        Standards: VerifierStandard[];
        Sources: VerifierSource[];
        ConfirmedByStandard: Map<string, string | null>;
    }> {
        const reviewable = !this.IsHistorical && !['Draft', 'Withdrawn', 'Closed'].includes(this.ApplicationStatus);
        const standards = this.Standards.filter((s) => run.SectionID == null || s.SectionID === run.SectionID);
        return {
            Reviewable: reviewable,
            Standards: standards,
            Sources: this.Sources,
            ConfirmedByStandard: this.ConfirmedByStandard,
        };
    }

    public async EvaluateSource(source: VerifierSource): Promise<string | null> {
        if (source.SourceType === 'Prior Response') {
            this.PriorSourcesEvaluated += 1;
            throw new Error('Prior Response bindings must never be evaluated by Verifier.');
        }
        if (source.SourceType === 'Host Query') {
            const res = this.HostResults.get(source.ID);
            return res != null && res.Outcome === 'Value Found' ? res.Value : null;
        }
        return this.DocResults.get(source.ID) ?? null;
    }

    public async CommitStandards(
        run: VerifierRunRecord,
        updates: ReadonlyArray<{ StandardID: string; Drafts: readonly DiscrepancyDraft[] }>,
    ): Promise<number> {
        let written = 0;
        for (const item of updates) {
            for (const obs of this.Observations) {
                if (UUIDsEqual(obs.StandardID, item.StandardID) && obs.AgentName === RESPONSE_VERIFIER_AGENT && !obs.IsSuperseded) {
                    obs.IsSuperseded = true;
                }
            }
            for (const draft of item.Drafts) {
                this.Observations.push({
                    ID: `OBS-${this.nextObs++}`,
                    StandardID: item.StandardID,
                    AgentName: RESPONSE_VERIFIER_AGENT,
                    Body: `Instance data says "${draft.ExpectedValue}". The confirmed answer says "${draft.FoundValue}".`,
                    Confidence: draft.Confidence,
                    ExpectedValue: draft.ExpectedValue,
                    FoundValue: draft.FoundValue,
                    AIPromptRunID: draft.AIPromptRunID,
                    ReviewRunID: run.ID,
                    IsSuperseded: false,
                });
                written += 1;
            }
        }
        return written;
    }
}

class ScriptedJudge implements EquivalenceJudge {
    public Calls: Array<{ A: string; B: string; Statement: string }> = [];

    public constructor(private readonly handler: (a: string, b: string, statement: string) => EquivalenceResult) {}

    public async SameFact(a: string, b: string, standard: { Statement: string }): Promise<EquivalenceResult> {
        this.Calls.push({ A: a, B: b, Statement: standard.Statement });
        return this.handler(a, b, standard.Statement);
    }
}

describe('VerifierWorker', () => {
    let data: MemoryVerifierData;

    beforeEach(() => {
        data = new MemoryVerifierData();
        data.Standards = [
            { ID: stdID(1), SectionID: SECTION_ONE, Code: '1.1', Statement: 'Board size.' },
            { ID: stdID(2), SectionID: SECTION_ONE, Code: '1.2', Statement: 'Board cadence.' },
            { ID: stdID(3), SectionID: SECTION_TWO, Code: '2.1', Statement: 'Annual audit.' },
        ];
    });

    it('writes nothing when confirmed answer equals instance data or nothing is comparable', async () => {
        data.Sources = [
            { ID: srcID(1), StandardID: stdID(1), ProgramVersionID: VERSION, SourceType: 'Host Query', Status: 'Active', Mode: 'Verify Only', Rank: 1, Sequence: 0, QueryID: 'Q1', ResultField: 'Count', PartyParameter: 'ID', DocumentRequirementID: null },
            { ID: srcID(2), StandardID: stdID(2), ProgramVersionID: VERSION, SourceType: 'Host Query', Status: 'Active', Mode: 'Both', Rank: 1, Sequence: 0, QueryID: 'Q1', ResultField: 'Notes', PartyParameter: 'ID', DocumentRequirementID: null },
        ];
        data.ConfirmedByStandard.set(stdID(1), '1,000');
        data.HostResults.set(srcID(1), { Outcome: 'Value Found', Value: '1000.00', Note: '', QueryName: 'Q1' });
        data.ConfirmedByStandard.set(stdID(2), 'Weekly');
        data.HostResults.set(srcID(2), { Outcome: 'Nothing Found', Value: null, Note: '', QueryName: 'Q1' });

        const judge = new ScriptedJudge(() => {
            throw new Error('judge should not be called');
        });
        const run: VerifierRunRecord = { ID: RUN_ONE, ApplicationID: APP, SubjectID: SUBJECT, SectionID: null, EvaluationRunID: null, ApplicationStatus: 'In Review' };
        const result = await new VerifierWorker(data, () => judge).Run(run, SYSTEM);

        expect(result).toMatchObject({ Compared: 2, Discrepancies: 0, CouldNotJudge: 0 });
        expect(data.Observations).toHaveLength(0);
        expect(judge.Calls).toHaveLength(0);
    });

    it('writes a Discrepancy with ExpectedValue, FoundValue, Confidence 1, and fixed body on numeric difference', async () => {
        data.Sources = [
            { ID: srcID(1), StandardID: stdID(1), ProgramVersionID: VERSION, SourceType: 'Host Query', Status: 'Active', Mode: 'Verify Only', Rank: 1, Sequence: 0, QueryID: 'Q1', ResultField: 'BoardCount', PartyParameter: 'ID', DocumentRequirementID: null },
        ];
        data.ConfirmedByStandard.set(stdID(1), '12');
        data.HostResults.set(srcID(1), { Outcome: 'Value Found', Value: '9', Note: '', QueryName: 'Q1' });

        const judge = new ScriptedJudge(() => {
            throw new Error('judge should not be called');
        });
        const run: VerifierRunRecord = { ID: RUN_ONE, ApplicationID: APP, SubjectID: SUBJECT, SectionID: null, EvaluationRunID: null, ApplicationStatus: 'In Review' };
        const result = await new VerifierWorker(data, () => judge).Run(run, SYSTEM);

        expect(result).toMatchObject({ Compared: 1, Discrepancies: 1, CouldNotJudge: 0 });
        expect(data.Observations).toHaveLength(1);
        expect(data.Observations[0]).toMatchObject({
            StandardID: stdID(1),
            AgentName: RESPONSE_VERIFIER_AGENT,
            ExpectedValue: '9',
            FoundValue: '12',
            Confidence: 1,
            AIPromptRunID: null,
            Body: 'Instance data says "9". The confirmed answer says "12".',
        });
    });

    it('asks the judge for free text: writes nothing when Same, writes Discrepancy with judge confidence when different', async () => {
        data.Sources = [
            { ID: srcID(1), StandardID: stdID(1), ProgramVersionID: VERSION, SourceType: 'Host Query', Status: 'Active', Mode: 'Verify Only', Rank: 1, Sequence: 0, QueryID: 'Q1', ResultField: 'Policy', PartyParameter: 'ID', DocumentRequirementID: null },
            { ID: srcID(2), StandardID: stdID(2), ProgramVersionID: VERSION, SourceType: 'Host Query', Status: 'Active', Mode: 'Both', Rank: 1, Sequence: 0, QueryID: 'Q1', ResultField: 'Cadence', PartyParameter: 'ID', DocumentRequirementID: null },
        ];
        data.ConfirmedByStandard.set(stdID(1), 'The governing board meets four times a year.');
        data.HostResults.set(srcID(1), { Outcome: 'Value Found', Value: 'Board convenes quarterly.', Note: '', QueryName: 'Q1' });
        data.ConfirmedByStandard.set(stdID(2), 'The policy is reviewed monthly.');
        data.HostResults.set(srcID(2), { Outcome: 'Value Found', Value: 'Annual review only.', Note: '', QueryName: 'Q1' });

        const judge = new ScriptedJudge((a) =>
            a === 'Board convenes quarterly.'
                ? { Same: true, Confidence: 0.96, PromptRunID: PROMPT_RUN }
                : { Same: false, Confidence: 0.88, PromptRunID: PROMPT_RUN },
        );
        const run: VerifierRunRecord = { ID: RUN_ONE, ApplicationID: APP, SubjectID: SUBJECT, SectionID: null, EvaluationRunID: null, ApplicationStatus: 'In Review' };
        const result = await new VerifierWorker(data, () => judge).Run(run, SYSTEM);

        expect(result).toMatchObject({ Compared: 2, Discrepancies: 1, CouldNotJudge: 0 });
        expect(judge.Calls).toHaveLength(2);
        expect(data.Observations).toHaveLength(1);
        expect(data.Observations[0]).toMatchObject({
            StandardID: stdID(2),
            ExpectedValue: 'Annual review only.',
            FoundValue: 'The policy is reviewed monthly.',
            Confidence: 0.88,
            AIPromptRunID: PROMPT_RUN,
            Body: 'Instance data says "Annual review only.". The confirmed answer says "The policy is reviewed monthly.".',
        });
    });

    it('counts and notes when the judge cannot run and invents no discrepancy', async () => {
        data.Sources = [
            { ID: srcID(2), StandardID: stdID(2), ProgramVersionID: VERSION, SourceType: 'Host Query', Status: 'Active', Mode: 'Verify Only', Rank: 1, Sequence: 0, QueryID: 'Q1', ResultField: 'Cadence', PartyParameter: 'ID', DocumentRequirementID: null },
        ];
        data.ConfirmedByStandard.set(stdID(2), 'Monthly review.');
        data.HostResults.set(srcID(2), { Outcome: 'Value Found', Value: 'Annual review.', Note: '', QueryName: 'Q1' });

        const judge = new ScriptedJudge(() => ({ Kind: 'CouldNotRun', Reason: 'No AI model is available on this server.' }));
        const run: VerifierRunRecord = { ID: RUN_ONE, ApplicationID: APP, SubjectID: SUBJECT, SectionID: null, EvaluationRunID: null, ApplicationStatus: 'In Review' };
        const result = await new VerifierWorker(data, () => judge).Run(run, SYSTEM);

        expect(result.Compared).toBe(1);
        expect(result.Discrepancies).toBe(0);
        expect(result.CouldNotJudge).toBe(1);
        expect(result.Note).toContain('could not');
        expect(data.Observations).toHaveLength(0);
    });

    it('supersedes only Response Verifier rows on a second verify and leaves Standards Reviewer rows intact', async () => {
        data.Sources = [
            { ID: srcID(1), StandardID: stdID(1), ProgramVersionID: VERSION, SourceType: 'Host Query', Status: 'Active', Mode: 'Verify Only', Rank: 1, Sequence: 0, QueryID: 'Q1', ResultField: 'Count', PartyParameter: 'ID', DocumentRequirementID: null },
        ];
        data.Observations.push({
            ID: 'REV-1',
            StandardID: stdID(1),
            AgentName: STANDARDS_REVIEWER_AGENT,
            Body: 'Standards Reviewer finding.',
            Confidence: 0.9,
            ExpectedValue: null,
            FoundValue: null,
            AIPromptRunID: null,
            ReviewRunID: 'R-OTHER',
            IsSuperseded: false,
        });
        data.ConfirmedByStandard.set(stdID(1), '12');
        data.HostResults.set(srcID(1), { Outcome: 'Value Found', Value: '9', Note: '', QueryName: 'Q1' });

        const worker = new VerifierWorker(data, () => null);
        await worker.Run({ ID: RUN_ONE, ApplicationID: APP, SubjectID: SUBJECT, SectionID: null, EvaluationRunID: null, ApplicationStatus: 'In Review' }, SYSTEM);
        expect(data.Observations.filter((o) => !o.IsSuperseded)).toHaveLength(2);

        data.HostResults.set(srcID(1), { Outcome: 'Value Found', Value: '12', Note: '', QueryName: 'Q1' });
        await worker.Run({ ID: RUN_TWO, ApplicationID: APP, SubjectID: SUBJECT, SectionID: null, EvaluationRunID: null, ApplicationStatus: 'In Review' }, SYSTEM);

        const active = data.Observations.filter((o) => !o.IsSuperseded);
        expect(active.map((o) => o.ID)).toEqual(['REV-1']);
        expect(data.Observations.find((o) => UUIDsEqual(o.ID, 'OBS-1'))?.IsSuperseded).toBe(true);
    });

    it('never evaluates Prior Response, Proposed, Retired, or Prefill Only bindings', async () => {
        data.Sources = [
            { ID: srcID(1), StandardID: stdID(1), ProgramVersionID: VERSION, SourceType: 'Prior Response', Status: 'Active', Mode: 'Verify Only', Rank: 1, Sequence: 0, QueryID: null, ResultField: null, PartyParameter: null, DocumentRequirementID: null },
            { ID: srcID(2), StandardID: stdID(1), ProgramVersionID: VERSION, SourceType: 'Host Query', Status: 'Proposed', Mode: 'Verify Only', Rank: 2, Sequence: 1, QueryID: 'Q1', ResultField: 'Count', PartyParameter: 'ID', DocumentRequirementID: null },
            { ID: srcID(3), StandardID: stdID(1), ProgramVersionID: VERSION, SourceType: 'Host Query', Status: 'Retired', Mode: 'Both', Rank: 3, Sequence: 2, QueryID: 'Q1', ResultField: 'Count', PartyParameter: 'ID', DocumentRequirementID: null },
            { ID: srcID(4), StandardID: stdID(1), ProgramVersionID: VERSION, SourceType: 'Host Query', Status: 'Active', Mode: 'Prefill Only', Rank: 4, Sequence: 3, QueryID: 'Q1', ResultField: 'Count', PartyParameter: 'ID', DocumentRequirementID: null },
        ];
        data.ConfirmedByStandard.set(stdID(1), '12');

        const result = await new VerifierWorker(data, () => null).Run({ ID: RUN_ONE, ApplicationID: APP, SubjectID: SUBJECT, SectionID: null, EvaluationRunID: null, ApplicationStatus: 'In Review' }, SYSTEM);
        expect(result).toMatchObject({ Compared: 0, Discrepancies: 0, CouldNotJudge: 0 });
        expect(data.PriorSourcesEvaluated).toBe(0);
    });
});
