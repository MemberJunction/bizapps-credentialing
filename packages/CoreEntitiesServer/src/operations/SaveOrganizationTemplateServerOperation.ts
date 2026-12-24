import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    RequiredTextRule,
    SaveOrganizationTemplateOperation,
    type OrganizationTemplateKind,
    type OrganizationTemplateView,
    type SaveOrganizationTemplateInput,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingOrganizationTemplateEntity } from '@mj-biz-apps/credentialing-entities';
import { SampleDataForTemplateKind } from '../decisions/DecisionSupport.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { TemplateDefaultsForKind } from './GetOrganizationTemplatesServerOperation.js';
import { InvitationSupport } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';
import { IsoStringOrNull } from './PipelineSupport.js';

const VALID_KINDS: ReadonlySet<string> = new Set<OrganizationTemplateKind>(['Decision Letter', 'Certificate']);

/**
 * Validates placeholder names (`This template uses {name}, which is not available.`) and test-renders
 * sample data through `CredentialingServices.Templates` before saving an organization template (staff only).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.SaveOrganizationTemplate)
export class SaveOrganizationTemplateServerOperation extends SaveOrganizationTemplateOperation {
    protected override async Authorize(_input: SaveOrganizationTemplateInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: SaveOrganizationTemplateInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<OrganizationTemplateView> {
        const initialOrg = await InvitationSupport.LoadStaffOrganization(input.AccreditingOrganizationID, provider, user);
        if (!VALID_KINDS.has(input.Kind)) {
            OperationSupport.Refuse('Choose Decision Letter or Certificate.');
        }
        if (RequiredTextRule.IsBlank(input.Body)) {
            OperationSupport.Refuse('Enter the template text.');
        }

        const defaults = TemplateDefaultsForKind(input.Kind);
        const allowed = new Set(defaults.AllowedPlaceholders);
        const placeholders = CredentialingServices.Templates.PlaceholdersOf(input.Body);
        for (const name of placeholders) {
            if (!allowed.has(name)) {
                OperationSupport.Refuse(`This template uses ${name}, which is not available.`);
            }
        }

        try {
            await CredentialingServices.Templates.Render(input.Body, SampleDataForTemplateKind(input.Kind));
        } catch (err: unknown) {
            OperationSupport.Refuse(
                `This template could not be rendered: ${err instanceof Error ? err.message : String(err)}`,
            );
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForOrganization(initialOrg.ID, provider, user);
            const org = await InvitationSupport.LoadStaffOrganization(initialOrg.ID, provider, user);

            const res = await RunView.FromMetadataProvider(provider).RunView<mjBizAppsCredentialingOrganizationTemplateEntity>(
                {
                    EntityName: CredentialingEntity.OrganizationTemplate,
                    ExtraFilter: `AccreditingOrganizationID = '${EscapeSQLString(org.ID)}' AND Kind = '${EscapeSQLString(input.Kind)}'`,
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    ResultType: 'entity_object',
                },
                user,
            );
            if (!res.Success) {
                throw new Error(`Loading existing organization template failed: ${res.ErrorMessage ?? 'unknown error'}`);
            }

            let row = res.Results[0] ?? null;
            if (row == null) {
                row = await OperationSupport.NewRecord<mjBizAppsCredentialingOrganizationTemplateEntity>(
                    provider,
                    CredentialingEntity.OrganizationTemplate,
                    user,
                );
                row.AccreditingOrganizationID = org.ID;
                row.Kind = input.Kind;
            }
            row.Body = input.Body;
            await scope.Save(row);

            return {
                Kind: row.Kind,
                Body: row.Body,
                DefaultBody: defaults.DefaultBody,
                IsCustom: true,
                AllowedPlaceholders: defaults.AllowedPlaceholders,
                UpdatedAt: IsoStringOrNull(row.__mj_UpdatedAt),
            };
        });
    }
}
