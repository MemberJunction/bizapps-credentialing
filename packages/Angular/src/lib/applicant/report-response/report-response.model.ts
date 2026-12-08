import type { DocumentLibrary } from '@mj-biz-apps/credentialing-core';

/** A non-superseded document from the subject's library selectable in a report response. */
export interface PickableResponseDocument {
    EvidenceDocumentID: string;
    FileName: string;
    SourceLabel: string;
}

const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
});

/**
 * Pure UI helpers for the applicant's released team report view and response form.
 */
export class ReportResponseModel {
    /** Extracts deduplicated, non-superseded documents from the applicant's document library. */
    public static PickableDocuments(library: DocumentLibrary | null | undefined): PickableResponseDocument[] {
        if (library == null) {
            return [];
        }
        const seen = new Set<string>();
        const docs: PickableResponseDocument[] = [];

        for (const ledger of library.Ledgers) {
            for (const row of ledger.Rows) {
                const doc = row.Document;
                if (doc == null || doc.Status === 'Superseded') {
                    continue;
                }
                const key = doc.EvidenceDocumentID.trim().toLowerCase();
                if (!seen.has(key)) {
                    seen.add(key);
                    docs.push({
                        EvidenceDocumentID: doc.EvidenceDocumentID,
                        FileName: doc.FileName,
                        SourceLabel: row.Name,
                    });
                }
            }
        }

        for (const doc of library.General) {
            if (doc.Status === 'Superseded') {
                continue;
            }
            const key = doc.EvidenceDocumentID.trim().toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                docs.push({
                    EvidenceDocumentID: doc.EvidenceDocumentID,
                    FileName: doc.FileName,
                    SourceLabel: 'General upload',
                });
            }
        }

        return docs;
    }

    /** Toggles `documentID` in the ordered list of cited document IDs. */
    public static ToggleDocument(selected: readonly string[], documentID: string): string[] {
        const key = documentID.trim().toLowerCase();
        if (selected.some((id) => id.trim().toLowerCase() === key)) {
            return selected.filter((id) => id.trim().toLowerCase() !== key);
        }
        return [...selected, documentID];
    }

    /** True when `documentID` is currently checked for citation. */
    public static IsSelected(selected: readonly string[], documentID: string): boolean {
        const key = documentID.trim().toLowerCase();
        return selected.some((id) => id.trim().toLowerCase() === key);
    }

    /** Validates the applicant's written response before submission. */
    public static ValidateBody(body: string): string | null {
        if (body.trim().length === 0) {
            return 'Write a response before submitting.';
        }
        return null;
    }

    /** Formats an ISO timestamp for display. */
    public static FormatDate(iso: string | null | undefined): string | null {
        if (iso == null || iso.trim().length === 0) {
            return null;
        }
        const parsed = new Date(iso);
        if (Number.isNaN(parsed.getTime())) {
            return iso;
        }
        return DATE_TIME_FORMAT.format(parsed);
    }
}
