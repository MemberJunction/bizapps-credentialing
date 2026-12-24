import { describe, expect, it } from 'vitest';
import { SignButtonLabel, SignedNotice } from '../sign-panel-model';

describe('sign-panel-model', () => {
    it('names the signer and title on the sign button', () => {
        expect(SignButtonLabel({ SignerName: 'Dana Signer', SignerTitle: 'Executive Director' })).toBe('Sign and issue — as Dana Signer, Executive Director');
    });

    it('reports the issued number, or that none was issued', () => {
        expect(SignedNotice({ DecisionID: 'd', CredentialID: 'c', CredentialNumber: 'PSX-2026-00001' })).toBe('Signed and issued. Credential PSX-2026-00001.');
        expect(SignedNotice({ DecisionID: 'd', CredentialID: null, CredentialNumber: null })).toBe('Signed and issued. No credential was issued for this outcome.');
    });
});
