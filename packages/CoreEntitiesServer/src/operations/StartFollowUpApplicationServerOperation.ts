import { BaseRemotableOperation, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    FollowUpRules,
    NOT_FOUND_REASON,
    StartFollowUpApplicationOperation,
    type StartFollowUpApplicationInput,
    type StartFollowUpApplicationOutput,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingDecisionConditionEntity,
    mjBizAppsCredentialingProgramVersionEntity,
} from '@mj-biz-apps/credentialing-entities';
import { CredentialAccess } from '../decisions/CredentialSupport.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { Notifications } from '../notify/Notifications.js';
import { ApplicationCreation } from './ApplicationCreation.js';
import { OperationSupport } from './OperationSupport.js';

interface RawConditionStandardRow {
    DecisionConditionID: string;
    StandardLineageKey: string;
}

interface RawStandardRow {
    ID: string;
    SectionID: string;
    LineageKey: string;
}

interface RawSectionRow {
    ID: string;
}

function sqlIn(ids: readonly string[]): string {
    return [...new Set(ids)].map((id) => `'${EscapeSQLString(id)}'`).join(', ');
}

function assertUuidList(ids: readonly string[]): void {
    for (const id of ids) {
        if (!IsValidUUID(id)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
    }
}

async function readSimple<T>(provider: IMetadataProvider, user: UserInfo, params: RunViewParams, context: string): Promise<T[]> {
    const [res] = await RunView.FromMetadataProvider(provider).RunViews<T>([params], user);
    if (!res?.Success) {
        throw new Error(`Reading ${context} failed: ${res?.ErrorMessage ?? 'unknown'}`);
    }
    return res.Results ?? [];
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.StartFollowUpApplication)
export class StartFollowUpApplicationServerOperation extends StartFollowUpApplicationOperation {
    protected override async Authorize(_input: StartFollowUpApplicationInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: StartFollowUpApplicationInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<StartFollowUpApplicationOutput> {
        if (!IsValidUUID(input.CredentialID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (!FollowUpRules.IsFollowUpKind(input.Kind)) {
            OperationSupport.Refuse('Choose Monitoring Report, Interim Report, or Substantive Change.');
        }
        assertUuidList(input.ConditionIDs);
        assertUuidList(input.SectionIDs);

        const before = await CredentialAccess.Load(input.CredentialID, provider, user);
        if (!before.IsStaff) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(before.Subject.ID, provider, user);
            await AuthoringLock.ForCredential(before.Credential.ID, provider, user);

            const fresh = await CredentialAccess.Load(before.Credential.ID, provider, user);
            if (!fresh.IsStaff) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const credential = fresh.Credential;

            const system = SystemUser.Get('Starting follow-up application');
            const conditions =
                input.ConditionIDs.length > 0
                    ? await this.loadConditions(credential.SubjectID, input.ConditionIDs, provider, system)
                    : [];

            const refusal = FollowUpRules.ValidateStart({
                CredentialStatus: credential.Status,
                Kind: input.Kind,
                ConditionIDs: input.ConditionIDs,
                SectionIDs: input.SectionIDs,
                Conditions: conditions.map((c) => ({
                    ID: c.ID,
                    MonitoringApplicationID: c.MonitoringApplicationID,
                    Status: c.Status,
                })),
            });
            if (refusal != null) {
                OperationSupport.Refuse(refusal);
            }

            if (conditions.length > 0) {
                await this.assertConditionsBelongToProgram(conditions, credential.ProgramID, provider, system);
            }

            const activeVersions = await readSimple<mjBizAppsCredentialingProgramVersionEntity>(
                provider,
                user,
                {
                    EntityName: CredentialingEntity.ProgramVersion,
                    ExtraFilter: `ProgramID = '${EscapeSQLString(credential.ProgramID)}' AND Status = 'Active'`,
                    ResultType: 'simple',
                    MaxRows: 1,
                },
                'active program version',
            );
            const activeVersion = activeVersions[0];
            if (activeVersion == null) {
                OperationSupport.Refuse('There is no active program version for this credential.');
            }

            const [sections, standards, condStandards] = await this.loadVersionAndConditionStandards(
                activeVersion.ID,
                input.ConditionIDs,
                provider,
                system,
            );
            if (input.Kind !== 'Monitoring Report') {
                const validSections = new Set(sections.map((s) => s.ID.toLowerCase()));
                for (const sectionID of input.SectionIDs) {
                    if (!validSections.has(sectionID.toLowerCase())) {
                        OperationSupport.Refuse(NOT_FOUND_REASON);
                    }
                }
            }

            const scopedStandardIDs = FollowUpRules.ScopeStandards(
                input.Kind,
                condStandards.map((cs) => cs.StandardLineageKey),
                input.SectionIDs,
                standards,
            );
            if (input.Kind !== 'Monitoring Report' && scopedStandardIDs.length === 0) {
                OperationSupport.Refuse('The selected sections contain no standards.');
            }

            const application = await ApplicationCreation.CreateDraft(
                {
                    SubjectID: credential.SubjectID,
                    ProgramVersionID: activeVersion.ID,
                    Kind: input.Kind,
                    ScopedStandardIDs: scopedStandardIDs,
                },
                provider,
                user,
                scope,
            );

            if (input.Kind === 'Monitoring Report') {
                for (const cond of conditions) {
                    scope.CacheParentSubject(CredentialingEntity.Decision, cond.DecisionID, credential.SubjectID);
                    cond.MonitoringApplicationID = application.ID;
                    await scope.Save(cond);
                }
            }

            await Notifications.Queue(scope, {
                Kind: 'Follow-up requested',
                ApplicationID: application.ID,
                ActorUserID: user.ID,
                FollowUpKind: input.Kind,
            });

            return { ApplicationID: application.ID };
        });
    }

    private async assertConditionsBelongToProgram(
        conditions: readonly mjBizAppsCredentialingDecisionConditionEntity[],
        programID: string,
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<void> {
        const decisionIds = conditions.map((c) => c.DecisionID);
        const decisions = await readSimple<{ ID: string; ApplicationID: string }>(
            provider,
            system,
            {
                EntityName: CredentialingEntity.Decision,
                ExtraFilter: `ID IN (${sqlIn(decisionIds)})`,
                Fields: ['ID', 'ApplicationID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            'condition decisions',
        );
        const appIds = decisions.map((d) => d.ApplicationID);
        const apps =
            appIds.length > 0
                ? await readSimple<{ ID: string; ProgramVersionID: string }>(
                      provider,
                      system,
                      {
                          EntityName: CredentialingEntity.Application,
                          ExtraFilter: `ID IN (${sqlIn(appIds)})`,
                          Fields: ['ID', 'ProgramVersionID'],
                          IgnoreMaxRows: true,
                          SkipTotalRowCount: true,
                          ResultType: 'simple',
                      },
                      'condition applications',
                  )
                : [];
        const versionIds = apps.map((a) => a.ProgramVersionID);
        const versions =
            versionIds.length > 0
                ? await readSimple<{ ID: string; ProgramID: string }>(
                      provider,
                      system,
                      {
                          EntityName: CredentialingEntity.ProgramVersion,
                          ExtraFilter: `ID IN (${sqlIn(versionIds)})`,
                          Fields: ['ID', 'ProgramID'],
                          IgnoreMaxRows: true,
                          SkipTotalRowCount: true,
                          ResultType: 'simple',
                      },
                      'condition versions',
                  )
                : [];
        const programByVer = new Map(versions.map((v) => [v.ID.toLowerCase(), v.ProgramID]));
        const verByApp = new Map(apps.map((a) => [a.ID.toLowerCase(), a.ProgramVersionID]));
        const appByDec = new Map(decisions.map((d) => [d.ID.toLowerCase(), d.ApplicationID]));
        for (const cond of conditions) {
            const appId = appByDec.get(cond.DecisionID.toLowerCase());
            const verId = appId != null ? verByApp.get(appId.toLowerCase()) : undefined;
            const progId = verId != null ? programByVer.get(verId.toLowerCase()) : undefined;
            if (progId == null || progId.toLowerCase() !== programID.toLowerCase()) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
        }
    }

    private async loadConditions(
        subjectID: string,
        conditionIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<mjBizAppsCredentialingDecisionConditionEntity[]> {
        const res = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingDecisionConditionEntity>(
            {
                EntityName: CredentialingEntity.DecisionCondition,
                ExtraFilter: `ID IN (${sqlIn(conditionIDs)}) AND SubjectID = '${EscapeSQLString(subjectID)}'`,
                ResultType: 'entity_object',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(res.ErrorMessage || 'Could not load conditions.');
        }
        return res.Results ?? [];
    }

    private async loadVersionAndConditionStandards(
        versionID: string,
        conditionIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<[RawSectionRow[], RawStandardRow[], RawConditionStandardRow[]]> {
        const versionSql = EscapeSQLString(versionID);
        const queries: RunViewParams[] = [
            {
                EntityName: CredentialingEntity.Section,
                ExtraFilter: `ProgramVersionID = '${versionSql}'`,
                Fields: ['ID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: `ProgramVersionID = '${versionSql}'`,
                Fields: ['ID', 'SectionID', 'LineageKey'],
                OrderBy: 'Sequence ASC, Code ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ];
        if (conditionIDs.length > 0) {
            queries.push({
                EntityName: CredentialingEntity.DecisionConditionStandard,
                ExtraFilter: `DecisionConditionID IN (${sqlIn(conditionIDs)})`,
                Fields: ['DecisionConditionID', 'StandardLineageKey'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            });
        }
        const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(queries, system);
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(failed.ErrorMessage || 'Could not load follow-up scope standards.');
        }
        return [
            (results[0]?.Results ?? []) as RawSectionRow[],
            (results[1]?.Results ?? []) as RawStandardRow[],
            (results[2]?.Results ?? []) as RawConditionStandardRow[],
        ];
    }
}
