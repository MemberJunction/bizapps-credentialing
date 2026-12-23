import { LogError, type IMetadataProvider } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import type { AssessmentSessionState, StartAssessmentInput, StartAssessmentOutput } from '@mj-biz-apps/credentialing-core';

export const ASSESSMENT_SESSION_KEY = 'Assessment Session';

/**
 * What Credentialing needs from a system that runs assessments online. An add-on registers one with
 * `@RegisterClass(BaseAssessmentSessionProvider, ASSESSMENT_SESSION_KEY)`; without one, no assessment can be
 * started from an application. Callers authorize the user and check the application first.
 */
export abstract class BaseAssessmentSessionProvider {
    /** The state of each standard (lower-case ID) the applicant can take online. A standard not listed cannot be. */
    public abstract States(applicationID: string, provider: IMetadataProvider): Promise<ReadonlyMap<string, AssessmentSessionState>>;

    /** Issues a fresh link to the standard's assessment. */
    public abstract Start(input: StartAssessmentInput, provider: IMetadataProvider): Promise<StartAssessmentOutput>;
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
        try {
            return (await AssessmentSessions.GetProvider()?.States(applicationID, provider)) ?? new Map();
        } catch (err: unknown) {
            LogError(`Reading the online assessments of application ${applicationID} failed: ${err instanceof Error ? err.message : String(err)}`);
            return new Map();
        }
    }
}
