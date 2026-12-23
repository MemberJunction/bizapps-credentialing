import type { IMetadataProvider } from '@memberjunction/core';
import type { VisitInterviewAnswer, VisitInterviewState } from '@mj-biz-apps/credentialing-core';

/** ClassFactory registration key for the optional staff-interview provider. */
export const VISIT_INTERVIEW_PROVIDER_KEY = 'Visit Interview';

/** 'Superseded': cancelled or sent again meanwhile. 'Failed': no email went out and no link works. */
export type VisitInterviewSendOutcome = 'Sent' | 'Superseded' | 'Failed';

export interface VisitInterviewReading {
    State: VisitInterviewState;
    /** Opaque ID of the finished interview Results returns; null when there is none. */
    AnswersReference: string | null;
}

export interface VisitInterviewResult {
    SiteVisitInterviewID: string;
    AnswersReference: string;
    Answers: VisitInterviewAnswer[];
}

/**
 * What Credentialing needs from a system that runs staff interviews for a site visit. An add-on
 * registers one with `@RegisterClass(BaseVisitInterviewProvider, VISIT_INTERVIEW_PROVIDER_KEY)`.
 * Callers authorize the user and commit core rows before calling the provider, never inside an
 * open transaction (`OperationWrite.Run`).
 */
export abstract class BaseVisitInterviewProvider {
    /** Standards of the version whose staff interview questions can be sent. Never an Assessment standard. */
    public abstract TopicStandardIDs(programVersionID: string, provider: IMetadataProvider): Promise<string[]>;
    /** First links for a new request, as "How sending and cancelling stay in step" says. Keyed by lower-case ID, one entry per ID. */
    public abstract SendFirst(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<ReadonlyMap<string, VisitInterviewSendOutcome>>;
    /** A new link for one interview. */
    public abstract SendAgain(interviewID: string, provider: IMetadataProvider): Promise<VisitInterviewSendOutcome>;
    /** Turns off every link of those of these interviews that are still Cancelled. Safe to repeat. */
    public abstract TurnOffCancelled(interviewIDs: readonly string[], provider: IMetadataProvider): Promise<void>;
    /** Keyed by lower-case ID, one entry per ID asked. */
    public abstract States(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<ReadonlyMap<string, VisitInterviewReading>>;
    /** The newest finished interview of each ID that has one. */
    public abstract Results(interviewIDs: readonly string[], provider: IMetadataProvider): Promise<VisitInterviewResult[]>;
}
