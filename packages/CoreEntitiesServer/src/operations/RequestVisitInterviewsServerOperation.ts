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
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitInterviewEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import type { VisitInterviewSendOutcome } from '../visits/BaseVisitInterviewProvider.js';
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
        if (!IsUntrustedRecord(input)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (typeof input.ReviewTeamID !== 'string' || !IsValidUUID(input.ReviewTeamID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (typeof input.StandardID !== 'string' || !IsValidUUID(input.StandardID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const reviewTeamID = input.ReviewTeamID;
        const standardID = input.StandardID;
        const dueAt = ParseDueAt(input.DueAt);
        const rawPeople: unknown = input.People;

        const lookupRes = await RunView.FromMetadataProvider(provider).RunView<TeamLookupRow>(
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
        if (!lookupRes.Success) {
            throw new Error(`Loading review team failed: ${lookupRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [lookup] = lookupRes.Results ?? [];
        if (lookup == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initial = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');
        if (initial.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }

        await VisitInterviews.RequireTopicStandard(initial.Version.ID, standardID, provider);

        const savedIDs = await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
            ReviewAccess.Require(fresh, 'Staff');
            if (fresh.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const plan = await StagePlanLoader.ForVersion(fresh.Version.ID, provider, user);
            const system = SystemUser.Get('Reading team, standard and existing interviews for RequestVisitInterviews');
            const [teamRes, standardRes, existingRes] = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
                [
                    {
                        EntityName: CredentialingEntity.ReviewTeam,
                        ExtraFilter: `ID = '${EscapeSQLString(reviewTeamID)}' AND ApplicationID = '${EscapeSQLString(fresh.Application.ID)}'`,
                        Fields: ['ID', 'Kind', 'Status'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.Standard,
                        ExtraFilter: `ID = '${EscapeSQLString(standardID)}' AND ProgramVersionID = '${EscapeSQLString(fresh.Version.ID)}'`,
                        Fields: ['ID', 'ResponseType'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.SiteVisitInterview,
                        ExtraFilter: `ReviewTeamID = '${EscapeSQLString(reviewTeamID)}' AND StandardID = '${EscapeSQLString(standardID)}'`,
                        Fields: ['ID', 'PersonName', 'PersonEmail'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                ],
                system,
            );
            if (!teamRes?.Success || !standardRes?.Success || !existingRes?.Success) {
                const msg =
                    teamRes?.ErrorMessage ||
                    standardRes?.ErrorMessage ||
                    existingRes?.ErrorMessage ||
                    'unknown error';
                throw new Error(`Loading request context failed: ${msg}`);
            }

            const [team] = (teamRes.Results ?? []) as RawTeamRow[];
            if (team == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const people = normalizePeople(rawPeople);

            RequireRule(
                VisitInterviewRules.CanRequest({
                    ApplicationStatus: fresh.Application.Status,
                    SiteVisitEnabled: plan.Enabled.has('Site Visit'),
                    TeamKind: team.Kind,
                    TeamStatus: team.Status,
                    DueAt: dueAt,
                    Now: PipelineSeams.Now(),
                    People: people,
                }),
            );

            const [standard] = (standardRes.Results ?? []) as RawStandardRow[];
            if (standard == null || standard.ResponseType === 'Assessment') {
                OperationSupport.Refuse(VisitInterviews.NO_TOPIC_QUESTIONS_REASON);
            }

            const existingRows = (existingRes.Results ?? []) as ExistingInterviewRow[];
            const existingByEmail = new Map<string, string>();
            for (const existing of existingRows) {
                existingByEmail.set(InvitationRules.NormalizeEmail(existing.PersonEmail), existing.PersonName);
            }
            for (const person of people) {
                const storedName = existingByEmail.get(InvitationRules.NormalizeEmail(person.Email));
                if (storedName != null) {
                    OperationSupport.Refuse(
                        `${storedName} has already been asked about this standard. Use Ask again.`,
                    );
                }
            }

            scope.CacheParentSubject(CredentialingEntity.Application, fresh.Application.ID, fresh.Subject.ID);

            const ids: string[] = [];
            for (const person of people) {
                const interview = await OperationSupport.NewRecord<mjBizAppsCredentialingSiteVisitInterviewEntity>(
                    provider,
                    CredentialingEntity.SiteVisitInterview,
                    user,
                );
                interview.ApplicationID = fresh.Application.ID;
                interview.SubjectID = fresh.Subject.ID;
                interview.ReviewTeamID = team.ID;
                interview.StandardID = standard.ID;
                interview.PersonName = person.Name.trim();
                interview.PersonTitle = TrimmedOrNull(person.Title);
                interview.PersonEmail = person.Email.trim();
                interview.DueAt = dueAt;
                interview.Status = 'Open';
                interview.ReadByUserID = null;
                interview.ReadAt = null;
                await scope.Save(interview);
                ids.push(interview.ID);
            }
            return ids;
        });

        const visitProvider = VisitInterviews.GetProvider();
        const outcomesByLower = new Map<string, VisitInterviewSendOutcome>();
        if (visitProvider != null) {
            try {
                const outcomes = await visitProvider.SendFirst(savedIDs, provider);
                if (outcomes != null) {
                    for (const [id, outcome] of outcomes) {
                        outcomesByLower.set(id.toLowerCase(), outcome);
                    }
                }
            } catch (err: unknown) {
                LogError(
                    `Sending first links for visit interviews [${savedIDs.join(', ')}] failed (${ErrorClassName(err)}).`,
                );
            }
        }

        return {
            Interviews: savedIDs.map((id) => ({
                SiteVisitInterviewID: id,
                Sent: outcomesByLower.get(id.toLowerCase()) === 'Sent',
            })),
        };
    }
}
