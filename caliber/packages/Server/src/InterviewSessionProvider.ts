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

/** What {@link InterviewSessionProvider} reads about an application. */
export interface InterviewReads {
    Invites: SentInterview[];
    FinishedStepIDs: string[];
    /** Newest first. */
    Assessments: Array<{ StepID: string; AssessmentID: string }>;
    Standard: { Code: string; Statement: string; InviteTTLHours: number | null } | null;
    /** Until when the Step's interview in progress can be returned to; null when none is in progress. */
    ResumableUntil: Date | null;
}

/** Test seams: each replaces one read. */
export interface InterviewSessionSeams {
    LoadInvites?: (applicationID: string, provider: IMetadataProvider) => Promise<InterviewReads['Invites']>;
    LoadFinishedSteps?: (applicationID: string, provider: IMetadataProvider) => Promise<InterviewReads['FinishedStepIDs']>;
    LoadAssessments?: (applicationID: string, provider: IMetadataProvider) => Promise<InterviewReads['Assessments']>;
    LoadStandard?: (standardID: string, provider: IMetadataProvider) => Promise<InterviewReads['Standard']>;
    LoadResumableUntil?: (applicationID: string, stepID: string, provider: IMetadataProvider) => Promise<InterviewReads['ResumableUntil']>;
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
        const [invites, finished] = await Promise.all([
            this.invites(applicationID, provider),
            (InterviewSessionProvider.Seams.LoadFinishedSteps ?? InterviewSessionProvider.loadFinishedSteps)(applicationID, provider),
        ]);
        return new Map(invites.map((i): [string, AssessmentSessionState] => [
            i.StandardID.toLowerCase(),
            finished.some((step) => UUIDsEqual(step, i.CaliberStepID)) ? 'Awaiting Review' : 'Ready',
        ]));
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
            const until = await (InterviewSessionProvider.Seams.LoadResumableUntil ?? InterviewSessionProvider.loadResumableUntil)(
                input.ApplicationID, invite.CaliberStepID, provider,
            );
            if (until != null && until.getTime() > Date.now()) {
                return { Url: InterviewInvites.ContinueLink(invite.CaliberStepID), ExpiresAt: until.toISOString() };
            }
        }
        return InterviewInvites.MintLink(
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
    }

    public async ReviewReferences(applicationID: string, provider: IMetadataProvider): Promise<ReadonlyMap<string, string>> {
        const [invites, assessments] = await Promise.all([
            this.invites(applicationID, provider),
            (InterviewSessionProvider.Seams.LoadAssessments ?? InterviewSessionProvider.loadAssessments)(applicationID, provider),
        ]);
        return new Map(invites.flatMap((i): Array<[string, string]> => {
            const taken = assessments.find((a) => UUIDsEqual(a.StepID, i.CaliberStepID));
            return taken == null ? [] : [[i.StandardID.toLowerCase(), taken.AssessmentID]];
        }));
    }

    private invites(applicationID: string, provider: IMetadataProvider): Promise<SentInterview[]> {
        return (InterviewSessionProvider.Seams.LoadInvites ?? InterviewSessionProvider.loadInvites)(applicationID, provider);
    }

    private static loadInvites(applicationID: string, provider: IMetadataProvider): Promise<SentInterview[]> {
        return read<SentInterview>(provider, INTERVIEW_INVITE_ENTITY, `ApplicationID = '${QuoteSql(applicationID)}' AND SentAt IS NOT NULL`, ['StandardID', 'CaliberStepID']);
    }

    private static async loadFinishedSteps(applicationID: string, provider: IMetadataProvider): Promise<string[]> {
        return (await InterviewSessionProvider.finishedSessions(applicationID, provider)).map((s) => s.StepID);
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
            `${InterviewSessionProvider.ofApplication(applicationID)} AND Status IN (N'Completed', N'Evaluated')`,
            ['ID', 'StepID'],
        );
    }

    private static async loadResumableUntil(applicationID: string, stepID: string, provider: IMetadataProvider): Promise<Date | null> {
        const sessions = await read<{ ResumeTokenExpiresAt: Date | string }>(
            provider,
            CALIBER_ASSESSMENT_SESSION_ENTITY,
            `${InterviewSessionProvider.ofApplication(applicationID)} AND StepID = '${QuoteSql(stepID)}' AND Status = N'Active' AND ResumeTokenExpiresAt IS NOT NULL`,
            ['ResumeTokenExpiresAt'],
        );
        return sessions[0] == null ? null : new Date(sessions[0].ResumeTokenExpiresAt);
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
