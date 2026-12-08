import { describe, it, expect } from 'vitest';
import { ImportBundle } from '../ImportBundle.js';

const L1 = '11111111-1111-4111-8111-111111111111';

const validBundle = {
    formatVersion: '1',
    organization: 'Northwind Council',
    program: 'Facility Accreditation',
    subjects: [
        {
            key: 'subj-1',
            displayName: 'Alpha Clinic',
            subjectType: 'Organization',
            primaryEmail: 'alpha@example.com',
        },
    ],
    applications: [
        {
            key: 'app-1',
            subjectKey: 'subj-1',
            versionLabel: '2025',
            submittedOn: '2025-03-01',
            decidedOn: '2025-05-15',
            outcome: 'Approved',
            responses: [{ lineageKey: L1, text: 'Annual audit completed.' }],
            commentary: [
                {
                    lineageKey: L1,
                    author: 'Legacy Reviewer',
                    writtenOn: '2025-04-10',
                    text: 'Verified audit letter.',
                },
            ],
            documents: [{ file: 'audit-2025.pdf', requirement: 'Financial Audit' }],
        },
    ],
    credentials: [
        {
            key: 'cred-1',
            subjectKey: 'subj-1',
            credentialNumber: 'FAC-2025-00001',
            versionLabel: '2025',
            issuedOn: '2025-05-15',
            expiresOn: '2028-05-15',
            status: 'Active',
            applicationKey: 'app-1',
        },
    ],
};

describe('ImportBundle', () => {
    it('accepts a valid v1 bundle', () => {
        const res = ImportBundle.Validate(validBundle);
        expect(res.Valid).toBe(true);
        if (res.Valid) {
            expect(res.Bundle.formatVersion).toBe('1');
            expect(res.Bundle.credentials).toHaveLength(1);
            expect(res.Bundle).toEqual(validBundle);
        }
    });

    it('builds the typed bundle without carrying optional fields of the wrong type', () => {
        const res = ImportBundle.Validate({
            ...validBundle,
            subjects: [{ key: 'subj-1', displayName: 'Alpha', primaryEmail: 42 }],
        });
        expect(res.Valid).toBe(true);
        if (res.Valid) {
            expect(res.Bundle.subjects).toEqual([{ key: 'subj-1', displayName: 'Alpha' }]);
        }
    });

    it('rejects a subject type outside Person and Organization', () => {
        const res = ImportBundle.Validate({
            ...validBundle,
            subjects: [{ key: 's-1', displayName: 'Alpha', subjectType: 'Robot' }],
        });
        expect(res.Valid).toBe(false);
        if (res.Valid === false) {
            expect(res.Problems).toContain('subjects[0].subjectType must be Person or Organization.');
        }
    });

    it('rejects non-objects', () => {
        const res = ImportBundle.Validate('not an object');
        expect(res.Valid).toBe(false);
    });

    it('reports every problem together: unknown top-level keys, missing formatVersion, invalid lineageKey UUID, and incomplete credential', () => {
        const broken = {
            ...validBundle,
            formatVersion: undefined,
            mysteryKey: 123,
            extraFlag: true,
            applications: [
                {
                    ...validBundle.applications[0],
                    responses: [{ lineageKey: 'not-a-uuid', text: 'Answer' }],
                },
            ],
            credentials: [
                {
                    key: 'cred-1',
                    subjectKey: 'subj-1',
                    versionLabel: '2025',
                },
            ],
        };

        const res = ImportBundle.Validate(broken);
        expect(res.Valid).toBe(false);
        if (res.Valid === false) {
            expect(res.Problems.some((p) => p.includes('mysteryKey'))).toBe(true);
            expect(res.Problems.some((p) => p.includes('extraFlag'))).toBe(true);
            expect(res.Problems.some((p) => p.includes('formatVersion'))).toBe(true);
            expect(res.Problems.some((p) => p.includes('lineageKey'))).toBe(true);
            expect(res.Problems.some((p) => p.includes('credentialNumber'))).toBe(true);
            expect(res.Problems.some((p) => p.includes('issuedOn'))).toBe(true);
            expect(res.Problems.some((p) => p.includes('expiresOn'))).toBe(true);
            expect(res.Problems.length).toBeGreaterThanOrEqual(7);
        }
    });

    it('rejects invalid selfAssessment, commentary.type, outcome without decidedOn, and duplicate credential keys or numbers', () => {
        const broken = {
            ...validBundle,
            applications: [
                {
                    ...validBundle.applications[0],
                    decidedOn: null,
                    outcome: 'Approved',
                    responses: [{ lineageKey: L1, text: 'Answer', selfAssessment: 'Unknown' }],
                    commentary: [
                        {
                            lineageKey: L1,
                            author: 'Legacy Reviewer',
                            writtenOn: '2025-04-10',
                            text: 'Verified audit letter.',
                            type: 'Note',
                        },
                    ],
                },
            ],
            credentials: [
                validBundle.credentials[0],
                { ...validBundle.credentials[0] },
            ],
        };

        const res = ImportBundle.Validate(broken);
        expect(res.Valid).toBe(false);
        if (res.Valid === false) {
            expect(res.Problems.some((p) => p.includes('decidedOn is required when outcome is set'))).toBe(true);
            expect(res.Problems.some((p) => p.includes('selfAssessment must be Met'))).toBe(true);
            expect(res.Problems.some((p) => p.includes('commentary[0].type must be Finding'))).toBe(true);
            expect(res.Problems.some((p) => p.includes('Duplicate credential key'))).toBe(true);
            expect(res.Problems.some((p) => p.includes('Duplicate credentialNumber'))).toBe(true);
        }
    });

    it('refuses keys that name no entry of the bundle, all together', () => {
        const res = ImportBundle.Validate({
            ...validBundle,
            subjects: [...validBundle.subjects, { key: 'subj-2', displayName: 'Beta Clinic' }],
            applications: [validBundle.applications[0], { ...validBundle.applications[0], key: 'app-2', subjectKey: 'subj-9' }],
            credentials: [
                { ...validBundle.credentials[0], subjectKey: 'subj-8' },
                { ...validBundle.credentials[0], key: 'cred-2', credentialNumber: 'FAC-2025-00002', applicationKey: 'app-7' },
                { ...validBundle.credentials[0], key: 'cred-3', credentialNumber: 'FAC-2025-00003', subjectKey: 'subj-2', applicationKey: 'app-1' },
            ],
        });
        expect(res.Valid).toBe(false);
        if (res.Valid === false) {
            expect(res.Problems).toEqual([
                'applications[1].subjectKey "subj-9" names no subject of the bundle.',
                'credentials[0].subjectKey "subj-8" names no subject of the bundle.',
                'credentials[0].applicationKey names an application of another subject.',
                'credentials[1].applicationKey names no application of the bundle.',
                'credentials[2].applicationKey names an application of another subject.',
            ]);
        }
    });
});
