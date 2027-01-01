#!/usr/bin/env node
/**
 * The vocabulary check (the product-vocabulary rule of the plans this repository was built from):
 *
 *  1. No customer-identifying word anywhere in the repository (outside `plans/`, whose FRD uses one
 *     generic illustrative sentence, and outside `node_modules`, `.git` and build output).
 *  2. The domain word for a shared group of members is never used in anything a user or a model reads:
 *     `metadata/`, `migrations/`, `packages/Angular/src` and the fixture data under
 *     `packages/IntegrationTests/src/world/` (generated code excluded). A technical use in code, such
 *     as a connection pool, is not covered.
 *
 * The two rules are the two greps of the foundation plan, as a script so CI can run them without a
 * database. Prints one line per hit and exits 1 when there is any; prints nothing and exits 0 otherwise.
 * `--self-test` first proves each pattern matches what it must and nothing it must not, so a pass
 * means the check can fail.
 *
 * The patterns are written with character classes so this file does not match itself.
 *
 * Usage: node scripts/check-vocabulary.mjs [--self-test]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Rule 1: the customer-identifying words (case-insensitive). */
const CUSTOMER_WORDS = /ag[r]ip|\bmi[r]a\b|membership\s?[p]ractices|risk[ -]p[o]ol/i;
/** Rule 2: the domain word, singular or plural, as a whole word (case-insensitive). */
const DOMAIN_WORD = /\bp[o]ols?\b/i;

/** Path segments whose files are never read (build output and dependencies), at any depth. */
const SKIPPED_DIRECTORIES = new Set(['node_modules', '.git', 'dist', '.turbo', '.angular', 'coverage']);
/** Rule 1 also skips the top-level `plans/` (see the header). */
const RULE_1_SKIPPED_TOP = new Set(['plans']);
/** Rule 2 reads only these paths, and skips generated code inside them. */
const RULE_2_ROOTS = ['metadata', 'migrations', 'packages/Angular/src', 'packages/IntegrationTests/src/world'];
/** Files that are not text (and so cannot carry a word a person or a model reads). */
const BINARY_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.ico', '.pdf', '.woff', '.woff2', '.ttf', '.otf', '.zip', '.gz', '.docx', '.xlsx']);

/**
 * Every file the repository holds (tracked, or new and not ignored: `git ls-files --cached --others
 * --exclude-standard`), relative to its root, minus anything under {@link SKIPPED_DIRECTORIES} and binary files.
 * @returns {string[]}
 */
function repositoryFiles() {
  const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return listed
    .split('\0')
    .filter((f) => f.length > 0)
    .filter((f) => !f.split('/').some((segment) => SKIPPED_DIRECTORIES.has(segment)))
    .filter((f) => !BINARY_EXTENSIONS.has(path.extname(f).toLowerCase()))
    .filter((f) => existsSync(path.join(REPO_ROOT, f)));
}

/**
 * The lines of `relative` that match `pattern`, as `path:line: text`.
 * @param {string} relative
 * @param {RegExp} pattern
 * @returns {string[]}
 */
function hitsIn(relative, pattern) {
  const text = readFileSync(path.join(REPO_ROOT, relative), 'utf8');
  /** @type {string[]} */
  const hits = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (pattern.test(line)) hits.push(`${relative}:${index + 1}: ${line.trim().slice(0, 160)}`);
  });
  return hits;
}

/** @returns {string[]} every hit of both rules */
function check() {
  const files = repositoryFiles();
  const rule1Files = files.filter((f) => !RULE_1_SKIPPED_TOP.has(f.split('/')[0]));
  const rule2Files = files.filter((f) => RULE_2_ROOTS.some((root) => f.startsWith(`${root}/`)) && !f.split('/').includes('generated'));
  return [
    ...rule1Files.flatMap((f) => hitsIn(f, CUSTOMER_WORDS).map((h) => `customer word: ${h}`)),
    ...rule2Files.flatMap((f) => hitsIn(f, DOMAIN_WORD).map((h) => `domain word: ${h}`)),
  ];
}

/** Proves each pattern can fail and does not over-match. Words are assembled so this file holds none of them. */
function selfTest() {
  const w = (/** @type {string[]} */ ...parts) => parts.join('');
  const mustMatch1 = [w('AG', 'RiP'), w('the ', 'Mi', 'ra', ' assistant'), w('Membership ', 'Practices'), w('risk', '-', 'po', 'ol'), w('risk ', 'po', 'ol')];
  const mustNotMatch1 = ['admiral', 'Miranda', 'membership', 'practice areas', 'risk register'];
  const mustMatch2 = [w('a ', 'po', 'ol', ' of members'), w('Po', 'ols')];
  const mustNotMatch2 = ['spool', 'pooled', 'Liverpool', 'whirlpools'];
  const failures = [
    ...mustMatch1.filter((s) => !CUSTOMER_WORDS.test(s)).map((s) => `rule 1 missed "${s}"`),
    ...mustNotMatch1.filter((s) => CUSTOMER_WORDS.test(s)).map((s) => `rule 1 matched "${s}"`),
    ...mustMatch2.filter((s) => !DOMAIN_WORD.test(s)).map((s) => `rule 2 missed "${s}"`),
    ...mustNotMatch2.filter((s) => DOMAIN_WORD.test(s)).map((s) => `rule 2 matched "${s}"`),
  ];
  for (const failure of failures) process.stderr.write(`self-test: ${failure}\n`);
  return failures.length === 0;
}

if (process.argv.includes('--self-test')) {
  process.exit(selfTest() ? 0 : 1);
}
const hits = check();
for (const hit of hits) process.stdout.write(`${hit}\n`);
process.exit(hits.length === 0 ? 0 : 1);
