import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    STALE_RECORD_REASON,
    SaveDecisionOperation,
    type DecisionOutcome,
    type DecisionView,
    type SaveDecisionInput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingDecisionEntity } from '@mj-biz-apps/credentialing-entities';
import { DecisionEntityServer } from '../DecisionEntityServer.js';
import {
    LoadDecisionViewByID,
    ParseEffectiveDateInput,
    ParseOutcomeInput,
} from '../decisions/DecisionSupport.js';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { OperationSupport } from './OperationSupport.js';
import { IsoStringOrNull, LoadStaffMutableApplication, TrimmedOrNull } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

/**
 * Creates a Draft decision on first save or updates an existing Draft decision (staff only).
 * Writes as the calling staff user inside `OperationWrite` under `ForSubject -> ForApplication`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveDecision)
export class SaveDecisionServerOperation extends SaveDecisionOperation {
    protected override async Authorize(_input: SaveDecisionInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SaveDecisionInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<DecisionView> {
        const initial = await ReviewAccess.Application(input.ApplicationID, provider, user);
        ReviewAccess.Require(initial, 'Staff');

        const requestedOutcomeID =
            input.ProgramOutcomeID != null && input.ProgramOutcomeID.trim().length > 0
                ? input.ProgramOutcomeID.trim()
                : null;
        if (requestedOutcomeID != null && !IsValidUUID(requestedOutcomeID)) {
            OperationSupport.Refuse('Choose a valid outcome for this decision.');
        }
        const legacyOutcome = requestedOutcomeID == null ? ParseOutcomeInput(input.Outcome) : null;
        const effectiveDate = ParseEffectiveDateInput(input.EffectiveDate);
        const conditions = TrimmedOrNull(input.Conditions);
        const letterText =
            input.LetterText != null && input.LetterText.trim().length > 0 ? input.LetterText : null;

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await LoadStaffMutableApplication(initial.Application.ID, provider, user);
            const app = fresh.Application;
            if (app.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const existingRes = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingDecisionEntity>(
                {
                    EntityName: CredentialingEntity.Decision,
                    ExtraFilter: `ApplicationID = '${EscapeSQLString(app.ID)}'`,
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'entity_object',
                },
                user,
            );
            if (!existingRes.Success) {
                throw new Error(`Loading existing decision failed: ${existingRes.ErrorMessage ?? 'unknown error'}`);
            }

            let decision = existingRes.Results[0] ?? null;
            if (decision == null) {
                if (app.Status === 'Decided' || app.Status === 'Closed' || app.Status === 'Withdrawn') {
                    OperationSupport.Refuse(
                        `A decision cannot be drafted after an application is ${app.Status.toLowerCase()}.`,
                    );
                }
                decision = await OperationSupport.NewRecord<mjBizAppsCredentialingDecisionEntity>(
                    provider,
                    CredentialingEntity.Decision,
                    user,
                );
                decision.ApplicationID = app.ID;
                decision.SubjectID = fresh.Subject.ID;
                decision.Status = 'Draft';
            } else {
                RequireRule(DecisionRules.CanEdit({ Status: decision.Status }));
                if (
                    input.ExpectedUpdatedAt != null &&
                    input.ExpectedUpdatedAt.trim().length > 0 &&
                    IsoStringOrNull(decision.__mj_UpdatedAt) !== IsoStringOrNull(input.ExpectedUpdatedAt)
                ) {
                    OperationSupport.Refuse(STALE_RECORD_REASON);
                }
            }

            let resolvedOutcomeID: string | null = null;
            let resolvedOutcome: DecisionOutcome | null = null;
            if (requestedOutcomeID != null) {
                const outRes = await RunView.FromMetadataProvider(provider).RunView<{
                    ID: string;
                    Disposition: DecisionOutcome;
                    IsActive: boolean | number;
                }>(
                    {
                        EntityName: CredentialingEntity.ProgramOutcome,
                        ExtraFilter: `ID = '${EscapeSQLString(requestedOutcomeID)}' AND ProgramID = '${EscapeSQLString(fresh.Program.ID)}'`,
                        Fields: ['ID', 'Disposition', 'IsActive'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    user,
                );
                if (!outRes.Success) {
                    throw new Error(`Loading program outcome failed: ${outRes.ErrorMessage ?? 'unknown error'}`);
                }
                const picked = outRes.Results?.[0];
                if (picked == null) {
                    OperationSupport.Refuse('Choose a valid outcome for this decision.');
                }
                const active = picked.IsActive === true || picked.IsActive === 1;
                const alreadyAssigned = decision.ProgramOutcomeID != null && UUIDsEqual(decision.ProgramOutcomeID, picked.ID);
                if (!active && !alreadyAssigned) {
                    OperationSupport.Refuse('This outcome is no longer active. Choose an active outcome.');
                }
                resolvedOutcomeID = picked.ID;
                resolvedOutcome = picked.Disposition;
            } else if (legacyOutcome != null) {
                resolvedOutcome = legacyOutcome;
                resolvedOutcomeID = await DecisionEntityServer.ResolveDefaultOutcomeID(app.ID, legacyOutcome, provider);
            }

            decision.ProgramOutcomeID = resolvedOutcomeID;
            decision.Outcome = resolvedOutcome;
            decision.Conditions = conditions;
            decision.EffectiveDate = effectiveDate;
            decision.LetterText = letterText;

            scope.CacheParentSubject(CredentialingEntity.Application, app.ID, fresh.Subject.ID);
            await scope.Save(decision);

            return LoadDecisionViewByID(decision, fresh.Version.ID, fresh.Program.ProgramType, provider, user);
        });
    }
}
