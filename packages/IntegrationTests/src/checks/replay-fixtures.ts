/**
 * The replay fixtures shared by `cred-replay` and `cred-import`: a fixture reviewer and judge, and the two
 * steps that carry an evaluation to its end in the check process. A running MJAPI runs the same queue and
 * the same `Replay.Advance` step from its own five-minute sweep, with no seam and the live model; these
 * helpers claim a check's runs at once and wait out any run or judgement that server took first, so a
 * check never leaves Pending Replay work behind for the server to run live.
 */
import type { UserInfo } from '@memberjunction/core';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import { CredentialingEntity, type ReplayVerdict } from '@mj-biz-apps/credentialing-core';
import {
    CredentialingServices,
    Replay,
    ReviewRunQueue,
    SystemUser,
    type ContextPacket,
    type ReplayJudge,
    type ReplayJudgeAnswer,
    type ReviewerAnswer,
    type ReviewerConfiguration,
    type StandardsReviewer,
    type SummaryAnswer,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { FindRows, Quote } from '../wire.js';
import { IN_PROCESS_DRAIN } from '../queue-hold.js';

function system(): UserInfo {
    return SystemUser.Get('replay fixtures');
}

/** A reviewer that answers every standard with a body naming the standard and the answer it read; its configuration is settable. */
export class ReplayFixtureReviewer implements StandardsReviewer {
    public Calls: string[] = [];
    public Template = 'Fixture reviewer template v1.';

    public async Review(packet: ContextPacket): Promise<ReviewerAnswer> {
        this.Calls.push(packet.Standard.Code);
        return {
            Kind: 'Verdict',
            Verdict: 'Deficient',
            Body: `AGENT ${packet.Standard.Code} :: ${packet.Response.Text ?? ''}`,
            Reasoning: 'Fixture.',
            Confidence: 0.8,
            BoardAction: false,
            Excerpt: null,
            DocumentID: null,
            PromptRunID: null,
        };
    }

    public async Summarize(findings: readonly string[]): Promise<SummaryAnswer> {
        return { Kind: 'Summary', Text: `${findings.length} findings.`, PromptRunID: null };
    }

    public async Configuration(): Promise<ReviewerConfiguration> {
        return { Template: this.Template, Models: ['Fixture Model@10'] };
    }
}

/** A judge whose verdict is decided by markers in the two texts; counts its calls. */
export class ReplayFixtureJudge implements ReplayJudge {
    public Calls: string[] = [];
    public readonly Rules: Array<{ Agent: string; Human: string; Verdict: ReplayVerdict }> = [];

    public async Compare(agent: string, human: string): Promise<ReplayJudgeAnswer> {
        this.Calls.push(`${agent} || ${human}`);
        const rule = this.Rules.find((r) => agent.includes(r.Agent) && human.includes(r.Human));
        return { Verdict: rule?.Verdict ?? 'No Match', PromptRunID: null };
    }
}

/** How long a check waits for work a running MJAPI took (a live run or judgement takes well under a minute). */
const SETTLE_TIMEOUT_MS = 240_000;

/** Polls `done` every 2 s for at most {@link SETTLE_TIMEOUT_MS}; fails naming `what` when it never holds. */
async function waitFor(done: () => Promise<boolean>, what: string): Promise<void> {
    const deadline = Date.now() + SETTLE_TIMEOUT_MS;
    while (!(await done())) {
        Assert(Date.now() < deadline, `timed out waiting for ${what}`);
        await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
}

/**
 * Drains the Replay runs of `applicationIDs` with the registered reviewer: one worker per application,
 * started together, so each Pending run is claimed within milliseconds of the call. A run a running MJAPI
 * claimed first is waited for, so the step after this one sees every run finished either way.
 */
export async function DrainReplayRuns(ctx: IntegrationCheckContext, applicationIDs: readonly string[]): Promise<void> {
    await Promise.all(applicationIDs.map((id) => ReviewRunQueue.CreateWorker({ Seams: { OnlyApplicationIDs: [id], RetrySpacingMinutes: 0, ...IN_PROCESS_DRAIN } }).DrainOnce()));
    const filter = `Kind = 'Replay' AND FinishedAt IS NULL AND ApplicationID IN (${applicationIDs.map((id) => `'${Quote(id)}'`).join(', ')})`;
    await waitFor(async () => (await FindRows<{ ID: string }>(ctx, CredentialingEntity.ReviewRun, filter, ['ID'], system())).length === 0, 'the Replay runs another server claimed to finish');
}

/**
 * Runs the app sweep's registered `Replay.Advance` step over `evaluationRunID` only — what the server's
 * sweep does, with no browser call. With `settle` (the default), the step is repeated until the
 * evaluation leaves `Running`: a running MJAPI's own sweep may be judging the same evaluation, and pairs it
 * holds are skipped here. A step meant to leave the evaluation `Running` (its runs unfinished, or a stop
 * injected) passes `settle: false`.
 */
export async function SweepReplay(ctx: IntegrationCheckContext, evaluationRunID: string, settle = true): Promise<void> {
    const step = CredentialingServices.SweepSteps.find((s) => s.Name === 'Replay.Advance');
    Assert(step != null, 'the app sweep registers the Replay.Advance step');
    const runOnce = async (): Promise<void> => {
        Replay.Seams.OnlyEvaluationIDs = [evaluationRunID];
        try {
            await step.Run(false);
        } finally {
            Replay.Seams.OnlyEvaluationIDs = undefined;
        }
    };
    await runOnce();
    if (!settle) {
        return;
    }
    await waitFor(async () => {
        const [row] = await FindRows<{ Status: string }>(ctx, CredentialingEntity.EvaluationRun, `ID = '${Quote(evaluationRunID)}'`, ['Status'], system());
        if (row?.Status !== 'Running') {
            return true;
        }
        await runOnce();
        return false;
    }, `evaluation ${evaluationRunID} to leave Running`);
}
