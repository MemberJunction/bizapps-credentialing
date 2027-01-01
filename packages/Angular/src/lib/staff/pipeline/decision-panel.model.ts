import { UUIDsEqual } from '@memberjunction/global';
import type {
    ConditionStatus,
    DecisionCandidateView,
    DecisionConditionView,
    DecisionOutcome,
    DecisionScopeSiteView,
    DecisionView,
    RecommendationView,
    SaveConditionItemInput,
    SaveRecommendationItem,
} from '@mj-biz-apps/credentialing-core';

/** Editable local draft of a structured decision condition. */
export interface DraftConditionRow {
    ConditionID: string | null;
    Body: string;
    DueOn: string;
    Status: ConditionStatus;
    IsOverdue: boolean;
    StandardLineageKeys: string[];
    StandardCodes: string[];
    ResolutionNote: string | null;
}

/** Editable local draft of a decision's recommendation row. */
export interface DraftRecommendationRow {
    RecommendationID: string | null;
    Body: string;
    SourceObservationID: string | null;
    SourceStandardCode: string | null;
    SourceRunID: string | null;
    IsIncluded: boolean;
}

/** Editable local draft of the decision form fields. */
export interface DecisionFormState {
    ProgramOutcomeID: string | null;
    Outcome: DecisionOutcome | null;
    Conditions: string;
    EffectiveDate: string;
    LetterText: string;
}

/** Builds initial form fields from a loaded `DecisionView` (or blank when null). */
export function CreateDecisionFormState(decision: DecisionView | null): DecisionFormState {
    return {
        ProgramOutcomeID: decision?.ProgramOutcomeID ?? null,
        Outcome: decision?.Outcome ?? null,
        Conditions: decision?.Conditions ?? '',
        EffectiveDate: decision?.EffectiveDate ?? '',
        LetterText: decision?.LetterText ?? '',
    };
}

/** Maps persisted recommendation rows into ordered editable draft rows. */
export function CreateDraftRecommendations(recommendations: readonly RecommendationView[]): DraftRecommendationRow[] {
    return [...recommendations]
        .sort((a, b) => a.Sequence - b.Sequence)
        .map((rec) => ({
            RecommendationID: rec.RecommendationID,
            Body: rec.Body,
            SourceObservationID: rec.SourceObservationID,
            SourceStandardCode: rec.SourceStandardCode,
            SourceRunID: rec.SourceRunID,
            IsIncluded: rec.IsIncluded,
        }));
}

/** Filters candidate observations to those not already present on the draft list. */
export function AvailableCandidates(
    candidates: readonly DecisionCandidateView[],
    recommendations: readonly DraftRecommendationRow[],
): DecisionCandidateView[] {
    return candidates.filter(
        (cand) =>
            !recommendations.some(
                (rec) => rec.SourceObservationID != null && UUIDsEqual(rec.SourceObservationID, cand.ObservationID),
            ),
    );
}

/** Moves a recommendation row at `index` by `-1` (up) or `+1` (down), returning a new array. */
export function MoveRecommendationRow(
    rows: readonly DraftRecommendationRow[],
    index: number,
    delta: -1 | 1,
): DraftRecommendationRow[] {
    const target = index + delta;
    if (index < 0 || index >= rows.length || target < 0 || target >= rows.length) {
        return [...rows];
    }
    const next = [...rows];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    return next;
}

/** Converts draft recommendation rows into `SaveRecommendationsInput.Items`, dropping blank rows. */
export function ToRecommendationItemsInput(
    rows: readonly DraftRecommendationRow[],
): SaveRecommendationItem[] {
    return rows
        .map((row) => ({
            ...(row.RecommendationID != null ? { RecommendationID: row.RecommendationID } : {}),
            Body: row.Body.trim(),
            SourceObservationID: row.SourceObservationID,
            IsIncluded: row.IsIncluded,
        }))
        .filter((row) => row.Body.length > 0);
}

/** Returns trimmed string or null when empty. */
export function TrimmedTextOrNull(value: string): string | null {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

/** Whether the draft form differs from the last loaded decision. */
export function IsDecisionFormDirty(form: DecisionFormState, decision: DecisionView | null): boolean {
    if (decision == null) {
        return (
            form.ProgramOutcomeID != null ||
            form.Outcome != null ||
            form.Conditions.trim().length > 0 ||
            form.EffectiveDate.trim().length > 0 ||
            form.LetterText.trim().length > 0
        );
    }
    return (
        (form.ProgramOutcomeID ?? null) !== (decision.ProgramOutcomeID ?? null) ||
        form.Outcome !== decision.Outcome ||
        (TrimmedTextOrNull(form.Conditions) ?? '') !== (decision.Conditions?.trim() ?? '') ||
        (TrimmedTextOrNull(form.EffectiveDate) ?? '') !== (decision.EffectiveDate ?? '') ||
        (TrimmedTextOrNull(form.LetterText) ?? '') !== (decision.LetterText?.trim() ?? '')
    );
}

/** Whether draft recommendations differ from the last loaded recommendations. */
export function AreRecommendationsDirty(
    rows: readonly DraftRecommendationRow[],
    persisted: readonly RecommendationView[],
): boolean {
    const sorted = [...persisted].sort((a, b) => a.Sequence - b.Sequence);
    if (rows.length !== sorted.length) {
        return true;
    }
    for (let i = 0; i < rows.length; i += 1) {
        const draft = rows[i];
        const saved = sorted[i];
        if (draft.Body.trim() !== saved.Body.trim() || draft.IsIncluded !== saved.IsIncluded) {
            return true;
        }
        const draftSource = draft.SourceObservationID;
        const savedSource = saved.SourceObservationID;
        if ((draftSource == null) !== (savedSource == null)) {
            return true;
        }
        if (draftSource != null && savedSource != null && !UUIDsEqual(draftSource, savedSource)) {
            return true;
        }
    }
    return false;
}

/** Maps persisted condition views into ordered editable draft rows. */
export function CreateDraftConditions(conditions: readonly DecisionConditionView[] | undefined): DraftConditionRow[] {
    return [...(conditions ?? [])]
        .sort((a, b) => a.Sequence - b.Sequence)
        .map((cond) => ({
            ConditionID: cond.ConditionID,
            Body: cond.Body,
            DueOn: cond.DueOn,
            Status: cond.Status,
            IsOverdue: cond.IsOverdue,
            StandardLineageKeys: [...cond.StandardLineageKeys],
            StandardCodes: [...cond.StandardCodes],
            ResolutionNote: cond.ResolutionNote,
        }));
}

/** Converts draft condition rows into `SaveConditionsInput.Conditions`. */
export function ToSaveConditionItems(rows: readonly DraftConditionRow[]): SaveConditionItemInput[] {
    return rows.map((row) => ({
        ID: row.ConditionID,
        Body: row.Body.trim(),
        DueOn: row.DueOn.trim(),
        StandardLineageKeys: [...row.StandardLineageKeys],
    }));
}

/** Whether draft conditions differ from the last loaded persisted conditions. */
export function AreConditionsDirty(
    rows: readonly DraftConditionRow[],
    persisted: readonly DecisionConditionView[] | undefined,
): boolean {
    const sorted = [...(persisted ?? [])].sort((a, b) => a.Sequence - b.Sequence);
    if (rows.length !== sorted.length) {
        return true;
    }
    for (let i = 0; i < rows.length; i += 1) {
        const draft = rows[i];
        const saved = sorted[i];
        if (draft.Body.trim() !== saved.Body.trim() || draft.DueOn.trim() !== saved.DueOn.trim()) {
            return true;
        }
        if ((draft.ConditionID ?? null) !== (saved.ConditionID ?? null)) {
            return true;
        }
        const draftKeys = [...draft.StandardLineageKeys].map((k) => k.toLowerCase()).sort();
        const savedKeys = [...saved.StandardLineageKeys].map((k) => k.toLowerCase()).sort();
        if (draftKeys.length !== savedKeys.length || draftKeys.some((k, idx) => k !== savedKeys[idx])) {
            return true;
        }
    }
    return false;
}

/** Whether draft selected covered site IDs differ from the last loaded persisted decision scope. */
export function AreScopeSitesDirty(
    selectedIDs: readonly string[],
    persisted: readonly DecisionScopeSiteView[] | undefined,
): boolean {
    const draftSet = [...new Set(selectedIDs.map((id) => id.trim().toLowerCase()).filter((id) => id.length > 0))].sort();
    const savedSet = [...new Set((persisted ?? []).map((s) => s.OrganizationID.trim().toLowerCase()))].sort();
    return draftSet.length !== savedSet.length || draftSet.some((id, idx) => id !== savedSet[idx]);
}
