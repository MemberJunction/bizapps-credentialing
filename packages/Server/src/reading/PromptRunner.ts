import { LogError, RunView, type UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import type { ChatMessage } from '@memberjunction/ai';
import { AIPromptParams } from '@memberjunction/ai-core-plus';
import { AIEngineBase } from '@memberjunction/ai-engine-base';
import { AIPromptRunner } from '@memberjunction/ai-prompts';

/** The prompt runner's prefix when no model with a credential could be selected (`mj/packages/AI/Prompts/src/no-model-found-message.ts`). */
const NO_MODEL_PREFIX = 'No suitable model found';

/** What one run of a stored prompt gave. */
export type StoredPromptRun =
    | { Kind: 'Ran'; Text: string; PromptRunID: string | null }
    | { Kind: 'NoModel' | 'NotInstalled' | 'Failed'; ErrorMessage: string; PromptRunID: string | null };

/** A run that did not produce an answer. */
export type FailedPromptRun = Exclude<StoredPromptRun, { Kind: 'Ran' }>;

/** One run request: template data and, optionally, conversation messages (a file to read rides in one). */
export interface StoredPromptRequest {
    Data: Record<string, string | null>;
    Messages: ChatMessage[] | null;
}

/** Runs a stored MJ prompt by name. The recognizer and the reader depend on this, so their parsing is unit-tested without MJ's AI engine. */
export interface StoredPromptRunner {
    Run(promptName: string, request: StoredPromptRequest, contextUser: UserInfo): Promise<StoredPromptRun>;
}

/**
 * How a run that did not answer is reported: `CouldNotRun` when no model or the prompt is available
 * on this server (an administrator must act; the boot sweep and `Read again` retry it), `Failed` for
 * every other failure — a rate limit, a timeout, a vendor or transport error — which the queue retries
 * on its own (`ReadingQueue.MaxAttempts`).
 */
export function FailedRunResult(run: FailedPromptRun): { Kind: 'CouldNotRun' | 'Failed'; Reason: string } {
    return { Kind: run.Kind === 'Failed' ? 'Failed' : 'CouldNotRun', Reason: CouldNotRunReason(run) };
}

/** The plain-words reason a reading shows for a failed run (FR-5.4: never "nothing found"). */
export function CouldNotRunReason(run: FailedPromptRun): string {
    switch (run.Kind) {
        case 'NoModel':
            return 'No AI model is available on this server.';
        case 'NotInstalled':
            return 'The assistant is not set up on this server.';
        default:
            return 'The assistant service could not be reached.';
    }
}

/**
 * {@link StoredPromptRunner} over MJ's `AIPromptRunner` (`@memberjunction/ai-prompts`, v6.2.2). The
 * prompt comes from `AIEngineBase.Instance.Prompts` by name; its models and their order are prompt
 * metadata (`metadata/prompts/`), so a host with another vendor changes the prompt's model list, not
 * this code. The template renders without HTML escaping (`templateAutoescape: false`): with the
 * default, `&` in a document reached the model as `&amp;` (measured, docs/dev-instance.md), and an
 * excerpt quoted from that text would not be found in the stored text. The run's ID is
 * `result.promptRun.ID`; a run that never selected a model has none.
 */
export class MJStoredPromptRunner implements StoredPromptRunner {
    public async Run(promptName: string, request: StoredPromptRequest, contextUser: UserInfo): Promise<StoredPromptRun> {
        try {
            await AIEngineBase.Instance.Config(false, contextUser);
            const prompt = AIEngineBase.Instance.Prompts.find((p) => p.Name === promptName && p.Status === 'Active');
            if (prompt == null) {
                return { Kind: 'NotInstalled', ErrorMessage: `The prompt ${promptName} is not installed or not active.`, PromptRunID: null };
            }
            const params = new AIPromptParams();
            params.prompt = prompt;
            params.data = request.Data;
            params.contextUser = contextUser;
            params.templateAutoescape = false;
            if (request.Messages != null) {
                params.conversationMessages = request.Messages;
                params.templateMessageRole = 'system';
            }
            const result = await new AIPromptRunner().ExecutePrompt<string>(params);
            const promptRunID = result.promptRun?.ID ?? null;
            if (!result.success) {
                const message = result.errorMessage ?? 'The prompt run failed.';
                return { Kind: message.startsWith(NO_MODEL_PREFIX) ? 'NoModel' : 'Failed', ErrorMessage: message, PromptRunID: promptRunID };
            }
            return { Kind: 'Ran', Text: MJStoredPromptRunner.textOf(result.rawResult, result.result), PromptRunID: promptRunID };
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : String(err);
            LogError(`Credentialing: running the prompt ${promptName} threw: ${message}`);
            return { Kind: 'Failed', ErrorMessage: message, PromptRunID: null };
        }
    }

    private static textOf(raw: string | undefined, parsed: string | undefined): string {
        if (raw != null && raw.length > 0) {
            return raw;
        }
        return typeof parsed === 'string' ? parsed : '';
    }
}

/** A stored prompt's configuration as a replay evaluation pins it: its composed template and its models in priority order. */
export interface StoredPromptConfiguration {
    Template: string;
    /** `<model name>@<priority>`, highest priority first. */
    Models: string[];
}

/** Reads a stored prompt's configuration; null when the prompt is not installed and active. */
export interface StoredPromptConfigurationReader {
    Read(promptName: string, contextUser: UserInfo): Promise<StoredPromptConfiguration | null>;
}

/** The row of a template's content that the prompt runner renders (the active one with the lowest `Priority` number). */
interface TemplateContentRow {
    TemplateText: string | null;
    Priority: number;
}

/**
 * {@link StoredPromptConfigurationReader} over MJ's AI engine cache (`AIEngineBase`: the prompt, its
 * active prompt-model rows and the model names) and the prompt template's stored content
 * (`MJ: Template Contents`, the highest-priority active row — what `GetHighestPriorityContent` gives
 * the runner). A push of the prompt metadata reaches it after an MJAPI restart, as it reaches the runner.
 */
export class MJStoredPromptConfigurationReader implements StoredPromptConfigurationReader {
    public async Read(promptName: string, contextUser: UserInfo): Promise<StoredPromptConfiguration | null> {
        await AIEngineBase.Instance.Config(false, contextUser);
        const engine = AIEngineBase.Instance;
        const prompt = engine.Prompts.find((p) => p.Name === promptName && p.Status === 'Active');
        if (prompt == null || prompt.TemplateID == null) {
            return null;
        }
        const content = await RunView.FromMetadataProvider(engine.ProviderToUse).RunView<TemplateContentRow>(
            {
                EntityName: 'MJ: Template Contents',
                ExtraFilter: `TemplateID = '${prompt.TemplateID.replace(/'/g, "''")}' AND IsActive = 1`,
                Fields: ['TemplateText', 'Priority'],
                OrderBy: 'Priority ASC',
                ResultType: 'simple',
                MaxRows: 1,
                SkipTotalRowCount: true,
            },
            contextUser,
        );
        if (!content.Success) {
            throw new Error(`Reading the template of ${promptName} failed: ${content.ErrorMessage ?? 'unknown error'}`);
        }
        const template = content.Results[0]?.TemplateText ?? null;
        if (template == null) {
            return null;
        }
        const models = (engine.PromptModelsByPromptID.get(prompt.ID) ?? [])
            .filter((pm) => pm.Status === 'Active')
            .sort((a, b) => (b.Priority ?? 0) - (a.Priority ?? 0))
            .map((pm) => `${engine.Models.find((m) => UUIDsEqual(m.ID, pm.ModelID))?.Name ?? pm.ModelID}@${pm.Priority ?? 0}`);
        return { Template: template, Models: models };
    }
}
