import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { mjBizAppsCredentialingOrganizationTemplateEntity } from '@mj-biz-apps/credentialing-entities';
import { CredentialingOperation } from './OperationKeys.js';

/** Template kind derived from the generated `OrganizationTemplate` entity. */
export type OrganizationTemplateKind = mjBizAppsCredentialingOrganizationTemplateEntity['Kind'];

/** Staff view of an organization's template (or default frame when not customized). */
export interface OrganizationTemplateView {
    Kind: OrganizationTemplateKind;
    Body: string;
    DefaultBody: string;
    IsCustom: boolean;
    AllowedPlaceholders: readonly string[];
    UpdatedAt: string | null;
}

/** Input for `Credentialing.GetOrganizationTemplates`. */
export interface GetOrganizationTemplatesInput {
    AccreditingOrganizationID: string;
}

/** Output of `Credentialing.GetOrganizationTemplates`. */
export interface GetOrganizationTemplatesOutput {
    Templates: OrganizationTemplateView[];
}

/**
 * Loads the decision letter and certificate templates for one accrediting organization (staff only).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetOrganizationTemplates)
export class GetOrganizationTemplatesOperation extends BaseRemotableOperation<
    GetOrganizationTemplatesInput,
    GetOrganizationTemplatesOutput
> {
    public readonly OperationKey: string = CredentialingOperation.GetOrganizationTemplates;
}
