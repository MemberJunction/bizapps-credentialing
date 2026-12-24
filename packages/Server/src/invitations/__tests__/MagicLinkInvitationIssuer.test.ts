import { describe, expect, it } from 'vitest';
import { MagicLinkInvitationIssuer } from '../MagicLinkInvitationIssuer.js';

/**
 * The issuer as a caller holding only a role name sees it: the runtime guard exists for callers whose role is a
 * plain string (GraphQL input, config), so the test drives it through that wider shape. Method parameters are
 * bivariant, so the issuer is assignable to it without an assertion.
 */
interface RoleNameIssuer {
    IssueRoleLink(email: string, roleName: string): Promise<{ EmailSent: boolean; InvitationUrl: string | null; ExpiresAt: Date }>;
}

describe('MagicLinkInvitationIssuer', () => {
    it('refuses to issue a magic link for any role outside the three external credentialing roles', async () => {
        const issuer: RoleNameIssuer = new MagicLinkInvitationIssuer();
        await expect(issuer.IssueRoleLink('staff@example.test', 'Credentialing Staff')).rejects.toThrow(
            'Magic-link issuance cannot grant role Credentialing Staff.',
        );
        await expect(issuer.IssueRoleLink('dev@example.test', 'Developer')).rejects.toThrow(
            'Magic-link issuance cannot grant role Developer.',
        );
    });
});
