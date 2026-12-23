import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { CompositeKey, RunView, type IMetadataProvider } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import {
    AuthoringLock,
    HookRunAccess,
    OperationSupport,
    OperationWrite,
    QuoteSql,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationCheckEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
} from '@mj-biz-apps/credentialing-entities';
import { OwnProviderAction } from './OwnProviderAction.js';
import { HookActionSupport } from './HookActionSupport.js';

type ApplicationCheckEntity = mjBizAppsCredentialingApplicationCheckEntity;
type EvidenceDocumentEntity = mjBizAppsCredentialingEvidenceDocumentEntity;

/**
 * Action: `Credentialing: Record Check Result`
 *
 * Writes an `ApplicationCheck` for a live `Running` application hook run, marking any prior
 * current check for the same hook not current. Never changes `HookRun.Status`: `Finish Hook Run`
 * is the only writer of a run's final status.
 */
@RegisterClass(BaseAction, 'Credentialing: Record Check Result')
export class RecordCheckResultAction extends OwnProviderAction {
    public static readonly AuthorizesCaller = true;

    protected override async RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const hookRunID = HookActionSupport.RequiredStringParam(params, 'HookRunID', NOT_FOUND_REASON);
            const expectedAppID = HookActionSupport.OptionalStringParam(params, 'ApplicationID');

            const initialRun = await HookRunAccess.RequireApplicationRunning(hookRunID, expectedAppID, provider, caller);
            const result = HookActionSupport.ParseResult(HookActionSupport.OptionalStringParam(params, 'Result'));
            const summary = HookActionSupport.OptionalStringParam(params, 'Summary');
            const evidenceDocumentID = HookActionSupport.RequireValidUuidOrNull(
                HookActionSupport.OptionalStringParam(params, 'EvidenceDocumentID'),
            );

            await OperationWrite.Run(provider, async (scope) => {
                const system = SystemUser.Get('Recording a hook check result');
                await AuthoringLock.ForSubject(initialRun.SubjectID, provider, system);
                await AuthoringLock.ForApplication(initialRun.ApplicationID, provider, system);

                const { Run: run, Hook: hook, Application: app } = await HookActionSupport.ReloadLockedApplicationRun(
                    initialRun.ID,
                    initialRun.ApplicationID,
                    provider,
                    system,
                );

                if (evidenceDocumentID != null) {
                    const doc = await provider.GetEntityObject<EvidenceDocumentEntity>(
                        CredentialingEntity.EvidenceDocument,
                        system,
                    );
                    if (!(await doc.InnerLoad(CompositeKey.FromID(evidenceDocumentID))) || !UUIDsEqual(doc.SubjectID, run.SubjectID)) {
                        OperationSupport.Refuse(NOT_FOUND_REASON);
                    }
                }

                const priorRes = await RunView.FromMetadataProvider(provider).RunView<ApplicationCheckEntity>(
                    {
                        EntityName: CredentialingEntity.ApplicationCheck,
                        ExtraFilter: `ApplicationID = '${QuoteSql(run.ApplicationID)}' AND ProgramVersionHookID = '${QuoteSql(run.ProgramVersionHookID)}' AND IsCurrent = 1`,
                        ResultType: 'entity_object',
                        IgnoreMaxRows: true,
                    },
                    system,
                );
                if (!priorRes.Success) {
                    throw new Error(`Reading prior application checks failed: ${priorRes.ErrorMessage ?? 'unknown error'}`);
                }
                for (const prior of priorRes.Results ?? []) {
                    prior.IsCurrent = false;
                    await scope.Save(prior);
                }

                const check = await OperationSupport.NewRecord<ApplicationCheckEntity>(
                    provider,
                    CredentialingEntity.ApplicationCheck,
                    system,
                );
                check.ApplicationID = run.ApplicationID;
                check.SubjectID = run.SubjectID;
                check.ProgramVersionHookID = run.ProgramVersionHookID;
                check.HookRunID = run.ID;
                check.StageCode = hook.StageCode ?? app.Status;
                check.Name = hook.Name;
                check.Result = result;
                check.Summary = summary;
                check.EvidenceDocumentID = evidenceDocumentID;
                check.RecordedAt = new Date();
                check.IsCurrent = true;
                await scope.Save(check);
            });

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: 'Check result recorded.',
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
