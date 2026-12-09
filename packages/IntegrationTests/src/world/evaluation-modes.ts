import type { UserInfo } from '@memberjunction/core';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import { CredentialingEntity, type EvaluationMode } from '@mj-biz-apps/credentialing-core';
import { StandardEntityServer } from '@mj-biz-apps/credentialing-core-entities-server';
import { RequireSave } from '../wire.js';

/**
 * Sets a standard's evaluation mode through the one sanctioned write (`StandardEntityServer.MarkAsModeChange`,
 * the path the Trust screen of review plan Task 16 builds on): an entity save, as `user`, under the
 * version's lock, that may change nothing but the mode. Server transport only. A standard already in
 * `mode` is left alone, so a world load may run it every time.
 */
export async function SetEvaluationMode(ctx: IntegrationCheckContext, standardID: string, mode: EvaluationMode, user: UserInfo = ctx.User): Promise<void> {
    const standard = await ctx.Provider.GetEntityObject<StandardEntityServer>(CredentialingEntity.Standard, user);
    Assert(standard instanceof StandardEntityServer, 'the Standard entity is the server subclass (server transport)');
    Assert(await standard.Load(standardID), `loading standard ${standardID}`);
    if (standard.EvaluationMode === mode) {
        return;
    }
    standard.MarkAsModeChange(mode);
    standard.EvaluationMode = mode;
    await RequireSave(standard, `setting standard ${standard.Code} to ${mode}`);
}
