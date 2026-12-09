import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_APPLICANT_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    SubmitReportResponseOperation,
    TeamReportRules,
    type SubmitReportResponseInput,
    type SubmitReportResponseOutput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingReportResponseEntity } from '@mj-biz-apps/credentialing-entities';
import { DocumentFreeze } from '../evidence/DocumentFreeze.js';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SubjectAccess } from '../guards/SubjectAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { Notifications } from '../notify/Notifications.js';
import { OperationSupport } from './OperationSupport.js';
import { PipelineSeams } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

interface ReleasedReportRow {
    ID: string;
}

interface ExistingResponseRow {
    ID: string;
}

interface EvidenceRow {
    ID: string;
    FileName: string;
    Status: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.SubmitReportResponse)
export class SubmitReportResponseServerOperation extends SubmitReportResponseOperation {
    protected override async Authorize(_input: SubmitReportResponseInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_APPLICANT_ROLE);
    }

    protected override async InternalExecute(
        input: SubmitReportResponseInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SubmitReportResponseOutput> {
        if (input.ApplicationID == null || !IsValidUUID(input.ApplicationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const uniqueDocIDs = this.deduplicateValidIds(input.DocumentIDs);

        const initial = await SubjectAccess.Application(input.ApplicationID, provider, user);
        if ((await SubjectAccess.ActorFor(user, initial.Subject, provider)) !== 'Applicant') {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (initial.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initial.Application.ID, provider, user);

            const fresh = await SubjectAccess.Application(input.ApplicationID, provider, user);
            if (fresh.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const system = SystemUser.Get('Loading released team report for applicant response');
            const reportRes = await RunView.FromMetadataProvider(provider).RunView<ReleasedReportRow>(
                {
                    EntityName: CredentialingEntity.TeamReport,
                    ExtraFilter: `ApplicationID = '${EscapeSQLString(fresh.Application.ID)}' AND Status = 'Released'`,
                    Fields: ['ID'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                system,
            );
            if (!reportRes.Success) {
                throw new Error(`Loading released team report failed: ${reportRes.ErrorMessage ?? 'unknown error'}`);
            }
            const [releasedReport] = reportRes.Results ?? [];

            let existingResponse: ExistingResponseRow | null = null;
            if (releasedReport != null) {
                const respRes = await RunView.FromMetadataProvider(provider).RunView<ExistingResponseRow>(
                    {
                        EntityName: CredentialingEntity.ReportResponse,
                        ExtraFilter: `TeamReportID = '${EscapeSQLString(releasedReport.ID)}'`,
                        Fields: ['ID'],
                        MaxRows: 1,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                    system,
                );
                if (!respRes.Success) {
                    throw new Error(`Checking existing report response failed: ${respRes.ErrorMessage ?? 'unknown error'}`);
                }
                existingResponse = (respRes.Results ?? [])[0] ?? null;
            }

            const bodyText = typeof input.Body === 'string' ? input.Body : '';
            RequireRule(
                TeamReportRules.CanRespond(
                    fresh.Application.Status,
                    releasedReport != null,
                    existingResponse != null,
                    bodyText,
                ),
            );

            const documentNames = await this.validateDocuments(
                uniqueDocIDs,
                fresh.Subject.ID,
                provider,
                user,
            );

            const now = PipelineSeams.Now();
            const response = await OperationSupport.NewRecord<mjBizAppsCredentialingReportResponseEntity>(
                provider,
                CredentialingEntity.ReportResponse,
                system,
            );
            response.TeamReportID = releasedReport.ID;
            response.ApplicationID = fresh.Application.ID;
            response.SubjectID = fresh.Subject.ID;
            response.Body = bodyText.trim();
            response.SubmittedByUserID = user.ID;
            response.SubmittedAt = now;
            await scope.Save(response);
            scope.CacheParentSubject(CredentialingEntity.ReportResponse, response.ID, fresh.Subject.ID);

            await DocumentFreeze.FreezeForResponse(response.ID, uniqueDocIDs, {
                Scope: scope,
                ApplicationID: fresh.Application.ID,
                SubjectID: fresh.Subject.ID,
                Now: now,
                Provider: provider,
                User: user,
            });

            await Notifications.Queue(scope, {
                Kind: 'Response received',
                ApplicationID: fresh.Application.ID,
                ActorUserID: user.ID,
                ReportResponseID: response.ID,
            });

            return {
                SubmittedAt: now.toISOString(),
                DocumentNames: documentNames,
            };
        });
    }

    private deduplicateValidIds(raw: readonly string[] | null | undefined): string[] {
        if (!Array.isArray(raw)) {
            return [];
        }
        const seen = new Set<string>();
        const ids: string[] = [];
        for (const item of raw) {
            if (typeof item !== 'string' || !IsValidUUID(item.trim())) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            const trimmed = item.trim();
            const key = trimmed.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                ids.push(trimmed);
            }
        }
        return ids;
    }

    private async validateDocuments(
        docIDs: readonly string[],
        subjectID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<string[]> {
        if (docIDs.length === 0) {
            return [];
        }
        const inList = docIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
        const res = await RunView.FromMetadataProvider(provider).RunView<EvidenceRow>(
            {
                EntityName: CredentialingEntity.EvidenceDocument,
                ExtraFilter: `ID IN (${inList}) AND SubjectID = '${EscapeSQLString(subjectID)}'`,
                Fields: ['ID', 'FileName', 'Status'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Validating response documents failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const byID = new Map((res.Results ?? []).map((r) => [r.ID.toLowerCase(), r]));
        const names: string[] = [];
        for (const id of docIDs) {
            const doc = byID.get(id.toLowerCase());
            if (doc == null) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (doc.Status === 'Superseded') {
                OperationSupport.Refuse(
                    'Superseded documents cannot be attached to a response. Choose the current version instead.',
                );
            }
            names.push(doc.FileName);
        }
        return names;
    }
}
