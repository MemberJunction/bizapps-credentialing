import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { EscapeSQLString } from '@memberjunction/global';
import { CredentialingEntity, type ApplicationKind } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingApplicationStandardScopeEntity,
    mjBizAppsCredentialingStandardResponseEntity,
} from '@mj-biz-apps/credentialing-entities';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { DurableSteps } from '../hooks/HookTriggers.js';
import { InvitationSupport, type IDRow } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

/** The application to create: a first application, or a renewal of the cycle `CycleID`. */
export interface DraftApplicationSpec {
    SubjectID: string;
    ProgramVersionID: string;
    /** The renewal cycle the application renews; null (or absent) for a first application. */
    CycleID?: string | null;
    /** Application kind (`Initial`, `Renewal`, or a follow-up kind); defaults from `CycleID`. */
    Kind?: ApplicationKind;
    /** Scoped standard IDs on follow-up applications; creates scope rows and limits Empty responses. */
    ScopedStandardIDs?: readonly string[] | null;
    /** Intake FormResponseID that originated this Draft application, when created via anonymous intake. */
    IntakeFormResponseID?: string | null;
    /** Optional override user used when creating child scope/empty-response rows (e.g. SystemUser under narrow runner grants). */
    ResponseUser?: UserInfo;
}

/**
 * Creates a Draft application with one `Empty` response per standard of its version, inside the
 * caller's operation write (`scope`), saved as `user`. Shared by the applicant invitation (B2) and
 * the renewal sweep (review plan Task 15), so a renewal starts exactly as an invited application does,
 * plus `IsRenewal` and `CycleID`. Every path that creates an application (invitation, intake, renewal, follow-up)
 * comes through here, so here the reconcile of its spaces is enqueued.
 */
export class ApplicationCreation {
    public static async CreateDraft(
        spec: DraftApplicationSpec,
        provider: IMetadataProvider,
        user: UserInfo,
        scope: OperationWriteScope,
    ): Promise<mjBizAppsCredentialingApplicationEntity> {
        const application = await OperationSupport.NewRecord<mjBizAppsCredentialingApplicationEntity>(provider, CredentialingEntity.Application, user);
        application.SubjectID = spec.SubjectID;
        application.ProgramVersionID = spec.ProgramVersionID;
        application.Status = 'Draft';
        application.IsHistorical = false;
        if (spec.IntakeFormResponseID !== undefined) {
            application.IntakeFormResponseID = spec.IntakeFormResponseID;
        }
        if (spec.CycleID != null) {
            application.CycleID = spec.CycleID;
            application.IsRenewal = true;
            application.Kind = spec.Kind ?? 'Renewal';
        } else if (spec.Kind != null) {
            application.Kind = spec.Kind;
            application.IsRenewal = spec.Kind === 'Renewal';
        }
        await scope.Save(application);
        scope.CacheParentSubject(CredentialingEntity.Application, application.ID, spec.SubjectID);
        const childUser = spec.ResponseUser ?? user;
        await ApplicationCreation.writeScopeRows(application.ID, spec.SubjectID, spec.ScopedStandardIDs, provider, childUser, scope);
        await ApplicationCreation.createEmptyResponses(
            application.ID,
            spec.ProgramVersionID,
            spec.SubjectID,
            spec.ScopedStandardIDs ?? null,
            provider,
            childUser,
            scope,
        );
        // Reads follow seats: the reconcile owns the application space's seats from Draft on (its first reader seats
        // were written by the application's own save, collaboration/InitialReaderSeats.ts).
        await DurableSteps.Enqueue(scope, 'Credentialing: Reconcile Team Spaces', { ApplicationID: application.ID });
        return application;
    }

    private static async writeScopeRows(
        applicationID: string,
        subjectID: string,
        scopedStandardIDs: readonly string[] | null | undefined,
        provider: IMetadataProvider,
        user: UserInfo,
        scope: OperationWriteScope,
    ): Promise<void> {
        if (scopedStandardIDs == null || scopedStandardIDs.length === 0) {
            return;
        }
        const seen = new Set<string>();
        for (const standardID of scopedStandardIDs) {
            const key = standardID.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            const row = await OperationSupport.NewRecord<mjBizAppsCredentialingApplicationStandardScopeEntity>(
                provider,
                CredentialingEntity.ApplicationStandardScope,
                user,
            );
            row.ApplicationID = applicationID;
            row.SubjectID = subjectID;
            row.StandardID = standardID;
            await scope.Save(row);
        }
    }

    private static async createEmptyResponses(
        applicationID: string,
        versionID: string,
        subjectID: string,
        scopedStandardIDs: readonly string[] | null,
        provider: IMetadataProvider,
        user: UserInfo,
        scope: OperationWriteScope,
    ): Promise<void> {
        const [standards] = await InvitationSupport.Read<IDRow>(
            [
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ProgramVersionID = '${EscapeSQLString(versionID)}'`,
                    Fields: ['ID'],
                    OrderBy: 'Sequence, Code',
                    ResultType: 'simple',
                },
            ],
            provider,
            user,
            'version standards',
        );
        const scopedSet = scopedStandardIDs != null ? new Set(scopedStandardIDs.map((id) => id.toLowerCase())) : null;
        for (const standard of standards) {
            if (scopedSet != null && !scopedSet.has(standard.ID.toLowerCase())) {
                continue;
            }
            const response = await OperationSupport.NewRecord<mjBizAppsCredentialingStandardResponseEntity>(
                provider,
                CredentialingEntity.StandardResponse,
                user,
            );
            response.ApplicationID = applicationID;
            response.StandardID = standard.ID;
            response.SubjectID = subjectID;
            response.Status = 'Empty';
            response.AuthorType = 'Human';
            await scope.Save(response);
        }
    }
}
