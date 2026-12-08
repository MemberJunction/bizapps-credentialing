/** Common relationship type names that create a conflict of interest for a subject organization. */
export const CONFLICT_RELATIONSHIP_TYPES = ['Employee', 'Board Member', 'Consultant'] as const;

/** A Common relationship type name that creates a conflict of interest. */
export type ConflictRelationshipType = (typeof CONFLICT_RELATIONSHIP_TYPES)[number];

/** Minimal Common relationship shape evaluated for conflict-of-interest checks. */
export interface ConflictRelationship {
    FromPersonID: string | null;
    ToOrganizationID: string | null;
    TypeName: string;
    Status: string;
}

const CONFLICT_TYPE_SET: ReadonlySet<string> = new Set(CONFLICT_RELATIONSHIP_TYPES);

/**
 * Pure domain rules for conflicts of interest arising from Common person-to-organization relationships.
 */
export class ConflictRules {
    /**
     * Returns the lower-cased Common `Person.ID`s holding an `Active` `Employee`, `Board Member`, or
     * `Consultant` relationship toward `subjectPartyOrganizationID` or any organization in
     * `organizationFamily` (the subject's party organization, its parent, and its children).
     */
    public static ConflictedPersonIDs(
        subjectPartyOrganizationID: string,
        organizationFamily: readonly string[],
        relationships: readonly ConflictRelationship[],
    ): Set<string> {
        const family = new Set<string>();
        const addOrg = (id: string | null | undefined): void => {
            if (id == null) {
                return;
            }
            const normalized = id.trim().toLowerCase();
            if (normalized.length > 0) {
                family.add(normalized);
            }
        };
        addOrg(subjectPartyOrganizationID);
        for (const id of organizationFamily) {
            addOrg(id);
        }
        const conflicted = new Set<string>();
        if (family.size === 0) {
            return conflicted;
        }
        for (const rel of relationships) {
            if (rel.Status !== 'Active' || !CONFLICT_TYPE_SET.has(rel.TypeName)) {
                continue;
            }
            if (rel.FromPersonID == null || rel.ToOrganizationID == null) {
                continue;
            }
            const toOrg = rel.ToOrganizationID.trim().toLowerCase();
            const fromPerson = rel.FromPersonID.trim().toLowerCase();
            if (fromPerson.length > 0 && family.has(toOrg)) {
                conflicted.add(fromPerson);
            }
        }
        return conflicted;
    }
}
