import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    NOT_FOUND_REASON,
    RequiredTextRule,
    ReturnToStaffOperation,
    type ReturnToStaffInput,
    type ReturnToStaffOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingDecisionEntity } from '@mj-biz-apps/credentialing-entities';
import { SignAndIssue } from '../decisions/SignAndIssue.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

/** Refusal when the signatory returns a decision without saying why. */
export const RETURN_NOTE_REQUIRED_REASON = 'Say what staff should change before you return this decision.';

/** A decision's application and subject. */
interface DecisionOwnerRow {
    ApplicationID: string;
    SubjectID: string;
}

/**
 * The signatory's `Return to staff`: the decision back to `Draft` with `ReturnedAt` and the note, as
 * staff's `ReturnDecision` does; the application stays at `Executive Sign-Off`. Under the subject and
 * application locks, on fresh reads, so a return and a signature cannot both succeed. Written as the
 * system user (a signatory holds no entity permission).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ReturnToStaff)
export class ReturnToStaffServerOperation extends ReturnToStaffOperation {
    protected override async Authorize(_input: ReturnToStaffInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(input: ReturnToStaffInput, provider: IMetadataProvider, user: UserInfo): Promise<ReturnToStaffOutput> {
        const owner = await ReturnToStaffServerOperation.owner(input.DecisionID, provider);
        ReviewAccess.Require(await ReviewAccess.Application(owner.ApplicationID, provider, user), 'Signatory');
        if (RequiredTextRule.IsBlank(input.Note)) {
            OperationSupport.Refuse(RETURN_NOTE_REQUIRED_REASON);
        }
        const system = SystemUser.Get('Returning a decision to staff for its signatory');
        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(owner.SubjectID, provider, system);
            await AuthoringLock.ForApplication(owner.ApplicationID, provider, system);
            ReviewAccess.Require(await ReviewAccess.Application(owner.ApplicationID, provider, user), 'Signatory');
            const decision = await provider.GetEntityObject<mjBizAppsCredentialingDecisionEntity>(CredentialingEntity.Decision, system);
            if (!(await decision.InnerLoad(CompositeKey.FromID(input.DecisionID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            RequireRule(DecisionRules.CanReturn({ DecisionStatus: decision.Status, By: 'Signatory' }));
            decision.Status = 'Draft';
            decision.ReturnedAt = SignAndIssue.Now();
            decision.ReturnNote = input.Note.trim();
            await scope.Save(decision);
            return { DecisionID: decision.ID, Status: decision.Status };
        });
    }

    private static async owner(decisionID: string, provider: IMetadataProvider): Promise<DecisionOwnerRow> {
        if (decisionID == null || !IsValidUUID(decisionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const result = await RunView.FromMetadataProvider(provider).RunView<DecisionOwnerRow>(
            { EntityName: CredentialingEntity.Decision, ExtraFilter: `ID = '${decisionID}'`, Fields: ['ApplicationID', 'SubjectID'], ResultType: 'simple', MaxRows: 1, SkipTotalRowCount: true },
            SystemUser.Get('Reading the application of a decision'),
        );
        const row = result.Success ? result.Results[0] : undefined;
        if (row == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return row;
    }
}
