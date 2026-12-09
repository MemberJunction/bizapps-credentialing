#!/usr/bin/env node
/**
 * README screenshots for BizApps Credentialing (`pnpm run screenshots:refresh`).
 *
 * Drives Chromium through Playwright at 1440x900 (deviceScaleFactor 2) against a running MJExplorer
 * (`--url`, default http://localhost:4820) on the showcase world (`pnpm run seed:showcase`), signed in as
 * each showcase persona through MJAPI's dev login (`--api`, default $MJAPI_URL, else http://localhost:4810):
 * Explorer's own dev-login request is routed to name the persona's email (Explorer mints the token itself).
 * Every shot must log zero console errors (MJ's `[WARNING]` lines excepted) and zero page errors; every PNG is brought under 500 KB.
 *
 *   01-staff-pipeline.png                 staff: the pipeline
 *   02-application-space-staff.png        staff: the application space overview, with the Team card
 *   03-application-space-applicant.png    applicant: the same space (Shared band only)
 *   04-standards-tab.png                  staff: the space's Standards tab
 *   05-team-space-review-workspace.png    reviewer: the desk review team space, review workspace
 *   06-team-meetings-tab.png              staff: the site visit team space, Meetings tab
 *   07-portal-my-applications.png         applicant: portal home, My applications
 *   08-chief-of-staff-credentialing.png   staff: the Chief of Staff answering a credentialing question
 *
 * Pages are opened with `domcontentloaded` and then given a settle wait and an element wait; never
 * `networkidle` (Explorer keeps a GraphQL websocket open, so the network is never idle).
 *
 * Usage:
 *   pnpm run screenshots:refresh
 *   node scripts/capture-readme-screenshots.mjs [--url <Explorer>] [--api <MJAPI>] [--out docs/images/readme] [--only 1,3,8] [--skip-chat]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HELP = `capture-readme-screenshots: the 8 README screenshots of the Credentialing showcase.

Usage:
  node scripts/capture-readme-screenshots.mjs [options]

Options:
  --url <url>      MJExplorer base URL (default http://localhost:4820)
  --api <url>      MJAPI base URL for dev login and lookups (default $MJAPI_URL, else http://localhost:4810)
  --out <dir>      output folder (default docs/images/readme)
  --only <list>    capture only these shot numbers, e.g. 1,3,8
  --skip-chat      skip shot 8 (no live LLM)
  --settle <ms>    settle wait after each navigation (default 4500)
  --help           print this text

Preconditions: seed:showcase, MJAPI with dev login, MJExplorer with local auth, Playwright installed in the workspace.`;

const ARGS = process.argv.slice(2).filter((a) => a !== '--');
if (ARGS.includes('--help') || ARGS.includes('-h')) {
  console.log(HELP);
  process.exit(0);
}
/** @param {string} flag @param {string | null} fallback */
const argValue = (flag, fallback) => {
  const i = ARGS.indexOf(flag);
  return i >= 0 && i + 1 < ARGS.length ? ARGS[i + 1] : fallback;
};

const ENV_PATH = path.join(REPO_ROOT, '.env');
if (existsSync(ENV_PATH) && typeof process.loadEnvFile === 'function') process.loadEnvFile(ENV_PATH);

const BASE_URL = String(argValue('--url', 'http://localhost:4820')).replace(/\/+$/, '');
const API_URL = String(argValue('--api', process.env.MJAPI_URL ?? 'http://localhost:4810')).replace(/\/+$/, '');
const OUT_DIR = path.resolve(REPO_ROOT, String(argValue('--out', 'docs/images/readme')));
/** Explorer's first load as a curated role takes about 20 s locally; leave room for a busy API. */
const OPEN_TIMEOUT_MS = 90_000;
const SETTLE_MS = Number(argValue('--settle', '4500'));
const SKIP_CHAT = ARGS.includes('--skip-chat');
const onlyArg = argValue('--only', null);
const ONLY = onlyArg ? new Set(onlyArg.split(',').map((s) => Number(s.trim())).filter((n) => n > 0)) : null;
const shouldRun = (/** @type {number} */ n) => (!ONLY || ONLY.has(n)) && !(n === 8 && SKIP_CHAT);
const MAX_BYTES = 490 * 1024;
/** A space page has loaded once its tab strip renders. */
const SPACE_LOADED = 'mjc-space-tabs';
/** The session storage key Explorer's local dev auth provider reads its token from. */

const PERSONAS = {
  Staff: 'staff.showcase@example.test',
  Reviewer: 'reviewer.showcase@example.test',
  Applicant: 'applicant.showcase@example.test',
};
const ORGANIZATION = 'Northfield Accreditation Council';
const APPLICANT_SUBJECT = 'Harborview Community Clinic';
const CHAT_PROMPT = `Using the Credentialing skill, brief me on ${ORGANIZATION}: applications in review, recent decisions with conditions, and credentials expiring in the next 60 days.`;

/**
 * Finds an installed package in this repository or in any sibling checkout of the workspace parent
 * (Playwright and sharp live in the MJ host checkout's node_modules).
 * @param {string} name @returns {string | null} the package directory
 */
function findPackage(name) {
  try {
    return path.dirname(createRequire(path.join(REPO_ROOT, 'package.json')).resolve(`${name}/package.json`));
  } catch {
    // not resolvable from this repository; search the workspace
  }
  const parent = path.dirname(REPO_ROOT);
  const candidates = [path.join(parent, 'node_modules', name), ...readdirSync(parent).map((d) => path.join(parent, d, 'node_modules', name))];
  return candidates.find((c) => existsSync(path.join(c, 'package.json'))) ?? null;
}

/** @param {string} dir */
const requireFrom = (dir) => createRequire(path.join(dir, 'package.json'));

// ── MJAPI: dev login and the showcase IDs ────────────────────────────────────────────────────────────

/** @param {string} email @returns {Promise<string>} */
async function devLogin(email) {
  const res = await fetch(`${API_URL}/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
  /** @type {{ token?: string; error?: string }} */
  const body = await res.json();
  if (!res.ok || body.token == null) throw new Error(`dev-login as ${email} failed (${res.status}): ${body.error ?? 'no token'}`);
  return body.token;
}

/**
 * Rows of a dynamic view, as the token's user.
 * @param {string} token @param {string} entityName @param {string} filter @param {string[]} fields
 * @returns {Promise<Record<string, string | null>[]>}
 */
async function view(token, entityName, filter, fields) {
  const query = `query RunDynamicView($input: RunDynamicViewInput!) { RunDynamicView(input: $input) { Success ErrorMessage Results { Data } } }`;
  const res = await fetch(`${API_URL}/`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables: { input: { EntityName: entityName, ExtraFilter: filter, Fields: fields } } }) });
  /** @type {{ data?: { RunDynamicView?: { Success: boolean; ErrorMessage?: string; Results?: { Data: string }[] } }; errors?: { message: string }[] }} */
  const json = await res.json();
  const rv = json.data?.RunDynamicView;
  if (json.errors?.length || !rv?.Success) throw new Error(`RunDynamicView ${entityName}: ${json.errors?.map((e) => e.message).join('; ') ?? rv?.ErrorMessage}`);
  return (rv.Results ?? []).map((r) => JSON.parse(r.Data));
}

/** @param {string} v */
const quote = (v) => v.replace(/'/g, "''");

async function showcaseIDs(staffToken) {
  // Subjects is row-level-security filtered, so the subject is read on its own (not in a subquery of another view).
  const subjects = await view(staffToken, 'MJ_BizApps_Credentialing: Subjects', `DisplayName = '${quote(APPLICANT_SUBJECT)}'`, ['ID']);
  const subjectList = subjects.map((s) => `'${quote(String(s.ID))}'`).join(',');
  const apps = subjectList === '' ? [] : await view(staffToken, 'MJ_BizApps_Credentialing: Applications', `IsHistorical = 0 AND SubjectID IN (${subjectList})`, ['ID']);
  if (apps.length === 0) throw new Error(`${APPLICANT_SUBJECT}'s application is missing: run pnpm run seed:showcase`);
  const applicationID = String(apps[0].ID);
  // A team is an IS-A space with its Review Team's ID (nested under the application's review panel).
  const teams = await view(staffToken, 'MJ_BizApps_Credentialing: Review Teams', `ApplicationID = '${quote(applicationID)}' AND Status = 'Active'`, ['ID', 'Kind']);
  const teamOf = (/** @type {string} */ kind) => String(teams.find((t) => t.Kind === kind)?.ID ?? '');
  const desk = teamOf('Desk Review');
  const site = teamOf('Site Visit');
  if (!desk || !site) throw new Error(`${APPLICANT_SUBJECT}'s review teams are missing: run pnpm run seed:showcase`);
  return { ApplicationID: applicationID, DeskSpaceID: desk, SiteSpaceID: site };
}

// ── Images ───────────────────────────────────────────────────────────────────────────────────────────

/** Brings a PNG under {@link MAX_BYTES}: sharp's palette PNG (2x, then 1x width), else macOS sips at 1440 wide. */
async function optimizePng(file) {
  let size = statSync(file).size;
  if (size <= MAX_BYTES) return size;
  const sharpDir = findPackage('sharp');
  if (sharpDir != null) {
    const sharp = requireFrom(sharpDir)('sharp');
    for (const width of [2880, 2160, 1440]) {
      const buf = await sharp(file).resize({ width, withoutEnlargement: true }).png({ compressionLevel: 9, palette: true, quality: 90, effort: 8 }).toBuffer();
      if (buf.length < size) {
        writeFileSync(file, buf);
        size = buf.length;
      }
      if (size <= MAX_BYTES) return size;
    }
  } else if (process.platform === 'darwin') {
    spawnSync('sips', ['--resampleWidth', '1440', file], { stdio: 'ignore' });
    size = statSync(file).size;
  }
  if (size > MAX_BYTES) throw new Error(`${path.basename(file)} is ${Math.round(size / 1024)} KB after optimizing (limit 500 KB)`);
  return size;
}

// ── The browser ──────────────────────────────────────────────────────────────────────────────────────

/**
 * A browser context signed in as `email`, with its console and page errors collected.
 * @param {import('playwright').Browser} browser @param {string} email
 */
async function personaPage(browser, email) {
  await devLogin(email); // fails fast, naming the persona, when MJAPI's dev login refuses it
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  // Explorer's local dev auth mints its own token from POST /auth/dev-login on every start, for the email it was built
  // with (LOCAL_DEV_EMAIL; MJAPI's default user when unset), and overwrites any token already in session storage. So the
  // persona is chosen on that request: its body names the persona's email.
  await context.route('**/auth/dev-login', (route) => route.continue({ postData: JSON.stringify({ email }) }));
  const page = await context.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('console', (msg) => {
    // MJ's LogWarning writes through the error channel with a `[WARNING]` prefix (MJCore logging.ts), so a handled
    // condition stays visible in production: an engine skipping a config the persona may not read is one. Not an error.
    if (msg.type() === 'error' && !msg.text().startsWith('[WARNING]')) errors.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  return { context, page, errors };
}

/**
 * Opens a route and lets it settle.
 * @param {import('playwright').Page} page @param {string} route @param {string | null} waitFor text or selector to wait for
 */
async function open(page, route, waitFor) {
  await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  if (waitFor) {
    try {
      await page.locator(waitFor).first().waitFor({ state: 'visible', timeout: OPEN_TIMEOUT_MS });
    } catch (err) {
      // What the page showed instead, for whoever reads the failure (outside the repository).
      const debugShot = path.join(tmpdir(), `credentialing-screenshot-timeout-${Date.now()}.png`);
      await page.screenshot({ path: debugShot, fullPage: true }).catch(() => undefined);
      throw new Error(`${route}: ${waitFor} did not appear in ${OPEN_TIMEOUT_MS / 1000}s (page captured at ${debugShot}): ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
    }
  }
  await page.waitForTimeout(SETTLE_MS);
}

/**
 * Clicks a tab by its visible name and lets it settle.
 * @param {import('playwright').Page} page @param {RegExp} name
 */
async function clickTab(page, name) {
  const tab = page.getByRole('tab', { name }).first();
  const target = (await tab.count()) > 0 ? tab : page.getByText(name).first();
  await target.click({ timeout: 15_000 });
  await page.waitForTimeout(2_500);
}

/** @type {{ file: string; caption: string; kb: number }[]} */
const shots = [];

/**
 * Takes one shot, asserts no errors since the persona's last shot, and optimizes it.
 * @param {{ page: import('playwright').Page; errors: string[] }} persona @param {string} file @param {string} caption
 */
async function shoot(persona, file, caption) {
  if (persona.errors.length > 0) throw new Error(`[${file}] ${persona.errors.length} console/page error(s):\n  ${persona.errors.join('\n  ')}`);
  const out = path.join(OUT_DIR, file);
  await persona.page.screenshot({ path: out, scale: 'device', type: 'png' });
  if (persona.errors.length > 0) throw new Error(`[${file}] ${persona.errors.length} console/page error(s):\n  ${persona.errors.join('\n  ')}`);
  const kb = Math.round((await optimizePng(out)) / 1024);
  shots.push({ file, caption, kb });
  console.log(`  ok  ${file} (${kb} KB) - ${caption}`);
}

async function main() {
  const playwrightDir = findPackage('playwright');
  if (playwrightDir == null) throw new Error('Playwright is not installed in this repository or any sibling checkout of the workspace (pnpm add -D playwright at the host, then npx playwright install chromium).');
  /** @type {typeof import('playwright')} */
  const { chromium } = requireFrom(playwrightDir)('playwright');
  mkdirSync(OUT_DIR, { recursive: true });
  console.log(`\n=== Credentialing README screenshots (${BASE_URL}, API ${API_URL}) ===\nOutput: ${OUT_DIR}\n`);

  const staffToken = await devLogin(PERSONAS.Staff);
  const ids = await showcaseIDs(staffToken);
  const spaceRoute = (/** @type {string} */ id) => `/app/credentialing/Team%20spaces?view=space&space=${id}`;

  const browser = await chromium.launch({ headless: true });
  try {
    const staff = await personaPage(browser, PERSONAS.Staff);
    if (shouldRun(1)) {
      await open(staff.page, '/app/credentialing/Pipeline', `text=${APPLICANT_SUBJECT}`);
      await shoot(staff, '01-staff-pipeline.png', 'Staff pipeline: every application of the body by stage');
    }
    if (shouldRun(2) || shouldRun(4)) {
      await open(staff.page, spaceRoute(ids.ApplicationID), `text=${APPLICANT_SUBJECT}`);
      if (shouldRun(2)) await shoot(staff, '02-application-space-staff.png', 'Application space, staff view, with the Team card');
      if (shouldRun(4)) {
        await clickTab(staff.page, /Standards/i);
        await shoot(staff, '04-standards-tab.png', 'Application space: the Standards tab');
      }
    }
    if (shouldRun(6)) {
      await open(staff.page, spaceRoute(ids.SiteSpaceID), SPACE_LOADED);
      await clickTab(staff.page, /Meetings/i);
      await shoot(staff, '06-team-meetings-tab.png', 'Site visit team space: the Meetings tab with the scheduled visit');
    }
    if (shouldRun(8)) {
      // Staff reach the Chief of Staff through Explorer's floating assistant on any Credentialing page;
      // the Chat app is not among their applications.
      await open(staff.page, '/app/credentialing/Pipeline', `text=${APPLICANT_SUBJECT}`);
      await staff.page.locator('.chat-overlay-bubble').first().click();
      const input = staff.page.locator('mj-chat-agents-overlay textarea, mj-chat-agents-overlay [contenteditable="true"]').first();
      await input.waitFor({ state: 'visible', timeout: 60_000 });
      await input.click();
      await input.fill('');
      // Address the Chief of Staff directly with an @mention, as a staff member picks it from the suggestions.
      await input.pressSequentially('@Chief', { delay: 60 });
      await staff.page.locator('[class*="suggestion"]').filter({ hasText: 'Chief of Staff' }).first().click({ timeout: 15_000 });
      await staff.page.keyboard.type(` ${CHAT_PROMPT}`);
      await input.press('Enter');
      // Only the assistant panel counts: the Pipeline behind it names the same applicants.
      const answered = await staff.page.waitForFunction(
        ([names, userPrompt]) => {
          const panel = document.querySelector('mj-chat-agents-overlay');
          const text = panel instanceof HTMLElement ? panel.innerText : '';
          if (/No agent is available/i.test(document.body.innerText || '')) return 'no-agent';
          const reply = text.replace(userPrompt, '');
          const working = /agent is working|thinking/i.test(text);
          return !working && names.some((n) => reply.includes(n)) ? 'answered' : false;
        },
        [['Harborview', 'Lakeside', 'Riverside', 'Summit Imaging'], CHAT_PROMPT],
        { timeout: 240_000 },
      );
      if ((await answered.jsonValue()) !== 'answered') throw new Error('08: no agent answered the Chief of Staff prompt');
      await staff.page.waitForTimeout(2_500);
      await shoot(staff, '08-chief-of-staff-credentialing.png', 'Chief of Staff answering a credentialing question');
    }
    await staff.context.close();

    if (shouldRun(3) || shouldRun(7)) {
      const applicant = await personaPage(browser, PERSONAS.Applicant);
      if (shouldRun(7)) {
        await open(applicant.page, '/app/credentialing/My%20Applications', `text=${APPLICANT_SUBJECT}`);
        await shoot(applicant, '07-portal-my-applications.png', 'Applicant portal home: My applications');
      }
      if (shouldRun(3)) {
        await open(applicant.page, spaceRoute(ids.ApplicationID), `text=${APPLICANT_SUBJECT}`);
        await shoot(applicant, '03-application-space-applicant.png', 'The same application space as the applicant sees it');
      }
      await applicant.context.close();
    }

    if (shouldRun(5)) {
      const reviewer = await personaPage(browser, PERSONAS.Reviewer);
      await open(reviewer.page, spaceRoute(ids.DeskSpaceID), SPACE_LOADED);
      const reviewTab = reviewer.page.getByRole('tab', { name: /Review/i }).first();
      if ((await reviewTab.count()) > 0) {
        await reviewTab.click();
        await reviewer.page.waitForTimeout(2_500);
      }
      await shoot(reviewer, '05-team-space-review-workspace.png', 'Desk review team space with the review workspace');
      await reviewer.context.close();
    }
  } finally {
    await browser.close();
  }
  console.log(`\nPASS - ${shots.length} screenshots, 0 console errors, all under 500 KB.\n`);
}

main().catch((err) => {
  console.error(`\n[screenshots:refresh] FAILED: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  process.exit(1);
});
