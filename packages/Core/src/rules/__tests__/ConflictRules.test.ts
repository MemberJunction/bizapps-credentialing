import { describe, expect, it } from 'vitest';
import { CONFLICT_RELATIONSHIP_TYPES, ConflictRules } from '../ConflictRules.js';

const ORG_SUBJECT = '10000000-0000-4000-8000-000000000001';
const ORG_PARENT = '10000000-0000-4000-8000-000000000002';
const ORG_CHILD = '10000000-0000-4000-8000-000000000003';
const ORG_UNRELATED = '10000000-0000-4000-8000-000000000099';

const PERSON_EMP = '20000000-0000-4000-8000-000000000001';
const PERSON_BOARD = '20000000-0000-4000-8000-000000000002';
const PERSON_CONSULTANT = '20000000-0000-4000-8000-000000000003';
const PERSON_ENDED = '20000000-0000-4000-8000-000000000004';
const PERSON_INACTIVE = '20000000-0000-4000-8000-000000000005';
const PERSON_MEMBER = '20000000-0000-4000-8000-000000000006';
const PERSON_CUSTOMER = '20000000-0000-4000-8000-000000000007';
const PERSON_OUTSIDE = '20000000-0000-4000-8000-000000000008';

describe('ConflictRules', () => {
    it('defines the three conflict relationship types', () => {
        expect(CONFLICT_RELATIONSHIP_TYPES).toEqual(['Employee', 'Board Member', 'Consultant']);
    });

    it('an Employee of the subject is conflicted', () => {
        const conflicted = ConflictRules.ConflictedPersonIDs(
            ORG_SUBJECT,
            [ORG_SUBJECT, ORG_PARENT, ORG_CHILD],
            [
                {
                    FromPersonID: PERSON_EMP.toUpperCase(),
                    ToOrganizationID: ORG_SUBJECT.toUpperCase(),
                    TypeName: 'Employee',
                    Status: 'Active',
                },
            ],
        );
        expect(conflicted).toEqual(new Set([PERSON_EMP.toLowerCase()]));
    });

    it('an Ended relationship is not', () => {
        const conflicted = ConflictRules.ConflictedPersonIDs(
            ORG_SUBJECT,
            [ORG_SUBJECT],
            [
                {
                    FromPersonID: PERSON_ENDED,
                    ToOrganizationID: ORG_SUBJECT,
                    TypeName: 'Employee',
                    Status: 'Ended',
                },
                {
                    FromPersonID: PERSON_INACTIVE,
                    ToOrganizationID: ORG_SUBJECT,
                    TypeName: 'Board Member',
                    Status: 'Inactive',
                },
            ],
        );
        expect(conflicted.size).toBe(0);
    });

    it('a Board Member of the parent organization is conflicted', () => {
        const conflicted = ConflictRules.ConflictedPersonIDs(
            ORG_SUBJECT,
            [ORG_SUBJECT, ORG_PARENT, ORG_CHILD],
            [
                {
                    FromPersonID: PERSON_BOARD,
                    ToOrganizationID: ORG_PARENT,
                    TypeName: 'Board Member',
                    Status: 'Active',
                },
                {
                    FromPersonID: PERSON_CONSULTANT,
                    ToOrganizationID: ORG_CHILD,
                    TypeName: 'Consultant',
                    Status: 'Active',
                },
            ],
        );
        expect(conflicted).toEqual(new Set([PERSON_BOARD.toLowerCase(), PERSON_CONSULTANT.toLowerCase()]));
    });

    it('Member and Customer are not', () => {
        const conflicted = ConflictRules.ConflictedPersonIDs(
            ORG_SUBJECT,
            [ORG_SUBJECT, ORG_PARENT, ORG_CHILD],
            [
                {
                    FromPersonID: PERSON_MEMBER,
                    ToOrganizationID: ORG_SUBJECT,
                    TypeName: 'Member',
                    Status: 'Active',
                },
                {
                    FromPersonID: PERSON_CUSTOMER,
                    ToOrganizationID: ORG_PARENT,
                    TypeName: 'Customer',
                    Status: 'Active',
                },
            ],
        );
        expect(conflicted.size).toBe(0);
    });

    it('ignores relationships to organizations outside the family and rows with null person or organization', () => {
        const conflicted = ConflictRules.ConflictedPersonIDs(
            ORG_SUBJECT,
            [ORG_PARENT, ORG_CHILD],
            [
                {
                    FromPersonID: PERSON_OUTSIDE,
                    ToOrganizationID: ORG_UNRELATED,
                    TypeName: 'Employee',
                    Status: 'Active',
                },
                {
                    FromPersonID: null,
                    ToOrganizationID: ORG_SUBJECT,
                    TypeName: 'Employee',
                    Status: 'Active',
                },
                {
                    FromPersonID: PERSON_EMP,
                    ToOrganizationID: null,
                    TypeName: 'Employee',
                    Status: 'Active',
                },
                {
                    FromPersonID: PERSON_CONSULTANT,
                    ToOrganizationID: ORG_SUBJECT,
                    TypeName: 'Consultant',
                    Status: 'Active',
                },
            ],
        );
        expect(conflicted).toEqual(new Set([PERSON_CONSULTANT.toLowerCase()]));
    });
});
