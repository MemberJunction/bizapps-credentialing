import { describe, expect, it } from 'vitest';
import {
    BuildExternalCredentialPayload,
    NeedsSecondStep,
    STANDING_REASON_REQUIRED,
    StandingActionLabel,
    StatusActionLabel,
    SubjectsMatchingProgram,
} from '../credentials-panel.model';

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
