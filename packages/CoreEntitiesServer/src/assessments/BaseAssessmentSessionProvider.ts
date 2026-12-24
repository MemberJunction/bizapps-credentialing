import { LogError, type IMetadataProvider } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import type { AssessmentSessionState, DetailAssessmentReviewView, StartAssessmentInput, StartAssessmentOutput } from '@mj-biz-apps/credentialing-core';

export const ASSESSMENT_SESSION_KEY = 'Assessment Session';

/**
 * What Credentialing needs from a system that runs assessments online. An add-on registers one with
 * `@RegisterClass(BaseAssessmentSessionProvider, ASSESSMENT_SESSION_KEY)`; without one, no assessment can be
 * started from an application. Callers authorize the user and check the application first.
 */
export abstract class BaseAssessmentSessionProvider {
    /** The state of each standard (lower-case ID) the applicant can take online. A standard not listed cannot be. */
    public abstract States(applicationID: string, provider: IMetadataProvider): Promise<ReadonlyMap<string, AssessmentSessionState>>;

    /** A link to the standard's assessment. With `Continue`, one that returns to the assessment in progress, if there is one. */
    public abstract Start(input: StartAssessmentInput, provider: IMetadataProvider): Promise<StartAssessmentOutput>;

    /**
     * The reference staff open each standard's finished assessment by, keyed by lower-case standard ID. A standard whose
     * applicant is still in an assessment is left out, even when an earlier attempt is finished.
     */
    public abstract ReviewReferences(applicationID: string, provider: IMetadataProvider): Promise<ReadonlyMap<string, string>>;
}

/** Test seam for {@link AssessmentSessions}. */
export interface AssessmentSessionSeams {
    /** Overrides the ClassFactory lookup (`null` simulates none registered). */
    OverrideProvider?: BaseAssessmentSessionProvider | null;
}

/** Finds the registered {@link BaseAssessmentSessionProvider}. */
export class AssessmentSessions {
    public static readonly Seams: AssessmentSessionSeams = {};

    public static GetProvider(): BaseAssessmentSessionProvider | null {
        if (AssessmentSessions.Seams.OverrideProvider !== undefined) {
            return AssessmentSessions.Seams.OverrideProvider;
        }
        const factory = MJGlobal.Instance.ClassFactory;
        return factory.GetRegistration(BaseAssessmentSessionProvider, ASSESSMENT_SESSION_KEY) == null
            ? null
            : factory.CreateInstance<BaseAssessmentSessionProvider>(BaseAssessmentSessionProvider, ASSESSMENT_SESSION_KEY);
    }

    /** The states for an application's screen. A failed read is logged and offers no start; the application still opens. */
    public static async StatesForScreen(applicationID: string, provider: IMetadataProvider): Promise<ReadonlyMap<string, AssessmentSessionState>> {
        return AssessmentSessions.readForScreen('online', applicationID, (sessions) => sessions.States(applicationID, provider));
    }

    /** The finished assessments for staff's view of an application. A failed read is logged and lists none; the application still opens. */
    public static async ReviewsForScreen(applicationID: string, provider: IMetadataProvider): Promise<DetailAssessmentReviewView[]> {
        const references = await AssessmentSessions.readForScreen('finished', applicationID, (sessions) => sessions.ReviewReferences(applicationID, provider));
        return [...references].map(([StandardID, Reference]) => ({ StandardID, Reference }));
    }

    private static async readForScreen<T>(
        what: string,
        applicationID: string,
        read: (sessions: BaseAssessmentSessionProvider) => Promise<ReadonlyMap<string, T>>,
    ): Promise<ReadonlyMap<string, T>> {
        try {
            const sessions = AssessmentSessions.GetProvider();
            return sessions == null ? new Map() : await read(sessions);
        } catch (err: unknown) {
            LogError(`Reading the ${what} assessments of application ${applicationID} failed: ${err instanceof Error ? err.message : String(err)}`);
            return new Map();
        }
    }
}
