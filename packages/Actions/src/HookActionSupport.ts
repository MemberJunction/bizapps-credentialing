import type { ActionParam, ActionResultSimple, RunActionParams } from '@memberjunction/actions-base';
import { CompositeKey, Metadata, RemoteOperationError, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID } from '@memberjunction/global';
import {
    CredentialingEntity,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    type ObservationSeverity,
    type ObservationType,
} from '@mj-biz-apps/credentialing-core';
import {
    ApplicationScopeSupport,
    OperationSupport,
    QuoteSql,
    RunSimpleViews,
    SystemUser,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingApplicationCheckEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCycleEntity,
    mjBizAppsCredentialingHookRunEntity,
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';

/** Allowed check result words on `ApplicationCheck`. */
export type CheckResult = mjBizAppsCredentialingApplicationCheckEntity['Result'];

/** One confirmed standard response included in {@link HookContext}. */
export interface HookContextAnswer {
    StandardCode: string;
    StandardText: string;
    ResponseText: string | null;
}

/** Credential summary returned when a hook run has no application (`On Issued` / `On Cycle Opened`). */
export interface HookContextCredential {
    ID: string;
    CredentialNumber: string;
    Status: string;
    IssuedOn: string | null;
    ExpiresOn: string | null;
    IssuingSource: string;
}

/** Application or credential context returned by `Credentialing: Get Hook Context`. */
export interface HookContext {
    ApplicationID: string | null;
    SubjectID: string;
    SubjectName: string;
    SubjectType: string;
    ProgramName: string;
    ProgramType: string;
    VersionLabel: string;
    Kind: string | null;
    StageCode: string | null;
    Credential?: HookContextCredential | null;
    Answers: HookContextAnswer[];
}

const VALID_RESULTS: ReadonlySet<CheckResult> = new Set<CheckResult>(['Passed', 'Failed', 'Needs Review']);
const VALID_OBSERVATION_TYPES: ReadonlySet<ObservationType> = new Set<ObservationType>([
    'Comment',
    'Discrepancy',
    'Finding',
    'Flag',
    'Recommendation',
]);
const VALID_SEVERITIES: ReadonlySet<ObservationSeverity> = new Set<ObservationSeverity>(['Low', 'Medium', 'High']);

function toIsoDateOnly(value: Date | string | null | undefined): string | null {
    if (value == null) return null;
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/**
 * Shared parameter parsing, context loading, and error formatting helpers for the
 * Credentialing hook Actions.
 */
export class HookActionSupport {
    /** Validates `Result` against `'Passed' | 'Failed' | 'Needs Review'`. */
    public static ParseResult(raw: unknown): CheckResult {
        if (typeof raw === 'string') {
            const trimmed = raw.trim() as CheckResult;
            if (VALID_RESULTS.has(trimmed)) {
                return trimmed;
            }
        }
        throw new RemoteOperationError(OPERATION_REFUSED, 'Result must be Passed, Failed or Needs Review.');
    }

    /** Validates `ObservationType` against the `ReviewObservation` CHECK set. */
    public static ParseObservationType(raw: unknown): ObservationType {
        if (typeof raw === 'string') {
            const trimmed = raw.trim() as ObservationType;
            if (VALID_OBSERVATION_TYPES.has(trimmed)) {
                return trimmed;
            }
        }
        throw new RemoteOperationError(
            OPERATION_REFUSED,
            'ObservationType must be Comment, Discrepancy, Finding, Flag or Recommendation.',
        );
    }

    /** Validates `Severity` against `'Low' | 'Medium' | 'High'`. */
    public static ParseSeverity(raw: unknown): ObservationSeverity {
        if (typeof raw === 'string') {
            const trimmed = raw.trim() as ObservationSeverity;
            if (VALID_SEVERITIES.has(trimmed)) {
                return trimmed;
            }
        }
        throw new RemoteOperationError(OPERATION_REFUSED, 'Severity must be Low, Medium or High.');
    }

    /** Reads the raw value of a parameter by case-insensitive name, or `undefined` when absent. */
    public static RawParam(params: RunActionParams, name: string): unknown {
        return params.Params.find((p) => p.Name.toLowerCase() === name.toLowerCase())?.Value;
    }

    /** Validates a required boolean parameter (accepts boolean or `'true'`/`'false'`). */
    public static ParseBoolean(raw: unknown, fieldName: string): boolean {
        if (typeof raw === 'boolean') {
            return raw;
        }
        if (typeof raw === 'string') {
            const normalized = raw.trim().toLowerCase();
            if (normalized === 'true') return true;
            if (normalized === 'false') return false;
        }
        throw new RemoteOperationError(OPERATION_REFUSED, `${fieldName} must be true or false.`);
    }

    /** Parses an optional normalized score in `[0, 1]`, returning `null` when absent or blank. */
    public static ParseOptionalScore(raw: unknown): number | null {
        if (raw == null) {
            return null;
        }
        if (typeof raw === 'string') {
            const trimmed = raw.trim();
            if (trimmed.length === 0) {
                return null;
            }
            const parsed = Number(trimmed);
            if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
                throw new RemoteOperationError(OPERATION_REFUSED, 'Score must be between 0 and 1.');
            }
            return parsed;
        }
        if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= 1) {
            return raw;
        }
        throw new RemoteOperationError(OPERATION_REFUSED, 'Score must be between 0 and 1.');
    }

    /** Reads a trimmed non-empty string parameter, or `null` when absent or blank. */
    public static OptionalStringParam(params: RunActionParams, name: string): string | null {
        const entry = params.Params.find((p) => p.Name.toLowerCase() === name.toLowerCase());
        if (entry?.Value == null) {
            return null;
        }
        const text = String(entry.Value).trim();
        return text.length > 0 ? text : null;
    }

    /** Reads a required trimmed string parameter, refusing with `missingMessage` if absent or blank. */
    public static RequiredStringParam(params: RunActionParams, name: string, missingMessage: string): string {
        const value = HookActionSupport.OptionalStringParam(params, name);
        if (value == null) {
            OperationSupport.Refuse(missingMessage);
        }
        return value;
    }

    /** Writes or replaces an output parameter on `params.Params`. */
    public static SetOutputParam(params: RunActionParams, name: string, value: unknown): void {
        const existing = params.Params.find((p) => p.Name.toLowerCase() === name.toLowerCase());
        if (existing) {
            existing.Value = value;
            if (existing.Type === 'Input') {
                existing.Type = 'Both';
            }
            return;
        }
        const param: ActionParam = { Name: name, Type: 'Output', Value: value };
        params.Params.push(param);
    }

    /** Returns the action's provider, falling back to the global `Metadata.Provider`. */
    public static ProviderFor(params: RunActionParams): IMetadataProvider {
        return params.Provider ?? Metadata.Provider;
    }

    /** Returns the calling user from `params`, refusing with `Record not found.` when missing. */
    public static CallerFor(params: RunActionParams): UserInfo {
        if (params.ContextUser == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return params.ContextUser;
    }

    /** Formats a caught refusal or unexpected error into an `ActionResultSimple`. */
    public static Failure(err: unknown, params: RunActionParams): ActionResultSimple {
        if (err instanceof RemoteOperationError) {
            return {
                Success: false,
                ResultCode: err.ResultCode,
                Message: err.message,
                Params: params.Params,
            };
        }
        return {
            Success: false,
            ResultCode: 'ERROR',
            Message: err instanceof Error ? err.message : String(err),
            Params: params.Params,
        };
    }

    /**
     * Loads the hook context for an already-authorized `Running` `HookRun` as `SystemUser`.
     * Returns only display fields and confirmed applicant answers — never reviewer, committee,
     * or staff identities.
     */
    public static async LoadHookContext(
        run: mjBizAppsCredentialingHookRunEntity,
        provider: IMetadataProvider,
    ): Promise<HookContext> {
        const system = SystemUser.Get('Reading credentialing hook context');
        const hook = await provider.GetEntityObject<mjBizAppsCredentialingProgramVersionHookEntity>(
            CredentialingEntity.ProgramVersionHook,
            system,
        );
        if (!(await hook.InnerLoad(CompositeKey.FromID(run.ProgramVersionHookID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const subject = await provider.GetEntityObject<mjBizAppsCredentialingSubjectEntity>(
            CredentialingEntity.Subject,
            system,
        );
        if (!(await subject.InnerLoad(CompositeKey.FromID(run.SubjectID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        if (run.ApplicationID != null) {
            const app = await provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
                CredentialingEntity.Application,
                system,
            );
            if (!(await app.InnerLoad(CompositeKey.FromID(run.ApplicationID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const version = await provider.GetEntityObject<mjBizAppsCredentialingProgramVersionEntity>(
                CredentialingEntity.ProgramVersion,
                system,
            );
            if (!(await version.InnerLoad(CompositeKey.FromID(app.ProgramVersionID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const program = await provider.GetEntityObject<mjBizAppsCredentialingProgramEntity>(
                CredentialingEntity.Program,
                system,
            );
            if (!(await program.InnerLoad(CompositeKey.FromID(version.ProgramID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const answers = await HookActionSupport.loadConfirmedAnswers(provider, system, app.ID, version.ID);
            return {
                ApplicationID: app.ID,
                SubjectID: subject.ID,
                SubjectName: subject.DisplayName,
                SubjectType: subject.SubjectType,
                ProgramName: program.Name,
                ProgramType: program.ProgramType,
                VersionLabel: version.Label,
                Kind: app.Kind,
                StageCode: hook.StageCode ?? app.Status,
                Answers: answers,
            };
        }

        const version = await provider.GetEntityObject<mjBizAppsCredentialingProgramVersionEntity>(
            CredentialingEntity.ProgramVersion,
            system,
        );
        if (!(await version.InnerLoad(CompositeKey.FromID(hook.ProgramVersionID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const program = await provider.GetEntityObject<mjBizAppsCredentialingProgramEntity>(
            CredentialingEntity.Program,
            system,
        );
        if (!(await program.InnerLoad(CompositeKey.FromID(version.ProgramID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const credential = await HookActionSupport.loadCredentialForRun(run, provider, system);
        return {
            ApplicationID: null,
            SubjectID: subject.ID,
            SubjectName: subject.DisplayName,
            SubjectType: subject.SubjectType,
            ProgramName: program.Name,
            ProgramType: program.ProgramType,
            VersionLabel: credential?.VersionLabel ?? version.Label,
            Kind: null,
            StageCode: hook.StageCode ?? null,
            Credential: credential
                ? {
                      ID: credential.ID,
                      CredentialNumber: credential.CredentialNumber,
                      Status: credential.Status,
                      IssuedOn: toIsoDateOnly(credential.IssuedOn),
                      ExpiresOn: toIsoDateOnly(credential.ExpiresOn),
                      IssuingSource: credential.IssuingSource,
                  }
                : null,
            Answers: [],
        };
    }

    /** Re-checks a `Running` `HookRun` inside a transaction lock and loads its hook & application. */
    public static async ReloadLockedApplicationRun(
        hookRunID: string,
        expectedApplicationID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<{
        Run: mjBizAppsCredentialingHookRunEntity & { ApplicationID: string };
        Hook: mjBizAppsCredentialingProgramVersionHookEntity;
        Application: mjBizAppsCredentialingApplicationEntity;
    }> {
        const run = await provider.GetEntityObject<mjBizAppsCredentialingHookRunEntity>(
            CredentialingEntity.HookRun,
            system,
        );
        if (!(await run.InnerLoad(CompositeKey.FromID(hookRunID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (run.Status !== 'Running' || run.ApplicationID == null || run.ApplicationID.toLowerCase() !== expectedApplicationID.toLowerCase()) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const hook = await provider.GetEntityObject<mjBizAppsCredentialingProgramVersionHookEntity>(
            CredentialingEntity.ProgramVersionHook,
            system,
        );
        if (!(await hook.InnerLoad(CompositeKey.FromID(run.ProgramVersionHookID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const app = await provider.GetEntityObject<mjBizAppsCredentialingApplicationEntity>(
            CredentialingEntity.Application,
            system,
        );
        if (!(await app.InnerLoad(CompositeKey.FromID(run.ApplicationID)))) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return {
            Run: run as mjBizAppsCredentialingHookRunEntity & { ApplicationID: string },
            Hook: hook,
            Application: app,
        };
    }

    /** Validates an optional UUID string, refusing with `Record not found.` when malformed. */
    public static RequireValidUuidOrNull(value: string | null): string | null {
        if (value == null) return null;
        if (!IsValidUUID(value)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return value;
    }

    private static async loadCredentialForRun(
        run: mjBizAppsCredentialingHookRunEntity,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<mjBizAppsCredentialingCredentialEntity | null> {
        let credentialID = run.CredentialID;
        if (credentialID == null && run.CycleID != null) {
            const cycle = await provider.GetEntityObject<mjBizAppsCredentialingCycleEntity>(
                CredentialingEntity.Cycle,
                system,
            );
            if (await cycle.InnerLoad(CompositeKey.FromID(run.CycleID))) {
                credentialID = cycle.CredentialID;
            }
        }
        if (credentialID == null) {
            return null;
        }
        const credential = await provider.GetEntityObject<mjBizAppsCredentialingCredentialEntity>(
            CredentialingEntity.Credential,
            system,
        );
        return (await credential.InnerLoad(CompositeKey.FromID(credentialID))) ? credential : null;
    }

    private static async loadConfirmedAnswers(
        provider: IMetadataProvider,
        system: UserInfo,
        applicationID: string,
        versionID: string,
    ): Promise<HookContextAnswer[]> {
        const ver = `'${QuoteSql(versionID)}'`;
        const app = `'${QuoteSql(applicationID)}'`;
        const [apps, sections, standards, responses] = (await RunSimpleViews(
            provider,
            system,
            [
                {
                    EntityName: CredentialingEntity.Application,
                    ExtraFilter: `ID = ${app}`,
                    Fields: ['ID', 'Kind'],
                    MaxRows: 1,
                    ResultType: 'simple',
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.Section,
                    ExtraFilter: `ProgramVersionID = ${ver}`,
                    Fields: ['ID', 'Sequence'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID = ${ver}`,
                    Fields: ['ID', 'SectionID', 'Code', 'Statement', 'Sequence'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
                {
                    EntityName: CredentialingEntity.StandardResponse,
                    ExtraFilter: `ApplicationID = ${app} AND Status = 'Confirmed'`,
                    Fields: ['StandardID', 'ResponseText'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
            ],
            'HookActionSupport.ConfirmedAnswers',
        )) as [
            Array<{ ID: string; Kind: mjBizAppsCredentialingApplicationEntity['Kind'] }>,
            Array<{ ID: string; Sequence: number }>,
            Array<{ ID: string; SectionID: string; Code: string; Statement: string; Sequence: number }>,
            Array<{ StandardID: string; ResponseText: string | null }>,
        ];

        const scoped = await ApplicationScopeSupport.LoadScopedStandardIDs(
            applicationID,
            apps[0]?.Kind ?? 'Initial',
            provider,
        );
        const sectionSeq = new Map(sections.map((s) => [s.ID.toLowerCase(), s.Sequence]));
        const responseByStd = new Map(responses.map((r) => [r.StandardID.toLowerCase(), r.ResponseText]));

        return standards
            .filter((std) => (scoped == null || scoped.has(std.ID.toLowerCase())) && responseByStd.has(std.ID.toLowerCase()))
            .sort((a, b) => {
                const secDiff = (sectionSeq.get(a.SectionID.toLowerCase()) ?? 0) - (sectionSeq.get(b.SectionID.toLowerCase()) ?? 0);
                return secDiff !== 0 ? secDiff : a.Sequence - b.Sequence;
            })
            .map((std) => ({
                StandardCode: std.Code,
                StandardText: std.Statement,
                ResponseText: responseByStd.get(std.ID.toLowerCase()) ?? null,
            }));
    }
}
