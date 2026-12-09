import type { CredentialStatus } from './CredentialRules.js';
import type { DecisionOutcome } from './DecisionRules.js';
import { RequiredTextRule } from './RuleResult.js';

/** The kinds of subject an import bundle may name. */
export type ImportSubjectType = 'Person' | 'Organization';

/** Subject entry in a v1 historical import bundle. */
export interface ImportSubject {
    key: string;
    displayName: string;
    subjectType?: ImportSubjectType;
    primaryEmail?: string | null;
}

/** Standard response entry in a v1 historical import bundle. */
export interface ImportApplicationResponse {
    lineageKey: string;
    text: string;
    selfAssessment?: string;
}

/** Historical reviewer commentary entry in a v1 historical import bundle. */
export interface ImportApplicationCommentary {
    lineageKey: string | null;
    author: string;
    writtenOn: string;
    text: string;
    type?: string;
}

/** Document reference entry in a v1 historical import bundle. */
export interface ImportApplicationDocument {
    file: string;
    requirement?: string;
}

/** Historical application entry in a v1 historical import bundle. */
export interface ImportApplication {
    key: string;
    subjectKey: string;
    versionLabel: string;
    submittedOn: string;
    decidedOn: string | null;
    outcome: DecisionOutcome | null;
    responses: ImportApplicationResponse[];
    commentary: ImportApplicationCommentary[];
    documents: ImportApplicationDocument[];
}

/** Historical credential entry in a v1 historical import bundle. */
export interface ImportCredential {
    key: string;
    subjectKey: string;
    credentialNumber: string;
    versionLabel: string;
    issuedOn: string;
    expiresOn: string;
    status?: CredentialStatus;
    applicationKey?: string | null;
}

/** Validated v1 historical import bundle payload. */
export interface ImportBundleV1 {
    formatVersion: '1';
    organization: string;
    program: string;
    subjects: ImportSubject[];
    applications: ImportApplication[];
    credentials: ImportCredential[];
}

/** Result of validating an untrusted import bundle payload. */
export type ImportBundleValidationResult =
    | { Valid: true; Bundle: ImportBundleV1 }
    | { Valid: false; Problems: string[] };

const ALLOWED_TOP_LEVEL_KEYS: ReadonlySet<string> = new Set([
    'formatVersion',
    'organization',
    'program',
    'subjects',
    'applications',
    'credentials',
]);

const ALLOWED_OUTCOMES: readonly DecisionOutcome[] = ['Approved', 'Deferred', 'Denied'];
const ALLOWED_CREDENTIAL_STATUSES: readonly CredentialStatus[] = ['Active', 'Expired', 'Suspended', 'Revoked'];
const ALLOWED_SUBJECT_TYPES: readonly ImportSubjectType[] = ['Person', 'Organization'];
const ALLOWED_SELF_ASSESSMENTS: readonly string[] = ['Met', 'Partially Met', 'Not Met'];
const ALLOWED_COMMENTARY_TYPES: readonly string[] = ['Finding', 'Discrepancy', 'Comment', 'Flag', 'Recommendation'];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Pure validator for historical import bundles, reporting every problem together.
 */
export class ImportBundle {
    /** Supported bundle format version. */
    public static readonly FormatVersion = '1';

    /**
     * Validates an unknown JSON payload as a v1 import bundle and collects all structural problems.
     */
    public static Validate(bundle: unknown): ImportBundleValidationResult {
        if (!isRecord(bundle)) {
            return { Valid: false, Problems: ['Import bundle must be a JSON object.'] };
        }
        const problems: string[] = [];
        ImportBundle.validateTopLevel(bundle, problems);
        ImportBundle.validateSubjects(bundle.subjects, problems);
        ImportBundle.validateApplications(bundle.applications, problems);
        ImportBundle.validateCredentials(bundle.credentials, problems);
        ImportBundle.validateReferences(bundle, problems);

        if (problems.length > 0) {
            return { Valid: false, Problems: problems };
        }
        return { Valid: true, Bundle: ImportBundle.build(bundle) };
    }

    /**
     * The typed bundle, built field by field from a payload {@link Validate} has already accepted:
     * every required field is read through the same narrowing the validation used, and an optional
     * field is carried only when it holds a value of its type.
     */
    private static build(bundle: Record<string, unknown>): ImportBundleV1 {
        return {
            formatVersion: '1',
            organization: textOf(bundle.organization),
            program: textOf(bundle.program),
            subjects: recordsOf(bundle.subjects).map((s) => ImportBundle.buildSubject(s)),
            applications: recordsOf(bundle.applications).map((a) => ImportBundle.buildApplication(a)),
            credentials: recordsOf(bundle.credentials).map((c) => ImportBundle.buildCredential(c)),
        };
    }

    private static buildSubject(subject: Record<string, unknown>): ImportSubject {
        const built: ImportSubject = { key: textOf(subject.key), displayName: textOf(subject.displayName) };
        if (isSubjectType(subject.subjectType)) {
            built.subjectType = subject.subjectType;
        }
        if (subject.primaryEmail === null) {
            built.primaryEmail = null;
        } else if (typeof subject.primaryEmail === 'string') {
            built.primaryEmail = subject.primaryEmail;
        }
        return built;
    }

    private static buildApplication(app: Record<string, unknown>): ImportApplication {
        return {
            key: textOf(app.key),
            subjectKey: textOf(app.subjectKey),
            versionLabel: textOf(app.versionLabel),
            submittedOn: textOf(app.submittedOn),
            decidedOn: typeof app.decidedOn === 'string' ? app.decidedOn : null,
            outcome: isDecisionOutcome(app.outcome) ? app.outcome : null,
            responses: recordsOf(app.responses).map((r) => {
                const response: ImportApplicationResponse = { lineageKey: textOf(r.lineageKey), text: textOf(r.text) };
                if (typeof r.selfAssessment === 'string') {
                    response.selfAssessment = r.selfAssessment;
                }
                return response;
            }),
            commentary: recordsOf(app.commentary).map((c) => {
                const item: ImportApplicationCommentary = {
                    lineageKey: typeof c.lineageKey === 'string' ? c.lineageKey : null,
                    author: textOf(c.author),
                    writtenOn: textOf(c.writtenOn),
                    text: textOf(c.text),
                };
                if (typeof c.type === 'string') {
                    item.type = c.type;
                }
                return item;
            }),
            documents: recordsOf(app.documents).map((d) => {
                const document: ImportApplicationDocument = { file: textOf(d.file) };
                if (typeof d.requirement === 'string') {
                    document.requirement = d.requirement;
                }
                return document;
            }),
        };
    }

    private static buildCredential(cred: Record<string, unknown>): ImportCredential {
        const built: ImportCredential = {
            key: textOf(cred.key),
            subjectKey: textOf(cred.subjectKey),
            credentialNumber: textOf(cred.credentialNumber),
            versionLabel: textOf(cred.versionLabel),
            issuedOn: textOf(cred.issuedOn),
            expiresOn: textOf(cred.expiresOn),
        };
        if (isCredentialStatus(cred.status)) {
            built.status = cred.status;
        }
        if (cred.applicationKey === null) {
            built.applicationKey = null;
        } else if (typeof cred.applicationKey === 'string') {
            built.applicationKey = cred.applicationKey;
        }
        return built;
    }

    private static validateTopLevel(bundle: Record<string, unknown>, problems: string[]): void {
        for (const key of Object.keys(bundle)) {
            if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) {
                problems.push(`Unknown top-level key "${key}".`);
            }
        }
        if (typeof bundle.formatVersion !== 'string' || RequiredTextRule.IsBlank(bundle.formatVersion)) {
            problems.push('Missing formatVersion.');
        } else if (bundle.formatVersion !== ImportBundle.FormatVersion) {
            problems.push(
                `Unsupported formatVersion "${bundle.formatVersion}". Expected "${ImportBundle.FormatVersion}".`
            );
        }
        if (!isNonBlankString(bundle.organization)) {
            problems.push('Missing organization.');
        }
        if (!isNonBlankString(bundle.program)) {
            problems.push('Missing program.');
        }
    }

    private static validateSubjects(subjects: unknown, problems: string[]): void {
        if (!Array.isArray(subjects)) {
            problems.push('subjects must be an array.');
            return;
        }
        const seenKeys = new Set<string>();
        for (let i = 0; i < subjects.length; i++) {
            const subject = subjects[i];
            if (!isRecord(subject)) {
                problems.push(`subjects[${i}] must be an object.`);
                continue;
            }
            if (!isNonBlankString(subject.key)) {
                problems.push(`subjects[${i}].key is required.`);
            } else if (seenKeys.has(subject.key)) {
                problems.push(`Duplicate subject key "${subject.key}".`);
            } else {
                seenKeys.add(subject.key);
            }
            if (!isNonBlankString(subject.displayName)) {
                problems.push(`subjects[${i}].displayName is required.`);
            }
            if (subject.subjectType != null && !isSubjectType(subject.subjectType)) {
                problems.push(`subjects[${i}].subjectType must be Person or Organization.`);
            }
        }
    }

    private static validateApplications(applications: unknown, problems: string[]): void {
        if (!Array.isArray(applications)) {
            problems.push('applications must be an array.');
            return;
        }
        const seenKeys = new Set<string>();
        for (let i = 0; i < applications.length; i++) {
            const app = applications[i];
            if (!isRecord(app)) {
                problems.push(`applications[${i}] must be an object.`);
                continue;
            }
            ImportBundle.validateApplicationFields(app, i, seenKeys, problems);
            ImportBundle.validateResponses(app.responses, i, problems);
            ImportBundle.validateCommentary(app.commentary, i, problems);
            ImportBundle.validateDocuments(app.documents, i, problems);
        }
    }

    private static validateApplicationFields(
        app: Record<string, unknown>,
        index: number,
        seenKeys: Set<string>,
        problems: string[]
    ): void {
        if (!isNonBlankString(app.key)) {
            problems.push(`applications[${index}].key is required.`);
        } else if (seenKeys.has(app.key)) {
            problems.push(`Duplicate application key "${app.key}".`);
        } else {
            seenKeys.add(app.key);
        }
        if (!isNonBlankString(app.subjectKey)) {
            problems.push(`applications[${index}].subjectKey is required.`);
        }
        if (!isNonBlankString(app.versionLabel)) {
            problems.push(`applications[${index}].versionLabel is required.`);
        }
        if (!isValidDateString(app.submittedOn)) {
            problems.push(`applications[${index}].submittedOn must be a valid date string.`);
        }
        if (app.decidedOn != null && !isValidDateString(app.decidedOn)) {
            problems.push(`applications[${index}].decidedOn must be null or a valid date string.`);
        }
        if (
            app.outcome != null &&
            !isDecisionOutcome(app.outcome)
        ) {
            problems.push(`applications[${index}].outcome must be Approved, Deferred, Denied, or null.`);
        } else if (app.outcome != null && app.decidedOn == null) {
            problems.push(`applications[${index}].decidedOn is required when outcome is set.`);
        }
    }

    private static validateResponses(responses: unknown, appIndex: number, problems: string[]): void {
        if (!Array.isArray(responses)) {
            problems.push(`applications[${appIndex}].responses must be an array.`);
            return;
        }
        for (let j = 0; j < responses.length; j++) {
            const resp = responses[j];
            if (!isRecord(resp)) {
                problems.push(`applications[${appIndex}].responses[${j}] must be an object.`);
                continue;
            }
            if (!isUuid(resp.lineageKey)) {
                problems.push(
                    `applications[${appIndex}].responses[${j}].lineageKey must be a valid UUID.`
                );
            }
            if (typeof resp.text !== 'string') {
                problems.push(`applications[${appIndex}].responses[${j}].text must be a string.`);
            }
            if (resp.selfAssessment != null && (typeof resp.selfAssessment !== 'string' || !ALLOWED_SELF_ASSESSMENTS.includes(resp.selfAssessment))) {
                problems.push(
                    `applications[${appIndex}].responses[${j}].selfAssessment must be Met, Partially Met, or Not Met.`
                );
            }
        }
    }

    private static validateCommentary(
        commentary: unknown,
        appIndex: number,
        problems: string[]
    ): void {
        if (!Array.isArray(commentary)) {
            problems.push(`applications[${appIndex}].commentary must be an array.`);
            return;
        }
        for (let j = 0; j < commentary.length; j++) {
            const item = commentary[j];
            if (!isRecord(item)) {
                problems.push(`applications[${appIndex}].commentary[${j}] must be an object.`);
                continue;
            }
            if (item.lineageKey != null && !isUuid(item.lineageKey)) {
                problems.push(
                    `applications[${appIndex}].commentary[${j}].lineageKey must be null or a valid UUID.`
                );
            }
            if (!isNonBlankString(item.author)) {
                problems.push(`applications[${appIndex}].commentary[${j}].author is required.`);
            }
            if (!isValidDateString(item.writtenOn)) {
                problems.push(
                    `applications[${appIndex}].commentary[${j}].writtenOn must be a valid date string.`
                );
            }
            if (!isNonBlankString(item.text)) {
                problems.push(`applications[${appIndex}].commentary[${j}].text is required.`);
            }
            if (item.type != null && (typeof item.type !== 'string' || !ALLOWED_COMMENTARY_TYPES.includes(item.type))) {
                problems.push(
                    `applications[${appIndex}].commentary[${j}].type must be Finding, Discrepancy, Comment, Flag, or Recommendation.`
                );
            }
        }
    }

    private static validateDocuments(documents: unknown, appIndex: number, problems: string[]): void {
        if (!Array.isArray(documents)) {
            problems.push(`applications[${appIndex}].documents must be an array.`);
            return;
        }
        for (let j = 0; j < documents.length; j++) {
            const doc = documents[j];
            if (!isRecord(doc)) {
                problems.push(`applications[${appIndex}].documents[${j}] must be an object.`);
                continue;
            }
            if (!isNonBlankString(doc.file)) {
                problems.push(`applications[${appIndex}].documents[${j}].file is required.`);
            }
        }
    }

    private static validateCredentials(credentials: unknown, problems: string[]): void {
        if (!Array.isArray(credentials)) {
            problems.push('credentials must be an array.');
            return;
        }
        const seenKeys = new Set<string>();
        const seenNumbers = new Set<string>();
        for (let i = 0; i < credentials.length; i++) {
            const cred = credentials[i];
            if (!isRecord(cred)) {
                problems.push(`credentials[${i}] must be an object.`);
                continue;
            }
            ImportBundle.validateCredentialFields(cred, i, seenKeys, seenNumbers, problems);
        }
    }

    private static validateCredentialFields(
        cred: Record<string, unknown>,
        index: number,
        seenKeys: Set<string>,
        seenNumbers: Set<string>,
        problems: string[]
    ): void {
        if (!isNonBlankString(cred.key)) {
            problems.push(`credentials[${index}].key is required.`);
        } else if (seenKeys.has(cred.key)) {
            problems.push(`Duplicate credential key "${cred.key}".`);
        } else {
            seenKeys.add(cred.key);
        }
        if (!isNonBlankString(cred.subjectKey)) {
            problems.push(`credentials[${index}].subjectKey is required.`);
        }
        if (!isNonBlankString(cred.credentialNumber)) {
            problems.push(`credentials[${index}].credentialNumber is required.`);
        } else {
            const normalizedNumber = cred.credentialNumber.trim().toLowerCase();
            if (seenNumbers.has(normalizedNumber)) {
                problems.push(`Duplicate credentialNumber "${cred.credentialNumber}".`);
            } else {
                seenNumbers.add(normalizedNumber);
            }
        }
        if (!isNonBlankString(cred.versionLabel)) {
            problems.push(`credentials[${index}].versionLabel is required.`);
        }
        if (!isValidDateString(cred.issuedOn)) {
            problems.push(`credentials[${index}].issuedOn must be a valid date string.`);
        }
        if (!isValidDateString(cred.expiresOn)) {
            problems.push(`credentials[${index}].expiresOn must be a valid date string.`);
        }
        if (
            cred.status != null &&
            !isCredentialStatus(cred.status)
        ) {
            problems.push(
                `credentials[${index}].status must be Active, Expired, Suspended, or Revoked.`
            );
        }
    }

    /**
     * Keys that name other entries of the bundle: an application's and a credential's `subjectKey` name a
     * subject; a credential's `applicationKey` names an application of the same subject.
     */
    private static validateReferences(bundle: Record<string, unknown>, problems: string[]): void {
        const subjects = new Set(recordsOf(bundle.subjects).map((s) => s.key).filter(isNonBlankString));
        const applicationSubjects = new Map<string, string>();
        recordsOf(bundle.applications).forEach((app, index) => {
            if (isNonBlankString(app.key) && isNonBlankString(app.subjectKey)) {
                applicationSubjects.set(app.key, app.subjectKey);
            }
            if (isNonBlankString(app.subjectKey) && !subjects.has(app.subjectKey)) {
                problems.push(`applications[${index}].subjectKey "${app.subjectKey}" names no subject of the bundle.`);
            }
        });
        recordsOf(bundle.credentials).forEach((cred, index) => {
            if (isNonBlankString(cred.subjectKey) && !subjects.has(cred.subjectKey)) {
                problems.push(`credentials[${index}].subjectKey "${cred.subjectKey}" names no subject of the bundle.`);
            }
            if (cred.applicationKey != null) {
                const owner = isNonBlankString(cred.applicationKey) ? applicationSubjects.get(cred.applicationKey) : undefined;
                if (owner == null) {
                    problems.push(`credentials[${index}].applicationKey names no application of the bundle.`);
                } else if (owner !== cred.subjectKey) {
                    problems.push(`credentials[${index}].applicationKey names an application of another subject.`);
                }
            }
        });
    }
}

function isDecisionOutcome(value: unknown): value is DecisionOutcome {
    return ALLOWED_OUTCOMES.some((outcome) => outcome === value);
}

function isCredentialStatus(value: unknown): value is CredentialStatus {
    return ALLOWED_CREDENTIAL_STATUSES.some((status) => status === value);
}

function isSubjectType(value: unknown): value is ImportSubjectType {
    return ALLOWED_SUBJECT_TYPES.some((type) => type === value);
}

/** A validated text field (validation has confirmed it is a string). */
function textOf(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

/** The object entries of a validated array field (validation has confirmed each is an object). */
function recordsOf(value: unknown): Record<string, unknown>[] {
    return Array.isArray(value) ? value.filter(isRecord) : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonBlankString(value: unknown): value is string {
    return typeof value === 'string' && !RequiredTextRule.IsBlank(value);
}

function isUuid(value: unknown): value is string {
    return typeof value === 'string' && UUID_PATTERN.test(value);
}

function isValidDateString(value: unknown): value is string {
    if (!isNonBlankString(value)) {
        return false;
    }
    return !Number.isNaN(Date.parse(value));
}
