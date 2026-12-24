import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WorkerTextExtractor } from '../../evidence/WorkerTextExtractor.js';
import { DOCUMENT_FONT_DIRECTORY, DOCUMENT_FONT_FILES, LetterBody, NormalizeText, PdfRenderer, UncoveredCharacters } from '../PdfRenderer.js';

const extractor = new WorkerTextExtractor();
const renderer = new PdfRenderer();

/** Names in Latin with diacritics, Vietnamese and Greek: each must come back from the PDF exactly. */
const NAMES = ['Łukasz Żółć', 'Nguyễn Thị Hồng', 'Ελένη'] as const;

/** The text layer of a rendered PDF, read back with B2's extractor, whitespace collapsed. */
async function textOf(bytes: Buffer): Promise<string> {
    const result = await extractor.Extract('Pdf', bytes);
    expect(result.Status).toBe('Extracted');
    return (result.Text ?? '').replace(/\s+/g, ' ');
}

// Each test renders real PDFs and reads them back through the worker-thread text extractor (a
// worker per extraction): under 1 s alone, but over vitest's 5 s default when the whole monorepo's
// suites run in parallel (measured: 5007 ms in `pnpm test`). The limit is for that work, not a retry.
describe('PdfRenderer', { timeout: 30_000 }, () => {
    it('finds the bundled fonts and their licence beside them', () => {
        expect(existsSync(join(DOCUMENT_FONT_DIRECTORY, DOCUMENT_FONT_FILES.Regular))).toBe(true);
        expect(existsSync(join(DOCUMENT_FONT_DIRECTORY, DOCUMENT_FONT_FILES.Bold))).toBe(true);
        expect(existsSync(join(DOCUMENT_FONT_DIRECTORY, 'OFL.txt'))).toBe(true);
    });

    it('renders a letter whose text holds the decision sentence and the signer', async () => {
        const bytes = await renderer.RenderLetter({
            Text: 'Board of Standards & Practice\nDec 15, 2026\n\nDear Harbor & Co.,\n\nThis letter confirms that your application for Practice Standards has been approved. You are Recognized, effective Dec 15, 2026.\n\nRecommendations:\n1. Keep annual board minutes.',
            OrganizationName: 'Board of Standards & Practice',
            SignerName: 'Dana Signer',
            SignerTitle: 'Executive Director',
            SignedOn: 'Nov 18, 2026',
        });
        expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
        const text = await textOf(bytes);
        expect(text).toContain('has been approved. You are Recognized, effective Dec 15, 2026.');
        expect(text).toContain('Dana Signer');
        expect(text).toContain('Executive Director');
        expect(text).toContain('Signed electronically on Nov 18, 2026.');
        expect(text.split('Board of Standards & Practice').length - 1).toBe(1);
    });

    it('prints names in Latin, Vietnamese and Greek intact in a letter', async () => {
        const bytes = await renderer.RenderLetter({
            Text: `Dear ${NAMES[0]},\n\nCopies to ${NAMES[1]} and ${NAMES[2]}. The minimum is three; this line is plain i, ị and i again.`,
            OrganizationName: `Rada ${NAMES[0]}`,
            SignerName: NAMES[1],
            SignerTitle: NAMES[2],
            SignedOn: 'Nov 18, 2026',
        });
        const text = await textOf(bytes);
        for (const name of NAMES) {
            expect(text).toContain(name);
        }
        expect(text).toContain('The minimum is three; this line is plain i, ị and i again.');
        expect(text).not.toContain('?');
    });

    it('prints names in Latin, Vietnamese and Greek intact in a certificate, with its title as a heading', async () => {
        const bytes = await renderer.RenderCertificate({
            Text: `Rada ${NAMES[0]}\n\nCertificate of Recognition\n\nPresented to ${NAMES[1]}\nSigned by ${NAMES[2]}`,
            Title: 'Certificate of Recognition',
            Status: 'Active',
            Watermark: null,
        });
        const text = await textOf(bytes);
        for (const name of NAMES) {
            expect(text).toContain(name);
        }
        expect(text).toContain('Certificate of Recognition');
    });

    it('stamps a revoked certificate with its status and leaves an active one unstamped', async () => {
        const base = 'Board of Standards\n\nLicense\n\nPresented to Harbor Co.\nCredential Number: PSX-2026-00001';
        const revoked = await textOf(await renderer.RenderCertificate({ Text: base, Title: 'License', Status: 'Revoked', Watermark: 'Revoked' }));
        expect(revoked).toContain('REVOKED');
        expect(revoked).toContain('Credential Number: PSX-2026-00001');
        expect(revoked).toContain('Status: Revoked');
        const active = await textOf(await renderer.RenderCertificate({ Text: base, Title: 'License', Status: 'Active', Watermark: null }));
        expect(active).not.toContain('REVOKED');
        expect(active).toContain('License');
    });

    it('paginates a long letter instead of cutting it off', async () => {
        const paragraph = 'The committee reviewed every standard and found the evidence complete and current. ';
        const text = Array.from({ length: 40 }, (_, i) => `${i + 1}. ${paragraph.repeat(3)}`).join('\n\n');
        const bytes = await renderer.RenderLetter({ Text: text, OrganizationName: 'Org', SignerName: 'S', SignerTitle: 'T', SignedOn: 'Nov 18, 2026' });
        const result = await extractor.Extract('Pdf', bytes);
        expect(result.PageCount ?? 0).toBeGreaterThan(1);
        expect((result.Text ?? '').replace(/\s+/g, ' ')).toContain('40. The committee reviewed');
    });

    it('prints a character the fonts lack as the empty box: it is neither replaced nor dropped from the layout', async () => {
        expect(UncoveredCharacters('山田 Łukasz Ελένη Ольга')).toEqual(['山', '田']);
        const bytes = await renderer.RenderLetter({ Text: 'Dear 山田 Taro,', OrganizationName: 'Org', SignerName: 'S', SignerTitle: 'T', SignedOn: 'Nov 18, 2026' });
        const text = await textOf(bytes);
        // `.notdef` is glyph 0, which pdfkit's text layer maps to U+0000 (docs/dev-instance.md).
        expect(text).toContain('Dear \u0000\u0000 Taro,');
        expect(text).not.toContain('?');
    });
});

describe('NormalizeText', () => {
    it('composes to NFC and keeps every printable character', () => {
        expect(NormalizeText('Nguyễn Ελένη 山田 €…')).toBe('Nguyễn Ελένη 山田 €…');
    });

    it('normalizes line endings and tabs and removes control characters', () => {
        expect(NormalizeText('a\r\nb\rc\td\u0007e\u009b')).toBe('a\nb\nc    de');
    });
});

describe('LetterBody', () => {
    it('drops a first line that repeats the heading, and nothing else', () => {
        expect(LetterBody('Board & Co\nDec 1, 2026\n\nDear X,', 'Board & Co')).toBe('Dec 1, 2026\n\nDear X,');
        expect(LetterBody('\n  board & co  \nDec 1', 'Board & Co')).toBe('\nDec 1');
        expect(LetterBody('Dear X,\nBoard & Co', 'Board & Co')).toBe('Dear X,\nBoard & Co');
    });
});
