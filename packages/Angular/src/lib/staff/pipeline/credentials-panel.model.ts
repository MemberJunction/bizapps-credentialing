/** The staff credentials panel's pure wording and steps (review plan Task 14, Task 23, Task 32). */
import {
    CredentialRules,
    type ManualCredentialStatus,
    type RecordExternalCredentialInput,
    type Standing,
} from '@mj-biz-apps/credentialing-core';

/** The button that moves a credential to `to`. */
export function StatusActionLabel(to: ManualCredentialStatus): string {
    switch (to) {
        case 'Suspended':
            return 'Suspend';
        case 'Active':
            return 'Reinstate';
        case 'Revoked':
            return 'Revoke';
    }
}

/** The action button that changes an active credential's standing to `to`. */
export function StandingActionLabel(to: Standing): string {
    switch (to) {
        case 'Full':
            return 'Restore Full Standing';
        case 'Conditional':
            return 'Set Conditional';
        case 'Probation':
            return 'Place on Probation';
    }
}

/** Revoking is the one change that cannot be undone: it asks twice (reason, then a confirmation). */
export function NeedsSecondStep(to: ManualCredentialStatus): boolean {
    return to === 'Revoked';
}

/** What the confirmation step says before a revocation. */
export const REVOKE_CONFIRMATION = 'Revoking is permanent. The credential cannot be reinstated or renewed afterwards, and its certificate is stamped REVOKED.';

/** The refusal shown when a status change is attempted with no reason. */
export const STATUS_REASON_REQUIRED = "Give the reason for changing this credential's status.";

/** The refusal shown when a standing change is attempted with no reason. */
export const STANDING_REASON_REQUIRED = "Give the reason for changing this credential's standing.";

/** Minimal subject shape required to match subjects to a chosen program's `SubjectType`. */
export interface ExternalCredentialSubjectOption {
    ID: string;
    DisplayName: string;
    SubjectType: string;
}

/** Form draft captured by the "Record an external credential" dialog. */
export interface ExternalCredentialDraft {
    ProgramID: string;
    SubjectID: string;
    IssuerName: string;
    Reference: string | null;
    IssuedOn: string;
    ExpiresOn: string;
}

/** Filters organization subjects to those matching the selected program's `SubjectType`. */
export function SubjectsMatchingProgram<T extends ExternalCredentialSubjectOption>(
    subjects: ReadonlyArray<T>,
    programSubjectType: string | null,
): T[] {
    if (programSubjectType == null) {
        return [];
    }
    return subjects.filter((subject) => subject.SubjectType === programSubjectType);
}

/** Validates and normalizes an external credential form draft into an operation input. */
export function BuildExternalCredentialPayload(
    draft: ExternalCredentialDraft,
): { Valid: true; Input: RecordExternalCredentialInput } | { Valid: false; Reason: string } {
    const programID = draft.ProgramID.trim();
    if (programID.length === 0) {
        return { Valid: false, Reason: 'Choose a credentialing program.' };
    }
    const subjectID = draft.SubjectID.trim();
    if (subjectID.length === 0) {
        return { Valid: false, Reason: 'Choose a subject.' };
    }
    const validated = CredentialRules.ValidateExternalCredential({
        IssuerName: draft.IssuerName,
        Reference: draft.Reference,
        IssuedOn: draft.IssuedOn,
        ExpiresOn: draft.ExpiresOn,
    });
    if ('Reason' in validated) {
        return validated;
    }
    return {
        Valid: true,
        Input: {
            ProgramID: programID,
            SubjectID: subjectID,
            IssuerName: validated.IssuerName,
            Reference: validated.Reference,
            IssuedOn: draft.IssuedOn.trim(),
            ExpiresOn: draft.ExpiresOn.trim(),
        },
    };
}
