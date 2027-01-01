import { BaseAction } from '@memberjunction/actions';
import type { ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import type { IMetadataProvider } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import {
    Assessments,
    AuthoringLock,
    HookRunAccess,
    OperationWrite,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import { OwnProviderAction } from './OwnProviderAction.js';
import { HookActionSupport } from './HookActionSupport.js';

/**
 * Action: `Credentialing: Record Assessment Result`
 *
 * Writes a current `AssessmentResult` for an Assessment standard of a live `Running` application
 * hook run, marking any prior current result for the same application and standard not current.
 * Never changes `HookRun.Status`: `Finish Hook Run` is the only writer of a run's final status.
 */
@RegisterClass(BaseAction, 'Credentialing: Record Assessment Result')
export class RecordAssessmentResultAction extends OwnProviderAction {
    public static readonly AuthorizesCaller = true;

    protected override async RunOn(params: RunActionParams, provider: IMetadataProvider): Promise<ActionResultSimple> {
        try {
            const caller = HookActionSupport.CallerFor(params);
            const hookRunID = HookActionSupport.RequiredStringParam(params, 'HookRunID', NOT_FOUND_REASON);
            const expectedAppID = HookActionSupport.OptionalStringParam(params, 'ApplicationID');

            const initialRun = await HookRunAccess.RequireApplicationRunning(hookRunID, expectedAppID, provider, caller);
            const standardCode = HookActionSupport.RequiredStringParam(params, 'StandardCode', 'StandardCode is required.');
            const passed = HookActionSupport.ParseBoolean(HookActionSupport.RawParam(params, 'Passed'), 'Passed');
            const score = HookActionSupport.ParseOptionalScore(HookActionSupport.RawParam(params, 'Score'));
            const explicitSource = HookActionSupport.OptionalStringParam(params, 'Source');
            const externalReference = HookActionSupport.OptionalStringParam(params, 'ExternalReference');
            const rubricEvaluationID = HookActionSupport.RequireValidUuidOrNull(
                HookActionSupport.OptionalStringParam(params, 'RubricEvaluationID'),
            );

            await OperationWrite.Run(provider, async (scope) => {
                const system = SystemUser.Get('Recording a hook assessment result');
                await AuthoringLock.ForSubject(initialRun.SubjectID, provider, system);
                await AuthoringLock.ForApplication(initialRun.ApplicationID, provider, system);

                const { Run: run, Hook: hook } = await HookActionSupport.ReloadLockedApplicationRun(
                    initialRun.ID,
                    initialRun.ApplicationID,
                    provider,
                    system,
                );

                await Assessments.WriteInLockedScope(
                    {
                        ApplicationID: run.ApplicationID,
                        StandardCode: standardCode,
                        Passed: passed,
                        Score: score,
                        Source: explicitSource ?? hook.Name,
                        ExternalReference: externalReference,
                        RubricEvaluationID: rubricEvaluationID,
                        RecordedByUserID: null,
                        HookRunID: run.ID,
                        WriterUser: system,
                    },
                    scope,
                    provider,
                );
            });

            return {
                Success: true,
                ResultCode: 'SUCCESS',
                Message: 'Assessment result recorded.',
                Params: params.Params,
            };
        } catch (err: unknown) {
            return HookActionSupport.Failure(err, params);
        }
    }
}
