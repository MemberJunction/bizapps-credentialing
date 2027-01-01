import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    GetOrganizationTemplatesOperation,
    LetterFrame,
    type GetOrganizationTemplatesInput,
    type GetOrganizationTemplatesOutput,
    type OrganizationTemplateKind,
    type OrganizationTemplateView,
} from '@mj-biz-apps/credentialing-core';
import { InvitationSupport } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { IsoStringOrNull } from './PipelineSupport.js';

interface RawTemplateRow {
    Kind: OrganizationTemplateKind;
    Body: string;
    __mj_UpdatedAt: Date | string;
}

/** Default frame and placeholder metadata for each template kind. */
export function TemplateDefaultsForKind(kind: OrganizationTemplateKind): {
    DefaultBody: string;
    AllowedPlaceholders: readonly string[];
} {
    if (kind === 'Certificate') {
        return {
            DefaultBody: LetterFrame.DefaultCertificateTemplate,
            AllowedPlaceholders: LetterFrame.AllowedCertificatePlaceholders,
        };
    }
    return {
        DefaultBody: LetterFrame.DefaultTemplate,
        AllowedPlaceholders: LetterFrame.AllowedLetterPlaceholders,
    };
}

/**
 * Loads the decision letter and certificate templates for one accrediting organization (staff only).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetOrganizationTemplates)
export class GetOrganizationTemplatesServerOperation extends GetOrganizationTemplatesOperation {
    protected override async Authorize(_input: GetOrganizationTemplatesInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetOrganizationTemplatesInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetOrganizationTemplatesOutput> {
        const org = await InvitationSupport.LoadStaffOrganization(input.AccreditingOrganizationID, provider, user);
        const res = await RunView.FromMetadataProvider(provider).RunView<RawTemplateRow>(
            {
                EntityName: CredentialingEntity.OrganizationTemplate,
                ExtraFilter: `AccreditingOrganizationID = '${EscapeSQLString(org.ID)}'`,
                Fields: ['Kind', 'Body', '__mj_UpdatedAt'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!res.Success) {
            throw new Error(`Loading organization templates failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const byKind = new Map((res.Results ?? []).map((row) => [row.Kind, row]));
        const kinds: readonly OrganizationTemplateKind[] = ['Decision Letter', 'Certificate'];
        const templates: OrganizationTemplateView[] = kinds.map((kind) => {
            const defaults = TemplateDefaultsForKind(kind);
            const row = byKind.get(kind);
            return {
                Kind: kind,
                Body: row?.Body ?? defaults.DefaultBody,
                DefaultBody: defaults.DefaultBody,
                IsCustom: row != null,
                AllowedPlaceholders: defaults.AllowedPlaceholders,
                UpdatedAt: row != null ? IsoStringOrNull(row.__mj_UpdatedAt) : null,
            };
        });
        return { Templates: templates };
    }
}
