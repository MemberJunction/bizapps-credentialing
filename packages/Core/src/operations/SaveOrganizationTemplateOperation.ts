import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { OrganizationTemplateKind, OrganizationTemplateView } from './GetOrganizationTemplatesOperation.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input for `Credentialing.SaveOrganizationTemplate`. */
export interface SaveOrganizationTemplateInput {
    AccreditingOrganizationID: string;
    Kind: OrganizationTemplateKind;
    Body: string;
}

/**
 * Validates placeholders and renders sample data, then saves an organization's custom template (staff only).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveOrganizationTemplate)
export class SaveOrganizationTemplateOperation extends BaseRemotableOperation<
    SaveOrganizationTemplateInput,
    OrganizationTemplateView
> {
    public readonly OperationKey: string = CredentialingOperation.SaveOrganizationTemplate;
}
