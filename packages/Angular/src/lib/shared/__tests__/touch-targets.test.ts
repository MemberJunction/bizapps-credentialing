import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** `src/lib`: every screen of the app. */
const LIB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function filesUnder(dir: string, ext: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) return name === '__tests__' ? [] : filesUnder(full, ext);
        return full.endsWith(ext) ? [full] : [];
    });
}

/** Whether a template has a text field or picker (a checkbox, radio or file input is sized by its label or hidden). */
function hasFieldOrPicker(html: string): boolean {
    return /<select\b/.test(html) || /<input\b(?![^>]*type="(checkbox|radio|hidden|file)")/.test(html);
}

describe('every screen: 44 px touch targets', () => {
    it('uses no small MJ buttons (34 px high) in any template', () => {
        const offenders = filesUnder(LIB_DIR, '.html').filter((f) => /\bsize="sm"/i.test(readFileSync(f, 'utf8')));
        expect(offenders.map((f) => path.relative(LIB_DIR, f))).toEqual([]);
    });

    it('writes no // comment in a component stylesheet: they ship as plain CSS, where it swallows the next rule', () => {
        const offenders = filesUnder(LIB_DIR, '.scss').filter((f) => /^\s*\/\//m.test(readFileSync(f, 'utf8')));
        expect(offenders.map((f) => path.relative(LIB_DIR, f))).toEqual([]);
    });

    it('gives the text fields and pickers of every template at least 44 px (MJ form controls are 38 px)', () => {
        const offenders = filesUnder(LIB_DIR, '.html')
            .filter((f) => hasFieldOrPicker(readFileSync(f, 'utf8')))
            .filter((f) => {
                const scss = f.replace(/\.html$/, '.scss');
                return !existsSync(scss) || !/min-height:\s*(4[4-9]|[5-9]\d)px/.test(readFileSync(scss, 'utf8'));
            });
        expect(offenders.map((f) => path.relative(LIB_DIR, f))).toEqual([]);
    });
});
