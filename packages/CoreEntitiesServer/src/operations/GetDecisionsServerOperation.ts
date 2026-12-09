import { BaseRemotableOperation, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    GetDecisionsOperation,
    type ApplicationStatus,
    type DecisionListRow,
    type DecisionOutcome,
    type DecisionStatus,
    type GetDecisionsInput,
    type GetDecisionsOutput,
    type ProgramType,
} from '@mj-biz-apps/credentialing-core';
import { FormatDateOnlyIso } from '../decisions/DecisionProjection.js';
import { InvitationSupport } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { IsoStringOrNull, ParseDateOrNull } from './PipelineSupport.js';

const DECISIONS_PAGE_SIZE = 50;

interface RawDecisionRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    Status: DecisionStatus;
    ProgramOutcomeID: string | null;
    Outcome: DecisionOutcome | null;
    EffectiveDate: Date | string | null;
    ReturnedAt: Date | string | null;
    SignedAt: Date | string | null;
    __mj_UpdatedAt: Date | string;
}

interface RawOutcomeRow {
    ID: string;
    Label: string;
}

interface RawSubjectRow {
    ID: string;
    DisplayName: string;
}

interface RawAppRow {
    ID: string;
    ProgramVersionID: string;
    Status: ApplicationStatus;
    IsRenewal: boolean | number;
}

interface RawVersionRow {
    ID: string;
    ProgramID: string;
    Label: string;
}

interface RawProgramRow {
    ID: string;
    Name: string;
    ProgramType: ProgramType;
}

/**
 * Lists decisions by status (`Draft`, `With Executive`, `Signed`) for one accrediting organization,
 * paged at 50 (staff only).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDecisions)
export class GetDecisionsServerOperation extends GetDecisionsOperation {
    protected override async Authorize(_input: GetDecisionsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetDecisionsInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetDecisionsOutput> {
        const org = await InvitationSupport.LoadStaffOrganization(input.AccreditingOrganizationID, provider, user);
        const orgID = EscapeSQLString(org.ID);
        const subjectsView = this.view(CredentialingEntity.Subject, provider);
        const appsView = this.view(CredentialingEntity.Application, provider);

        const params: RunViewParams[] = [
            {
                EntityName: CredentialingEntity.Decision,
                ExtraFilter:
                    `SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${orgID}') ` +
                    `AND ApplicationID IN (SELECT a.ID FROM ${appsView} a WHERE a.IsHistorical = 0)`,
                Fields: [
                    'ID',
                    'ApplicationID',
                    'SubjectID',
                    'Status',
                    'ProgramOutcomeID',
                    'Outcome',
                    'EffectiveDate',
                    'ReturnedAt',
                    'SignedAt',
                    '__mj_UpdatedAt',
                ],
                OrderBy: '__mj_UpdatedAt DESC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Subject,
                ExtraFilter: `AccreditingOrganizationID = '${orgID}'`,
                Fields: ['ID', 'DisplayName'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Application,
                ExtraFilter:
                    `IsHistorical = 0 AND SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${orgID}')`,
                Fields: ['ID', 'ProgramVersionID', 'Status', 'IsRenewal'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `AccreditingOrganizationID = '${orgID}'`,
                Fields: ['ID', 'Name', 'ProgramType'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ProgramID IN (SELECT p.ID FROM ${this.view(CredentialingEntity.Program, provider)} p WHERE p.AccreditingOrganizationID = '${orgID}')`,
                Fields: ['ID', 'ProgramID', 'Label'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.ProgramOutcome,
                ExtraFilter: `ProgramID IN (SELECT p.ID FROM ${this.view(CredentialingEntity.Program, provider)} p WHERE p.AccreditingOrganizationID = '${orgID}')`,
                Fields: ['ID', 'Label'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ];

        const results = await RunView.FromMetadataProvider(provider).RunViews<unknown>(params, user);
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Loading decisions failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }

        const decisions = results[0].Results as RawDecisionRow[];
        const subjects = results[1].Results as RawSubjectRow[];
        const apps = results[2].Results as RawAppRow[];
        const programs = results[3].Results as RawProgramRow[];
        const versions = results[4].Results as RawVersionRow[];
        const outcomes = results[5].Results as RawOutcomeRow[];

        const subjectsByID = new Map(subjects.map((s) => [s.ID.toLowerCase(), s]));
        const appsByID = new Map(apps.map((a) => [a.ID.toLowerCase(), a]));
        const programsByID = new Map(programs.map((p) => [p.ID.toLowerCase(), p]));
        const versionsByID = new Map(versions.map((v) => [v.ID.toLowerCase(), v]));
        const outcomesByID = new Map(outcomes.map((o) => [o.ID.toLowerCase(), o]));

        const counts = { Draft: 0, WithExecutive: 0, Signed: 0 };
        for (const d of decisions) {
            if (d.Status === 'Draft') counts.Draft += 1;
            else if (d.Status === 'With Executive') counts.WithExecutive += 1;
            else if (d.Status === 'Signed') counts.Signed += 1;
        }

        const statusFilter = input.Status != null && input.Status !== 'All' ? input.Status : null;
        const filtered = (statusFilter != null ? decisions.filter((d) => d.Status === statusFilter) : decisions).sort(
            (a, b) => (ParseDateOrNull(b.__mj_UpdatedAt)?.getTime() ?? 0) - (ParseDateOrNull(a.__mj_UpdatedAt)?.getTime() ?? 0),
        );

        const total = filtered.length;
        const safePage = Math.max(1, Math.floor(Number.isFinite(input.Page) ? input.Page : 1));
        const offset = (safePage - 1) * DECISIONS_PAGE_SIZE;
        const page = filtered.slice(offset, offset + DECISIONS_PAGE_SIZE);

        const rows: DecisionListRow[] = page.map((d) => {
            const subject = subjectsByID.get(d.SubjectID.toLowerCase());
            const app = appsByID.get(d.ApplicationID.toLowerCase());
            const version = app != null ? versionsByID.get(app.ProgramVersionID.toLowerCase()) : undefined;
            const program = version != null ? programsByID.get(version.ProgramID.toLowerCase()) : undefined;
            const outcomeRow = d.ProgramOutcomeID != null ? outcomesByID.get(d.ProgramOutcomeID.toLowerCase()) : undefined;
            return {
                DecisionID: d.ID,
                ApplicationID: d.ApplicationID,
                SubjectName: subject?.DisplayName ?? 'Unknown subject',
                ProgramName: program?.Name ?? 'Unknown program',
                VersionLabel: version?.Label ?? '',
                IsRenewal: app?.IsRenewal === true || app?.IsRenewal === 1,
                ApplicationStatus: app?.Status ?? 'Committee',
                Status: d.Status,
                Outcome: d.Outcome ?? null,
                OutcomeWord:
                    d.Outcome != null && program != null
                        ? DecisionRules.OutcomeWord(d.Outcome, program.ProgramType, outcomeRow?.Label)
                        : d.Outcome ?? null,
                EffectiveDate: FormatDateOnlyIso(d.EffectiveDate),
                ReturnedAt: IsoStringOrNull(d.ReturnedAt),
                SignedAt: IsoStringOrNull(d.SignedAt),
                UpdatedAt: IsoStringOrNull(d.__mj_UpdatedAt) ?? '',
            };
        });

        return { Rows: rows, Total: total, Counts: counts };
    }

    private view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`GetDecisions needs entity ${entityName}, which is not registered.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
