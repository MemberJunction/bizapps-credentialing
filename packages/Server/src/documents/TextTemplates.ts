import { TemplateEngineServer } from '@memberjunction/templates';
import type { TextTemplateService } from '@mj-biz-apps/credentialing-core-entities-server';

/**
 * Plain-text template rendering and placeholder analysis backed by `@memberjunction/templates`
 * with HTML auto-escaping turned off (`autoescape: false`), so characters like `&` print verbatim.
 */
export class TextTemplates implements TextTemplateService {
    /** Returns the top-level variable names referenced by `template`. */
    public PlaceholdersOf(template: string): readonly string[] {
        const analysis = TemplateEngineServer.Instance.GetReferencedVariables(template);
        return Array.from(analysis.Names);
    }

    /**
     * Validates `template` syntax/references and renders it with `data` using `autoescape: false`.
     * Throws a descriptive error when the template fails to parse or render.
     */
    public async Render(template: string, data: Record<string, unknown>): Promise<string> {
        const engine = TemplateEngineServer.Instance;
        const analysis = engine.GetReferencedVariables(template);
        if (!analysis.Complete) {
            throw new Error(analysis.Reason || 'The template could not be parsed.');
        }

        const result = await engine.RenderTemplateSimple(template, data, { autoescape: false });
        if (!result.Success) {
            throw new Error(result.Message || 'The template could not be rendered.');
        }
        return result.Output ?? '';
    }
}
