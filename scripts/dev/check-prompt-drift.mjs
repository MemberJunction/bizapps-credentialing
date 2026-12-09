#!/usr/bin/env node
/**
 * The prompt drift gate (FR-8.6). Every credentialing prompt template is composed from a source under
 * `metadata/prompts/sources/` and the shared partials under `metadata/prompts/sources/partials/`: a
 * line `<!-- partial: NAME -->` is replaced by that partial's text. The composed text ends with
 * `Template version: <first 12 hex of its SHA-256>`, which every prompt run records in its rendered
 * messages, so provenance can name the version a model call ran with.
 *
 *   node scripts/dev/check-prompt-drift.mjs           fails (exit 1) when a stored template differs from its composition
 *   node scripts/dev/check-prompt-drift.mjs --write   writes the composed templates
 *
 * The stored templates (`metadata/prompts/templates/`) are what `mj sync push` sends to the prompt
 * metadata; the sources never leave the repository. Composing at authoring time, not with a runtime
 * include, is deliberate: MJ 6.2.2's template loader resolves `{% include %}` only by a numeric ID
 * (`TemplateEntityLoader.GetSource`, `Number(name)`), which no UUID-keyed template has, and a stored
 * prompt that is the full text is the prompt that ran.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const promptsDir = join(root, 'metadata', 'prompts');
const sourcesDir = join(promptsDir, 'sources');
const partialsDir = join(sourcesDir, 'partials');
const templatesDir = join(promptsDir, 'templates');

/** Each composed template and its source. */
const PROMPTS = [
    { Source: 'standards-reviewer.md', Template: 'standards-reviewer.template.md' },
    { Source: 'application-summary.md', Template: 'application-summary.template.md' },
    { Source: 'equivalence-judge.md', Template: 'equivalence-judge.template.md' },
    { Source: 'replay-judge.md', Template: 'replay-judge.template.md' },
    { Source: 'conversation-reply.md', Template: 'conversation-reply.template.md' },
    { Source: 'evidence-reader.md', Template: 'evidence-reader.template.md' },
    { Source: 'scan-reader.md', Template: 'scan-reader.template.md' },
    { Source: 'handbook-reader.md', Template: 'handbook-reader.template.md' },
];

const PARTIAL_LINE = /^<!-- partial: ([a-z0-9-]+) -->$/gm;

/** The composed text of one source: partials inlined, trailing space trimmed, the version line appended. */
export function Compose(sourceText, readPartial) {
    const body = sourceText.replace(PARTIAL_LINE, (_line, name) => readPartial(name).trimEnd()).trimEnd() + '\n';
    if (/<!-- partial:/.test(body)) {
        throw new Error('A partial marker was left in the composed text (partials do not nest).');
    }
    const version = createHash('sha256').update(body, 'utf8').digest('hex').slice(0, 12);
    return `${body}\nTemplate version: ${version}\n`;
}

function readPartial(name) {
    const path = join(partialsDir, `${name}.md`);
    if (!existsSync(path)) {
        throw new Error(`Unknown partial "${name}" (expected ${path}).`);
    }
    return readFileSync(path, 'utf8');
}

function main() {
    const write = process.argv.includes('--write');
    const drifted = [];
    for (const prompt of PROMPTS) {
        const composed = Compose(readFileSync(join(sourcesDir, prompt.Source), 'utf8'), readPartial);
        const templatePath = join(templatesDir, prompt.Template);
        const stored = existsSync(templatePath) ? readFileSync(templatePath, 'utf8') : null;
        if (stored === composed) {
            continue;
        }
        if (write) {
            writeFileSync(templatePath, composed);
            console.log(`wrote ${prompt.Template}`);
        } else {
            drifted.push(prompt.Template);
        }
    }
    if (drifted.length > 0) {
        console.error(`Prompt drift: ${drifted.join(', ')} ${drifted.length === 1 ? 'differs' : 'differ'} from ${drifted.length === 1 ? 'its' : 'their'} composed source.`);
        console.error('Edit the source or partial under metadata/prompts/sources/, then run: node scripts/dev/check-prompt-drift.mjs --write');
        process.exit(1);
    }
    if (!write) {
        console.log(`check:prompts: ${PROMPTS.length} templates match their composed sources.`);
    }
}

main();
