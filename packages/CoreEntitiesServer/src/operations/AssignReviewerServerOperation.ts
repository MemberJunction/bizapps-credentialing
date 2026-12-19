import { BaseRemotableOperation, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    AssignReviewerOperation,
    AssignmentRules,
    CREDENTIALING_REVIEWER_ROLE,
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    ReviewTeamRules,
    type AssignReviewerInput,
    type AssignReviewerOutput,
    type TeamRole,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingReviewAssignmentEntity,
    mjBizAppsCredentialingReviewAssignmentSectionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { DurableSteps } from '../hooks/HookTriggers.js';
import { Notifications } from '../notify/Notifications.js';
import { AssignSeams } from './AssignSeams.js';
import { USER_ROLES_ENTITY } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

interface RawSectionIDRow {
    ID: string;
}

interface RawAssignmentRow {
    ID: string;
    ReviewerUserID: string;
    Status: string;
    ReviewerNumber: number;
    ReviewTeamID: string | null;
    Role: TeamRole;
}

interface RawTeamRow {
    ID: string;
    Status: string;
}

interface RawOrgReviewerRow {
    ID: string;
}

interface RawUserRoleRow {
    Role: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.AssignReviewer)
export class AssignReviewerServerOperation extends AssignReviewerOperation {
    protected override async Authorize(_input: AssignReviewerInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: AssignReviewerInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<AssignReviewerOutput> {
        if (
            input.ApplicationID == null ||
            !IsValidUUID(input.ApplicationID) ||
            input.ReviewerUserID == null ||
            !IsValidUUID(input.ReviewerUserID)
        ) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const requestedTeamID =
            input.ReviewTeamID != null && input.ReviewTeamID.trim() !== '' ? input.ReviewTeamID.trim() : null;
        if (requestedTeamID != null && !IsValidUUID(requestedTeamID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const dueAt = this.parseDueAt(input.DueAt);
        const sectionIDs = this.deduplicateIDs(input.SectionIDs ?? []);

        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');
        if (initial.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }

        if (AssignSeams.Seams.BeforeLock != null) {
            await AssignSeams.Seams.BeforeLock(initial.Application.ID, input.ReviewerUserID);
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await ReviewAccess.Application(input.ApplicationID, provider, user);
            ReviewAccess.Require(fresh, 'Staff');
            if (fresh.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const conflictedUserIDs = await ReviewAccess.ConflictedUserIDs(fresh.Subject.ID, provider);
            const system = SystemUser.Get('Reading reviewer eligibility and sections for AssignReviewer');
            const appID = EscapeSQLString(fresh.Application.ID);
            const versionID = EscapeSQLString(fresh.Version.ID);
            const orgID = EscapeSQLString(fresh.Subject.AccreditingOrganizationID);
            const reviewerID = EscapeSQLString(input.ReviewerUserID);

            const viewParams: RunViewParams[] = [
                {
                    EntityName: CredentialingEntity.Section,
                    ExtraFilter: `ProgramVersionID = '${versionID}'`,
                    Fields: ['ID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple' as const,
                },
                {
                    EntityName: CredentialingEntity.ReviewAssignment,
                    ExtraFilter: `ApplicationID = '${appID}'`,
                    Fields: ['ID', 'ReviewerUserID', 'Status', 'ReviewerNumber', 'ReviewTeamID', 'Role'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple' as const,
                },
                {
                    EntityName: CredentialingEntity.OrganizationReviewer,
                    ExtraFilter: `AccreditingOrganizationID = '${orgID}' AND UserID = '${reviewerID}' AND IsActive = 1`,
                    Fields: ['ID'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple' as const,
                },
                {
                    EntityName: USER_ROLES_ENTITY,
                    ExtraFilter: `UserID = '${reviewerID}'`,
                    Fields: ['Role'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple' as const,
                },
            ];
            if (requestedTeamID != null) {
                viewParams.push({
                    EntityName: CredentialingEntity.ReviewTeam,
                    ExtraFilter: `ID = '${EscapeSQLString(requestedTeamID)}' AND ApplicationID = '${appID}'`,
                    Fields: ['ID', 'Status'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple' as const,
                });
            }

            const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(viewParams, system);
            const failed = results.find((r) => !r.Success);
            if (failed != null) {
                throw new Error(`Loading assignment prerequisites failed: ${failed.ErrorMessage ?? 'unknown error'}`);
            }

            const versionSections = (results[0].Results ?? []) as RawSectionIDRow[];
            const existingAssignments = (results[1].Results ?? []) as RawAssignmentRow[];
            const orgReviewers = (results[2].Results ?? []) as RawOrgReviewerRow[];
            const userRoles = (results[3].Results ?? []) as RawUserRoleRow[];
            const targetTeam = requestedTeamID != null ? ((results[4]?.Results ?? []) as RawTeamRow[])[0] : null;

            const activeAssignments = existingAssignments.filter((a) => a.Status !== 'Withdrawn');
            const alreadyAssigned = activeAssignments.some((a) => UUIDsEqual(a.ReviewerUserID, input.ReviewerUserID));
            const holdsReviewerRole = userRoles.some(
                (r) => (r.Role ?? '').trim().toLowerCase() === CREDENTIALING_REVIEWER_ROLE.toLowerCase(),
            );
            const isActiveOrgReviewer = orgReviewers.length > 0;

            RequireRule(
                AssignmentRules.CanAssign({
                    ApplicationStatus: fresh.Application.Status,
                    ReviewerIsContactOfSubject: conflictedUserIDs.has(input.ReviewerUserID.toLowerCase()),
                    ReviewerHoldsReviewerRole: holdsReviewerRole,
                    AlreadyAssigned: alreadyAssigned,
                    SectionIDs: sectionIDs,
                    SectionIDsOfVersion: versionSections.map((s) => s.ID),
                    ActiveAssignmentCount: activeAssignments.length,
                    PeerReviewerCount: fresh.Version.PeerReviewerCount,
                }),
            );
            if (!isActiveOrgReviewer) {
                OperationSupport.Refuse('Choose an active reviewer of this organization.');
            }

            let resolvedTeamID: string | null = null;
            let resolvedRole: TeamRole = 'Member';
            if (requestedTeamID != null) {
                if (targetTeam == null) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }
                RequireRule(ReviewTeamRules.CanAssignToTeam({ Status: targetTeam.Status }));
                resolvedTeamID = targetTeam.ID;
                resolvedRole = input.Role ?? 'Member';
                const teamMembers = existingAssignments
                    .filter((a) => a.ReviewTeamID != null && UUIDsEqual(a.ReviewTeamID, targetTeam.ID))
                    .map((a) => ({
                        AssignmentID: a.ID,
                        Role: a.Role,
                        Status: a.Status,
                    }));
                RequireRule(
                    ReviewTeamRules.CanSetRole(
                        { Status: targetTeam.Status },
                        teamMembers,
                        '',
                        resolvedRole,
                    ),
                );
            } else if (input.Role != null && input.Role !== 'Member') {
                OperationSupport.Refuse('Choose a review team before assigning a team role.');
            }

            if (AssignSeams.Seams.BeforeInsert != null) {
                await AssignSeams.Seams.BeforeInsert(fresh.Application.ID, input.ReviewerUserID);
            }

            const reviewerNumber = AssignmentRules.NextReviewerNumber(existingAssignments.map((a) => a.ReviewerNumber));
            const assignment = await OperationSupport.NewRecord<mjBizAppsCredentialingReviewAssignmentEntity>(
                provider,
                CredentialingEntity.ReviewAssignment,
                user,
            );
            assignment.ApplicationID = fresh.Application.ID;
            assignment.SubjectID = fresh.Subject.ID;
            assignment.ReviewerUserID = input.ReviewerUserID;
            assignment.DueAt = dueAt;
            assignment.Status = 'Assigned';
            assignment.ConflictAttestedAt = null;
            assignment.LastVisitedAt = null;
            assignment.AssignedByUserID = user.ID;
            assignment.ReviewerNumber = reviewerNumber;
            assignment.ReviewTeamID = resolvedTeamID;
            assignment.Role = resolvedRole;
            await scope.Save(assignment);
            scope.CacheParentSubject(CredentialingEntity.ReviewAssignment, assignment.ID, fresh.Subject.ID);
            scope.CacheParentSubject(CredentialingEntity.Application, fresh.Application.ID, fresh.Subject.ID);

            for (const sectionID of sectionIDs) {
                const sectionRow = await OperationSupport.NewRecord<mjBizAppsCredentialingReviewAssignmentSectionEntity>(
                    provider,
                    CredentialingEntity.ReviewAssignmentSection,
                    user,
                );
                sectionRow.ReviewAssignmentID = assignment.ID;
                sectionRow.SectionID = sectionID;
                sectionRow.SubjectID = fresh.Subject.ID;
                await scope.Save(sectionRow);
            }

            await Notifications.Queue(scope, {
                Kind: 'Review assigned',
                AssignmentID: assignment.ID,
                ApplicationID: fresh.Application.ID,
                ReviewerUserID: input.ReviewerUserID,
                ActorUserID: user.ID,
            });
            await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', {
                ApplicationID: fresh.Application.ID,
            });

            return {
                ReviewAssignmentID: assignment.ID,
                ReviewerNumber: reviewerNumber,
            };
        });
    }

    private parseDueAt(raw: string | null | undefined): Date | null {
        if (raw == null || raw.trim() === '') {
            return null;
        }
        const parsed = new Date(raw.trim());
        if (Number.isNaN(parsed.getTime())) {
            OperationSupport.Refuse('Enter a valid due date.');
        }
        return parsed;
    }

    private deduplicateIDs(ids: readonly string[]): string[] {
        const seen = new Set<string>();
        const result: string[] = [];
        for (const id of ids) {
            if (typeof id !== 'string') continue;
            const trimmed = id.trim();
            if (!trimmed) continue;
            const lower = trimmed.toLowerCase();
            if (seen.has(lower)) continue;
            seen.add(lower);
            result.push(trimmed);
        }
        return result;
    }
}
