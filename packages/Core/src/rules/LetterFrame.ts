/** One structured condition item rendered with its due date in a decision letter. */
export interface LetterConditionItem {
    Body: string;
    DueOn: Date | string;
}

/** Inputs used to compose a plain-text decision letter from a template frame. */
export interface LetterInput {
    OrganizationName: string;
    SubjectName: string;
    ProgramName: string;
    OutcomeWord: string;
    /** The decision sentence (`DecisionRules.DecisionSentence`); empty when not given. */
    DecisionSentence?: string | null;
    EffectiveDate: Date | string | null;
    Conditions: string | null;
    ConditionItems?: readonly LetterConditionItem[] | null;
    Recommendations: readonly string[];
    SignerName?: string | null;
    SignerTitle?: string | null;
    Template?: string | null;
}

const UTC_DATE_FORMATTER = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
});

const DEFAULT_LETTER_TEMPLATE = [
    '{{OrganizationName}}',
    '{{EffectiveDate}}',
    '',
    'Dear {{SubjectName}},',
    '',
    '{{DecisionSentence}}',
    '',
    '{{Conditions}}',
    '',
    '{{Recommendations}}',
    '',
    'Sincerely,',
    '{{SignerName}}',
    '{{SignerTitle}}',
].join('\n');

const DEFAULT_CERTIFICATE_TEMPLATE = [
    '{{OrganizationName}}',
    '',
    '{{CertificateTitle}}',
    '{{StandingLine}}',
    '',
    'Presented to {{SubjectName}}',
    'Program: {{ProgramName}} ({{VersionLabel}})',
    'Credential Number: {{CredentialNumber}}',
    'Issued: {{IssuedOn}}',
    'Expires: {{ExpiresOn}}',
    '{{CoveredSites}}',
    '',
    '{{SignerName}}',
    '{{SignerTitle}}',
].join('\n');

/**
 * Pure deterministic decision letter and certificate text templates.
 */
export class LetterFrame {
    /** Default decision letter template used when an organization has not saved a custom override. */
    public static readonly DefaultTemplate: string = DEFAULT_LETTER_TEMPLATE;

    /** Default certificate template used when an organization has not saved a custom override. */
    public static readonly DefaultCertificateTemplate: string = DEFAULT_CERTIFICATE_TEMPLATE;

    /** Allowed placeholder names in decision letter templates. */
    public static readonly AllowedLetterPlaceholders: readonly string[] = [
        'OrganizationName',
        'SubjectName',
        'ProgramName',
        'OutcomeWord',
        'DecisionSentence',
        'EffectiveDate',
        'Conditions',
        'Recommendations',
        'SignerName',
        'SignerTitle',
    ];

    /** Allowed placeholder names in certificate templates. */
    public static readonly AllowedCertificatePlaceholders: readonly string[] = [
        'OrganizationName',
        'SubjectName',
        'ProgramName',
        'OutcomeWord',
        'CertificateTitle',
        'CredentialNumber',
        'VersionLabel',
        'IssuedOn',
        'ExpiresOn',
        'Status',
        'Standing',
        'StandingLine',
        'CoveredSites',
        'SignerName',
        'SignerTitle',
    ];

    /**
     * Composes plain text (no HTML escaping) by substituting known placeholders into the template frame.
     */
    public static Compose(input: LetterInput): string {
        const template = input.Template ?? LetterFrame.DefaultTemplate;
        const formattedDate = LetterFrame.formatDate(input.EffectiveDate);
        const formattedRecommendations =
            input.Recommendations.length > 0
                ? [
                      'Recommendations:',
                      ...input.Recommendations.map((item, index) => `${index + 1}. ${item.trim()}`),
                  ].join('\n')
                : '';
        const formattedConditions = LetterFrame.FormatConditions(input.ConditionItems, input.Conditions);

        const values: Readonly<Record<string, string>> = {
            OrganizationName: input.OrganizationName,
            SubjectName: input.SubjectName,
            ProgramName: input.ProgramName,
            OutcomeWord: input.OutcomeWord,
            DecisionSentence: input.DecisionSentence ?? '',
            EffectiveDate: formattedDate,
            Conditions: formattedConditions,
            Recommendations: formattedRecommendations,
            SignerName: input.SignerName ?? '',
            SignerTitle: input.SignerTitle ?? '',
        };

        const rendered = template.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (_match, key: string) =>
            key in values ? values[key] : ''
        );

        return rendered.replace(/\n{3,}/g, '\n\n').trim();
    }

    /**
     * Formats structured conditions with their due dates (and optional legacy notes) for the `{{Conditions}}` block.
     */
    public static FormatConditions(
        items: readonly LetterConditionItem[] | null | undefined,
        legacyNotes: string | null | undefined,
    ): string {
        const lines: string[] = [];
        if (items != null && items.length > 0) {
            items.forEach((item, index) => {
                const body = item.Body.trim();
                const due = LetterFrame.formatConditionDueDate(item.DueOn);
                lines.push(due ? `${index + 1}. ${body} (Due ${due})` : `${index + 1}. ${body}`);
            });
        }
        const notes = legacyNotes?.trim() ?? '';
        if (notes.length > 0) {
            lines.push(notes);
        }
        return lines.length > 0 ? `Conditions:\n${lines.join('\n')}` : '';
    }

    private static formatConditionDueDate(value: Date | string): string {
        if (value instanceof Date) {
            return Number.isNaN(value.getTime()) ? '' : UTC_DATE_FORMATTER.format(value);
        }
        const trimmed = value.trim();
        const prefix = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
        if (prefix != null) {
            const parsed = new Date(`${prefix[1]}T00:00:00.000Z`);
            if (!Number.isNaN(parsed.getTime())) {
                return UTC_DATE_FORMATTER.format(parsed);
            }
        }
        return trimmed;
    }

    private static formatDate(value: Date | string | null): string {
        if (value == null) {
            return '';
        }
        if (typeof value === 'string') {
            return value.trim();
        }
        return UTC_DATE_FORMATTER.format(value);
    }
}
