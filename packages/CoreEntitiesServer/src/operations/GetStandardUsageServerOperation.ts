import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    GetStandardUsageOperation,
    NOT_FOUND_REASON,
    type CitedDocumentUsage,
    type GetStandardUsageInput,
    type GetStandardUsageOutput,
    type StandardLineageUsage,
} from '@mj-biz-apps/credentialing-core';
import { OperationSupport } from './OperationSupport.js';

interface StandardRow {
    ID: string;
    ProgramVersionID: string;
    LineageKey: string;
    Code: string;
}

interface VersionRow {
    ID: string;
    ProgramID: string;
    Label: string;
}

interface IDRow {
    ID: string;
}

interface CitationRow {
    ID: string;
    EvidenceDocumentID: string;
}

interface DocumentRow {
    ID: string;
    DocumentRequirementID: string | null;
}

interface RequirementRow {
    ID: string;
    Name: string;
}

interface ObservationRow {
    ID: string;
    StandardID: string;
}

/**
 * Server body of `Credentialing.GetStandardUsage` (FRD FR-2.9): returns aggregate counts only for
 * one standard within the caller's organization (cited documents grouped by requirement name,
 * confirmed answers, and observation counts along the standard's lineage across versions).
 * Every read executes as the calling staff user under row-level security.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetStandardUsage)
export class GetStandardUsageServerOperation extends GetStandardUsageOperation {
    protected override async Authorize(_input: GetStandardUsageInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetStandardUsageInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetStandardUsageOutput> {
        if (input.StandardID == null || !IsValidUUID(input.StandardID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const rv = RunView.FromMetadataProvider(provider);
        const stdID = EscapeSQLString(input.StandardID);
        const stdRes = await rv.RunView<StandardRow>(
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: `ID = '${stdID}'`,
                Fields: ['ID', 'ProgramVersionID', 'LineageKey', 'Code'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!stdRes.Success) {
            throw new Error(`Reading standard failed: ${stdRes.ErrorMessage ?? 'unknown error'}`);
        }
        const standard = stdRes.Results[0];
        if (standard == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const verRes = await rv.RunView<VersionRow>(
            {
                EntityName: CredentialingEntity.ProgramVersion,
                ExtraFilter: `ID = '${EscapeSQLString(standard.ProgramVersionID)}'`,
                Fields: ['ID', 'ProgramID', 'Label'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!verRes.Success) {
            throw new Error(`Reading program version failed: ${verRes.ErrorMessage ?? 'unknown error'}`);
        }
        const version = verRes.Results[0];
        if (version == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const versionsView = GetStandardUsageServerOperation.view(CredentialingEntity.ProgramVersion, provider);
        const standardsView = GetStandardUsageServerOperation.view(CredentialingEntity.Standard, provider);
        const responsesView = GetStandardUsageServerOperation.view(CredentialingEntity.StandardResponse, provider);
        const citationsView = GetStandardUsageServerOperation.view(CredentialingEntity.ResponseCitation, provider);
        const docsView = GetStandardUsageServerOperation.view(CredentialingEntity.EvidenceDocument, provider);

        const programID = EscapeSQLString(version.ProgramID);
        const lineageKey = EscapeSQLString(standard.LineageKey);
        const versionsOfProgram = `SELECT pv.ID FROM ${versionsView} pv WHERE pv.ProgramID = '${programID}'`;
        const lineageStandardsSubquery = `SELECT s.ID FROM ${standardsView} s WHERE s.ProgramVersionID IN (${versionsOfProgram}) AND s.LineageKey = '${lineageKey}'`;
        const responsesOfStd = `SELECT r.ID FROM ${responsesView} r WHERE r.StandardID = '${stdID}'`;
        const citedDocsSubquery = `SELECT rc.EvidenceDocumentID FROM ${citationsView} rc WHERE rc.StandardResponseID IN (${responsesOfStd})`;

        const results = await rv.RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.ProgramVersion,
                    ExtraFilter: `ProgramID = '${programID}'`,
                    Fields: ['ID', 'ProgramID', 'Label'],
                    OrderBy: '__mj_CreatedAt ASC',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID IN (${versionsOfProgram}) AND LineageKey = '${lineageKey}'`,
                    Fields: ['ID', 'ProgramVersionID', 'LineageKey', 'Code'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.StandardResponse,
                    ExtraFilter: `StandardID = '${stdID}' AND Status = 'Confirmed'`,
                    Fields: ['ID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ResponseCitation,
                    ExtraFilter: `StandardResponseID IN (${responsesOfStd})`,
                    Fields: ['ID', 'EvidenceDocumentID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.EvidenceDocument,
                    ExtraFilter: `ID IN (${citedDocsSubquery})`,
                    Fields: ['ID', 'DocumentRequirementID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.DocumentRequirement,
                    ExtraFilter: `ID IN (SELECT ed.DocumentRequirementID FROM ${docsView} ed WHERE ed.ID IN (${citedDocsSubquery}) AND ed.DocumentRequirementID IS NOT NULL)`,
                    Fields: ['ID', 'Name'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewObservation,
                    ExtraFilter: `StandardID IN (${lineageStandardsSubquery}) AND EvaluationRunID IS NULL AND IsSuperseded = 0 AND ParentObservationID IS NULL`,
                    Fields: ['ID', 'StandardID'],
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
            ],
            user,
        );

        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Reading standard usage failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }

        const versions = results[0].Results as VersionRow[];
        const lineageStandards = results[1].Results as StandardRow[];
        const confirmedRows = results[2].Results as IDRow[];
        const citations = results[3].Results as CitationRow[];
        const docs = results[4].Results as DocumentRow[];
        const requirements = results[5].Results as RequirementRow[];
        const observations = results[6].Results as ObservationRow[];

        const reqNameByID = new Map(requirements.map((r) => [r.ID.toLowerCase(), r.Name]));
        const reqIDByDocID = new Map(docs.map((d) => [d.ID.toLowerCase(), d.DocumentRequirementID]));

        const countsByRequirement = new Map<string, { RequirementName: string | null; Count: number }>();
        for (const c of citations) {
            const reqID = reqIDByDocID.get(c.EvidenceDocumentID.toLowerCase()) ?? null;
            const reqName = reqID != null ? (reqNameByID.get(reqID.toLowerCase()) ?? null) : null;
            const bucketKey = reqName ?? '\0unlinked';
            const existing = countsByRequirement.get(bucketKey);
            if (existing != null) {
                existing.Count++;
            } else {
                countsByRequirement.set(bucketKey, { RequirementName: reqName, Count: 1 });
            }
        }
        const citedDocuments: CitedDocumentUsage[] = [...countsByRequirement.values()].sort((a, b) => {
            if (b.Count !== a.Count) return b.Count - a.Count;
            if (a.RequirementName == null && b.RequirementName == null) return 0;
            if (a.RequirementName == null) return 1;
            if (b.RequirementName == null) return -1;
            return a.RequirementName.localeCompare(b.RequirementName);
        });

        const obsCountByStdID = new Map<string, number>();
        for (const obs of observations) {
            const key = obs.StandardID.toLowerCase();
            obsCountByStdID.set(key, (obsCountByStdID.get(key) ?? 0) + 1);
        }

        const stdByVersionID = new Map(lineageStandards.map((s) => [s.ProgramVersionID.toLowerCase(), s]));
        const lineage: StandardLineageUsage[] = [];
        for (const ver of versions) {
            const s = stdByVersionID.get(ver.ID.toLowerCase());
            if (s == null) continue;
            lineage.push({
                VersionLabel: ver.Label,
                Code: s.Code,
                Observations: obsCountByStdID.get(s.ID.toLowerCase()) ?? 0,
            });
        }

        return {
            CitedDocuments: citedDocuments,
            ConfirmedAnswers: confirmedRows.length,
            Lineage: lineage,
        };
    }

    private static view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`GetStandardUsage requires entity ${entityName}.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
