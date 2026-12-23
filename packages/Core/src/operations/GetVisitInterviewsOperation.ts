import type { VisitInterviewLabel } from '../rules/VisitInterviewRules.js';

/** A standard of an application's program version that has staff interview questions set up. */
export interface VisitInterviewTopic {
    StandardID: string;
    Code: string;
    Statement: string;
}

/** Summary view of one staff interview on a site visit. */
export interface VisitInterviewView {
    SiteVisitInterviewID: string;
    ReviewTeamID: string;
    StandardID: string;
    StandardCode: string;
    PersonName: string;
    PersonTitle: string | null;
    DueAt: string;
    Label: VisitInterviewLabel;
}

/** One rubric scoring point from a finished staff interview. */
export interface VisitInterviewAnswer {
    Point: string;
    Level: string | null;
    /** Position on the rubric's scale, 0 lowest. */
    LevelRank: number | null;
    Note: string | null;
    Quotes: string[];
}
