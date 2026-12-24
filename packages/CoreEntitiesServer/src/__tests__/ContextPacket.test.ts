import { describe, expect, it } from 'vitest';
import { ContextPacketBuilder, MAX_INTERVIEW_CHARACTERS, MAX_PASSAGE_CHARACTERS, type PacketRows } from '../review/ContextPacket.js';
import type { VisitInterviewResult } from '../visits/BaseVisitInterviewProvider.js';
import { UUIDsEqual } from '@memberjunction/global';

const APP = 'A0000000-0000-4000-8000-0000000000A1';
const SUBJECT = '50000000-0000-4000-8000-000000000001';
const OTHER_SUBJECT = '50000000-0000-4000-8000-000000000002';
const STANDARD = '51000000-0000-4000-8000-000000000001';
const RESPONSE = '52000000-0000-4000-8000-000000000001';
const DOC_ONE = 'D0000000-0000-4000-8000-000000000001';
const DOC_TWO = 'D0000000-0000-4000-8000-000000000002';
const FOREIGN_DOC = 'D0000000-0000-4000-8000-0000000000FF';
const SCAN_DOC = 'D0000000-0000-4000-8000-000000000003';
const OTHER_SCAN = 'D0000000-0000-4000-8000-000000000004';
const BOUND_REQUIREMENT = 'E0000000-0000-4000-8000-000000000001';
const OTHER_REQUIREMENT = 'E0000000-0000-4000-8000-000000000002';

function doc(id: string, fileName: string, text: string | null, extra: Partial<PacketRows['Documents'][number]> = {}): PacketRows['Documents'][number] {
    return { ID: id, SubjectID: SUBJECT, FileName: fileName, ExtractedText: text, TextStatus: text == null ? 'No Text Found' : 'Extracted', TextNote: null, DocumentRequirementID: null, DocumentRequirement: null, ...extra };
}

function rows(): PacketRows {
    return {
        ApplicationID: APP,
        SubjectID: SUBJECT,
        SubmittedAt: new Date('2026-11-18T21:16:07.870Z'),
        Program: { Name: 'Program P', OrganizationName: 'Body B', SubjectNoun: 'practice', ProgramType: 'Recognition' },
        Standard: { ID: STANDARD, Code: '1.1', Statement: 'The practice keeps a policy.', Guidance: null, EvidenceHint: 'A policy document.', ResponseType: 'Evidence' },
        Response: { ID: RESPONSE, SubjectID: SUBJECT, ResponseText: 'We keep one.', SelfAssessment: 'Met', SourceLabel: null, SourceType: null },
        Citations: [
            { StandardResponseID: RESPONSE, SubjectID: SUBJECT, EvidenceDocumentID: DOC_TWO, Excerpt: 'Policy reviewed yearly.' },
            { StandardResponseID: RESPONSE, SubjectID: SUBJECT, EvidenceDocumentID: DOC_ONE, Excerpt: 'Signed by the board.' },
        ],
        Documents: [
            doc(DOC_TWO, 'b-policy.pdf', 'Policy reviewed yearly. Signed by the board.'),
            doc(DOC_ONE, 'a-minutes.pdf', 'Minutes. Signed by the board.'),
        ],
        ExtractedDocumentIDs: [],
        BoundRequirementIDs: [],
        Discrepancies: [{ SubjectID: SUBJECT, ExpectedValue: '12', FoundValue: '10' }],
        Comparables: ['[applicant] keeps a policy.'],
        Interviews: { Finished: [], Unavailable: 0 },
    };
}

function interview(id: string, quote: string): VisitInterviewResult {
    return { SiteVisitInterviewID: id, AnswersReference: `ref-${id}`, Answers: [{ Point: 'Knows where the policy is kept', Level: 'Clear', LevelRank: 2, Note: 'Names a place.', Quotes: [quote] }] };
}

describe('ContextPacketBuilder', () => {
    it('assembles the same packet and hash from the same data (FR-8.5)', () => {
        const first = ContextPacketBuilder.Assemble(rows());
        const second = ContextPacketBuilder.Assemble(rows());
        expect(second).toEqual(first);
        expect(ContextPacketBuilder.Hash(second)).toBe(ContextPacketBuilder.Hash(first));
        expect(ContextPacketBuilder.Hash(first)).toMatch(/^[0-9a-f]{64}$/);
    });

    it('does not depend on the order the rows were read in', () => {
        const reordered = rows();
        reordered.Citations.reverse();
        reordered.Documents.reverse();
        expect(ContextPacketBuilder.Hash(ContextPacketBuilder.Assemble(reordered))).toBe(ContextPacketBuilder.Hash(ContextPacketBuilder.Assemble(rows())));
    });

    it('changes the hash when a citation changes', () => {
        const changed = rows();
        changed.Citations[0] = { ...changed.Citations[0], Excerpt: 'Policy reviewed every two years.' };
        expect(ContextPacketBuilder.Hash(ContextPacketBuilder.Assemble(changed))).not.toBe(ContextPacketBuilder.Hash(ContextPacketBuilder.Assemble(rows())));
    });

    it('holds nothing of another subject: no foreign document, citation or discrepancy', () => {
        const mixed = rows();
        mixed.Documents.push(doc(FOREIGN_DOC, 'other.pdf', 'OTHER SUBJECT SECRET TEXT', { SubjectID: OTHER_SUBJECT }));
        mixed.Documents.push(doc(OTHER_SCAN, 'other-scan.png', null, { SubjectID: OTHER_SUBJECT }));
        mixed.Citations.push({ StandardResponseID: RESPONSE, SubjectID: OTHER_SUBJECT, EvidenceDocumentID: FOREIGN_DOC, Excerpt: 'OTHER SUBJECT SECRET TEXT' });
        mixed.ExtractedDocumentIDs.push(FOREIGN_DOC);
        mixed.Discrepancies.push({ SubjectID: OTHER_SUBJECT, ExpectedValue: 'OTHER EXPECTED', FoundValue: 'OTHER FOUND' });
        const packet = ContextPacketBuilder.Assemble(mixed);
        const text = JSON.stringify(packet);
        expect(text).not.toContain('OTHER SUBJECT SECRET TEXT');
        expect(text).not.toContain('OTHER EXPECTED');
        expect(text).not.toContain(FOREIGN_DOC);
        expect(packet).toEqual(ContextPacketBuilder.Assemble(rows()));
    });

    it('carries the response, citations by document name, cited passages, discrepancies and comparables', () => {
        const packet = ContextPacketBuilder.Assemble(rows());
        expect(packet.Response).toEqual({ Text: 'We keep one.', SelfAssessment: 'Met', SourceLabel: null, IsCarriedForward: false });
        expect(packet.Citations).toEqual([
            { DocumentName: 'a-minutes.pdf', Excerpt: 'Signed by the board.' },
            { DocumentName: 'b-policy.pdf', Excerpt: 'Policy reviewed yearly.' },
        ]);
        expect(packet.Passages.map((p) => p.DocumentID)).toEqual([DOC_ONE, DOC_TWO]);
        expect(packet.OpenDiscrepancies).toEqual([{ Expected: '12', Found: '10' }]);
        expect(packet.Comparables).toEqual(['[applicant] keeps a policy.']);
    });

    it('carries the submission date as a plain date', () => {
        expect(ContextPacketBuilder.Assemble(rows()).Application).toEqual({ SubmittedOn: '2026-11-18' });
        expect(ContextPacketBuilder.Assemble({ ...rows(), SubmittedAt: null }).Application).toEqual({ SubmittedOn: null });
    });

    it('marks a carried-forward answer', () => {
        const carried = rows();
        carried.Response = { ...carried.Response!, SourceType: 'Prior Response' };
        expect(ContextPacketBuilder.Assemble(carried).Response.IsCarriedForward).toBe(true);
    });

    it('falls back to every document of the application when the answer cites none and nothing was extracted', () => {
        const uncited = rows();
        uncited.Citations = [];
        expect(ContextPacketBuilder.Assemble(uncited).Passages.map((p) => p.DocumentID)).toEqual([DOC_ONE, DOC_TWO]);
    });

    it('cuts a very long document at the passage limit', () => {
        const long = rows();
        long.Documents[0] = { ...long.Documents[0], ExtractedText: 'x'.repeat(MAX_PASSAGE_CHARACTERS + 500) };
        const passage = ContextPacketBuilder.Assemble(long).Passages.find((p) => UUIDsEqual(p.DocumentID, DOC_TWO));
        expect(passage?.Text.startsWith('x'.repeat(MAX_PASSAGE_CHARACTERS))).toBe(true);
        expect(passage?.Text.length).toBeLessThan(MAX_PASSAGE_CHARACTERS + 200);
    });

    describe('documents the applicant supplied that could not be read', () => {
        function withScan(extra: Partial<PacketRows['Documents'][number]>): PacketRows {
            const r = rows();
            r.Documents.push(doc(SCAN_DOC, 'license-scan.png', null, extra));
            return r;
        }

        it('lists a cited document with no text, with its requirement and the plain reason, and gives it no passage', () => {
            const r = withScan({ DocumentRequirement: 'Operating license', DocumentRequirementID: OTHER_REQUIREMENT, TextNote: 'This file is an image with no text layer.' });
            r.Citations.push({ StandardResponseID: RESPONSE, SubjectID: SUBJECT, EvidenceDocumentID: SCAN_DOC, Excerpt: 'License' });
            const packet = ContextPacketBuilder.Assemble(r);
            expect(packet.UnreadableDocuments).toEqual([{ DocumentName: 'license-scan.png', Requirement: 'Operating license', Reason: 'This file is an image with no text layer.' }]);
            expect(packet.Passages.map((p) => p.DocumentID)).not.toContain(SCAN_DOC);
        });

        it('lists a document of a requirement bound to the standard even when the answer cites other documents', () => {
            const r = withScan({ DocumentRequirementID: BOUND_REQUIREMENT, DocumentRequirement: 'Operating license' });
            r.BoundRequirementIDs = [BOUND_REQUIREMENT.toLowerCase()];
            expect(ContextPacketBuilder.Assemble(r).UnreadableDocuments).toEqual([{ DocumentName: 'license-scan.png', Requirement: 'Operating license', Reason: 'No text could be found in this document.' }]);
        });

        it('leaves out an unreadable document outside the standard when the answer cites others', () => {
            expect(ContextPacketBuilder.Assemble(withScan({ DocumentRequirementID: OTHER_REQUIREMENT })).UnreadableDocuments).toEqual([]);
        });

        it('lists every unreadable document when nothing is cited or extracted (the passages fall back to every document)', () => {
            const r = withScan({ TextStatus: 'Could Not Read' });
            r.Citations = [];
            r.Documents.push(doc('D0000000-0000-4000-8000-000000000005', 'a-pending.pdf', null, { TextStatus: 'Awaiting Recognition' }));
            r.Documents.push(doc('D0000000-0000-4000-8000-000000000006', 'blank.txt', '   '));
            expect(ContextPacketBuilder.Assemble(r).UnreadableDocuments).toEqual([
                { DocumentName: 'a-pending.pdf', Requirement: null, Reason: 'The text of this document has not been read yet.' },
                { DocumentName: 'blank.txt', Requirement: null, Reason: 'This document contains no text.' },
                { DocumentName: 'license-scan.png', Requirement: null, Reason: 'This document could not be read.' },
            ]);
        });

        it('is deterministic and changes the hash', () => {
            const r = withScan({ DocumentRequirementID: BOUND_REQUIREMENT });
            r.BoundRequirementIDs = [BOUND_REQUIREMENT];
            const reordered = withScan({ DocumentRequirementID: BOUND_REQUIREMENT });
            reordered.BoundRequirementIDs = [BOUND_REQUIREMENT];
            reordered.Documents.reverse();
            expect(ContextPacketBuilder.Hash(ContextPacketBuilder.Assemble(reordered))).toBe(ContextPacketBuilder.Hash(ContextPacketBuilder.Assemble(r)));
            expect(ContextPacketBuilder.Hash(ContextPacketBuilder.Assemble(r))).not.toBe(ContextPacketBuilder.Hash(ContextPacketBuilder.Assemble(rows())));
            expect(ContextPacketBuilder.Assemble(rows()).UnreadableDocuments).toEqual([]);
        });
    });

    describe('staff interviews of the standard', () => {
        function withInterviews(finished: VisitInterviewResult[], unavailable = 0): PacketRows {
            return { ...rows(), Interviews: { Finished: finished, Unavailable: unavailable } };
        }

        it('carries what each person said, point by point, without the level another assistant gave it', () => {
            expect(ContextPacketBuilder.Assemble(withInterviews([interview('i-1', 'In the front office.')])).StaffInterviews).toEqual({
                Interviews: [[{ Point: 'Knows where the policy is kept', Note: 'Names a place.', Quotes: ['In the front office.'] }]],
                LeftOut: 0,
            });
        });

        it('does not depend on the order they were read in, and changes the hash', () => {
            const a = interview('i-1', 'In the front office.');
            const b = interview('I-2', 'In the back office.');
            const hash = ContextPacketBuilder.Hash(ContextPacketBuilder.Assemble(withInterviews([a, b])));
            expect(ContextPacketBuilder.Hash(ContextPacketBuilder.Assemble(withInterviews([b, a])))).toBe(hash);
            expect(ContextPacketBuilder.Hash(ContextPacketBuilder.Assemble(rows()))).not.toBe(hash);
        });

        it('leaves out an interview that would pass the limit and says how many were left out', () => {
            const long = interview('i-1', 'x'.repeat(MAX_INTERVIEW_CHARACTERS));
            const short = interview('i-2', 'In the back office.');
            const { Interviews, LeftOut } = ContextPacketBuilder.Assemble(withInterviews([long, short], 2)).StaffInterviews;
            expect(Interviews.map((answers) => answers[0].Quotes)).toEqual([['In the back office.']]);
            expect(LeftOut).toBe(3);
        });
    });

    it('leaves out a discrepancy that names neither value: the reviewer wrote it, staff did not record it', () => {
        const r = rows();
        r.Discrepancies.push({ SubjectID: SUBJECT, ExpectedValue: null, FoundValue: null });
        expect(ContextPacketBuilder.Assemble(r).OpenDiscrepancies).toEqual([{ Expected: '12', Found: '10' }]);
    });
});
