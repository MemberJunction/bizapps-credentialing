import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID } from '@memberjunction/global';
import { CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { OperationSupport } from './OperationSupport.js';

/** Minimal row returned when resolving an oral board session to its parent application. */
export interface OralBoardSessionLookupRow {
    ID: string;
    ApplicationID: string;
    ReviewTeamID: string;
}

/** Shared server helpers for the oral board session operations. */
export class OralBoardSessionSupport {
    /**
     * Resolves `oralBoardSessionID` to its parent `ApplicationID` and `ReviewTeamID` as `user`, refusing with
     * `NOT_FOUND_REASON` when invalid or unreadable.
     */
    public static async LookupOralBoardSession(
        oralBoardSessionID: string | null | undefined,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<OralBoardSessionLookupRow> {
        if (oralBoardSessionID == null || !IsValidUUID(oralBoardSessionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const lookupRes = await RunView.FromMetadataProvider(provider).RunView<OralBoardSessionLookupRow>(
            {
                EntityName: CredentialingEntity.OralBoardSession,
                ExtraFilter: `ID = '${EscapeSQLString(oralBoardSessionID)}'`,
                Fields: ['ID', 'ApplicationID', 'ReviewTeamID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!lookupRes.Success) {
            throw new Error(`Loading oral board session failed: ${lookupRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [lookup] = lookupRes.Results ?? [];
        if (lookup == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return lookup;
    }
}
