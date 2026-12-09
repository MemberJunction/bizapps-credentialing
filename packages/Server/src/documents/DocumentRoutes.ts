import type { UserInfo } from '@memberjunction/core';
import { IsValidUUID } from '@memberjunction/global';
import { CredentialDocuments } from '@mj-biz-apps/credentialing-core-entities-server';
import { EvidenceRoutes, JsonReply, NotFoundReply, PdfReply, SIGN_IN_REQUIRED_REASON, type HttpReply } from '../evidence/EvidenceRoutes.js';

/** What a letter or certificate request that failed for a reason the caller cannot act on is told; the cause is logged. */
export const DOCUMENT_FAILED_REASON = 'The document could not be prepared. Try again in a moment.';

/**
 * The letter and certificate routes (review plan Task 14), independent of Express, authorized as the
 * evidence routes are: the signed-in caller from MJAPI's authentication, then `CredentialDocuments`
 * on a provider of the request's own. Not found and not permitted answer the identical 404, decided
 * before any storage or rendering.
 *
 * - `GET {root}/decisions/:decisionId/letter[?download=1]` — the stored letter PDF.
 * - `GET {root}/credentials/:credentialId/certificate[?download=1]` — rendered from live state, never stored.
 */
export class DocumentRoutes {
    public async Letter(caller: UserInfo | null, decisionID: string, asAttachment: boolean): Promise<HttpReply> {
        if (caller == null) {
            return JsonReply(401, { Message: SIGN_IN_REQUIRED_REASON });
        }
        if (!IsValidUUID(decisionID)) {
            return NotFoundReply();
        }
        return EvidenceRoutes.OnOwnProvider(DOCUMENT_FAILED_REASON, async (provider) => {
            const document = await CredentialDocuments.Letter(decisionID, provider, caller);
            return PdfReply(document.Bytes, document.FileName, asAttachment);
        });
    }

    public async Certificate(caller: UserInfo | null, credentialID: string, asAttachment: boolean): Promise<HttpReply> {
        if (caller == null) {
            return JsonReply(401, { Message: SIGN_IN_REQUIRED_REASON });
        }
        if (!IsValidUUID(credentialID)) {
            return NotFoundReply();
        }
        return EvidenceRoutes.OnOwnProvider(DOCUMENT_FAILED_REASON, async (provider) => {
            const document = await CredentialDocuments.Certificate(credentialID, provider, caller);
            return PdfReply(document.Bytes, document.FileName, asAttachment);
        });
    }
}
