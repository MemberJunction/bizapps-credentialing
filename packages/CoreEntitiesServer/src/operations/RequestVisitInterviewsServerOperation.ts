import { BaseRemotableOperation, LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    InvitationRules,
    MAX_VISIT_INTERVIEW_PEOPLE,
    NOT_FOUND_REASON,
    RequestVisitInterviewsOperation,
    VisitInterviewRules,
    type RequestVisitInterviewsInput,
    type RequestVisitInterviewsOutput,
    type VisitInterviewPersonInput,
    type VisitInterviewSendOutcome,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitInterviewEntity } from '@mj-biz-apps/credentialing-entities';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import type { ReviewApplicationAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { ErrorClassName, IsUntrustedRecord, ParseDueAt, VisitInterviews } from '../visits/VisitInterviews.js';
import { OperationSupport } from './OperationSupport.js';
import { PipelineSeams, TrimmedOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

interface TeamLookupRow {
    ID: string;
    ApplicationID: string;
}

interface RawTeamRow {
    ID: string;
    Kind: string;
    Status: string;
}

interface RawStandardRow {
    ID: string;
    ResponseType: string;
}

interface ExistingInterviewRow {
    ID: string;
    PersonName: string;
    PersonEmail: string;
}

/** The request with its IDs and due date checked; `People` stays untrusted until `normalizePeople`. */
interface ParsedRequest {
    ReviewTeamID: string;
    StandardID: string;
    DueAt: Date;
    People: unknown;
}

interface RequestContext {
    Team: RawTeamRow | undefined;
    Standard: RawStandardRow | undefined;
    Existing: ExistingInterviewRow[];
}

function parseRequest(input: RequestVisitInterviewsInput): ParsedRequest {
    if (
        !IsUntrustedRecord(input) ||
        typeof input.ReviewTeamID !== 'string' ||
        !IsValidUUID(input.ReviewTeamID) ||
        typeof input.StandardID !== 'string' ||
        !IsValidUUID(input.StandardID)
    ) {
        OperationSupport.Refuse(NOT_FOUND_REASON);
    }
    return {
        ReviewTeamID: input.ReviewTeamID,
        StandardID: input.StandardID,
        DueAt: ParseDueAt(input.DueAt),
        People: input.People,
    };
}

function refuseAlreadyAsked(
    people: readonly VisitInterviewPersonInput[],
    existing: readonly ExistingInterviewRow[],
): void {
    const nameByEmail = new Map(existing.map((row) => [InvitationRules.NormalizeEmail(row.PersonEmail), row.PersonName]));
    for (const person of people) {
        const storedName = nameByEmail.get(InvitationRules.NormalizeEmail(person.Email));
        if (storedName != null) {
            OperationSupport.Refuse(`${storedName} has already been asked about this standard. Use Ask again.`);
        }
    }
}

function normalizePeople(rawPeople: unknown): VisitInterviewPersonInput[] {
    if (!Array.isArray(rawPeople)) {
        return [];
    }
    // Bound iteration while preserving CanRequest's > MAX_VISIT_INTERVIEW_PEOPLE refusal.
    const bounded = rawPeople.slice(0, MAX_VISIT_INTERVIEW_PEOPLE + 1);
    const result: VisitInterviewPersonInput[] = [];
    for (const entry of bounded) {
        if (!IsUntrustedRecord(entry)) {
            result.push({ Name: '', Title: null, Email: '' });
            continue;
        }
        if (entry.Title !== undefined && entry.Title !== null && typeof entry.Title !== 'string') {
            OperationSupport.Refuse('Give a valid title or leave it blank.');
        }
        result.push({
            Name: typeof entry.Name === 'string' ? entry.Name : '',
            Title: typeof entry.Title === 'string' ? entry.Title : null,
            Email: typeof entry.Email === 'string' ? entry.Email : '',
        });
    }
    return result;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.RequestVisitInterviews)
export class RequestVisitInterviewsServerOperation extends RequestVisitInterviewsOperation {
    protected override async Authorize(_input: RequestVisitInterviewsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: RequestVisitInterviewsInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<RequestVisitInterviewsOutput> {
        const request = parseRequest(input);
        const applicationID = await this.lookupApplicationID(request.ReviewTeamID, provider, user);
        const initial = await VisitInterviews.RequireStaff(applicationID, provider, user);
        await VisitInterviews.RequireTopicStandard(initial.Version.ID, request.StandardID, provider);

        const savedIDs = await OperationWrite.Run(provider, async (scope) => {
            const fresh = await VisitInterviews.LockForStaff(initial, provider, user);
            const people = await this.requireRequestable(fresh, request, provider, user);
            return this.saveInterviews(scope, fresh, request, people, user);
        });

        const outcomes = await this.sendFirst(savedIDs, provider);
        return {
            Interviews: savedIDs.map((id) => ({
                SiteVisitInterviewID: id,
                Outcome: outcomes.get(id.toLowerCase()) ?? 'Failed',
            })),
        };
    }

    /** Resolves the team to its application as `user`, refusing with `NOT_FOUND_REASON` when unreadable. */
    private async lookupApplicationID(
        reviewTeamID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<string> {
        const res = await RunView.FromMetadataProvider(provider).RunView<TeamLookupRow>(
            {
                EntityName: CredentialingEntity.ReviewTeam,
                ExtraFilter: `ID = '${EscapeSQLString(reviewTeamID)}'`,
                Fields: ['ID', 'ApplicationID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Loading review team failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const [team] = res.Results ?? [];
        if (team == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return team.ApplicationID;
    }

    /** Checks inside the lock that everyone in the request may be asked, and returns them. */
    private async requireRequestable(
        access: ReviewApplicationAccess,
        request: ParsedRequest,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<VisitInterviewPersonInput[]> {
        const plan = await StagePlanLoader.ForVersion(access.Version.ID, provider, user);
        const context = await this.loadContext(access, request, provider);
        if (context.Team == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const people = normalizePeople(request.People);
        RequireRule(
            VisitInterviewRules.CanRequest({
                ApplicationStatus: access.Application.Status,
                SiteVisitEnabled: plan.Enabled.has('Site Visit'),
                TeamKind: context.Team.Kind,
                TeamStatus: context.Team.Status,
                DueAt: request.DueAt,
                Now: PipelineSeams.Now(),
                People: people,
            }),
        );
        if (context.Standard == null || context.Standard.ResponseType === 'Assessment') {
            OperationSupport.Refuse(VisitInterviews.NO_TOPIC_QUESTIONS_REASON);
        }
        refuseAlreadyAsked(people, context.Existing);
        return people;
    }

    private async loadContext(
        access: ReviewApplicationAccess,
        request: ParsedRequest,
        provider: IMetadataProvider,
    ): Promise<RequestContext> {
        const [teamRes, standardRes, existingRes] = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.ReviewTeam,
                    ExtraFilter: `ID = '${EscapeSQLString(request.ReviewTeamID)}' AND ApplicationID = '${EscapeSQLString(access.Application.ID)}'`,
                    Fields: ['ID', 'Kind', 'Status'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ID = '${EscapeSQLString(request.StandardID)}' AND ProgramVersionID = '${EscapeSQLString(access.Version.ID)}'`,
                    Fields: ['ID', 'ResponseType'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.SiteVisitInterview,
                    ExtraFilter: `ReviewTeamID = '${EscapeSQLString(request.ReviewTeamID)}' AND StandardID = '${EscapeSQLString(request.StandardID)}'`,
                    Fields: ['ID', 'PersonName', 'PersonEmail'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            SystemUser.Get('Reading team, standard and existing interviews for RequestVisitInterviews'),
        );
        if (!teamRes?.Success || !standardRes?.Success || !existingRes?.Success) {
            const msg =
                teamRes?.ErrorMessage ||
                standardRes?.ErrorMessage ||
                existingRes?.ErrorMessage ||
                'unknown error';
            throw new Error(`Loading request context failed: ${msg}`);
        }
        return {
            Team: ((teamRes.Results ?? []) as RawTeamRow[])[0],
            Standard: ((standardRes.Results ?? []) as RawStandardRow[])[0],
            Existing: (existingRes.Results ?? []) as ExistingInterviewRow[],
        };
    }

    private async saveInterviews(
        scope: OperationWriteScope,
        access: ReviewApplicationAccess,
        request: ParsedRequest,
        people: readonly VisitInterviewPersonInput[],
        user: UserInfo,
    ): Promise<string[]> {
        scope.CacheParentSubject(CredentialingEntity.Application, access.Application.ID, access.Subject.ID);
        const ids: string[] = [];
        for (const person of people) {
            const interview = await OperationSupport.NewRecord<mjBizAppsCredentialingSiteVisitInterviewEntity>(
                scope.Provider,
                CredentialingEntity.SiteVisitInterview,
                user,
            );
            interview.ApplicationID = access.Application.ID;
            interview.SubjectID = access.Subject.ID;
            interview.ReviewTeamID = request.ReviewTeamID;
            interview.StandardID = request.StandardID;
            interview.PersonName = person.Name.trim();
            interview.PersonTitle = TrimmedOrNull(person.Title);
            interview.PersonEmail = person.Email.trim();
            interview.DueAt = request.DueAt;
            interview.Status = 'Open';
            interview.ReadByUserID = null;
            interview.ReadAt = null;
            await scope.Save(interview);
            ids.push(interview.ID);
        }
        return ids;
    }

    /** Asks the provider for the first links after commit. Keyed by lower-case ID; an ID without an entry failed. */
    private async sendFirst(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<ReadonlyMap<string, VisitInterviewSendOutcome>> {
        const visitProvider = VisitInterviews.GetProvider();
        if (visitProvider == null) {
            return new Map();
        }
        try {
            const outcomes = await visitProvider.SendFirst(interviewIDs, provider);
            return new Map([...(outcomes ?? [])].map(([id, outcome]) => [id.toLowerCase(), outcome]));
        } catch (err: unknown) {
            LogError(
                `Sending first links for visit interviews [${interviewIDs.join(', ')}] failed (${ErrorClassName(err)}).`,
            );
            return new Map();
        }
    }
}
