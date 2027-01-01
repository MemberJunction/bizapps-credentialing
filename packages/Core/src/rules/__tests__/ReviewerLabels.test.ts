import { describe, it, expect } from 'vitest';
import { ReviewerLabels } from '../ReviewerLabels.js';

describe('ReviewerLabels', () => {
    const forbidden = [
        'Casey Reviewer',
        'casey@example.com',
        'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    ];

    it('returns an empty list when no forbidden string appears anywhere in the tree', () => {
        const clean = {
            Header: { Audience: 'Applicant', ProgramName: 'Accreditation' },
            Messages: [
                { AuthorLabel: 'Reviewer', Body: 'Please clarify section 2.' },
                { AuthorLabel: 'Staff', Body: 'Forwarded by staff.' },
            ],
            Recommendations: ['Document board charter.'],
        };

        expect(ReviewerLabels.Scan(clean, forbidden)).toEqual([]);
    });

    it('finds forbidden names, emails, and case-insensitive IDs nested in objects, arrays, and keys', () => {
        const leaky = {
            Messages: [
                { AuthorLabel: 'Casey Reviewer', Body: 'Contact casey@example.com' },
            ],
            Metadata: {
                ReviewerID: 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE',
            },
            'casey@example.com': 'key leak',
        };

        const hits = ReviewerLabels.Scan(leaky, forbidden);
        expect(hits.length).toBe(4);
        expect(hits.some((h) => h.includes('Casey Reviewer'))).toBe(true);
        expect(hits.some((h) => h.includes('casey@example.com'))).toBe(true);
        expect(hits.some((h) => h.includes('AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE'))).toBe(true);
    });

    it('ignores blank entries in forbidden list', () => {
        expect(ReviewerLabels.Scan({ Text: 'hello' }, ['', '   '])).toEqual([]);
    });
});
