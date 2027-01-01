import { BaseRemotableOperation, CompositeKey, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CredentialingEntity,
    CredentialingOperation,
    MarkVisitInterviewReadOperation,
    NOT_FOUND_REASON,
    STALE_RECORD_REASON,
    VisitInterviewRules,
    type MarkVisitInterviewReadInput,
    type MarkVisitInterviewReadOutput,
    type VisitInterviewStatus,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitInterviewEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { IsUntrustedRecord, VisitInterviews } from '../visits/VisitInterviews.js';
import { OperationSupport } from './OperationSupport.js';
import { ParseDateOrNull, PipelineSeams } from './PipelineSupport.js';
import { RequireRule } from './ResponseWorkspaceHelper.js';

interface MarkReadLookupRow {
    ID: string;
    ApplicationID: string;
    ReviewTeamID: string;
    Status: VisitInterviewStatus;
    DueAt: Date | string;
    __mj_UpdatedAt: Date | string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.MarkVisitInterviewRead)
export class MarkVisitInterviewReadServerOperation extends MarkVisitInterviewReadOperation {
    protected override async Authorize(_input: MarkVisitInterviewReadInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        input: MarkVisitInterviewReadInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<MarkVisitInterviewReadOutput> {
        if (
            !IsUntrustedRecord(input) ||
            typeof input.SiteVisitInterviewID !== 'string' ||
            !IsValidUUID(input.SiteVisitInterviewID)
        ) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const system = SystemUser.Get('Reading site visit interview for MarkVisitInterviewRead');
        const lookupRes = await RunView.FromMetadataProvider(provider).RunView<MarkReadLookupRow>(
            {
                EntityName: CredentialingEntity.SiteVisitInterview,
                ExtraFilter: `ID = '${EscapeSQLString(input.SiteVisitInterviewID)}'`,
                Fields: ['ID', 'ApplicationID', 'ReviewTeamID', 'Status', 'DueAt', '__mj_UpdatedAt'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!lookupRes.Success) {
            throw new Error(`Loading site visit interview failed: ${lookupRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [beforeRow] = lookupRes.Results ?? [];
        if (beforeRow == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }

        const initialAccess = await VisitInterviews.RequireReadAccess(
            beforeRow.ApplicationID,
            provider,
            user,
            beforeRow.ReviewTeamID,
        );
        if (initialAccess.Access.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }

        const beforeUpdatedAt = ParseDateOrNull(beforeRow.__mj_UpdatedAt);
        const readings = await VisitInterviews.Readings([beforeRow], provider);
        const reading = readings.get(beforeRow.ID.toLowerCase()) ?? { State: 'Unknown', AnswersReference: null };
        const label = VisitInterviewRules.Label({
            Status: beforeRow.Status,
            State: reading.State,
            DueAt: ParseDateOrNull(beforeRow.DueAt) ?? new Date(Number.NaN),
            Now: PipelineSeams.Now(),
        });
        RequireRule(VisitInterviewRules.CanMarkRead(label));

        const readingRef = typeof reading.AnswersReference === 'string' ? reading.AnswersReference.trim() : '';
        const inputRef = typeof input.AnswersReference === 'string' ? input.AnswersReference.trim() : '';
        if (beforeUpdatedAt == null || readingRef.length === 0 || inputRef.length === 0 || readingRef !== inputRef) {
            OperationSupport.Refuse(STALE_RECORD_REASON);
        }

        await OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(initialAccess.Access.Subject.ID, provider, user);
            await AuthoringLock.ForApplication(initialAccess.Access.Application.ID, provider, user);

            const freshAccess = await VisitInterviews.RequireReadAccess(
                beforeRow.ApplicationID,
                provider,
                user,
                beforeRow.ReviewTeamID,
            );
            if (freshAccess.Access.Application.IsHistorical) {
                OperationSupport.Refuse(IMPORTED_RECORD_REASON);
            }

            const writer = freshAccess.Audience === 'Reviewer' ? system : user;
            const interview = await provider.GetEntityObject<mjBizAppsCredentialingSiteVisitInterviewEntity>(
                CredentialingEntity.SiteVisitInterview,
                writer,
            );
            if (!(await interview.InnerLoad(CompositeKey.FromID(beforeRow.ID)))) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }

            const freshUpdatedAt = ParseDateOrNull(interview.__mj_UpdatedAt);
            if (
                freshUpdatedAt == null ||
                freshUpdatedAt.getTime() !== beforeUpdatedAt.getTime() ||
                interview.Status !== 'Open'
            ) {
                OperationSupport.Refuse(STALE_RECORD_REASON);
            }

            interview.Status = 'Read';
            interview.ReadByUserID = user.ID;
            interview.ReadAt = PipelineSeams.Now();
            scope.CacheParentSubject(
                CredentialingEntity.Application,
                freshAccess.Access.Application.ID,
                freshAccess.Access.Subject.ID,
            );
            await scope.Save(interview);
        });

        return { Label: 'Read' };
    }
}
