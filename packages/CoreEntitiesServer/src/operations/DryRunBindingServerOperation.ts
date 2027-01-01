import { BaseRemotableOperation, LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    DryRunBindingOperation,
    NOT_FOUND_REASON,
    StandardAuthoringRules,
    type DryRunBindingInput,
    type DryRunBindingOutput,
} from '@mj-biz-apps/credentialing-core';
import { HostQueryEvaluator, type BindingEvaluationResult } from '../bindings/HostQueryEvaluator.js';
import { PriorResponseEvaluator } from '../bindings/PriorResponseEvaluator.js';
import { VersionTree } from '../guards/VersionTree.js';
import { ResponseSourceEntityServer } from '../ResponseSourceEntityServer.js';
import { BindingSupport } from './BindingSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

/** The width of `ResponseSource.LastDryRunNote`; a longer note would refuse the save of the dry run's record. */
const LAST_DRY_RUN_NOTE_LIMIT = 500;

/**
 * Exercises one binding against a subject holding an application on its version, and records
 * `LastDryRunAt`, `LastDryRunOutcome`, and `LastDryRunNote` on the binding (FR-7.5).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.DryRunBinding)
export class DryRunBindingServerOperation extends DryRunBindingOperation {
    protected override async Authorize(_input: DryRunBindingInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: DryRunBindingInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<DryRunBindingOutput> {
        const { Entity: source, Version: version } = await BindingSupport.LoadAuthorizedBinding(
            input.ResponseSourceID,
            provider,
            user,
        );
        if (version.Status === 'Retired') {
            RequireRule(StandardAuthoringRules.CanEditTree('Retired'));
        }

        const appID = await this.verifySubjectOnVersion(input.SubjectID, version.ID, provider, user);

        // Evaluate outside the write transaction so query execution and audit logging finish independently.
        const evaluated = await this.evaluateBinding(source, input.SubjectID, appID, provider, user);

        await OperationSupport.InTransaction(provider, async () => {
            await VersionTree.LockVersion(version.ID, user, provider);
            const { Entity: fresh } = await BindingSupport.LoadAuthorizedBinding(
                input.ResponseSourceID,
                provider,
                user,
            );
            fresh.LastDryRunAt = new Date();
            fresh.LastDryRunOutcome = evaluated.Outcome;
            fresh.LastDryRunNote = evaluated.Note == null ? null : evaluated.Note.slice(0, LAST_DRY_RUN_NOTE_LIMIT);
            ResponseSourceEntityServer.MarkBindingWrite(fresh);
            await OperationSupport.Save(fresh);
        });

        return {
            Outcome: evaluated.Outcome,
            Value: evaluated.Value,
            Note: evaluated.Note,
        };
    }

    private async verifySubjectOnVersion(
        subjectID: string,
        versionID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<string> {
        if (!IsValidUUID(subjectID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const results = await RunView.FromMetadataProvider(provider).RunViews<{ ID: string }>(
            [
                {
                    EntityName: CredentialingEntity.Subject,
                    ExtraFilter: `ID = '${EscapeSQLString(subjectID)}'`,
                    Fields: ['ID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `SubjectID = '${EscapeSQLString(subjectID)}' AND ProgramVersionID = '${EscapeSQLString(versionID)}'`,
                    Fields: ['ID'],
                    ResultType: 'simple',
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                },
            ],
            user,
        );
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Checking dry-run subject failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }
        const subject = results[0].Results?.[0];
        const application = results[1].Results?.[0];
        if (subject == null || application == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return application.ID;
    }

    private async evaluateBinding(
        source: Awaited<ReturnType<typeof BindingSupport.LoadAuthorizedBinding>>['Entity'],
        subjectID: string,
        applicationID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<BindingEvaluationResult> {
        if (source.SourceType === 'Host Query') {
            return new HostQueryEvaluator().EvaluateOne(
                {
                    SourceType: source.SourceType,
                    Mode: source.Mode,
                    QueryID: source.QueryID,
                    ResultField: source.ResultField,
                    PartyParameter: source.PartyParameter,
                },
                subjectID,
                provider,
            );
        }
        if (source.SourceType === 'Prior Response') {
            return new PriorResponseEvaluator().EvaluateOne(
                {
                    ID: source.ID,
                    StandardID: source.StandardID,
                    ProgramVersionID: source.ProgramVersionID,
                    Mode: source.Mode,
                    Rank: source.Rank,
                    Sequence: source.Sequence,
                },
                subjectID,
                applicationID,
                provider,
            );
        }
        return this.evaluateDocumentDryRun(source.StandardID, subjectID, provider, user);
    }

    private async evaluateDocumentDryRun(
        standardID: string,
        subjectID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<BindingEvaluationResult> {
        const res = await RunView.FromMetadataProvider(provider).RunView<{ Value: string }>(
            {
                EntityName: CredentialingEntity.Extraction,
                ExtraFilter: `SubjectID = '${EscapeSQLString(subjectID)}' AND StandardID = '${EscapeSQLString(standardID)}' AND IsSuperseded = 0 AND Status <> 'Rejected'`,
                Fields: ['Value'],
                OrderBy: '__mj_CreatedAt DESC',
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            user,
        );
        if (!res.Success) {
            // The database's text stays in the server log; staff read a sentence.
            LogError(`DryRunBinding: reading extractions failed: ${res.ErrorMessage ?? 'unknown error'}`);
            return {
                Outcome: 'Failed',
                Value: null,
                Note: 'Reading the document extractions failed.',
                QueryName: null,
            };
        }
        const value = res.Results?.[0]?.Value ?? null;
        if (value == null || value.trim().length === 0) {
            return {
                Outcome: 'Nothing Found',
                Value: null,
                Note: 'No document extraction was found for this subject.',
                QueryName: null,
            };
        }
        return {
            Outcome: 'Value Found',
            Value: value,
            Note: 'Found a document extraction for this subject.',
            QueryName: null,
        };
    }
}
