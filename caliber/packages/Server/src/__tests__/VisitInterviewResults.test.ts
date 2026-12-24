import { describe, expect, it } from 'vitest';
import {
    BuildCriterionScores,
    MapVisitAnswers,
    OrderRubricCriteria,
    type CriterionScore,
    type RubricCriterionRow,
    type RubricEvaluationScoreRow,
    type RubricScaleLevelRow,
} from '../VisitInterviewResults.js';

describe('MapVisitAnswers', () => {
    const scores: CriterionScore[] = [
        { Key: 'drill-location', Name: 'Knows where the emergency cart is', Level: 'Meets', LevelRank: 2, Rationale: 'Named the hallway closet.' },
        { Key: 'drill-frequency', Name: 'Knows drill frequency', Level: 'Needs work', LevelRank: 0, Rationale: 'Thought drills were annual.' },
        { Key: 'backup-power', Name: 'Knows backup generator steps', Level: null, LevelRank: null, Rationale: null },
    ];

    it('keeps the rubric order, joins quotes by key, and returns empty Quotes for points with none', () => {
        const evidence = JSON.stringify([
            { criterionKey: 'drill-frequency', quote: 'We do it once a year.', turnIndex: 4 },
            { criterionKey: 'drill-location', quote: 'The red cart is by station two.', turnIndex: 1 },
            { criterionKey: 'drill-location', quote: 'We check the seal every Monday.', turnIndex: 2 },
            { criterionKey: 'other-key', quote: 'Unrelated quote.', turnIndex: 5 },
        ]);
        expect(MapVisitAnswers(evidence, scores)).toEqual([
            {
                Point: 'Knows where the emergency cart is',
                Level: 'Meets',
                LevelRank: 2,
                Note: 'Named the hallway closet.',
                Quotes: ['The red cart is by station two.', 'We check the seal every Monday.'],
            },
            {
                Point: 'Knows drill frequency',
                Level: 'Needs work',
                LevelRank: 0,
                Note: 'Thought drills were annual.',
                Quotes: ['We do it once a year.'],
            },
            {
                Point: 'Knows backup generator steps',
                Level: null,
                LevelRank: null,
                Note: null,
                Quotes: [],
            },
        ]);
    });

    it('returns empty Quotes when evidence is null or blank', () => {
        expect(MapVisitAnswers(null, scores).map((a) => a.Quotes)).toEqual([[], [], []]);
        expect(MapVisitAnswers('   ', scores).map((a) => a.Quotes)).toEqual([[], [], []]);
    });

    it('throws on unreadable or non-array JSON', () => {
        expect(() => MapVisitAnswers('{not json', scores)).toThrow();
        expect(() => MapVisitAnswers('{"criterionKey":"a"}', scores)).toThrow();
        expect(() => MapVisitAnswers('[123]', scores)).toThrow();
    });
});

describe('OrderRubricCriteria & BuildCriterionScores', () => {
    const RV = 'rv-1';
    const SCALE_LEVELS = 'scale-levels';
    const SCALE_NUMERIC = 'scale-numeric';

    const criteria: RubricCriterionRow[] = [
        { ID: 'g2', RubricVersionID: RV, ParentID: null, Key: 'group-2', Name: 'Second group', NodeType: 'Group', ScaleID: null, Sequence: 2 },
        { ID: 'g1', RubricVersionID: RV, ParentID: null, Key: 'group-1', Name: 'First group', NodeType: 'Group', ScaleID: null, Sequence: 1 },
        { ID: 'c1b', RubricVersionID: RV, ParentID: 'g1', Key: 'k1b', Name: 'First group second', NodeType: 'Criterion', ScaleID: SCALE_LEVELS, Sequence: 2 },
        { ID: 'c1a', RubricVersionID: RV, ParentID: 'g1', Key: 'k1a', Name: 'First group first', NodeType: 'Criterion', ScaleID: SCALE_LEVELS, Sequence: 1 },
        { ID: 'c2a', RubricVersionID: RV, ParentID: 'g2', Key: 'k2a', Name: 'Numeric criterion', NodeType: 'Criterion', ScaleID: SCALE_NUMERIC, Sequence: 1 },
        { ID: 'c2b', RubricVersionID: RV, ParentID: 'g2', Key: 'k2b', Name: 'Not applicable criterion', NodeType: 'Criterion', ScaleID: SCALE_LEVELS, Sequence: 2 },
        { ID: 'c2c', RubricVersionID: RV, ParentID: 'g2', Key: 'k2c', Name: 'Unscored criterion', NodeType: 'Criterion', ScaleID: SCALE_LEVELS, Sequence: 3 },
    ];

    const scaleLevels: RubricScaleLevelRow[] = [
        { ID: 'lvl-high', ScaleID: SCALE_LEVELS, Label: 'Strong', NormalizedValue: 1, Sequence: 3 },
        { ID: 'lvl-low', ScaleID: SCALE_LEVELS, Label: 'Weak', NormalizedValue: 0, Sequence: 1 },
        { ID: 'lvl-mid', ScaleID: SCALE_LEVELS, Label: 'Adequate', NormalizedValue: 0.5, Sequence: 2 },
    ];

    const evalScores: RubricEvaluationScoreRow[] = [
        { EvaluationID: 'e1', CriterionID: 'c1a', ScaleLevelID: 'lvl-mid', RawValue: 2, IsNotApplicable: false, Rationale: 'Solid answer' },
        { EvaluationID: 'e1', CriterionID: 'c1b', ScaleLevelID: 'lvl-low', RawValue: null, IsNotApplicable: false, Rationale: 'Missed detail' },
        { EvaluationID: 'e1', CriterionID: 'c2a', ScaleLevelID: null, RawValue: 4.5, IsNotApplicable: false, Rationale: 'Numeric score' },
        { EvaluationID: 'e1', CriterionID: 'c2b', ScaleLevelID: 'lvl-high', RawValue: null, IsNotApplicable: true, Rationale: 'Night shift only' },
    ];

    it('lists only Criterion nodes depth-first by Sequence, never Group nodes', () => {
        expect(OrderRubricCriteria(criteria).map((c) => c.Key)).toEqual(['k1a', 'k1b', 'k2a', 'k2b', 'k2c']);
    });

    it('maps level rank by NormalizedValue (0 lowest), numeric raw value as text with null rank, and null for N/A or unscored criteria', () => {
        expect(BuildCriterionScores(criteria, evalScores, scaleLevels)).toEqual([
            { Key: 'k1a', Name: 'First group first', Level: 'Adequate', LevelRank: 1, Rationale: 'Solid answer' },
            { Key: 'k1b', Name: 'First group second', Level: 'Weak', LevelRank: 0, Rationale: 'Missed detail' },
            { Key: 'k2a', Name: 'Numeric criterion', Level: '4.5', LevelRank: null, Rationale: 'Numeric score' },
            { Key: 'k2b', Name: 'Not applicable criterion', Level: null, LevelRank: null, Rationale: 'Night shift only' },
            { Key: 'k2c', Name: 'Unscored criterion', Level: null, LevelRank: null, Rationale: null },
        ]);
    });

    it('throws when a score references a ScaleLevelID that is not among the loaded scale levels', () => {
        const missingLevelScores: RubricEvaluationScoreRow[] = [
            { EvaluationID: 'e1', CriterionID: 'c1a', ScaleLevelID: 'lvl-missing', RawValue: null, IsNotApplicable: false, Rationale: 'Orphan level' },
        ];
        expect(() => BuildCriterionScores(criteria, missingLevelScores, scaleLevels)).toThrow('lvl-missing');
    });
});
