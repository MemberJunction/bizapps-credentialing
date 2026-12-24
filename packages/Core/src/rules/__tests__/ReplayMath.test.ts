import { describe, expect, it } from 'vitest';
import { ReplayMath, type ReplayMatch } from '../ReplayMath.js';

const APP1 = 'A1000000-0000-4000-8000-000000000001';
const APP2 = 'A2000000-0000-4000-8000-000000000002';
const L1 = '11111111-1111-4111-8111-111111111111';
const L2 = '22222222-2222-4222-8222-222222222222';

describe('ReplayMath', () => {
    describe('PlanWork', () => {
        it('pairs each agent observation with each human observation of the same application and lineage', () => {
            const items = ReplayMath.PlanWork(
                [
                    { ID: 'a1', ApplicationID: APP1, LineageKey: L1 },
                    { ID: 'a2', ApplicationID: APP1, LineageKey: L1 },
                    { ID: 'a3', ApplicationID: APP2, LineageKey: L1 },
                ],
                [
                    { ID: 'h1', ApplicationID: APP1, LineageKey: L1 },
                    { ID: 'h2', ApplicationID: APP2, LineageKey: L1.toLowerCase() },
                ],
            );
            expect(items).toEqual([
                { Kind: 'Judge', LineageKey: L1, AgentObservationID: 'a1', HumanObservationID: 'h1' },
                { Kind: 'Judge', LineageKey: L1, AgentObservationID: 'a2', HumanObservationID: 'h1' },
                { Kind: 'Judge', LineageKey: L1.toLowerCase(), AgentObservationID: 'a3', HumanObservationID: 'h2' },
            ]);
        });

        it('never pairs across applications or lineages, and records a human observation with no counterpart as unmatched', () => {
            const items = ReplayMath.PlanWork(
                [{ ID: 'a1', ApplicationID: APP1, LineageKey: L2 }],
                [
                    { ID: 'h1', ApplicationID: APP1, LineageKey: L1 },
                    { ID: 'h2', ApplicationID: APP2, LineageKey: L2 },
                ],
            );
            expect(items).toEqual([
                { Kind: 'Unmatched', LineageKey: L1, HumanObservationID: 'h1' },
                { Kind: 'Unmatched', LineageKey: L2, HumanObservationID: 'h2' },
            ]);
        });

        it('plans nothing when the corpus has no human observations (agent-only lineages are never measured)', () => {
            expect(ReplayMath.PlanWork([{ ID: 'a1', ApplicationID: APP1, LineageKey: L1 }], [])).toEqual([]);
        });

        it('is stable: the same inputs in another order plan the same work', () => {
            const agents = [
                { ID: 'a2', ApplicationID: APP1, LineageKey: L1 },
                { ID: 'a1', ApplicationID: APP1, LineageKey: L1 },
            ];
            const humans = [
                { ID: 'h2', ApplicationID: APP1, LineageKey: L1 },
                { ID: 'h1', ApplicationID: APP1, LineageKey: L1 },
            ];
            expect(ReplayMath.PlanWork(agents, humans)).toEqual(ReplayMath.PlanWork([...agents].reverse(), [...humans].reverse()));
        });
    });

    describe('PairKey and WorkKey', () => {
        it('identify a row by its agent and human observation, case-insensitively', () => {
            expect(ReplayMath.PairKey('ABC', 'DEF')).toBe(ReplayMath.PairKey('abc', 'def'));
            expect(ReplayMath.WorkKey({ Kind: 'Unmatched', LineageKey: L1, HumanObservationID: 'H1' })).toBe(ReplayMath.PairKey(null, 'h1'));
            expect(ReplayMath.WorkKey({ Kind: 'Judge', LineageKey: L1, AgentObservationID: 'A1', HumanObservationID: 'H1' })).toBe('a1|h1');
        });
    });

    describe('Floors and Overall', () => {
        it('counts a human observation once, as raised when any of its pairs is Same Issue or Related Issue', () => {
            const matches: ReplayMatch[] = [
                { LineageKey: L1, AgentObservationID: 'a1', HumanObservationID: 'h1', Verdict: 'No Match' },
                { LineageKey: L1, AgentObservationID: 'a2', HumanObservationID: 'h1', Verdict: 'Related Issue' },
                { LineageKey: L1, AgentObservationID: 'a1', HumanObservationID: 'h2', Verdict: 'No Match' },
                { LineageKey: L1, AgentObservationID: null, HumanObservationID: 'h3', Verdict: 'No Match' },
                { LineageKey: L2, AgentObservationID: 'a3', HumanObservationID: 'h4', Verdict: 'Same Issue' },
            ];
            const floors = ReplayMath.Floors(matches);
            expect(floors).toEqual([
                { LineageKey: L1, HumanObservations: 3, Matched: 1, Floor: 0.3333 },
                { LineageKey: L2, HumanObservations: 1, Matched: 1, Floor: 1 },
            ]);
            expect(ReplayMath.Overall(floors)).toBe(0.5);
        });

        it('gives a lineage whose human observations were all missed a floor of zero, and a lineage with none no floor at all', () => {
            const floors = ReplayMath.Floors([{ LineageKey: L1, AgentObservationID: null, HumanObservationID: 'h1', Verdict: 'No Match' }]);
            expect(floors).toEqual([{ LineageKey: L1, HumanObservations: 1, Matched: 0, Floor: 0 }]);
            expect(floors.some((f) => f.LineageKey === L2)).toBe(false);
        });

        it('has no overall agreement when nothing was measured', () => {
            expect(ReplayMath.Floors([])).toEqual([]);
            expect(ReplayMath.Overall([])).toBeNull();
        });
    });
});
