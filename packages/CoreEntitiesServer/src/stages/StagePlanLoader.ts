import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID } from '@memberjunction/global';
import {
    CredentialingEntity,
    StagePlanRules,
    type DecisionMode,
    type OptionalStage,
    type StagePlan,
} from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';

interface RawVersionPlanRow {
    ID: string;
    DecisionMode: DecisionMode;
    AIPreReviewOnSubmit: boolean | number;
    FollowUpRequiresCommittee: boolean | number;
}

interface RawVersionStageRow {
    ProgramVersionID: string;
    StageCode: OptionalStage;
    WindowDays: number | null;
}

/**
 * Loads a program version's {@link StagePlan} from `ProgramVersion` and `ProgramVersionStage`.
 * Reads as the system user on the caller's `provider`, so it always sees uncommitted writes inside
 * an operation's transaction regardless of the caller's role permissions.
 */
export class StagePlanLoader {
    public static async ForVersion(
        versionID: string,
        provider: IMetadataProvider,
        _user: UserInfo,
    ): Promise<StagePlan> {
        if (!IsValidUUID(versionID)) {
            throw new Error(`Program version '${versionID}' is not a valid UUID.`);
        }
        const system = SystemUser.Get('Reading program version stage plan');
        const escapedID = EscapeSQLString(versionID);
        const [versionRes, stageRes] = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.ProgramVersion,
                    ExtraFilter: `ID = '${escapedID}'`,
                    Fields: ['ID', 'DecisionMode', 'AIPreReviewOnSubmit', 'FollowUpRequiresCommittee'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ProgramVersionStage,
                    ExtraFilter: `ProgramVersionID = '${escapedID}'`,
                    Fields: ['ProgramVersionID', 'StageCode', 'WindowDays'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        if (!versionRes?.Success || !stageRes?.Success) {
            const msg = versionRes?.ErrorMessage ?? stageRes?.ErrorMessage ?? 'unknown error';
            throw new Error(`Reading stage plan for version ${versionID} failed: ${msg}`);
        }
        const version = (versionRes.Results as RawVersionPlanRow[])[0];
        if (version == null) {
            throw new Error(`Program version ${versionID} was not found.`);
        }
        const stages = (stageRes.Results ?? []) as RawVersionStageRow[];
        return StagePlanRules.FromRows(stages, {
            DecisionMode: version.DecisionMode ?? 'Passive Window',
            AIPreReviewOnSubmit: Boolean(version.AIPreReviewOnSubmit),
            FollowUpRequiresCommittee: Boolean(version.FollowUpRequiresCommittee),
        });
    }

    public static ForApplication(
        app: { ProgramVersionID: string },
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<StagePlan> {
        return StagePlanLoader.ForVersion(app.ProgramVersionID, provider, user);
    }

    /** Batch-loads stage plans for a list of version IDs, keyed by lower-cased version ID. */
    public static async ForVersions(
        versionIDs: readonly string[],
        provider: IMetadataProvider,
        _user: UserInfo,
    ): Promise<Map<string, StagePlan>> {
        const uniqueIDs = [...new Set(versionIDs.filter((id) => IsValidUUID(id)).map((id) => id.toLowerCase()))];
        const plans = new Map<string, StagePlan>();
        if (uniqueIDs.length === 0) {
            return plans;
        }
        const system = SystemUser.Get('Reading program version stage plans');
        const idList = uniqueIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
        const [versionRes, stageRes] = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.ProgramVersion,
                    ExtraFilter: `ID IN (${idList})`,
                    Fields: ['ID', 'DecisionMode', 'AIPreReviewOnSubmit', 'FollowUpRequiresCommittee'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ProgramVersionStage,
                    ExtraFilter: `ProgramVersionID IN (${idList})`,
                    Fields: ['ProgramVersionID', 'StageCode', 'WindowDays'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        if (!versionRes?.Success || !stageRes?.Success) {
            const msg = versionRes?.ErrorMessage ?? stageRes?.ErrorMessage ?? 'unknown error';
            throw new Error(`Reading stage plans failed: ${msg}`);
        }
        const stagesByVersion = new Map<string, RawVersionStageRow[]>();
        for (const row of (stageRes.Results ?? []) as RawVersionStageRow[]) {
            const key = row.ProgramVersionID.toLowerCase();
            const list = stagesByVersion.get(key) ?? [];
            list.push(row);
            stagesByVersion.set(key, list);
        }
        for (const version of (versionRes.Results ?? []) as RawVersionPlanRow[]) {
            const key = version.ID.toLowerCase();
            plans.set(
                key,
                StagePlanRules.FromRows(stagesByVersion.get(key) ?? [], {
                    DecisionMode: version.DecisionMode ?? 'Passive Window',
                    AIPreReviewOnSubmit: Boolean(version.AIPreReviewOnSubmit),
                    FollowUpRequiresCommittee: Boolean(version.FollowUpRequiresCommittee),
                }),
            );
        }
        return plans;
    }
}
