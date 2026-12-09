/** The sign panel's pure wording (review plan Task 14). */
import type { DocketSigningView, SignDecisionOutput } from '@mj-biz-apps/credentialing-core';

/** The sign button's label: who signs, as the letter will print it. */
export function SignButtonLabel(signing: Pick<DocketSigningView, 'SignerName' | 'SignerTitle'>): string {
    return `Sign and issue — as ${signing.SignerName}, ${signing.SignerTitle}`;
}

/** What the panel says once the decision is signed. */
export function SignedNotice(output: SignDecisionOutput): string {
    return output.CredentialNumber != null ? `Signed and issued. Credential ${output.CredentialNumber}.` : 'Signed and issued. No credential was issued for this outcome.';
}
