import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_REVIEWER_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    SaveTeamReportOperation,
    TeamReportRules,
    type SaveTeamReportInput,
    type SaveTeamReportOutput,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingTeamReportEntity,
    mjBizAppsCredentialingTeamReportFindingEntity,
} from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';
import { TeamReportSupport } from './TeamReportSupport.js';

@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveTeamReport)
export class SaveTeamReportServerOperation extends SaveTeamReportOperation {
    protected override async Authorize(_input: SaveTeamReportInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_REVIEWER_ROLE);
    }

    protected override async InternalExecute(
        input: SaveTeamReportInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SaveTeamReportOutput> {
        if (input.ApplicationID == null || !IsValidUUID(input.ApplicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (input.ReviewTeamID == null || !IsValidUUID(input.ReviewTeamID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const uniqueObsIDs = this.deduplicateValidIds(input.ObservationIDs);

        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        const initialStanding = ReviewAccess.Require(initial, 'Reviewer');
        if (initial.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }
        if (
            initialStanding.Audience !== 'Reviewer' ||
            initialStanding.Assignment.ReviewTeamID == null ||
            !UUIDsEqual(initialStanding.Assignment.ReviewTeamID, input.ReviewTeamID)
        ) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await ReviewAccess.Application(input.ApplicationID, provider, user);
            const standing = ReviewAccess.Require(fresh, 'Reviewer');
            if (fresh.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }
            if (
                standing.Audience !== 'Reviewer' ||
                standing.Assignment.ReviewTeamID == null ||
                !UUIDsEqual(standing.Assignment.ReviewTeamID, input.ReviewTeamID)
            ) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const teamScope = await TeamReportSupport.LoadTeamScope(
                fresh.Application.ID,
                input.ReviewTeamID,
                provider,
            );
            if (teamScope == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (teamScope.Team.Status === 'Dissolved') {
                OperationSupport.Refuse('A dissolved team cannot change.');
            }

            const system = SystemUser.Get('Saving draft team report');
            const existingRes = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingTeamReportEntity>(
                {
                    EntityName: CredentialingEntity.TeamReport,
                    ExtraFilter: `ReviewTeamID = '${EscapeSQLString(teamScope.Team.ID)}'`,
                    MaxRows: 1,
                    BypassCache: true,
                    ResultType: 'entity_object',
                },
                system,
            );
            if (!existingRes.Success) {
                throw new Error(`Loading team report failed: ${existingRes.ErrorMessage ?? 'unknown error'}`);
            }
            const existing = (existingRes.Results ?? [])[0] ?? null;
            const bodyText = typeof input.Body === 'string' ? input.Body : '';
            RequireRule(TeamReportRules.CanSave(standing.Assignment.Role, existing?.Status ?? null, bodyText));

            const eligible = await TeamReportSupport.LoadEligibleObservations(
                fresh.Application.ID,
                {
                    ID: fresh.Version.ID,
                    AgentObservationsVisibleToReviewers: Boolean(fresh.Version.AgentObservationsVisibleToReviewers),
                },
                teamScope.MemberUserIDs,
                teamScope.SectionIDs,
                provider,
            );
            const eligibleSet = new Set(eligible.Eligible.map((o) => o.ID.toLowerCase()));
            for (const obsID of uniqueObsIDs) {
                if (!eligibleSet.has(obsID.toLowerCase())) {
                    OperationSupport.Refuse('Choose observations from this team only.');
                }
            }

            let report = existing;
            if (report == null) {
                report = await OperationSupport.NewRecord<mjBizAppsCredentialingTeamReportEntity>(
                    provider,
                    CredentialingEntity.TeamReport,
                    system,
                );
                report.ApplicationID = fresh.Application.ID;
                report.SubjectID = fresh.Subject.ID;
                report.ReviewTeamID = teamScope.Team.ID;
                report.Status = 'Draft';
                report.SubmittedByUserID = null;
                report.SubmittedAt = null;
                report.ReleasedByUserID = null;
                report.ReleasedAt = null;
            }
            report.Body = bodyText.trim();
            await scope.Save(report);
            scope.CacheParentSubject(CredentialingEntity.TeamReport, report.ID, fresh.Subject.ID);

            const currentFindingsRes =
                await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingTeamReportFindingEntity>(
                    {
                        EntityName: CredentialingEntity.TeamReportFinding,
                        ExtraFilter: `TeamReportID = '${EscapeSQLString(report.ID)}'`,
                        IgnoreMaxRows: true,
                        BypassCache: true,
                        ResultType: 'entity_object',
                    },
                    system,
                );
            if (!currentFindingsRes.Success) {
                throw new Error(
                    `Loading team report findings failed: ${currentFindingsRes.ErrorMessage ?? 'unknown error'}`,
                );
            }
            const currentFindings = currentFindingsRes.Results ?? [];
            const desiredMap = new Map(uniqueObsIDs.map((id, idx) => [id.toLowerCase(), idx]));
            const currentByObsID = new Map(
                currentFindings.map((f) => [f.ReviewObservationID.toLowerCase(), f]),
            );

            for (const finding of currentFindings) {
                if (!desiredMap.has(finding.ReviewObservationID.toLowerCase())) {
                    await scope.Delete(finding);
                }
            }

            for (let i = 0; i < uniqueObsIDs.length; i++) {
                const obsID = uniqueObsIDs[i];
                const existingFinding = currentByObsID.get(obsID.toLowerCase());
                if (existingFinding != null) {
                    if (existingFinding.Sequence !== i) {
                        existingFinding.Sequence = i;
                        await scope.Save(existingFinding);
                    }
                } else {
                    const created =
                        await OperationSupport.NewRecord<mjBizAppsCredentialingTeamReportFindingEntity>(
                            provider,
                            CredentialingEntity.TeamReportFinding,
                            system,
                        );
                    created.TeamReportID = report.ID;
                    created.SubjectID = fresh.Subject.ID;
                    created.ReviewObservationID = obsID;
                    created.Sequence = i;
                    await scope.Save(created);
                    scope.CacheParentSubject(CredentialingEntity.TeamReportFinding, created.ID, fresh.Subject.ID);
                }
            }

            return {
                TeamReportID: report.ID,
                Status: report.Status,
                FindingCount: uniqueObsIDs.length,
            };
        });
    }

    private deduplicateValidIds(raw: readonly string[] | null | undefined): string[] {
        if (!Array.isArray(raw)) {
            return [];
        }
        const seen = new Set<string>();
        const ids: string[] = [];
        for (const item of raw) {
            if (typeof item !== 'string' || !IsValidUUID(item.trim())) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const trimmed = item.trim();
            const key = trimmed.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                ids.push(trimmed);
            }
        }
        return ids;
    }
}
