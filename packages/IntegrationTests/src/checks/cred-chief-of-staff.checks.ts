/**
 * `cred-chief-of-staff` — the `Credentialing` skill of the Chief of Staff agent, run LIVE
 * (`CRD-44 - Chief of Staff`). A staff member of OrgA asks the real Chief of Staff agent a
 * credentialing question through `AgentRunner`, on the model its metadata names. Asserted:
 * 1. the answer names at least one real seeded application or program the staff member can see;
 * 2. the run mutates nothing — `Applications` and `Decisions` row counts are equal before and after
 *    (the skill binds only `Get Records` / `Get Record`);
 * 3. the run spent real model tokens.
 * Modeled on BizApps Committees' live check AI1.
 */
import { AgentRunner } from '@memberjunction/ai-agents';
import { AIEngine } from '@memberjunction/aiengine';
import { LogStatus, type UserInfo } from '@memberjunction/core';
import { Assert, AssertEqual, IntegrationCheckRegistry, type IntegrationCheckContext, type NamedCheck } from '@memberjunction/testing-integration/registry';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';
import { FindRows, Quote } from '../wire.js';
import { GetOrLoadWorld } from '../world/load-world.js';

const CHIEF_OF_STAFF_AGENT = 'Chief of Staff';

const QUESTION =
    'Which credentialing applications are currently in review or waiting on a committee decision, and which programs are they in? ' +
    'Name each application and its program exactly as recorded, its status, and how long it has been in its current stage. Be concise.';

/** Statuses an application holds between submission and decision. */
const OPEN_REVIEW_STATUSES = ['Submitted', 'Screening', 'In Review', 'Info Requested', 'Site Visit', 'Team Report', 'Response to Report', 'Committee', 'Executive Sign-Off'];

interface NamedRow {
    ID: string;
    Name: string;
}

interface AgentRunTokensRow {
    ID: string;
    TotalTokensUsed: number | null;
    TotalTokensUsedRollup: number | null;
}

function system(): UserInfo {
    return SystemUser.Get('cred-chief-of-staff checks');
}

/** Row counts of the records a read-only briefing must never change, read unfiltered as the system user. */
async function mutationSnapshot(ctx: IntegrationCheckContext): Promise<{ Applications: number; Decisions: number }> {
    const applications = await FindRows<{ ID: string }>(ctx, CredentialingEntity.Application, '', ['ID'], system());
    const decisions = await FindRows<{ ID: string }>(ctx, CredentialingEntity.Decision, '', ['ID'], system());
    return { Applications: applications.length, Decisions: decisions.length };
}

/** The application and program names the staff member can see, which a grounded answer must cite. */
async function seededNames(ctx: IntegrationCheckContext, staff: UserInfo, orgID: string): Promise<string[]> {
    const statuses = OPEN_REVIEW_STATUSES.map((s) => `'${Quote(s)}'`).join(', ');
    const applications = await FindRows<NamedRow>(ctx, CredentialingEntity.Application, `Status IN (${statuses})`, ['ID', 'Name'], staff);
    const programs = await FindRows<NamedRow>(ctx, CredentialingEntity.Program, `AccreditingOrganizationID = '${Quote(orgID)}'`, ['ID', 'Name'], staff);
    Assert(applications.length > 0, 'the world has applications in review that OrgA staff can see');
    Assert(programs.length > 0, 'OrgA staff can see their organization\'s programs');
    return [...applications, ...programs].map((r) => r.Name).filter((n) => n != null && n.trim().length > 0);
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-chief-of-staff.1',
        Name: 'the Chief of Staff agent answers a staff credentialing question live with real application or program names, mutates nothing, and spends real tokens',
        RequiresMutation: true,
        RequiresLiveModel: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const staff = world.StaffA;
            const names = await seededNames(ctx, staff, world.OrgA.ID);

            await AIEngine.Instance.Config(true, system(), ctx.Provider);
            const agent = AIEngine.Instance.Agents.find((a) => a.Name === CHIEF_OF_STAFF_AGENT);
            Assert(agent != null, `the "${CHIEF_OF_STAFF_AGENT}" agent is installed`);
            // The agent sees the skills catalog only when it may activate skills itself. MJ's metadata declares
            // 'Auto'; a host whose row says otherwise never offers the Credentialing skill, whatever the model does.
            Assert(
                agent.SkillActivationMode === 'Auto',
                `the "${CHIEF_OF_STAFF_AGENT}" agent may activate skills itself: SkillActivationMode is '${agent.SkillActivationMode}', ` +
                    `MJ's agent metadata declares 'Auto' (push MJ's metadata/agents again to restore it)`,
            );

            const before = await mutationSnapshot(ctx);
            const runner = new AgentRunner(ctx.Provider);
            const result = await runner.RunAgent({
                agent,
                contextUser: staff,
                provider: ctx.Provider,
                conversationMessages: [{ role: 'user', content: QUESTION }],
            });
            const after = await mutationSnapshot(ctx);

            const run = result.agentRun;
            Assert(result.success, `Chief of Staff run succeeded: ${run?.ErrorMessage ?? result.errorMessage ?? ''}`);
            const answer = run.Message ?? run.FinalPayload ?? '';
            LogStatus(`CRD-44 RESULT ${JSON.stringify({ AgentRunID: run.ID, Answer: answer.slice(0, 800) })}`);
            Assert(answer.length > 40, `the agent gave a substantive answer (${answer.length} chars): ${answer.slice(0, 200)}`);

            const lower = answer.toLowerCase();
            const cited = names.filter((n) => lower.includes(n.toLowerCase()));
            Assert(cited.length > 0, `the answer names a real seeded application or program (expected one of: ${names.join(', ')}); got: ${answer.slice(0, 600)}`);

            AssertEqual(after.Applications, before.Applications, 'Applications row count unchanged by the read-only briefing');
            AssertEqual(after.Decisions, before.Decisions, 'Decisions row count unchanged by the read-only briefing');

            const [stored] = await FindRows<AgentRunTokensRow>(ctx, 'MJ: AI Agent Runs', `ID = '${Quote(run.ID)}'`, ['ID', 'TotalTokensUsed', 'TotalTokensUsedRollup'], system());
            Assert(stored != null, `agent run ${run.ID} was saved`);
            const tokens = Math.max(stored.TotalTokensUsed ?? 0, stored.TotalTokensUsedRollup ?? 0, run.TotalTokensUsed ?? 0);
            Assert(tokens > 0, `the run spent real model tokens (got ${tokens})`);
            LogStatus(`CRD-44 RESULT ${JSON.stringify({ Tokens: tokens, Cited: cited })}`);
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
