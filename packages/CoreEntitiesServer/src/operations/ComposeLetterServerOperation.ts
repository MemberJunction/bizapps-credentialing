import { BaseRemotableOperation, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    ComposeLetterOperation,
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    LetterFrame,
    type ComposeLetterInput,
    type ComposeLetterOutput,
} from '@mj-biz-apps/credentialing-core';
import { FormatLetterDate, LoadStaffDecisionAccess } from '../decisions/DecisionSupport.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { OperationSupport } from './OperationSupport.js';

interface RawIncludedRecRow {
    Body: string;
}

interface RawConditionLineRow {
    Body: string;
    DueOn: Date | string;
}

interface RawTemplateRow {
    Body: string;
}

/**
 * Composes plain-text letter content for a decision from the organization's `Decision Letter`
 * template (or `LetterFrame.DefaultTemplate`) through `CredentialingServices.Templates.Render`
 * with HTML auto-escaping off. Writes nothing to the database (FR-11.4).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ComposeLetter)
export class ComposeLetterServerOperation extends ComposeLetterOperation {
    protected override async Authorize(_input: ComposeLetterInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: ComposeLetterInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ComposeLetterOutput> {
        const { Decision, Access } = await LoadStaffDecisionAccess(input.DecisionID, provider, user);
        if (Decision.Outcome == null) {
            OperationSupport.Refuse('Choose an outcome for this decision.');
        }

        const rv = RunView.FromMetadataProvider(provider);
        const params: RunViewParams[] = [
            {
                EntityName: CredentialingEntity.Recommendation,
                ExtraFilter: `DecisionID = '${EscapeSQLString(Decision.ID)}' AND IsIncluded = 1`,
                Fields: ['Body'],
                OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.OrganizationTemplate,
                ExtraFilter: `AccreditingOrganizationID = '${EscapeSQLString(Access.Program.AccreditingOrganizationID)}' AND Kind = 'Decision Letter'`,
                Fields: ['Body'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.DecisionCondition,
                ExtraFilter: `DecisionID = '${EscapeSQLString(Decision.ID)}'`,
                Fields: ['Body', 'DueOn'],
                OrderBy: 'Sequence ASC, __mj_CreatedAt ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ];
        if (Decision.ProgramOutcomeID != null && IsValidUUID(Decision.ProgramOutcomeID)) {
            params.push({
                EntityName: CredentialingEntity.ProgramOutcome,
                ExtraFilter: `ID = '${EscapeSQLString(Decision.ProgramOutcomeID)}'`,
                Fields: ['Label'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            });
        }
        const results = await rv.RunViews<unknown>(params, user);
        const [recRes, tplRes, condRes, outcomeRes] = results;
        if (!recRes.Success || !tplRes.Success || !condRes.Success || (outcomeRes != null && !outcomeRes.Success)) {
            throw new Error(
                `Loading letter composition inputs failed: ${recRes.ErrorMessage || tplRes.ErrorMessage || condRes.ErrorMessage || outcomeRes?.ErrorMessage || 'unknown error'}`,
            );
        }

        const includedRecs = recRes.Results as RawIncludedRecRow[];
        const templateRow = (tplRes.Results as RawTemplateRow[])[0] ?? null;
        const conditionRows = (condRes.Results ?? []) as RawConditionLineRow[];
        const outcomeLabel = (outcomeRes?.Results as Array<{ Label: string }> | undefined)?.[0]?.Label ?? null;
        const templateText = templateRow?.Body ?? LetterFrame.DefaultTemplate;

        const formattedConditions = LetterFrame.FormatConditions(conditionRows, Decision.Conditions);
        const formattedRecommendations =
            includedRecs.length > 0
                ? [
                      'Recommendations:',
                      ...includedRecs.map((item, idx) => `${idx + 1}. ${item.Body.trim()}`),
                  ].join('\n')
                : '';

        const data: Record<string, unknown> = {
            OrganizationName: Access.Program.AccreditingOrganization,
            SubjectName: Access.Subject.DisplayName,
            ProgramName: Access.Program.Name,
            OutcomeWord: DecisionRules.OutcomeWord(Decision.Outcome, Access.Program.ProgramType, outcomeLabel),
            DecisionSentence: DecisionRules.DecisionSentence({
                Outcome: Decision.Outcome,
                ProgramType: Access.Program.ProgramType,
                ProgramName: Access.Program.Name,
                EffectiveDate: FormatLetterDate(Decision.EffectiveDate),
                OutcomeLabel: outcomeLabel,
            }),
            EffectiveDate: FormatLetterDate(Decision.EffectiveDate),
            Conditions: formattedConditions,
            Recommendations: formattedRecommendations,
            SignerName: Decision.SignerName ?? '',
            SignerTitle: Decision.SignerTitle ?? '',
        };

        let rendered: string;
        try {
            rendered = await CredentialingServices.Templates.Render(templateText, data);
        } catch (err: unknown) {
            OperationSupport.Refuse(
                `The decision letter template could not be rendered: ${err instanceof Error ? err.message : String(err)}`,
            );
        }

        return { LetterText: rendered.replace(/\n{3,}/g, '\n\n').trim() };
    }
}
