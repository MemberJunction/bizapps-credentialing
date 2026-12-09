import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    AssessmentRules,
    CredentialingEntity,
    NOT_FOUND_REASON,
    RequiredTextRule,
    type ApplicationKind,
    type ApplicationStatus,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingAssessmentResultEntity } from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { ApplicationScopeSupport } from '../operations/ApplicationScopeSupport.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { TrimmedOrNull } from '../operations/PipelineSupport.js';
import { RequireRule } from '../operations/ResponseWorkspaceHelper.js';

type AssessmentResultEntity = mjBizAppsCredentialingAssessmentResultEntity;

interface AppHeader {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: ApplicationStatus;
    Kind: ApplicationKind;
    IsHistorical: boolean | number;
}

interface StandardHeader {
    ID: string;
    ProgramVersionID: string;
    Code: string;
    ResponseType: string;
}

/** Input accepted by {@link Assessments.RecordResult} (server-side add-on helper). */
export interface RecordAssessmentInput {
    ApplicationID: string;
    StandardID: string;
    Passed: boolean;
    Score: number | null;
    Source: string;
    ExternalReference: string | null;
    RubricEvaluationID: string | null;
}

/** Internal write specification shared by add-ons, staff operation, and hook action. */
export interface WriteAssessmentSpec {
    ApplicationID: string;
    StandardID?: string;
    StandardCode?: string;
    Passed: boolean;
    Score: number | null;
    Source: string;
    ExternalReference: string | null;
    RubricEvaluationID: string | null;
    RecordedByUserID: string | null;
    HookRunID: string | null;
    WriterUser: UserInfo;
}

/**
 * Server coordinator for vendor-neutral `AssessmentResult` writes.
 *
 * `RecordResult` is the server-only entry point for add-ons (oral board consensus, Caliber driver)
 * and mirrors `PanelVotes.RecordResult`: requires `SystemUser`, takes Subject/Application locks,
 * refuses historical or post-`In Review` applications, and keeps one current result per standard.
 */
export class Assessments {
    /**
     * Server-side helper for add-ons (no hook run needed; refuses an application that is
     * historical or past `In Review`). Never exposed as a remotable operation.
     */
    public static async RecordResult(
        input: RecordAssessmentInput,
        system: UserInfo,
        provider: IMetadataProvider,
    ): Promise<void> {
        const expectedSystem = SystemUser.Get('Recording assessment result');
        if (system == null || !UUIDsEqual(system.ID, expectedSystem.ID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (!IsValidUUID(input.ApplicationID) || !IsValidUUID(input.StandardID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (input.RubricEvaluationID != null && !IsValidUUID(input.RubricEvaluationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (RequiredTextRule.IsBlank(input.Source)) {
            OperationSupport.Refuse('Give the source of this assessment result.');
        }
        RequireRule(AssessmentRules.ValidateScore(input.Score));

        const initial = await Assessments.loadAppHeader(input.ApplicationID, provider, system);
        if (initial == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.SubjectID, provider, system);
            await AuthoringLock.ForApplication(initial.ID, provider, system);

            await Assessments.WriteInLockedScope(
                {
                    ApplicationID: initial.ID,
                    StandardID: input.StandardID,
                    Passed: input.Passed,
                    Score: input.Score,
                    Source: input.Source,
                    ExternalReference: input.ExternalReference,
                    RubricEvaluationID: input.RubricEvaluationID,
                    RecordedByUserID: null,
                    HookRunID: null,
                    WriterUser: system,
                },
                scope,
                provider,
            );
        });
    }

    /**
     * Writes one current `AssessmentResult` inside an already-locked `OperationWriteScope`.
     * Shared by `Assessments.RecordResult`, `RecordAssessmentResultServerOperation`, and
     * `RecordAssessmentResultAction`.
     */
    public static async WriteInLockedScope(
        spec: WriteAssessmentSpec,
        scope: OperationWriteScope,
        provider: IMetadataProvider,
    ): Promise<AssessmentResultEntity> {
        if (RequiredTextRule.IsBlank(spec.Source)) {
            OperationSupport.Refuse('Give the source of this assessment result.');
        }
        RequireRule(AssessmentRules.ValidateScore(spec.Score));
        if (spec.RubricEvaluationID != null && !IsValidUUID(spec.RubricEvaluationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const system = SystemUser.Get('Writing assessment result');
        const app = await Assessments.loadAppHeader(spec.ApplicationID, provider, system);
        if (app == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        RequireRule(AssessmentRules.CanRecordOnApplication(app.Status, Boolean(app.IsHistorical)));

        const standard = await Assessments.loadStandardHeader(
            app.ProgramVersionID,
            spec.StandardID ?? null,
            spec.StandardCode ?? null,
            provider,
            system,
        );
        if (standard == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (standard.ResponseType !== 'Assessment') {
            OperationSupport.Refuse('Only Assessment standards can receive an assessment result.');
        }

        const scoped = await ApplicationScopeSupport.LoadScopedStandardIDs(
            app.ID,
            app.Kind ?? 'Initial',
            provider,
        );
        if (scoped != null && !scoped.has(standard.ID.toLowerCase())) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const priorRes = await RunView.FromMetadataProvider(provider).RunView<AssessmentResultEntity>(
            {
                EntityName: CredentialingEntity.AssessmentResult,
                ExtraFilter: `ApplicationID = '${EscapeSQLString(app.ID)}' AND StandardID = '${EscapeSQLString(standard.ID)}' AND IsCurrent = 1`,
                ResultType: 'entity_object',
                IgnoreMaxRows: true,
                BypassCache: true,
            },
            system,
        );
        if (!priorRes.Success) {
            throw new Error(`Reading prior assessment results failed: ${priorRes.ErrorMessage ?? 'unknown error'}`);
        }
        for (const prior of priorRes.Results ?? []) {
            prior.IsCurrent = false;
            await scope.Save(prior);
        }

        const row = await OperationSupport.NewRecord<AssessmentResultEntity>(
            provider,
            CredentialingEntity.AssessmentResult,
            spec.WriterUser,
        );
        row.ApplicationID = app.ID;
        row.SubjectID = app.SubjectID;
        row.StandardID = standard.ID;
        row.Source = spec.Source.trim();
        row.ExternalReference = TrimmedOrNull(spec.ExternalReference);
        row.RubricEvaluationID = spec.RubricEvaluationID;
        row.Score = spec.Score;
        row.Passed = Boolean(spec.Passed);
        row.RecordedAt = new Date();
        row.RecordedByUserID = spec.RecordedByUserID;
        row.HookRunID = spec.HookRunID;
        row.IsCurrent = true;
        await scope.Save(row);
        return row;
    }

    private static async loadAppHeader(
        applicationID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<AppHeader | null> {
        const res = await RunView.FromMetadataProvider(provider).RunView<AppHeader>(
            {
                EntityName: CredentialingEntity.Application,
                ExtraFilter: `ID = '${EscapeSQLString(applicationID)}'`,
                Fields: ['ID', 'SubjectID', 'ProgramVersionID', 'Status', 'Kind', 'IsHistorical'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load application: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }

    private static async loadStandardHeader(
        versionID: string,
        standardID: string | null,
        standardCode: string | null,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<StandardHeader | null> {
        let extraFilter: string;
        if (standardID != null) {
            if (!IsValidUUID(standardID)) {
                return null;
            }
            extraFilter = `ID = '${EscapeSQLString(standardID)}' AND ProgramVersionID = '${EscapeSQLString(versionID)}'`;
        } else if (standardCode != null && standardCode.trim().length > 0) {
            extraFilter = `ProgramVersionID = '${EscapeSQLString(versionID)}' AND Code = N'${EscapeSQLString(standardCode.trim())}'`;
        } else {
            return null;
        }
        const res = await RunView.FromMetadataProvider(provider).RunView<StandardHeader>(
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: extraFilter,
                Fields: ['ID', 'ProgramVersionID', 'Code', 'ResponseType'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Could not load standard: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return (res.Results ?? [])[0] ?? null;
    }
}
