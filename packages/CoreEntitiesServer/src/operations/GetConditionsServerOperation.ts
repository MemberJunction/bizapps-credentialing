import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    GetConditionsOperation,
    NOT_FOUND_REASON,
    type ConditionLedgerCounts,
    type GetConditionsInput,
    type GetConditionsOutput,
} from '@mj-biz-apps/credentialing-core';
import {
    ConditionRunViewParams,
    HydrateConditionViews,
    type RawConditionRow,
} from '../decisions/ConditionSupport.js';
import { LoadStaffDecisionAccess } from '../decisions/DecisionSupport.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { InvitationSupport } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

/**
 * Lists decision conditions for an accrediting organization's `Conditions due` ledger or for a
 * specific decision / application (staff only).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetConditions)
export class GetConditionsServerOperation extends GetConditionsOperation {
    protected override async Authorize(_input: GetConditionsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetConditionsInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetConditionsOutput> {
        let extraFilter: string;
        let orderBy = 'DueOn ASC, Sequence ASC';

        if (input.DecisionID != null && input.DecisionID.trim().length > 0) {
            const { Decision } = await LoadStaffDecisionAccess(input.DecisionID, provider, user);
            extraFilter = `DecisionID = '${EscapeSQLString(Decision.ID)}'`;
            orderBy = 'Sequence ASC, __mj_CreatedAt ASC';
        } else if (input.ApplicationID != null && input.ApplicationID.trim().length > 0) {
            if (!IsValidUUID(input.ApplicationID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const access = await ReviewAccess.Application(input.ApplicationID, provider, user);
            ReviewAccess.Require(access, 'Staff');
            const decisionsView = this.view(CredentialingEntity.Decision, provider);
            extraFilter = `DecisionID IN (SELECT d.ID FROM ${decisionsView} d WHERE d.ApplicationID = '${EscapeSQLString(access.Application.ID)}')`;
            orderBy = 'Sequence ASC, __mj_CreatedAt ASC';
        } else if (input.AccreditingOrganizationID != null && input.AccreditingOrganizationID.trim().length > 0) {
            const org = await InvitationSupport.LoadStaffOrganization(input.AccreditingOrganizationID, provider, user);
            const subjectsView = this.view(CredentialingEntity.Subject, provider);
            const decisionsView = this.view(CredentialingEntity.Decision, provider);
            const appsView = this.view(CredentialingEntity.Application, provider);
            extraFilter =
                `SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${EscapeSQLString(org.ID)}') ` +
                `AND DecisionID IN (SELECT d.ID FROM ${decisionsView} d INNER JOIN ${appsView} a ON a.ID = d.ApplicationID WHERE d.Status = 'Signed' AND a.IsHistorical = 0)`;
        } else {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const res = await RunView.FromMetadataProvider(provider).RunView<RawConditionRow>(
            ConditionRunViewParams(extraFilter, orderBy),
            user,
        );
        if (!res.Success) {
            throw new Error(`Loading decision conditions failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }

        const allViews = await HydrateConditionViews(res.Results ?? [], provider, user);
        const counts: ConditionLedgerCounts = { Open: 0, Overdue: 0, Submitted: 0, Resolved: 0 };
        for (const c of allViews) {
            if (c.Status === 'Open') {
                counts.Open += 1;
                if (c.IsOverdue) {
                    counts.Overdue += 1;
                }
            } else if (c.Status === 'Submitted') {
                counts.Submitted += 1;
            } else {
                counts.Resolved += 1;
            }
        }

        const filter = input.Filter ?? 'All';
        const filtered = allViews.filter((c) => {
            switch (filter) {
                case 'Due':
                    return c.Status === 'Open' || c.Status === 'Submitted';
                case 'Open':
                    return c.Status === 'Open';
                case 'Overdue':
                    return c.IsOverdue;
                default:
                    return true;
            }
        });

        return { Conditions: filtered, Counts: counts };
    }

    private view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`GetConditions needs entity ${entityName}, which is not registered.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
