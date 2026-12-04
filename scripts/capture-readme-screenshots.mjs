#!/usr/bin/env node
/**
 * Automated HiDPI (1440x900 @2x) Marketing Screenshot Capture for BizApps Credentialing.
 * Authenticates via local dev auth as Claire Dubois (claire.dubois@morecheese.org, CD)
 * and captures 7 crisp PNGs under docs/images/readme/ with zero console errors.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const OUT_DIR = join(REPO_ROOT, 'docs', 'images', 'readme');
const WORK_DIR = '/tmp/pw-pod2-work';
mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(WORK_DIR, { recursive: true });

const BASE_URL = process.env.MJ_EXPLORER_URL ?? 'http://localhost:4207';
const SESSION = process.env.PW_SESSION ?? 'pod2-pw';
const PW_BIN = process.env.PLAYWRIGHT_CLI_BIN ??
  (existsSync('/Users/amith/.nvm/versions/node/v20.20.1/bin/playwright-cli')
    ? '/Users/amith/.nvm/versions/node/v20.20.1/bin/playwright-cli'
    : 'playwright-cli');

const args = process.argv.slice(2);
const SKIP_CHAT_LLM = args.includes('--skip-chat');
const onlyArg = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const onlySet = onlyArg ? new Set(onlyArg.split(',').map((n) => Number(n.trim()))) : null;
const shouldRun = (num) => !onlySet || onlySet.has(num);

function pw(...cmdArgs) {
  return execFileSync(PW_BIN, [`-s=${SESSION}`, ...cmdArgs], {
    cwd: WORK_DIR,
    encoding: 'utf8',
    timeout: 180_000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function assertZeroConsoleErrors(label) {
  const out = pw('console', 'error');
  const lines = out.split(/\r?\n/).filter((l) => /\[ERROR\]|Error:/i.test(l) && !/favicon\.ico/i.test(l));
  if (lines.length > 0) {
    throw new Error(`[${label}] Browser console errors detected:\n${lines.join('\n')}`);
  }
}

const shots = [];
async function recordShot(filename, caption) {
  const fullPath = join(OUT_DIR, filename);
  const bytes = statSync(fullPath).size;
  const kb = Math.round(bytes / 1024);
  shots.push({ filename, caption, kb });
  console.log(`  ✔ ${filename} (${kb} KB) — ${caption}`);
}

async function main() {
  console.log(`\n=== BizApps Credentialing README Screenshot Capture (${BASE_URL}) ===`);
  console.log(`Output: ${OUT_DIR}\n`);

  try { pw('close'); } catch { /* ignore */ }

  try {
    pw('open', `${BASE_URL}/app/credentialing/Program%20Studio`);
    pw('resize', '1440', '900');

    // Initial login/bootstrap settle (wait until workspace spinner is gone)
    pw('run-code', `async page => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForFunction(() => {
        const t = document.body.innerText || '';
        return t.length > 80 && !t.includes('Loading workspace');
      }, undefined, { timeout: 60000 });
      await page.waitForTimeout(3500);
    }`);

    // 1. Program Studio (Hero)
    if (shouldRun(1)) {
      pw('run-code', `async page => {
        const prog = page.getByText('Master Affineur', { exact: false }).first();
        await prog.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
        if (await prog.isVisible().catch(() => false)) {
          await prog.click().catch(() => {});
          await page.waitForTimeout(3000);
        }
        await page.screenshot({ path: '${join(OUT_DIR, '01-credentialing-program-studio.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('01-credentialing-program-studio');
      await recordShot('01-credentialing-program-studio.png', 'Program Studio — ICF Accreditation Programs, Versioned Standards & Document Requirements');
    }

    // 2. Pipeline (All 5 ICF Applications)
    if (shouldRun(2)) {
      pw('goto', `${BASE_URL}/app/credentialing/Pipeline`);
      pw('run-code', `async page => {
        await page.waitForTimeout(4500);
        await page.screenshot({ path: '${join(OUT_DIR, '02-credentialing-pipeline.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('02-credentialing-pipeline');
      await recordShot('02-credentialing-pipeline.png', 'Staff Pipeline — Applications Across Draft, Submitted, In Review & Committee Stages');
    }

    // 3. My Applications (Applicant Home)
    if (shouldRun(3)) {
      pw('goto', `${BASE_URL}/app/credentialing/My%20Applications`);
      pw('run-code', `async page => {
        await page.waitForTimeout(4500);
        await page.screenshot({ path: '${join(OUT_DIR, '03-credentialing-my-applications.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('03-credentialing-my-applications');
      await recordShot('03-credentialing-my-applications.png', 'Applicant Portal — Val d\'Isere Alpine Creamery Live MACS Application');
    }

    // 4. Standards & AI-Prefilled Responses
    if (shouldRun(4)) {
      pw('goto', `${BASE_URL}/app/credentialing/Standards`);
      pw('run-code', `async page => {
        await page.waitForTimeout(4500);
        await page.screenshot({ path: '${join(OUT_DIR, '04-credentialing-standards-responses.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('04-credentialing-standards-responses');
      await recordShot('04-credentialing-standards-responses.png', 'Standards Workspace — AI-Prefilled Responses, Provenance Citations & Confirmations');
    }

    // 5. Evidence Documents & Attestations
    if (shouldRun(5)) {
      pw('goto', `${BASE_URL}/app/credentialing/Documents`);
      pw('run-code', `async page => {
        await page.waitForTimeout(4500);
        await page.screenshot({ path: '${join(OUT_DIR, '05-credentialing-documents-evidence.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('05-credentialing-documents-evidence');
      await recordShot('05-credentialing-documents-evidence.png', 'Evidence Library — Extracted PDFs, AI Reading Status & Restricted Attestations');
    }

    // 6. Program Studio — Certified Master Cheesemaker (Draft Revision Authoring)
    if (shouldRun(6)) {
      pw('goto', `${BASE_URL}/app/credentialing/Program%20Studio`);
      pw('run-code', `async page => {
        await page.waitForTimeout(4500);
        const cmc = page.getByText('Certified Master Cheesemaker', { exact: false }).first();
        if (await cmc.isVisible().catch(() => false)) {
          await cmc.click().catch(() => {});
          await page.waitForTimeout(2500);
        }
        // Make sure the version selector menu is closed (2027 Draft Revision is already selected by default)
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(1000);
        await page.screenshot({ path: '${join(OUT_DIR, '06-credentialing-draft-authoring.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('06-credentialing-draft-authoring');
      await recordShot('06-credentialing-draft-authoring.png', 'Program Studio Draft Authoring — Certified Master Cheesemaker 2027 Revision');
    }

    // 7. Chief of Staff AI Credentialing Briefing (/app/chat)
    if (shouldRun(7) && !SKIP_CHAT_LLM) {
      pw('goto', `${BASE_URL}/app/chat`);
      pw('run-code', `async page => {
        await page.waitForTimeout(4500);
        const newBtn = page.locator('button[title*="New"], button:has-text("New Conversation"), button:has-text("New Chat"), [aria-label*="New conversation"]').first();
        if (await newBtn.isVisible().catch(() => false)) {
          await newBtn.click().catch(() => {});
          await page.waitForTimeout(1500);
        }
        const prompt = '@Chief of Staff Give me a concise executive briefing in markdown bullets of our International Cheese Federation Accreditation Board credentialing programs and live applications: list our 3 programs with prefixes, summarize which subjects are in Draft, Submitted, In Review, or Committee stages, and highlight the AI-extracted cave humidity evidence for Val d\\'Isere Alpine Creamery. Do not modify any records.';
        const input = page.locator('textarea, [contenteditable="true"]').first();
        await input.waitFor({ state: 'visible', timeout: 20000 });
        await input.click();
        await input.fill(prompt);
        await page.waitForTimeout(400);
        await input.press('Control+Enter').catch(() => {});
        await page.waitForTimeout(400);
        const rem = await input.inputValue().catch(() => '');
        if (rem.length > 10) await input.press('Enter').catch(() => {});
        await page.waitForTimeout(15000);
        await page.waitForFunction(() => {
          const text = document.body.innerText || '';
          const hasSpinner = document.querySelectorAll('.fa-spin, .fa-spinner').length > 0;
          const working =
            hasSpinner ||
            text.includes('The agent is working') ||
            text.includes('Analyzing results') ||
            text.includes('thinking through') ||
            text.includes('Executing');
          const hasGroundedFacts = /ICF-CMC|ICF-MACS/i.test(text) && /Hokkaido|Somerset/i.test(text);
          return !working && hasGroundedFacts;
        }, undefined, { timeout: 120000 }).catch(() => {});
        await page.waitForTimeout(3000);
        await page.screenshot({ path: '${join(OUT_DIR, '07-chief-of-staff-ai-credentialing.png')}', scale: 'device', type: 'png' });
      }`);
      assertZeroConsoleErrors('07-chief-of-staff-ai-credentialing');
      await recordShot('07-chief-of-staff-ai-credentialing.png', 'Chief of Staff AI Credentialing Copilot — Grounded ICF Program & Application Briefing');
    }

    console.log(`\nCaptured ${shots.length} screenshots cleanly (0 console errors).\n`);
  } finally {
    try { pw('close'); } catch { /* ignore */ }
  }
}

main().catch((err) => {
  console.error('[Screenshots] FATAL:', err);
  process.exit(1);
});
