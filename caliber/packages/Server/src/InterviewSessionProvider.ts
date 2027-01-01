import { RunView, type IMetadataProvider } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    APPLICATIONS_ENTITY,
    CALIBER_ASSESSMENT_ENTITY,
    CALIBER_ASSESSMENT_SESSION_ENTITY,
    INTERVIEW_INVITE_ENTITY,
    INTERVIEW_STANDARD_ENTITY,
    InterviewInvites,
} from '@mj-biz-apps/credentialing-caliber-actions';
import {
    CredentialingEntity,
    type AssessmentSessionState,
    type StartAssessmentInput,
    type StartAssessmentOutput,
} from '@mj-biz-apps/credentialing-core';
import { ASSESSMENT_SESSION_KEY, BaseAssessmentSessionProvider, QuoteSql, SystemUser } from '@mj-biz-apps/credentialing-core-entities-server';

/** A sent invitation: which Caliber Step a standard's interview runs on. */
export interface SentInterview {
    StandardID: string;
    CaliberStepID: string;
}

/** An interview an applicant started: finished, or in progress and open to a return until `ResumableUntil`. */
export interface InterviewSession {
    StepID: string;
    Finished: boolean;
    /** Null before the applicant's browser has connected, and once finished. */
    ResumableUntil: Date | null;
}

/** What {@link InterviewSessionProvider} reads about an application. */
export interface InterviewReads {
    Invites: SentInterview[];
    Sessions: InterviewSession[];
    /** Newest first. */
    Assessments: Array<{ StepID: string; AssessmentID: string }>;
    Standard: { Code: string; Statement: string; InviteTTLHours: number | null } | null;
}

/** Test seams: each replaces one read. */
export interface InterviewSessionSeams {
    LoadInvites?: (applicationID: string, provider: IMetadataProvider) => Promise<InterviewReads['Invites']>;
    LoadSessions?: (applicationID: string, provider: IMetadataProvider) => Promise<InterviewReads['Sessions']>;
    LoadAssessments?: (applicationID: string, provider: IMetadataProvider) => Promise<InterviewReads['Assessments']>;
    LoadStandard?: (standardID: string, provider: IMetadataProvider) => Promise<InterviewReads['Standard']>;
}

const FINISHED_STATUSES = "N'Completed', N'Evaluated'";

/** Caliber's `DEPARTURE_RESUME_GRACE_MS`, which its package does not export: leaving shortens the return to this. */
const RETURN_WITHIN_MINUTES = 10;

/** Until when the applicant can return to an interview on the Step; null when they cannot. */
function returnableUntil(sessions: readonly InterviewSession[], stepID: string): Date | null {
    const now = Date.now();
    return sessions.find((s) => UUIDsEqual(s.StepID, stepID) && s.ResumableUntil != null && s.ResumableUntil.getTime() > now)?.ResumableUntil ?? null;
}

/** One left for too long counts as over: Caliber's next sweep ends and scores it, and a new one would run beside it. */
function stateOf(sessions: readonly InterviewSession[], stepID: string): AssessmentSessionState {
    if (returnableUntil(sessions, stepID) != null) {
        return 'In Progress';
    }
    return sessions.some((s) => UUIDsEqual(s.StepID, stepID) && (s.Finished || s.ResumableUntil != null)) ? 'Awaiting Review' : 'Ready';
}

/**
 * Lets an applicant take a Caliber interview from their application. Only an invited standard can be started: the
 * invitation row is what the review driver later maps the result back through, and a link minted here is for the same
 * Step and subject. Credentialing has authorized the applicant before it calls this.
 */
@RegisterClass(BaseAssessmentSessionProvider, ASSESSMENT_SESSION_KEY)
export class InterviewSessionProvider extends BaseAssessmentSessionProvider {
    public static readonly Seams: InterviewSessionSeams = {};

    public async States(applicationID: string, provider: IMetadataProvider): Promise<ReadonlyMap<string, AssessmentSessionState>> {
        const [invites, sessions] = await Promise.all([this.invites(applicationID, provider), this.sessions(applicationID, provider)]);
        return new Map(invites.map((i): [string, AssessmentSessionState] => [i.StandardID.toLowerCase(), stateOf(sessions, i.CaliberStepID)]));
    }

    public async Start(input: StartAssessmentInput, provider: IMetadataProvider): Promise<StartAssessmentOutput> {
        const [invites, standard] = await Promise.all([
            this.invites(input.ApplicationID, provider),
            (InterviewSessionProvider.Seams.LoadStandard ?? InterviewSessionProvider.loadStandard)(input.StandardID, provider),
        ]);
        const invite = invites.find((i) => UUIDsEqual(i.StandardID, input.StandardID));
        if (invite == null || standard == null) {
            throw new Error(`Standard ${input.StandardID} of application ${input.ApplicationID} has no interview invitation.`);
        }
        if (input.Continue) {
            // A new link is a new visitor to Caliber, who would start over and leave the first interview to be scored as it is.
            const until = returnableUntil(await this.sessions(input.ApplicationID, provider), invite.CaliberStepID);
            if (until != null) {
                return { Url: InterviewInvites.ContinueLink(invite.CaliberStepID), ExpiresAt: until.toISOString(), ReturnWithinMinutes: RETURN_WITHIN_MINUTES };
            }
        }
        const link = await InterviewInvites.MintLink(
            {
                StandardID: invite.StandardID,
                StandardCode: standard.Code,
                StandardStatement: standard.Statement,
                CaliberStepID: invite.CaliberStepID,
                InviteTTLHours: standard.InviteTTLHours,
            },
            input.ApplicationID,
            provider,
        );
        return { ...link, ReturnWithinMinutes: RETURN_WITHIN_MINUTES };
    }

    public async ReviewReferences(applicationID: string, provider: IMetadataProvider): Promise<ReadonlyMap<string, string>> {
        const [invites, sessions, assessments] = await Promise.all([
            this.invites(applicationID, provider),
            this.sessions(applicationID, provider),
            (InterviewSessionProvider.Seams.LoadAssessments ?? InterviewSessionProvider.loadAssessments)(applicationID, provider),
        ]);
        return new Map(invites.flatMap((i): Array<[string, string]> => {
            if (returnableUntil(sessions, i.CaliberStepID) != null) {
                return []; // Deciding an earlier attempt now would decide the standard under the applicant.
            }
            const taken = assessments.find((a) => UUIDsEqual(a.StepID, i.CaliberStepID));
            return taken == null ? [] : [[i.StandardID.toLowerCase(), taken.AssessmentID]];
        }));
    }

    private invites(applicationID: string, provider: IMetadataProvider): Promise<SentInterview[]> {
        return (InterviewSessionProvider.Seams.LoadInvites ?? InterviewSessionProvider.loadInvites)(applicationID, provider);
    }

    private sessions(applicationID: string, provider: IMetadataProvider): Promise<InterviewSession[]> {
        return (InterviewSessionProvider.Seams.LoadSessions ?? InterviewSessionProvider.loadSessions)(applicationID, provider);
    }

    private static loadInvites(applicationID: string, provider: IMetadataProvider): Promise<SentInterview[]> {
        return read<SentInterview>(provider, INTERVIEW_INVITE_ENTITY, `ApplicationID = '${QuoteSql(applicationID)}' AND SentAt IS NOT NULL`, ['StandardID', 'CaliberStepID']);
    }

    private static async loadSessions(applicationID: string, provider: IMetadataProvider): Promise<InterviewSession[]> {
        const sessions = await read<{ StepID: string; Status: string; ResumeTokenExpiresAt: Date | string | null }>(
            provider,
            CALIBER_ASSESSMENT_SESSION_ENTITY,
            `${InterviewSessionProvider.ofApplication(applicationID)} AND Status IN (N'Active', ${FINISHED_STATUSES})`,
            ['StepID', 'Status', 'ResumeTokenExpiresAt'],
        );
        return sessions.map((s) => {
            const finished = s.Status !== 'Active';
            return { StepID: s.StepID, Finished: finished, ResumableUntil: finished || s.ResumeTokenExpiresAt == null ? null : new Date(s.ResumeTokenExpiresAt) };
        });
    }

    private static async loadAssessments(applicationID: string, provider: IMetadataProvider): Promise<InterviewReads['Assessments']> {
        const sessions = await InterviewSessionProvider.finishedSessions(applicationID, provider);
        if (sessions.length === 0) {
            return [];
        }
        const assessments = await read<{ ID: string; AssessmentSessionID: string }>(
            provider,
            CALIBER_ASSESSMENT_ENTITY,
            `AssessmentSessionID IN (${sessions.map((s) => `'${QuoteSql(s.ID)}'`).join(', ')})`,
            ['ID', 'AssessmentSessionID'],
        );
        return assessments.flatMap((a) => {
            const session = sessions.find((s) => UUIDsEqual(s.ID, a.AssessmentSessionID));
            return session == null ? [] : [{ StepID: session.StepID, AssessmentID: a.ID }];
        });
    }

    private static finishedSessions(applicationID: string, provider: IMetadataProvider): Promise<Array<{ ID: string; StepID: string }>> {
        return read(
            provider,
            CALIBER_ASSESSMENT_SESSION_ENTITY,
            `${InterviewSessionProvider.ofApplication(applicationID)} AND Status IN (${FINISHED_STATUSES})`,
            ['ID', 'StepID'],
        );
    }

    private static ofApplication(applicationID: string): string {
        return `SubjectEntityName = N'${QuoteSql(APPLICATIONS_ENTITY)}' AND SubjectID = '${QuoteSql(applicationID)}'`;
    }

    private static async loadStandard(standardID: string, provider: IMetadataProvider): Promise<InterviewReads['Standard']> {
        const id = QuoteSql(standardID);
        const [standards, mappings] = await Promise.all([
            read<{ Code: string; Statement: string }>(provider, CredentialingEntity.Standard, `ID = '${id}'`, ['Code', 'Statement']),
            read<{ InviteTTLHours: number | null }>(provider, INTERVIEW_STANDARD_ENTITY, `StandardID = '${id}'`, ['InviteTTLHours']),
        ]);
        return standards[0] == null ? null : { ...standards[0], InviteTTLHours: mappings[0]?.InviteTTLHours ?? null };
    }
}

async function read<T>(provider: IMetadataProvider, entityName: string, filter: string, fields: string[]): Promise<T[]> {
    const res = await RunView.FromMetadataProvider(provider).RunView<T>(
        { EntityName: entityName, ExtraFilter: filter, Fields: fields, OrderBy: '__mj_CreatedAt DESC', IgnoreMaxRows: true, BypassCache: true, ResultType: 'simple' },
        SystemUser.Get('Reading the interviews of an application'),
    );
    if (!res.Success) {
        throw new Error(`Reading ${entityName} failed: ${res.ErrorMessage ?? 'unknown error'}`);
    }
    return res.Results ?? [];
}
