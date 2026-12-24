import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    ReviewTeamRules,
    SetAssignmentRoleOperation,
    type SetAssignmentRoleInput,
    type SetAssignmentRoleOutput,
    type TeamRole,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingReviewAssignmentEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { DurableSteps } from '../hooks/HookTriggers.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

interface AssignmentLookupRow {
    ID: string;
    ApplicationID: string;
}

interface RawTeamRow {
    ID: string;
    ApplicationID: string;
    Status: string;
}

interface RawTeamMemberRow {
    ID: string;
    Role: TeamRole;
    Status: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.SetAssignmentRole)
export class SetAssignmentRoleServerOperation extends SetAssignmentRoleOperation {
    protected override async Authorize(_input: SetAssignmentRoleInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SetAssignmentRoleInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SetAssignmentRoleOutput> {
        if (input.ReviewAssignmentID == null || !IsValidUUID(input.ReviewAssignmentID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (input.ReviewTeamID !== undefined && input.ReviewTeamID !== null && !IsValidUUID(input.ReviewTeamID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const lookupRes = await RunView.FromMetadataProvider(provider).RunView<AssignmentLookupRow>(
            {
                EntityName: CredentialingEntity.ReviewAssignment,
                ExtraFilter: `ID = '${EscapeSQLString(input.ReviewAssignmentID)}'`,
                Fields: ['ID', 'ApplicationID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!lookupRes.Success) {
            throw new Error(`Loading assignment failed: ${lookupRes.ErrorMessage ?? 'unknown error'}`);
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

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await ReviewAccess.Application(lookup.ApplicationID, provider, user);
            ReviewAccess.Require(fresh, 'Staff');
            if (fresh.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const assignment = await provider.GetEntityObject<mjBizAppsCredentialingReviewAssignmentEntity>(
                CredentialingEntity.ReviewAssignment,
                user,
            );
            if (!(await assignment.InnerLoad(CompositeKey.FromID(input.ReviewAssignmentID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (assignment.Status === 'Withdrawn') {
                OperationSupport.Refuse('A withdrawn assignment cannot change.');
            }

            const previousTeamID = assignment.ReviewTeamID ?? null;
            const targetTeamID = input.ReviewTeamID === undefined ? previousTeamID : input.ReviewTeamID;

            if (targetTeamID == null) {
                if (input.ReviewTeamID === undefined) {
                    OperationSupport.Refuse('Assign this reviewer to a team before setting a team role.');
                }
                assignment.ReviewTeamID = null;
                assignment.Role = 'Member';
                await scope.Save(assignment);
                if (previousTeamID != null) {
                    await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', {
                        ApplicationID: fresh.Application.ID,
                    });
                }
                return {
                    ReviewAssignmentID: assignment.ID,
                    ReviewTeamID: null,
                    Role: assignment.Role,
                };
            }

            const system = SystemUser.Get('Reading review team and members for SetAssignmentRole');
            const escapedTeamID = EscapeSQLString(targetTeamID);
            const escapedAppID = EscapeSQLString(fresh.Application.ID);
            const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
                [
                    {
                        EntityName: CredentialingEntity.ReviewTeam,
                        ExtraFilter: `ID = '${escapedTeamID}' AND ApplicationID = '${escapedAppID}'`,
                        Fields: ['ID', 'ApplicationID', 'Status'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ReviewAssignment,
                        ExtraFilter: `ApplicationID = '${escapedAppID}' AND ReviewTeamID = '${escapedTeamID}'`,
                        Fields: ['ID', 'Role', 'Status'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                ],
                system,
            );
            const failed = results.find((r) => !r.Success);
            if (failed != null) {
                throw new Error(`Loading review team failed: ${failed.ErrorMessage ?? 'unknown error'}`);
            }

            const team = (results[0].Results as RawTeamRow[])[0];
            if (team == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const members = (results[1].Results ?? []) as RawTeamMemberRow[];
            RequireRule(
                ReviewTeamRules.CanSetRole(
                    { Status: team.Status },
                    members.map((m) => ({
                        AssignmentID: m.ID,
                        Role: m.Role,
                        Status: m.Status,
                    })),
                    assignment.ID,
                    input.Role,
                ),
            );

            assignment.ReviewTeamID = team.ID;
            assignment.Role = input.Role;
            await scope.Save(assignment);

            const teamChanged = previousTeamID == null || !UUIDsEqual(previousTeamID, team.ID);
            if (teamChanged) {
                await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', {
                    ApplicationID: fresh.Application.ID,
                });
            }

            return {
                ReviewAssignmentID: assignment.ID,
                ReviewTeamID: assignment.ReviewTeamID,
                Role: assignment.Role,
            };
        });
    }
}
