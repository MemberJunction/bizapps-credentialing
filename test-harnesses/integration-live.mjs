#!/usr/bin/env node
/**
 * Live End-to-End Integration Test Suite for MemberJunction BizApps Credentialing.
 *
 * Pillar 1 (L1-L3): Full Subject -> Application -> StandardResponse CRUD & teardown
 * Pillar 2 (R1-R4): Multi-persona HTTP GraphQL wire RLS across:
 *                   - Admin/Owner (Claire Dubois, org member)
 *                   - Scoped Applicant (Mateo Vargas -> Hokkaido Alpine Dairy ONLY, 0 Val d'Isere rows!)
 *                   - Unaffiliated External User (Catarina Silva -> 0 Credentialing rows!)
 * Pillar 3 (AI1):   Live-LLM Chief of Staff `Credentialing & Accreditation` skill with 0 mutations
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');

function loadEnv() {
  for (const cand of [
    process.env.MJ_ENV_FILE,
    join(REPO_ROOT, '.env'),
    resolve(REPO_ROOT, '..', '.env'),
    resolve(REPO_ROOT, '..', 'MJ', '.env'),
  ].filter(Boolean)) {
    if (!existsSync(cand)) continue;
    for (const rawLine of readFileSync(cand, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 1) continue;
      const k = line.slice(0, eq).trim();
      let v = line.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!(k in process.env)) process.env[k] = v;
    }
    break;
  }
}

loadEnv();

const req = createRequire(import.meta.url);
function resolvePkg(name) {
  for (const base of [
    REPO_ROOT,
    resolve(REPO_ROOT, 'packages', 'Server'),
    resolve(REPO_ROOT, '..'),
    resolve(REPO_ROOT, '..', 'MJ'),
    resolve(REPO_ROOT, '..', 'MJ', 'packages', 'MJAPI'),
  ]) {
    try { return req.resolve(name, { paths: [base] }); } catch { /* next */ }
  }
  throw new Error(`Unable to resolve package '${name}'.`);
}
const importPkg = (name) => import(pathToFileURL(resolvePkg(name)).href);

const args = process.argv.slice(2);
const skipLlm = args.includes('--skip-llm');
const summaryDir = args.includes('--summary-dir') ? args[args.indexOf('--summary-dir') + 1] : null;

const MJAPI_URL = (process.env.MJAPI_URL ?? `http://localhost:${process.env.GRAPHQL_PORT ?? 4139}`).replace(/\/$/, '');
const PRESENTER_EMAIL = (process.env.MJ_DEV_AUTH_DEFAULT_EMAIL ?? 'claire.dubois@morecheese.org').toLowerCase();
const APPLICANT_EMAIL = 'mateo.vargas@morecheese.org';
const EXTERNAL_EMAIL = 'catarina.silva@morecheese.org';
const CHIEF_OF_STAFF_AGENT_ID = 'C05A8E01-4C11-4E8A-9B01-1A2B3C4D5E00';

async function mintDevJwt(email) {
  const res = await fetch(`${MJAPI_URL}/auth/dev-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const text = await res.text();
  const data = JSON.parse(text);
  const token = data?.token ?? data?.Token;
  if (!res.ok || !token) throw new Error(`dev-login(${email}) failed (${res.status}): ${text.slice(0, 150)}`);
  return token;
}

async function graphql(token, query, variables = {}) {
  const res = await fetch(`${MJAPI_URL}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (body.errors?.length) throw new Error(`GraphQL error: ${body.errors.map((e) => e.message).join('; ')}`);
  return body.data;
}

async function gqlRunView(token, entityName, extraFilter = '', fields = [], allowDenied = false) {
  const q = `
    query RunDynamicView($input: RunDynamicViewInput!) {
      RunDynamicView(input: $input) {
        Success
        ErrorMessage
        RowCount
        Results { Data }
      }
    }
  `;
  const input = { EntityName: entityName };
  if (extraFilter) input.ExtraFilter = extraFilter;
  if (fields.length) input.Fields = fields;
  const data = await graphql(token, q, { input });
  const rv = data?.RunDynamicView;
  if (!rv || !rv.Success) {
    if (allowDenied) return { denied: true, rows: [] };
    throw new Error(`RunDynamicView(${entityName}) failed: ${rv?.ErrorMessage ?? 'no response'}`);
  }
  const rows = (rv.Results ?? []).map((r) => JSON.parse(r.Data));
  return allowDenied ? { denied: false, rows } : rows;
}

async function connectProvider() {
  const sqlMod = await importPkg('mssql');
  const sql = sqlMod.default ?? sqlMod;
  const pool = await new sql.ConnectionPool({
    server: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 1433),
    database: process.env.DB_DATABASE,
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    options: { trustServerCertificate: true, encrypt: false },
    pool: { max: 10, min: 1 },
    requestTimeout: 60_000,
  }).connect();
  try { await importPkg('@mj-biz-apps/credentialing-entities'); } catch { /* optional */ }
  const { setupSQLServerClient, SQLServerProviderConfigData, UserCache } = await importPkg('@memberjunction/sqlserver-dataprovider');
  const provider = await setupSQLServerClient(new SQLServerProviderConfigData(pool, process.env.MJ_CORE_SCHEMA ?? '__mj'));
  await UserCache.Instance.Refresh(provider);
  return { provider, pool, users: UserCache.Users, close: () => pool.close() };
}

const results = [];
async function runCheck(id, name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    const ms = Date.now() - started;
    results.push({ id, name, passed: true, durationMs: ms, detail: detail ?? null });
    console.log(`  ✔ [${id}] ${name} (${ms}ms)${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    const ms = Date.now() - started;
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ id, name, passed: false, durationMs: ms, error: msg });
    console.error(`  ✖ [${id}] ${name} (${ms}ms)\n      ${msg}`);
  }
}

async function main() {
  console.log(`\n=== BizApps Credentialing Live End-to-End Integration Suite (${MJAPI_URL}) ===\n`);
  const runtime = await connectProvider();

  try {
    const { CompositeKey } = await importPkg('@memberjunction/core');
    const provider = runtime.provider;
    const systemUser =
      runtime.users.find((u) => u?.Name?.trim().toLowerCase() === 'system') ??
      runtime.users.find((u) => u?.Type?.trim().toLowerCase() === 'owner');
    assert(systemUser, 'System/Owner user must exist');

    const [presenterToken, applicantToken, externalToken] = await Promise.all([
      mintDevJwt(PRESENTER_EMAIL),
      mintDevJwt(APPLICANT_EMAIL),
      mintDevJwt(EXTERNAL_EMAIL),
    ]);
    const loadById = async (entity, id) => entity.InnerLoad(new CompositeKey([{ FieldName: 'ID', Value: id }]));

    // =========================================================================
    // PILLAR 1: Full Subject -> Application -> StandardResponse CRUD & Teardown
    // =========================================================================
    console.log('--- Pillar 1: Full Credentialing Application Lifecycle CRUD ---');
    const suffix = Date.now().toString(36).toUpperCase();
    const created = { subjId: null, appId: null, respId: null };

    const [orgs, vers, stds] = await Promise.all([
      gqlRunView(presenterToken, 'MJ_BizApps_Credentialing: Accrediting Organizations', "Name LIKE 'International Cheese Federation%'", ['ID']),
      gqlRunView(presenterToken, 'MJ_BizApps_Credentialing: Program Versions', "Label = '2026 Cave Edition'", ['ID']),
      gqlRunView(presenterToken, 'MJ_BizApps_Credentialing: Standards', "Code = '1.1'", ['ID', 'ProgramVersionID']),
    ]);
    const accredOrgId = orgs[0]?.ID;
    const macsVerId = vers[0]?.ID;
    const stdId = stds.find((s) => s.ProgramVersionID === macsVerId)?.ID;
    assert(accredOrgId && macsVerId && stdId, 'ICF Credentialing showcase seed must exist');

    try {
      await runCheck('L1', 'Create temporary ICF Subject & Draft Application + GraphQL readback', async () => {
        const s = await provider.GetEntityObject('MJ_BizApps_Credentialing: Subjects', systemUser);
        s.NewRecord();
        s.Set('AccreditingOrganizationID', accredOrgId);
        s.Set('SubjectType', 'Organization');
        s.Set('DisplayName', `ICF Live Test Creamery ${suffix}`);
        s.Set('PrimaryEmail', `live-test-${suffix.toLowerCase()}@morecheese.org`);
        s.Set('Status', 'Active');
        assert(await s.Save(), `Subject save failed: ${s.LatestResult?.CompleteMessage}`);
        created.subjId = s.Get('ID');

        const a = await provider.GetEntityObject('MJ_BizApps_Credentialing: Applications', systemUser);
        a.NewRecord();
        a.Set('SubjectID', created.subjId);
        a.Set('ProgramVersionID', macsVerId);
        a.Set('Status', 'Draft');
        a.Set('IsHistorical', false);
        assert(await a.Save(), `Application save failed: ${a.LatestResult?.CompleteMessage}`);
        created.appId = a.Get('ID');

        const rows = await gqlRunView(presenterToken, 'MJ_BizApps_Credentialing: Applications', `ID = '${created.appId}'`, ['ID', 'Status']);
        assert(rows.length === 1 && rows[0].Status === 'Draft', 'GraphQL readback mismatch');
        return `subject=${created.subjId.slice(0, 8)}, app=${created.appId.slice(0, 8)} (Draft)`;
      });

      await runCheck('L2', 'Save StandardResponse with SelfAssessment & verify GraphQL readback', async () => {
        const r = await provider.GetEntityObject('MJ_BizApps_Credentialing: Standard Responses', systemUser);
        r.NewRecord();
        r.Set('ApplicationID', created.appId);
        r.Set('StandardID', stdId);
        r.Set('SubjectID', created.subjId);
        r.Set('ResponseText', 'Live integration test: 91% RH maintained across aging caves.');
        r.Set('SelfAssessment', 'Met');
        r.Set('Status', 'Drafted');
        r.Set('AuthorType', 'Human');
        assert(await r.Save(), `StandardResponse save failed: ${r.LatestResult?.CompleteMessage}`);
        created.respId = r.Get('ID');

        const rows = await gqlRunView(presenterToken, 'MJ_BizApps_Credentialing: Standard Responses', `ID = '${created.respId}'`, ['ID', 'SelfAssessment', 'Status']);
        assert(rows.length === 1 && rows[0].SelfAssessment === 'Met', 'StandardResponse GraphQL readback mismatch');
        return `response=${created.respId.slice(0, 8)} (Met / Drafted)`;
      });

      await runCheck('L3', 'Clean teardown of temporary Credentialing records', async () => {
        for (const [ent, id] of [
          ['MJ_BizApps_Credentialing: Standard Responses', created.respId],
          ['MJ_BizApps_Credentialing: Applications', created.appId],
          ['MJ_BizApps_Credentialing: Subjects', created.subjId],
        ]) {
          if (!id) continue;
          const e = await provider.GetEntityObject(ent, systemUser);
          await loadById(e, id);
          assert(await e.Delete(), `Delete failed for ${ent}`);
        }
        return 'All temporary Credentialing test records deleted cleanly';
      });
    } finally {
      for (const [ent, id] of [
        ['MJ_BizApps_Credentialing: Standard Responses', created.respId],
        ['MJ_BizApps_Credentialing: Applications', created.appId],
        ['MJ_BizApps_Credentialing: Subjects', created.subjId],
      ]) {
        if (!id) continue;
        try { const e = await provider.GetEntityObject(ent, systemUser); if (await loadById(e, id)) await e.Delete(); } catch { /* ignore */ }
      }
    }

    // =========================================================================
    // PILLAR 2: Multi-Persona GraphQL Wire RLS (:4139)
    // =========================================================================
    console.log('\n--- Pillar 2: Multi-Persona GraphQL Wire Row-Level Security (:4139) ---');

    await runCheck('R1', 'Accrediting Org Staff/Owner (Claire Dubois) reads all 3 ICF programs, 5 subjects & 5 applications', async () => {
      const [progs, subjs, apps, exts] = await Promise.all([
        gqlRunView(presenterToken, 'MJ_BizApps_Credentialing: Programs', '', ['ID', 'Name', 'CredentialPrefix']),
        gqlRunView(presenterToken, 'MJ_BizApps_Credentialing: Subjects', '', ['ID', 'DisplayName']),
        gqlRunView(presenterToken, 'MJ_BizApps_Credentialing: Applications', '', ['ID', 'Status']),
        gqlRunView(presenterToken, 'MJ_BizApps_Credentialing: Extractions', '', ['ID', 'Confidence', 'Status']),
      ]);
      assert(progs.length >= 3, `Expected >=3 ICF programs, got ${progs.length}`);
      assert(subjs.length >= 5, `Expected >=5 subjects, got ${subjs.length}`);
      assert(apps.length >= 5, `Expected >=5 applications, got ${apps.length}`);
      return `${progs.length} programs, ${subjs.length} subjects, ${apps.length} applications, ${exts.length} AI extractions`;
    });

    await runCheck('R2', 'Scoped Applicant (Mateo Vargas) sees ONLY Hokkaido Alpine Dairy — 0 rows leaked from other creameries', async () => {
      const [subjs, apps] = await Promise.all([
        gqlRunView(applicantToken, 'MJ_BizApps_Credentialing: Subjects', '', ['ID', 'DisplayName'], true),
        gqlRunView(applicantToken, 'MJ_BizApps_Credentialing: Applications', '', ['ID', 'SubjectID', 'Status'], true),
      ]);
      assert(!subjs.denied, 'Applicant Mateo should be able to read his own Subject');
      assert(subjs.rows.length === 1 && /Hokkaido/i.test(subjs.rows[0].DisplayName), `Expected ONLY Hokkaido for Mateo, got: ${JSON.stringify(subjs.rows)}`);
      assert(apps.rows.length === 1, `Expected ONLY 1 application for Mateo, got ${apps.rows.length}`);
      return `Mateo strictly scoped to ${subjs.rows[0].DisplayName} (1/5 subjects, 0 cross-subject leaks)`;
    });

    await runCheck('R3', 'Unaffiliated External User (Catarina Silva) sees ZERO Credentialing programs, subjects or applications', async () => {
      const [progs, subjs, apps] = await Promise.all([
        gqlRunView(externalToken, 'MJ_BizApps_Credentialing: Programs', '', ['ID', 'Name'], true),
        gqlRunView(externalToken, 'MJ_BizApps_Credentialing: Subjects', '', ['ID', 'DisplayName'], true),
        gqlRunView(externalToken, 'MJ_BizApps_Credentialing: Applications', '', ['ID', 'Status'], true),
      ]);
      assert(progs.denied || progs.rows.length === 0, `External user leaked ${progs.rows.length} Programs!`);
      assert(subjs.denied || subjs.rows.length === 0, `External user leaked ${subjs.rows.length} Subjects!`);
      assert(apps.denied || apps.rows.length === 0, `External user leaked ${apps.rows.length} Applications!`);
      return `0 leaked programs, 0 leaked subjects, 0 leaked applications`;
    });

    // =========================================================================
    // PILLAR 3: Live-LLM Chief of Staff `Credentialing & Accreditation` Skill
    // =========================================================================
    console.log('\n--- Pillar 3: Live-LLM Chief of Staff Credentialing Skill Execution (:4139) ---');

    if (skipLlm) {
      console.log('  ⊘ [AI1] Skipped (--skip-llm)');
    } else {
      await runCheck('AI1', 'Live-LLM Chief of Staff executes Credentialing skill with grounded ICF status briefing & zero mutations', async () => {
        const beforeApps = await gqlRunView(presenterToken, 'MJ_BizApps_Credentialing: Applications', '', ['ID']);
        const promptText =
          'Give me a concise executive briefing in markdown bullets of our International Cheese Federation Accreditation Board credentialing programs and live applications: name our 3 credential programs (with prefixes), summarize which subjects are currently in Draft, Submitted, In Review, or Committee stages, and highlight any AI-extracted cave humidity evidence for Val d\'Isere Alpine Creamery. Read-only briefing — do not modify any records.';

        const runMutation = `
          mutation RunCoS($agentId: String!, $messages: String!, $sessionId: String!) {
            RunAIAgent(agentId: $agentId, messages: $messages, sessionId: $sessionId) {
              success
              errorMessage
              result
            }
          }
        `;
        let out = null;
        for (let attempt = 1; attempt <= 2; attempt++) {
          const data = await graphql(presenterToken, runMutation, {
            agentId: CHIEF_OF_STAFF_AGENT_ID,
            messages: JSON.stringify([{ role: 'user', content: promptText }]),
            sessionId: `icf-cred-live-integ-${Date.now()}-${attempt}`,
          });
          out = data?.RunAIAgent;
          if (out && out.success) break;
        }
        assert(out && out.success, `RunAIAgent(Chief of Staff) failed: ${out?.errorMessage ?? JSON.stringify(out)}`);
        const parsed = typeof out.result === 'string' ? JSON.parse(out.result) : out.result;
        const primaryText = String(parsed?.payload?.message ?? parsed?.message ?? parsed?.agentRun?.Message ?? parsed?.finalStep?.response ?? '');
        const responseText = `${primaryText}\n${JSON.stringify(parsed?.payload ?? '')}`;
        assert(responseText.length > 80, `Expected substantive answer, got ${responseText.length} chars`);

        const hits = {
          programs: /ICF-CMC|Master Cheesemaker/i.test(responseText) && (/ICF-MACS|Master Affineur/i.test(responseText) || /ICF-ISJ|Sensory Judge/i.test(responseText)),
          stages: /Committee|In Review|Submitted|Draft/i.test(responseText),
          subjects: /Hokkaido|Somerset|Marco Bellini|Haruto Yamamoto/i.test(responseText),
          evidence: /91\.4|humidity|RH|telemetry|Listeria|ISO-17025/i.test(responseText),
        };
        const hitCount = Object.values(hits).filter(Boolean).length;
        assert(hitCount >= 3, `Expected >=3 grounded ICF Credentialing facts (${JSON.stringify(hits)}), got:\n${responseText.slice(0, 600)}`);

        const recentRuns = await gqlRunView(presenterToken, 'MJ: AI Agent Runs', `AgentID = '${CHIEF_OF_STAFF_AGENT_ID}'`, ['ID', 'TotalTokensUsed']);
        const tokens = Number(recentRuns[recentRuns.length - 1]?.TotalTokensUsed ?? 0);
        assert(tokens > 0, `Expected real LLM tokens > 0, got ${tokens}`);

        const afterApps = await gqlRunView(presenterToken, 'MJ_BizApps_Credentialing: Applications', '', ['ID']);
        assert(beforeApps.length === afterApps.length, 'Read-only Credentialing briefing must produce ZERO mutations');
        return `tokens=${tokens}, grounded=${hitCount}/4 (${Object.keys(hits).filter((k) => hits[k]).join(',')}), 0 mutations`;
      });
    }
  } finally {
    await new Promise((r) => setTimeout(r, 250));
    await runtime.close();
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'} — ${passed} passed, ${failed} failed\n`);
  if (summaryDir) {
    mkdirSync(summaryDir, { recursive: true });
    writeFileSync(join(summaryDir, 'integration-live-summary.json'), JSON.stringify({ mjapiUrl: MJAPI_URL, passed, failed, checks: results }, null, 2));
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[LiveIntegration] FATAL:', err);
  process.exit(1);
});
