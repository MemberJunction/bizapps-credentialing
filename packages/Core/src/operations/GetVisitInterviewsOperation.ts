import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { VisitInterviewLabel } from '../rules/VisitInterviewRules.js';
import { CredentialingOperation } from './OperationKeys.js';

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

/** Input payload for loading staff interviews and their answers for an application. */
export interface GetVisitInterviewsInput {
    ApplicationID: string;
}

/** One staff interview with its answers reference and scoring-point answers (when finished or read). */
export interface VisitInterviewDetailView extends VisitInterviewView {
    StandardStatement: string;
    AnswersReference: string | null;
    Answers: VisitInterviewAnswer[] | null;
}

/** Output payload for `Credentialing.GetVisitInterviews`. */
export interface GetVisitInterviewsOutput {
    Interviews: VisitInterviewDetailView[];
}

/**
 * Loads staff interviews and their finished answers for staff (all Site Visit teams of the
 * application) or an attested reviewer on a Site Visit team (that team only).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetVisitInterviews)
export class GetVisitInterviewsOperation extends BaseRemotableOperation<
    GetVisitInterviewsInput,
    GetVisitInterviewsOutput
> {
    public readonly OperationKey: string = CredentialingOperation.GetVisitInterviews;
}
