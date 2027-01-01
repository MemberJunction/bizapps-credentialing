import type { DocumentLibrary, MySubject } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingDocumentAttestationEntity,
    mjBizAppsCredentialingDocumentRequirementEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import {
    CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    type CredentialingProgramRefContext,
    type CredentialingWidgetMetadata,
    DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
} from './credentialing-widget-types';

/** Application statuses where missing required documents are still actionable. */
export const DOCUMENT_GAP_APPLICATION_STATUSES: readonly mjBizAppsCredentialingApplicationEntity['Status'][] = [
    'Draft',
    'Info Requested',
    'Submitted',
    'Screening',
    'In Review',
] as const;

/** Gap kind distinguishing completely missing documents from documents awaiting confirmation. */
export type MissingDocumentKind = 'Missing' | 'Confirm Current';

/** Semantic badge/icon tone for a missing document row. */
export type MissingDocumentTone = 'error' | 'warning';

/** Projected application row used to compute document gaps. */
export type RawDocGapApplicationRow = Pick<
    mjBizAppsCredentialingApplicationEntity,
    'ID' | 'SubjectID' | 'ProgramVersionID' | 'Status' | 'IsHistorical'
>;

/** Projected required document definition row. */
export type RawDocGapRequirementRow = Pick<
    mjBizAppsCredentialingDocumentRequirementEntity,
    'ID' | 'ProgramVersionID' | 'Name' | 'IsRequired' | 'SensitivityPolicy' | 'Sequence'
>;

/** Projected evidence document row tied to a requirement. */
export type RawDocGapEvidenceRow = Pick<
    mjBizAppsCredentialingEvidenceDocumentEntity,
    'ID' | 'SubjectID' | 'DocumentRequirementID' | 'Status'
>;

/** Projected document attestation row tied to a requirement. */
export type RawDocGapAttestationRow = Pick<
    mjBizAppsCredentialingDocumentAttestationEntity,
    'ID' | 'SubjectID' | 'DocumentRequirementID' | 'IsSuperseded'
>;

/** Projected subject row for labeling missing document items. */
export type RawDocGapSubjectRow = Pick<
    mjBizAppsCredentialingSubjectEntity,
    'ID' | 'DisplayName' | 'SubjectType'
>;

/** One missing or unconfirmed required document row. */
export interface MissingDocumentItem {
    readonly Key: string;
    readonly ApplicationID: string;
    readonly SubjectID: string;
    readonly SubjectName: string;
    readonly RequirementID: string;
    readonly RequirementName: string;
    readonly ProgramLabel: string;
    readonly ApplicationStatus: mjBizAppsCredentialingApplicationEntity['Status'];
    readonly Kind: MissingDocumentKind;
    readonly Tone: MissingDocumentTone;
    readonly RestrictedAllowed: boolean;
}

/** Aggregated summary rendered by {@link CredentialingMissingDocumentsWidgetComponent}. */
export interface MissingDocumentsSummaryData {
    readonly TotalGaps: number;
    readonly MissingCount: number;
    readonly ConfirmCount: number;
    readonly AffectedApplications: number;
    readonly Items: readonly MissingDocumentItem[];
}

/** Registration key and discovery metadata for the Missing Documents widget. */
export const CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY =
    'CredentialingMissingDocumentsWidgetComponent';

export const MISSING_DOCUMENTS_WIDGET_METADATA: CredentialingWidgetMetadata = {
    id: CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY,
    name: 'MissingDocuments',
    title: 'Missing Documents',
    description:
        'Required evidence documents missing or awaiting confirmation across active applications.',
    category: 'Credentialing',
    icon: 'fa-solid fa-folder-open',
    kind: 'compiled-angular',
    classRegistrationKey: CREDENTIALING_MISSING_DOCUMENTS_WIDGET_KEY,
    supportedSurfaces: CREDENTIALING_WIDGET_SUPPORTED_SURFACES,
    defaultSpan: {
        colSpan: 4,
        rowSpan: 2,
        sizeClass: 'md',
    },
    sourceApp: 'Credentialing',
};

function makePairKey(subjectId: string, requirementId: string): string {
    return `${subjectId.toLowerCase()}::${requirementId.toLowerCase()}`;
}

function compareGapItems(a: MissingDocumentItem, b: MissingDocumentItem): number {
    if (a.Kind !== b.Kind) {
        return a.Kind === 'Missing' ? -1 : 1;
    }
    const statusPriority = (s: mjBizAppsCredentialingApplicationEntity['Status']): number =>
        s === 'Info Requested' ? 0 : s === 'Draft' ? 1 : 2;
    const statusDiff = statusPriority(a.ApplicationStatus) - statusPriority(b.ApplicationStatus);
    if (statusDiff !== 0) {
        return statusDiff;
    }
    const subjectDiff = a.SubjectName.localeCompare(b.SubjectName);
    if (subjectDiff !== 0) {
        return subjectDiff;
    }
    return a.RequirementName.localeCompare(b.RequirementName);
}

/**
 * Evaluates missing required documents across active applications using the same satisfaction
 * rule as `SubmissionGate`: satisfied by a `Current` evidence document OR, when the requirement's
 * `SensitivityPolicy` is `'Restricted Allowed'`, a non-superseded attestation.
 */
export function BuildMissingDocumentsSummary(
    apps: readonly RawDocGapApplicationRow[],
    requirements: readonly RawDocGapRequirementRow[],
    evidence: readonly RawDocGapEvidenceRow[],
    attestations: readonly RawDocGapAttestationRow[],
    subjects: readonly RawDocGapSubjectRow[],
    refs: CredentialingProgramRefContext,
    maxItems: number = DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
): MissingDocumentsSummaryData {
    const actionableSet = new Set<string>(DOCUMENT_GAP_APPLICATION_STATUSES);

    const subjectsById = new Map<string, RawDocGapSubjectRow>();
    for (const s of subjects) {
        subjectsById.set(s.ID.toLowerCase(), s);
    }

    const reqsByVersion = new Map<string, RawDocGapRequirementRow[]>();
    for (const req of requirements) {
        if (!req.IsRequired) {
            continue;
        }
        const key = req.ProgramVersionID.toLowerCase();
        const existing = reqsByVersion.get(key);
        if (existing) {
            existing.push(req);
        } else {
            reqsByVersion.set(key, [req]);
        }
    }
    for (const list of reqsByVersion.values()) {
        list.sort((a, b) => a.Sequence - b.Sequence || a.Name.localeCompare(b.Name));
    }

    const currentDocs = new Set<string>();
    const confirmCurrentDocs = new Set<string>();
    for (const doc of evidence) {
        if (!doc.DocumentRequirementID) {
            continue;
        }
        const key = makePairKey(doc.SubjectID, doc.DocumentRequirementID);
        if (doc.Status === 'Current') {
            currentDocs.add(key);
        } else if (doc.Status === 'Confirm Current') {
            confirmCurrentDocs.add(key);
        }
    }

    const currentAttestations = new Set<string>();
    for (const att of attestations) {
        if (att.IsSuperseded) {
            continue;
        }
        currentAttestations.add(makePairKey(att.SubjectID, att.DocumentRequirementID));
    }

    const allItems: MissingDocumentItem[] = [];
    const affectedAppIds = new Set<string>();
    let missingCount = 0;
    let confirmCount = 0;

    for (const app of apps) {
        if (app.IsHistorical || !actionableSet.has(app.Status)) {
            continue;
        }
        const versionReqs = reqsByVersion.get(app.ProgramVersionID.toLowerCase());
        if (!versionReqs || versionReqs.length === 0) {
            continue;
        }

        const subject = subjectsById.get(app.SubjectID.toLowerCase());
        const version = refs.VersionsById.get(app.ProgramVersionID.toLowerCase());
        const program = version
            ? refs.ProgramsById.get(version.ProgramID.toLowerCase())
            : undefined;
        const programLabel = program
            ? version?.Label
                ? `${program.Name} · ${version.Label}`
                : program.Name
            : version?.Label || 'Credentialing program';

        for (const req of versionReqs) {
            const pairKey = makePairKey(app.SubjectID, req.ID);
            const hasCurrentDoc = currentDocs.has(pairKey);
            const hasValidAttestation =
                req.SensitivityPolicy === 'Restricted Allowed' && currentAttestations.has(pairKey);

            if (hasCurrentDoc || hasValidAttestation) {
                continue;
            }

            const kind: MissingDocumentKind = confirmCurrentDocs.has(pairKey)
                ? 'Confirm Current'
                : 'Missing';
            if (kind === 'Missing') {
                missingCount++;
            } else {
                confirmCount++;
            }
            affectedAppIds.add(app.ID.toLowerCase());

            allItems.push({
                Key: `${app.ID}::${req.ID}`,
                ApplicationID: app.ID,
                SubjectID: app.SubjectID,
                SubjectName: subject?.DisplayName ?? 'Applicant record',
                RequirementID: req.ID,
                RequirementName: req.Name,
                ProgramLabel: programLabel,
                ApplicationStatus: app.Status,
                Kind: kind,
                Tone: kind === 'Missing' ? 'error' : 'warning',
                RestrictedAllowed: req.SensitivityPolicy === 'Restricted Allowed',
            });
        }
    }

    allItems.sort(compareGapItems);

    return {
        TotalGaps: allItems.length,
        MissingCount: missingCount,
        ConfirmCount: confirmCount,
        AffectedApplications: affectedAppIds.size,
        Items: allItems.slice(0, Math.max(1, maxItems)),
    };
}

/** Input pair used when building missing document items from applicant-scoped library responses. */
export interface SubjectDocumentLibraryPair {
    readonly Subject: Pick<MySubject, 'SubjectID' | 'DisplayName'>;
    readonly Library: DocumentLibrary;
}

/** Builds missing required document summary items from `GetDocumentLibraryOperation` results. */
export function BuildMissingDocumentsFromLibraries(
    entries: readonly SubjectDocumentLibraryPair[],
    maxItems: number = DEFAULT_CREDENTIALING_WIDGET_MAX_ITEMS,
): MissingDocumentsSummaryData {
    const actionableSet = new Set<string>(DOCUMENT_GAP_APPLICATION_STATUSES);
    const allItems: MissingDocumentItem[] = [];
    const affectedAppIds = new Set<string>();
    let missingCount = 0;
    let confirmCount = 0;

    for (const { Subject, Library } of entries) {
        for (const ledger of Library.Ledgers) {
            if (!actionableSet.has(ledger.ApplicationStatus)) {
                continue;
            }
            const programLabel = ledger.VersionLabel
                ? `${ledger.ProgramName} · ${ledger.VersionLabel}`
                : ledger.ProgramName;

            for (const row of ledger.Rows) {
                if (!row.IsRequired) {
                    continue;
                }
                const hasCurrentDoc = row.Document?.Status === 'Current';
                const hasValidAttestation = row.RestrictedAllowed && row.Attestation != null;
                if (hasCurrentDoc || hasValidAttestation) {
                    continue;
                }

                const kind: MissingDocumentKind =
                    row.Document?.Status === 'Confirm Current' ? 'Confirm Current' : 'Missing';
                if (kind === 'Missing') {
                    missingCount++;
                } else {
                    confirmCount++;
                }
                affectedAppIds.add(ledger.ApplicationID.toLowerCase());

                allItems.push({
                    Key: `${ledger.ApplicationID}::${row.RequirementID}`,
                    ApplicationID: ledger.ApplicationID,
                    SubjectID: Subject.SubjectID,
                    SubjectName: Subject.DisplayName,
                    RequirementID: row.RequirementID,
                    RequirementName: row.Name,
                    ProgramLabel: programLabel,
                    ApplicationStatus: ledger.ApplicationStatus,
                    Kind: kind,
                    Tone: kind === 'Missing' ? 'error' : 'warning',
                    RestrictedAllowed: row.RestrictedAllowed,
                });
            }
        }
    }

    allItems.sort(compareGapItems);

    return {
        TotalGaps: allItems.length,
        MissingCount: missingCount,
        ConfirmCount: confirmCount,
        AffectedApplications: affectedAppIds.size,
        Items: allItems.slice(0, Math.max(1, maxItems)),
    };
}
