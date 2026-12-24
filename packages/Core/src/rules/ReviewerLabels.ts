/**
 * Pure anonymity scanner used by isolation checks to verify no forbidden reviewer, committee,
 * or staff name, email, or user ID appears anywhere in a JSON payload.
 */
export class ReviewerLabels {
    /**
     * Walks `value` recursively and returns every path/string occurrence containing any
     * non-blank entry in `forbidden` (case-insensitive).
     */
    public static Scan(value: unknown, forbidden: readonly string[]): string[] {
        const needles = forbidden
            .map((entry) => entry.trim().toLowerCase())
            .filter((entry) => entry.length > 0);
        if (needles.length === 0) {
            return [];
        }

        const hits: string[] = [];
        const visited = new WeakSet<object>();
        ReviewerLabels.walk(value, '$', needles, visited, hits);
        return hits;
    }

    private static walk(
        node: unknown,
        path: string,
        needles: readonly string[],
        visited: WeakSet<object>,
        hits: string[]
    ): void {
        if (node == null) {
            return;
        }
        if (typeof node === 'string') {
            ReviewerLabels.checkString(node, path, needles, hits);
            return;
        }
        if (node instanceof Date) {
            ReviewerLabels.checkString(node.toISOString(), path, needles, hits);
            return;
        }
        if (typeof node !== 'object') {
            return;
        }
        if (visited.has(node)) {
            return;
        }
        visited.add(node);

        if (Array.isArray(node)) {
            for (let i = 0; i < node.length; i++) {
                ReviewerLabels.walk(node[i], `${path}[${i}]`, needles, visited, hits);
            }
            return;
        }

        for (const [key, val] of Object.entries(node)) {
            ReviewerLabels.checkString(key, `${path}.<key:${key}>`, needles, hits);
            ReviewerLabels.walk(val, `${path}.${key}`, needles, visited, hits);
        }
    }

    private static checkString(
        candidate: string,
        path: string,
        needles: readonly string[],
        hits: string[]
    ): void {
        const lower = candidate.toLowerCase();
        for (const needle of needles) {
            if (lower.includes(needle)) {
                hits.push(`${path}: ${candidate}`);
                return;
            }
        }
    }
}
