import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface UserViewRecord {
    fields: { Name: string; CustomWhereClause: boolean; WhereClause?: string };
}

const RECORDS = JSON.parse(
    readFileSync(new URL('../../../../metadata/user-views/.builtin-views.json', import.meta.url), 'utf8'),
) as UserViewRecord[];

describe('built-in view metadata', () => {
    it('ships the built-in views', () => {
        expect(RECORDS.length).toBeGreaterThan(0);
    });

    // Saving a view computes WhereClause from FilterState. A value in the file overwrites the computed one on the next push.
    it.each(RECORDS.map((r) => [r.fields.Name, r] as const))('%s leaves WhereClause to be computed', (_name, record) => {
        expect(record.fields.CustomWhereClause).toBe(false);
        expect(record.fields).not.toHaveProperty('WhereClause');
    });
});
