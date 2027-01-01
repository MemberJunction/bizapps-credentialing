import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { create as createFont, type Font } from 'fontkit';
import PDFDocument from 'pdfkit';
import { LogError } from '@memberjunction/core';
import { BaseSingleton } from '@memberjunction/global';
import type { CertificateRenderInput, DocumentRenderer, LetterRenderInput } from '@mj-biz-apps/credentialing-core-entities-server';

/** Points per inch in PDF user space. */
const INCH = 72;

/**
 * Where the bundled fonts are: `packages/Server/fonts/`, two levels above this module both as source
 * (`src/documents/`) and as built output (`dist/documents/`); the package ships the folder (`files`).
 */
export const DOCUMENT_FONT_DIRECTORY = fileURLToPath(new URL('../../fonts/', import.meta.url));

/** The bundled font files (Noto Sans 2.015, SIL Open Font License 1.1: `fonts/OFL.txt`). */
export const DOCUMENT_FONT_FILES = { Regular: 'NotoSans-Regular.ttf', Bold: 'NotoSans-Bold.ttf' } as const;

/** The names the fonts are registered under in each document. */
const FONT_REGULAR = 'CredentialingSans';
const FONT_BOLD = 'CredentialingSans-Bold';

/**
 * OpenType features turned off for every run of text. Noto Sans' `ccmp` decomposes some precomposed
 * letters (ị → `i` + `dotbelowcomb`), and pdfkit records only the first character a glyph was used for
 * in the text layer (`EmbeddedFont.encode`, `this.unicode[gid] ??= glyph.codePoints`), so a later plain
 * `i` would read back as `ị` and the dot as garbage. Text is NFC-normalized and the precomposed glyph is
 * used instead; `mark`, `kern` and `liga` still apply (docs/dev-instance.md, "Unicode fonts").
 */
const SHAPING_OVERRIDES: Readonly<Record<string, boolean>> = { ccmp: false };

/** Ink colours (PDF device colours, not screen tokens). */
const INK = '#1f2933';
const MUTED = '#52606d';
const RULE = '#9aa5b1';
const STAMP = '#b42318';

/** C0 and C1 control characters other than the line feed: they have no glyph and no meaning in a letter. */
const CONTROL_CHARACTERS = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/gu;

/** The bundled fonts, read once per process. */
class DocumentFonts extends BaseSingleton<DocumentFonts> {
    private regular: Buffer | null = null;
    private bold: Buffer | null = null;
    private coverage: Font | null = null;

    protected constructor() {
        super();
    }

    public static get Instance(): DocumentFonts {
        return super.getInstance<DocumentFonts>();
    }

    public get Regular(): Buffer {
        this.regular ??= readFileSync(join(DOCUMENT_FONT_DIRECTORY, DOCUMENT_FONT_FILES.Regular));
        return this.regular;
    }

    public get Bold(): Buffer {
        this.bold ??= readFileSync(join(DOCUMENT_FONT_DIRECTORY, DOCUMENT_FONT_FILES.Bold));
        return this.bold;
    }

    /** Whether the regular face has a glyph for `codePoint` (both faces cover the same characters). */
    public Covers(codePoint: number): boolean {
        if (this.coverage == null) {
            const opened = createFont(this.Regular);
            if (!('hasGlyphForCodePoint' in opened)) {
                throw new Error(`${DOCUMENT_FONT_FILES.Regular} is a font collection, not a single font.`);
            }
            this.coverage = opened;
        }
        return this.coverage.hasGlyphForCodePoint(codePoint);
    }
}

/** `text` NFC-normalized, with CRLF/CR as LF, tabs as four spaces and other control characters removed. */
export function NormalizeText(text: string): string {
    return text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(CONTROL_CHARACTERS, '');
}

/** The distinct characters of `text` (after {@link NormalizeText}) the bundled fonts have no glyph for, in order of appearance. */
export function UncoveredCharacters(text: string): string[] {
    const missing: string[] = [];
    for (const ch of NormalizeText(text)) {
        const code = ch.codePointAt(0) ?? 0;
        if (ch !== '\n' && !DocumentFonts.Instance.Covers(code) && !missing.includes(ch)) {
            missing.push(ch);
        }
    }
    return missing;
}

/**
 * The letter text below the heading: the heading already prints the organization's name, so a first
 * line of the text that repeats it (the default frame opens with `{{OrganizationName}}`) is dropped.
 */
export function LetterBody(text: string, organizationName: string): string {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const first = lines.findIndex((l) => l.trim().length > 0);
    if (first >= 0 && lines[first].trim().toLowerCase() === organizationName.trim().toLowerCase()) {
        lines.splice(first, 1);
    }
    return lines.join('\n');
}

/**
 * Text options with the shaping overrides. pdfkit hands `features` to fontkit unchanged, and fontkit
 * takes either a list of features to add or an object of features to turn on and off; `@types/pdfkit`
 * declares only the list, so the object is merged in with `Object.assign`.
 */
function shaped(options: PDFKit.Mixins.TextOptions): PDFKit.Mixins.TextOptions {
    return Object.assign({}, options, { features: SHAPING_OVERRIDES });
}

/** Logs, naming them, the characters of `texts` the fonts cannot print (they print as an empty box). */
function reportUncovered(kind: string, texts: readonly string[]): void {
    const missing = UncoveredCharacters(texts.join('\n'));
    if (missing.length > 0) {
        const named = missing.map((ch) => `${ch} (U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')})`).join(', ');
        LogError(`PdfRenderer: the ${kind} contains characters the bundled fonts have no glyph for; each prints as an empty box: ${named}`);
    }
}

/** A new document with the bundled fonts registered. */
function newDocument(options: PDFKit.PDFDocumentOptions): PDFKit.PDFDocument {
    const doc = new PDFDocument(options);
    doc.registerFont(FONT_REGULAR, DocumentFonts.Instance.Regular);
    doc.registerFont(FONT_BOLD, DocumentFonts.Instance.Bold);
    return doc;
}

/** Collects a finished pdfkit document into one buffer. */
function collect(doc: PDFKit.PDFDocument): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        doc.on('data', (chunk: Buffer) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
    });
}

/**
 * Renders decision letters and certificates as PDF with `pdfkit` (plan Decision 6), from plain text the
 * decision and the credential already hold, in the bundled Noto Sans (Latin with Vietnamese, Greek and
 * Cyrillic; embedded as a subset). A letter is rendered once, at signature, and stored; a certificate is
 * rendered on every request from live state and never stored (FR-12.5).
 */
export class PdfRenderer implements DocumentRenderer {
    /** A US Letter portrait page: the organization's name, the letter text, then the server-stamped signature block. */
    public async RenderLetter(input: LetterRenderInput): Promise<Buffer> {
        const organization = NormalizeText(input.OrganizationName);
        reportUncovered('letter', [input.Text, input.OrganizationName, input.SignerName, input.SignerTitle]);
        const doc = newDocument({
            size: 'LETTER',
            margins: { top: INCH, bottom: INCH, left: INCH, right: INCH },
            info: { Title: `Decision letter - ${organization}`, Author: organization, Creator: 'Credentialing' },
        });
        const done = collect(doc);
        const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;

        doc.font(FONT_BOLD).fontSize(15).fillColor(INK).text(organization, shaped({ width }));
        doc.moveDown(0.3);
        const ruleY = doc.y;
        doc.moveTo(doc.page.margins.left, ruleY).lineTo(doc.page.margins.left + width, ruleY).lineWidth(0.75).strokeColor(RULE).stroke();
        doc.moveDown(1.2);

        doc.font(FONT_REGULAR).fontSize(11).fillColor(INK);
        for (const paragraph of PdfRenderer.paragraphs(LetterBody(NormalizeText(input.Text), organization))) {
            doc.text(paragraph, shaped({ width, lineGap: 2 }));
            doc.moveDown(0.8);
        }

        doc.moveDown(1);
        doc.font(FONT_BOLD).fontSize(11).fillColor(INK).text(NormalizeText(input.SignerName), shaped({ width }));
        doc.font(FONT_REGULAR).fontSize(11).fillColor(INK).text(NormalizeText(input.SignerTitle), shaped({ width }));
        doc.font(FONT_REGULAR).fontSize(9).fillColor(MUTED).text(NormalizeText(`Signed electronically on ${input.SignedOn}.`), shaped({ width }));

        doc.end();
        return done;
    }

    /**
     * A US Letter landscape page with a border and the certificate text centred: its first line and the
     * line holding the title (`CredentialRules.CertificateTitle`) as headings. Anything but an Active
     * credential carries `Watermark` (the status word) stamped across the page, so a suspended, revoked or
     * expired certificate is never mistaken for a current one (FR-12.4).
     */
    public async RenderCertificate(input: CertificateRenderInput): Promise<Buffer> {
        reportUncovered('certificate', [input.Text]);
        const doc = newDocument({
            size: 'LETTER',
            layout: 'landscape',
            margins: { top: INCH, bottom: INCH, left: INCH, right: INCH },
            info: { Title: NormalizeText(input.Title), Creator: 'Credentialing' },
        });
        const done = collect(doc);
        const { width: pageWidth, height: pageHeight } = doc.page;

        doc.rect(INCH / 2, INCH / 2, pageWidth - INCH, pageHeight - INCH).lineWidth(2).strokeColor(RULE).stroke();
        doc.rect(INCH / 2 + 6, INCH / 2 + 6, pageWidth - INCH - 12, pageHeight - INCH - 12).lineWidth(0.5).strokeColor(RULE).stroke();

        const width = pageWidth - doc.page.margins.left - doc.page.margins.right;
        const title = NormalizeText(input.Title).trim();
        doc.y = doc.page.margins.top + 10;
        NormalizeText(input.Text)
            .split('\n')
            .forEach((line, index) => {
                if (line.trim().length === 0) {
                    doc.moveDown(0.6);
                    return;
                }
                const isHeading = index === 0 || (title.length > 0 && line.trim() === title);
                doc.font(isHeading ? FONT_BOLD : FONT_REGULAR)
                    .fontSize(isHeading ? 20 : 12)
                    .fillColor(isHeading ? INK : MUTED)
                    .text(line.trim(), doc.page.margins.left, doc.y, shaped({ width, align: 'center', lineBreak: true }));
            });
        doc.moveDown(1);
        doc.font(FONT_REGULAR).fontSize(10).fillColor(MUTED).text(`Status: ${NormalizeText(input.Status)}`, doc.page.margins.left, doc.y, shaped({ width, align: 'center' }));

        if (input.Watermark != null && input.Watermark.trim().length > 0) {
            PdfRenderer.stamp(doc, NormalizeText(input.Watermark.trim().toUpperCase()));
        }

        doc.end();
        return done;
    }

    /** The watermark: the status word in large translucent capitals, rotated across the centre of the page. */
    private static stamp(doc: PDFKit.PDFDocument, word: string): void {
        const { width: pageWidth, height: pageHeight } = doc.page;
        const size = 110;
        doc.save();
        doc.font(FONT_BOLD).fontSize(size);
        const textWidth = doc.widthOfString(word, shaped({}));
        doc.rotate(-24, { origin: [pageWidth / 2, pageHeight / 2] });
        doc.fillColor(STAMP).fillOpacity(0.22).text(word, pageWidth / 2 - textWidth / 2, pageHeight / 2 - size / 2, shaped({ lineBreak: false }));
        doc.restore();
    }

    /** The letter's paragraphs: blank lines separate them; single line breaks inside a paragraph are kept. */
    private static paragraphs(text: string): string[] {
        return text
            .split(/\n\s*\n/)
            .map((p) => p.replace(/\s+$/g, ''))
            .filter((p) => p.trim().length > 0);
    }
}
