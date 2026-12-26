import { describe, it, expect } from 'vitest';
import '../index.js';
import { IntegrationCheckRegistry } from '@memberjunction/testing-integration/registry';

describe('Credentialing Integration Test Bundles', () => {
    it('registers the cred-smoke integration check bundle', () => {
        const bundleNames = IntegrationCheckRegistry.Instance.GetBundleNames();
        expect(bundleNames).toContain('cred-smoke');
    });

    it('registers the cred-schema integration check bundle', () => {
        const bundleNames = IntegrationCheckRegistry.Instance.GetBundleNames();
        expect(bundleNames).toContain('cred-schema');
    });

    it('registers the cred-applicant-schema bundle with its three checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-applicant-schema').map((c) => c.Id);
        expect(ids).toEqual(['cred-applicant-schema.1', 'cred-applicant-schema.2', 'cred-applicant-schema.3']);
    });

    it('registers the cred-version-rules bundle with its twelve checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-version-rules').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 12 }, (_, i) => `cred-version-rules.${i + 1}`));
    });

    it('registers the cred-standard-rules bundle with its twelve checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-standard-rules').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 12 }, (_, i) => `cred-standard-rules.${i + 1}`));
    });

    it('registers the cred-operations bundle with its twenty-one checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-operations').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 21 }, (_, i) => `cred-operations.${i + 1}`));
    });

    it('registers the cred-isolation bundle with its twenty-one checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-isolation').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 21 }, (_, i) => `cred-isolation.${i + 1}`));
    });

    it('registers the cred-world bundle with its two checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-world').map((c) => c.Id);
        expect(ids).toEqual(['cred-world.1', 'cred-world.2']);
    });

    it('registers a teardown removing scratch staff memberships for each bundle that adds scratch staff to OrgA', () => {
        for (const bundle of ['cred-adversarial', 'cred-replay', 'cred-studio-more', 'cred-trust']) {
            expect(IntegrationCheckRegistry.Instance.GetLifecycle(bundle), bundle).toBeDefined();
        }
    });

    it('registers the cred-applicant-world bundle with its seven checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-applicant-world').map((c) => c.Id);
        expect(ids).toEqual([
            'cred-applicant-world.1',
            'cred-applicant-world.2',
            'cred-applicant-world.3',
            'cred-applicant-world.4',
            'cred-applicant-world.5',
            'cred-applicant-world.6',
            'cred-applicant-world.7',
        ]);
    });

    it('registers the cred-issue bundle with its twenty-three checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-issue').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 23 }, (_, i) => `cred-issue.${i + 1}`));
    });

    it('registers the cred-renewal bundle with its thirteen checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-renewal').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 13 }, (_, i) => `cred-renewal.${i + 1}`));
    });

    it('registers the cred-users bundle with its one check', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-users').map((c) => c.Id);
        expect(ids).toEqual(['cred-users.1']);
    });

    it('registers the cred-invite bundle with its nine checks', () => {
        const inviteIds = IntegrationCheckRegistry.Instance.GetBundle('cred-invite').map((c) => c.Id);
        expect(inviteIds).toEqual([
            'cred-invite.1',
            'cred-invite.2',
            'cred-invite.3',
            'cred-invite.4',
            'cred-invite.5',
            'cred-invite.6',
            'cred-invite.9',
            'cred-invite.11',
            'cred-invite.12',
        ]);
    });

    it('registers the cred-subject-isolation bundle with its twelve checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-subject-isolation').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 12 }, (_, i) => `cred-subject-isolation.${i + 1}`));
    });

    it('registers the cred-responses bundle with its twelve checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-responses').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 12 }, (_, i) => `cred-responses.${i + 1}`));
    });

    it('marks every rule, operation, isolation and world seeding check as mutating', () => {
        const checks = [
            ...IntegrationCheckRegistry.Instance.GetBundle('cred-version-rules'),
            ...IntegrationCheckRegistry.Instance.GetBundle('cred-standard-rules'),
            ...IntegrationCheckRegistry.Instance.GetBundle('cred-operations'),
            ...IntegrationCheckRegistry.Instance.GetBundle('cred-isolation'),
            ...IntegrationCheckRegistry.Instance.GetBundle('cred-world'),
            ...IntegrationCheckRegistry.Instance.GetBundle('cred-users'),
        ];
        expect(checks.every((c) => c.RequiresMutation === true)).toBe(true);
    });
    it('registers the cred-evidence-rules bundle with its five checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-evidence-rules').map((c) => c.Id);
        expect(ids).toEqual([
            'cred-evidence-rules.14',
            'cred-evidence-rules.15',
            'cred-evidence-rules.17',
            'cred-evidence-rules.18',
            'cred-evidence-rules.12',
        ]);
    });

    it('registers the cred-people bundle with its eleven checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-people').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 11 }, (_, i) => `cred-people.${i + 1}`));
    });

    it('registers the cred-pipeline bundle with its fourteen checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-pipeline').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 14 }, (_, i) => `cred-pipeline.${i + 1}`));
    });

    it('registers the cred-review-run bundle with its sixteen checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-review-run').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 16 }, (_, i) => `cred-review-run.${i + 1}`));
    });

    it('registers the cred-bindings bundle with its eleven checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-bindings').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 11 }, (_, i) => `cred-bindings.${i + 1}`));
    });

    it('registers the cred-verify bundle with its eight checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-verify').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 8 }, (_, i) => `cred-verify.${i + 1}`));
    });

    it('registers the cred-trust bundle with its eight checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-trust').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 8 }, (_, i) => `cred-trust.${i + 1}`));
    });

    it('registers the cred-hooks bundle with its thirty-eight checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-hooks').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 38 }, (_, i) => `cred-hooks.${i + 1}`));
    });

    it('registers the cred-collaboration bundle with its twelve checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-collaboration').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 12 }, (_, i) => `cred-collaboration.${i + 1}`));
    });

    it('registers the cred-teams bundle with its thirteen checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-teams').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 13 }, (_, i) => `cred-teams.${i + 1}`));
    });

    it('registers the cred-team-report bundle with its five checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-team-report').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 5 }, (_, i) => `cred-team-report.${i + 1}`));
    });

    it('registers the cred-intake bundle with its six checks', () => {
        const ids = IntegrationCheckRegistry.Instance.GetBundle('cred-intake').map((c) => c.Id);
        expect(ids).toEqual(Array.from({ length: 6 }, (_, i) => `cred-intake.${i + 1}`));
    });

    it('registers the cred-chief-of-staff bundle with its one live-model check', () => {
        const checks = IntegrationCheckRegistry.Instance.GetBundle('cred-chief-of-staff');
        expect(checks.map((c) => c.Id)).toEqual(['cred-chief-of-staff.1']);
        expect(checks[0].RequiresLiveModel).toBe(true);
    });
});
