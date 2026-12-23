import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { RunView, type IMetadataProvider } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import {
    AuthoringLock,
    HookRunAccess,
    ObservationWriter,
    OperationSupport,
    OperationWrite,
    QuoteSql,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { OwnProviderAction } from './OwnProviderAction.js';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Post Observation`
 *
 * Writes an `Internal`-lane proposed (`Open`) `Agent` observation through `ObservationWriter`
 * with `AgentName` set to the hook's `Name`, bound to a live `Running` application hook run.
 */
@RegisterClass(BaseAction, 'Credentialing: Post Observation')
export class PostObservationHookAction extends OwnProviderAction {
    public static readonly AuthorizesCaller = true;

    protected override async RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const hookRunID = HookActionSupport.RequiredStringParam(params, 'HookRunID', NOT_FOUND_REASON);
            const expectedAppID = HookActionSupport.OptionalStringParam(params, 'ApplicationID');

            const initialRun = await HookRunAccess.RequireApplicationRunning(hookRunID, expectedAppID, provider, caller);
            const standardCode = HookActionSupport.RequiredStringParam(params, 'StandardCode', 'StandardCode is required.');
            const observationType = HookActionSupport.ParseObservationType(
                HookActionSupport.OptionalStringParam(params, 'ObservationType'),
            );
            const severity = HookActionSupport.ParseSeverity(HookActionSupport.OptionalStringParam(params, 'Severity'));
            const body = HookActionSupport.RequiredStringParam(params, 'Body', 'Write an observation body before posting.');
            const excerpt = HookActionSupport.OptionalStringParam(params, 'Excerpt');

            await OperationWrite.Run(provider, async (scope) => {
                const system = SystemUser.Get('Posting a hook review observation');
                await AuthoringLock.ForSubject(initialRun.SubjectID, provider, system);
                await AuthoringLock.ForApplication(initialRun.ApplicationID, provider, system);

                const { Run: run, Hook: hook, Application: app } = await HookActionSupport.ReloadLockedApplicationRun(
                    initialRun.ID,
                    initialRun.ApplicationID,
                    provider,
                    system,
                );

                const stdRes = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
                    {
                        EntityName: CredentialingEntity.Standard,
                        ExtraFilter: `ProgramVersionID = '${QuoteSql(app.ProgramVersionID)}' AND Code = '${QuoteSql(standardCode)}'`,
                        Fields: ['ID'],
                        MaxRows: 1,
                        ResultType: 'simple',
                        SkipTotalRowCount: true,
                    },
                    system,
                );
                if (!stdRes.Success) {
                    throw new Error(`Looking up standard '${standardCode}' failed: ${stdRes.ErrorMessage ?? 'unknown error'}`);
                }
                const standard = (stdRes.Results ?? [])[0];
                if (standard == null) {
                    OperationSupport.Refuse(NOT_FOUND_REASON);
                }

                await ObservationWriter.WriteHookObservation(
                    {
                        ApplicationID: run.ApplicationID,
                        SubjectID: run.SubjectID,
                        StandardID: standard.ID,
                        AgentName: hook.Name,
                        ObservationType: observationType,
                        Severity: severity,
                        Body: body,
                        Excerpt: excerpt,
                    },
                    scope,
                );
            });

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: 'Observation posted.',
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
