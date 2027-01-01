/**
 * Pure grouping, sorting, and state helpers for the visiting team's Staff Interviews section.
 *
 * Kept free of Angular and data providers so every rule can be unit-tested in isolation.
 */
import { UUIDsEqual } from '@memberjunction/global';
import {
    STALE_RECORD_REASON,
    type ObservationView,
    type VisitInterviewDetailView,
    type VisitInterviewLabel,
} from '@mj-biz-apps/credentialing-core';
import { FormatTimestamp } from './workspace-model';

/** Payload emitted when a reviewer posts a note from a staff-interview standard block. */
export interface StaffInterviewNotePosted {
    StandardID: string;
    Observation: ObservationView;
}

/** One person's entry under a scoring point within a standard block. */
export interface StaffInterviewPointEntry {
    /** Unique track key derived from `SiteVisitInterviewID` (never from person name). */
    TrackKey: string;
    SiteVisitInterviewID: string;
    PersonName: string;
    PersonTitle: string | null;
    LevelLabel: string;
    LevelRank: number | null;
    Note: string | null;
    Quotes: string[];
}

/** Answers sharing one scoring point, in first-seen point order. */
export interface StaffInterviewPointGroup {
    Point: string;
    Entries: StaffInterviewPointEntry[];
}

/** One standard block headed by its code and statement, containing its people and grouped answers. */
export interface StaffInterviewStandardGroup {
    StandardID: string;
    StandardCode: string;
    StandardStatement: string;
    People: VisitInterviewDetailView[];
    Points: StaffInterviewPointGroup[];
}

function normalizeLevelRank(rank: number | null | undefined): number | null {
    return typeof rank === 'number' && Number.isFinite(rank) ? rank : null;
}

function trimmedOrNull(value: string | null | undefined): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function comparePointEntries(a: StaffInterviewPointEntry, b: StaffInterviewPointEntry): number {
    if (a.LevelRank !== null && b.LevelRank !== null) {
        if (a.LevelRank !== b.LevelRank) {
            return a.LevelRank - b.LevelRank;
        }
    } else if (a.LevelRank !== null) {
        return -1;
    } else if (b.LevelRank !== null) {
        return 1;
    }
    return (
        a.PersonName.localeCompare(b.PersonName) ||
        a.SiteVisitInterviewID.localeCompare(b.SiteVisitInterviewID)
    );
}

/**
 * Pure projection and state helpers for `<bizapps-cred-staff-interviews>`.
 */
export class StaffInterviewsModel {
    public static readonly HEADING = 'Staff interviews';
    public static readonly NO_LEVEL_LABEL = 'No level given';
    public static readonly NO_ANSWERS_MESSAGE = 'No answers were recorded.';
    public static readonly EMPTY_NOTE_MESSAGE = 'Write a note before posting.';
    public static readonly NOTE_SAVED_MESSAGE = 'Note saved. The team report can include it.';
    public static readonly LOAD_FAILED_MESSAGE = 'The interviews could not be read. Try again in a few minutes.';

    /**
     * Groups interviews by standard in the order the server gave them. Within each standard,
     * scoring points keep their first-seen order and entries sort by `LevelRank` ascending
     * (`null` last), then by name.
     */
    public static GroupByStandard(interviews: readonly VisitInterviewDetailView[]): StaffInterviewStandardGroup[] {
        const groups: StaffInterviewStandardGroup[] = [];
        const groupByStandard = new Map<string, StaffInterviewStandardGroup>();

        for (const interview of interviews) {
            const stdKey = interview.StandardID.toLowerCase();
            let group = groupByStandard.get(stdKey);
            if (!group) {
                group = {
                    StandardID: interview.StandardID,
                    StandardCode: interview.StandardCode,
                    StandardStatement: interview.StandardStatement,
                    People: [],
                    Points: [],
                };
                groupByStandard.set(stdKey, group);
                groups.push(group);
            }
            group.People.push(interview);
        }

        for (const group of groups) {
            const pointByName = new Map<string, StaffInterviewPointGroup>();
            const trackCountByKey = new Map<string, number>();

            for (const person of group.People) {
                if (!Array.isArray(person.Answers) || person.Answers.length === 0) {
                    continue;
                }
                for (const answer of person.Answers) {
                    let pointGroup = pointByName.get(answer.Point);
                    if (!pointGroup) {
                        pointGroup = { Point: answer.Point, Entries: [] };
                        pointByName.set(answer.Point, pointGroup);
                        group.Points.push(pointGroup);
                    }

                    const baseKey = `${answer.Point}|${person.SiteVisitInterviewID}`;
                    const seenCount = trackCountByKey.get(baseKey) ?? 0;
                    trackCountByKey.set(baseKey, seenCount + 1);
                    const trackKey =
                        seenCount === 0
                            ? person.SiteVisitInterviewID
                            : `${person.SiteVisitInterviewID}#${seenCount}`;

                    const level = trimmedOrNull(answer.Level);
                    const quotes = Array.isArray(answer.Quotes)
                        ? answer.Quotes
                              .map((q) => trimmedOrNull(q))
                              .filter((q): q is string => q !== null)
                        : [];

                    pointGroup.Entries.push({
                        TrackKey: trackKey,
                        SiteVisitInterviewID: person.SiteVisitInterviewID,
                        PersonName: person.PersonName,
                        PersonTitle: trimmedOrNull(person.PersonTitle),
                        LevelLabel: level ?? StaffInterviewsModel.NO_LEVEL_LABEL,
                        LevelRank: normalizeLevelRank(answer.LevelRank),
                        Note: trimmedOrNull(answer.Note),
                        Quotes: quotes,
                    });
                }
            }

            for (const pointGroup of group.Points) {
                pointGroup.Entries.sort(comparePointEntries);
            }
        }

        return groups;
    }

    /** True only when an interview is `Finished` and carries a non-blank `AnswersReference`. */
    public static CanMarkRead(interview: Pick<VisitInterviewDetailView, 'Label' | 'AnswersReference'>): boolean {
        return interview.Label === 'Finished' && trimmedOrNull(interview.AnswersReference) !== null;
    }

    /** True when a finished/read interview returned an empty `Answers` list. */
    public static HasNoRecordedAnswers(interview: Pick<VisitInterviewDetailView, 'Answers'>): boolean {
        return Array.isArray(interview.Answers) && interview.Answers.length === 0;
    }

    /** Returns a new list with only the matching interview's label updated; its answers stay intact. */
    public static ApplyMarkedRead(
        interviews: readonly VisitInterviewDetailView[],
        interviewID: string,
        label: VisitInterviewLabel,
    ): VisitInterviewDetailView[] {
        return interviews.map((row) =>
            UUIDsEqual(row.SiteVisitInterviewID, interviewID) ? { ...row, Label: label } : row,
        );
    }

    /** True when a mark-as-read refusal means newer answers or another reader changed the row. */
    public static IsStaleReason(rawMessage: string | null | undefined, userMessage: string): boolean {
        return rawMessage === STALE_RECORD_REASON || userMessage === STALE_RECORD_REASON;
    }

    /** Formats an interview due timestamp for display using the workspace's timestamp helper. */
    public static FormatDueDate(iso: string): string {
        return FormatTimestamp(iso);
    }
}
