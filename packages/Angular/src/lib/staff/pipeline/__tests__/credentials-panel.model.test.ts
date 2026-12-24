import { describe, expect, it } from 'vitest';
import type { StaffCredentialView } from '@mj-biz-apps/credentialing-core';
import {
    BuildExternalCredentialPayload,
    CredentialRowActions,
    NeedsSecondStep,
    STANDING_REASON_REQUIRED,
    StandingActionLabel,
    StatusActionLabel,
    SubjectsMatchingProgram,
} from '../credentials-panel.model';

type ActionInput = Pick<StaffCredentialView, 'Status' | 'Standing' | 'AllowedChanges' | 'AllowedStandingChanges'>;

/** A row's primary label followed by its More labels, with a revocation marked. */
function labels(credential: ActionInput): string[] {
    const { Primary, More } = CredentialRowActions(credential);
    return [Primary, ...More].map((action) => (action.IsDanger ? `${action.Label} (danger)` : action.Label));
}

describe('CredentialRowActions', () => {
    it('leads with the certificate when an active credential is in full standing', () => {
        expect(
            labels({ Status: 'Active', Standing: 'Full', AllowedChanges: ['Suspended', 'Revoked'], AllowedStandingChanges: ['Conditional', 'Probation'] }),
        ).toEqual(['Download certificate', 'Request follow-up', 'History', 'Set Conditional', 'Place on Probation', 'Suspend', 'Revoke (danger)']);
    });

    it.each(['Conditional', 'Probation'] as const)('leads with the follow-up when the standing is %s', (standing) => {
        const actions = CredentialRowActions({
            Status: 'Active',
            Standing: standing,
            AllowedChanges: ['Suspended', 'Revoked'],
            AllowedStandingChanges: ['Full'],
        });
        expect(actions.Primary.Kind).toBe('FollowUp');
        expect(actions.More.map((action) => action.Label)).toEqual(['Download certificate', 'History', 'Restore Full Standing', 'Suspend', 'Revoke']);
    });

    it('leads with the reinstatement when suspended, and offers no follow-up', () => {
        expect(labels({ Status: 'Suspended', Standing: 'Full', AllowedChanges: ['Active', 'Revoked'], AllowedStandingChanges: [] })).toEqual([
            'Reinstate',
            'Download certificate',
            'History',
            'Revoke (danger)',
        ]);
    });

    it.each(['Expired', 'Revoked'] as const)('leads with the history when %s', (status) => {
        const actions = CredentialRowActions({ Status: status, Standing: 'Full', AllowedChanges: [], AllowedStandingChanges: [] });
        expect(actions.Primary.Kind).toBe('History');
        expect(actions.More.map((action) => action.Kind)).toEqual(['Certificate']);
    });

    it('keeps a revocation last whatever order the server lists the changes in', () => {
        const actions = CredentialRowActions({
            Status: 'Active',
            Standing: 'Full',
            AllowedChanges: ['Revoked', 'Suspended'],
            AllowedStandingChanges: ['Probation'],
        });
        expect(actions.More.at(-1)).toEqual({ Kind: 'Status', To: 'Revoked', Label: 'Revoke', IsDanger: true });
    });

    it('marks the next step as due only when the credential is suspended or not in full standing', () => {
        const none = { AllowedChanges: [], AllowedStandingChanges: [] };
        expect(CredentialRowActions({ Status: 'Suspended', Standing: 'Full', AllowedChanges: ['Active'], AllowedStandingChanges: [] }).IsPrimaryDue).toBe(true);
        expect(CredentialRowActions({ Status: 'Active', Standing: 'Conditional', ...none }).IsPrimaryDue).toBe(true);
        expect(CredentialRowActions({ Status: 'Active', Standing: 'Full', ...none }).IsPrimaryDue).toBe(false);
        expect(CredentialRowActions({ Status: 'Expired', Standing: 'Full', ...none }).IsPrimaryDue).toBe(false);
    });

    it('does not offer a reinstatement the server does not allow', () => {
        const actions = CredentialRowActions({ Status: 'Suspended', Standing: 'Full', AllowedChanges: ['Revoked'], AllowedStandingChanges: [] });
        expect(actions.Primary.Kind).toBe('History');
        expect(actions.More.map((action) => action.Label)).toEqual(['Download certificate', 'Revoke']);
    });
});

describe('credentials-panel.model', () => {
    it('labels each status action', () => {
        expect(StatusActionLabel('Suspended')).toBe('Suspend');
        expect(StatusActionLabel('Active')).toBe('Reinstate');
        expect(StatusActionLabel('Revoked')).toBe('Revoke');
    });

    it('asks twice only before revoking', () => {
        expect(NeedsSecondStep('Revoked')).toBe(true);
        expect(NeedsSecondStep('Suspended')).toBe(false);
        expect(NeedsSecondStep('Active')).toBe(false);
    });

    it('labels standing actions and requires a standing reason', () => {
        expect(StandingActionLabel('Full')).toBe('Restore Full Standing');
        expect(StandingActionLabel('Conditional')).toBe('Set Conditional');
        expect(StandingActionLabel('Probation')).toBe('Place on Probation');
        expect(STANDING_REASON_REQUIRED).toContain('standing');
    });

    it('filters subjects to match the chosen program subject type', () => {
        const subjects = [
            { ID: 's1', DisplayName: 'Harbor Clinic', SubjectType: 'Organization' as const },
            { ID: 's2', DisplayName: 'Ada Lovelace', SubjectType: 'Person' as const },
        ];
        expect(SubjectsMatchingProgram(subjects, 'Organization').map((s) => s.ID)).toEqual(['s1']);
        expect(SubjectsMatchingProgram(subjects, 'Person').map((s) => s.ID)).toEqual(['s2']);
        expect(SubjectsMatchingProgram(subjects, null)).toEqual([]);
    });

    it('validates and normalizes external credential drafts', () => {
        const built = BuildExternalCredentialPayload({
            ProgramID: 'p1',
            SubjectID: 's1',
            IssuerName: '  External Licensing Board  ',
            Reference: '   ',
            IssuedOn: '2026-01-15',
            ExpiresOn: '2029-01-15',
        });
        expect(built).toEqual({
            Valid: true,
            Input: {
                ProgramID: 'p1',
                SubjectID: 's1',
                IssuerName: 'External Licensing Board',
                Reference: null,
                IssuedOn: '2026-01-15',
                ExpiresOn: '2029-01-15',
            },
        });

        const missingProgram = BuildExternalCredentialPayload({
            ProgramID: '',
            SubjectID: 's1',
            IssuerName: 'External Board',
            Reference: null,
            IssuedOn: '2026-01-15',
            ExpiresOn: '2029-01-15',
        });
        expect(missingProgram.Valid).toBe(false);

        const badDates = BuildExternalCredentialPayload({
            ProgramID: 'p1',
            SubjectID: 's1',
            IssuerName: 'External Board',
            Reference: 'REF-1',
            IssuedOn: '2029-01-15',
            ExpiresOn: '2026-01-15',
        });
        expect(badDates).toEqual({ Valid: false, Reason: 'The expiry date must be after the issue date.' });
    });
});
