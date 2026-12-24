import type { mjBizAppsCredentialingCredentialEntity } from '@mj-biz-apps/credentialing-entities';
import type { ProgramType } from '../operations/CreateProgramOperation.js';
import { DecisionRules } from './DecisionRules.js';
import { RequiredTextRule, type RuleResult } from './RuleResult.js';

/** Credential status values derived from the generated Credential entity. */
export type CredentialStatus = mjBizAppsCredentialingCredentialEntity['Status'];

/** Credential standing values derived from the generated Credential entity. */
export type Standing = mjBizAppsCredentialingCredentialEntity['Standing'];

/** Outcome of evaluating how an approved renewal affects an existing credential. */
export type RenewalApprovalOutcome =
    | {
          Allowed: true;
          NewStatus: CredentialStatus;
          RecordStatusChange: boolean;
          Reason: string | null;
      }
    | { Allowed: false; Reason: string };

/** Raw input fields validated by {@link CredentialRules.ValidateExternalCredential}. */
export interface ExternalCredentialFields {
    IssuerName: string;
    Reference: string | null;
    IssuedOn: string;
    ExpiresOn: string;
}

/** Result of validating an external credential input before server persistence. */
export type ExternalCredentialValidation =
    | {
          Valid: true;
          IssuerName: string;
          Reference: string | null;
          IssuedOn: Date;
          ExpiresOn: Date;
      }
    | { Valid: false; Reason: string };

const MAX_EXTERNAL_TEXT_LENGTH = 255;

function parseCalendarOrIsoDate(raw: string): Date | null {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
        return null;
    }
    const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (ymd != null) {
        const year = Number(ymd[1]);
        const month = Number(ymd[2]);
        const day = Number(ymd[3]);
        const parsed = new Date(Date.UTC(year, month - 1, day));
        if (parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day) {
            return parsed;
        }
        return null;
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** A certificate's title by the program type: the noun of what is conferred (a license is titled by itself). */
const CERTIFICATE_TITLE_BY_PROGRAM_TYPE: Readonly<Record<ProgramType, string>> = {
    Certification: 'Certificate of Certification',
    Recognition: 'Certificate of Recognition',
    Accreditation: 'Certificate of Accreditation',
    License: 'License',
};

/**
 * Pure domain rules governing credential numbering, status transitions, expiry dates, and renewals.
 */
export class CredentialRules {
    /**
     * Formats an immutable credential number as `{PREFIX}-{versionLabel}-{sequence padded to 5}`.
     */
    public static Number(prefix: string, versionLabel: string, sequence: number): string {
        if (!Number.isInteger(sequence) || sequence < 1) {
            throw new RangeError('Credential sequence must be a positive integer.');
        }
        const normalizedPrefix = prefix.trim().toUpperCase();
        const normalizedLabel = versionLabel.trim();
        const paddedSequence = String(sequence).padStart(5, '0');
        return `${normalizedPrefix}-${normalizedLabel}-${paddedSequence}`;
    }

    /**
     * The title a certificate prints for a program type. It names what is conferred as a noun
     * (`Certificate of Recognition`), never the outcome word (`Recognized` is an adjective).
     */
    public static CertificateTitle(programType: ProgramType): string {
        return CERTIFICATE_TITLE_BY_PROGRAM_TYPE[programType];
    }

    /**
     * Validates a manual/service credential status change and requires a non-blank reason.
     */
    public static CanChangeStatus(
        from: CredentialStatus,
        to: CredentialStatus,
        reason: string | null
    ): RuleResult {
        if (from === 'Revoked') {
            return { Allowed: false, Reason: 'A revoked credential cannot be changed.' };
        }
        if (from === to) {
            return { Allowed: false, Reason: `This credential is already ${from}.` };
        }
        if (from === 'Expired' && to === 'Active') {
            return {
                Allowed: false,
                Reason: 'An expired credential is reinstated only by an approved renewal.',
            };
        }
        if (from === 'Expired' && to === 'Suspended') {
            return { Allowed: false, Reason: 'An expired credential cannot be suspended.' };
        }
        if (from === 'Suspended' && to === 'Expired') {
            return { Allowed: false, Reason: 'A suspended credential does not expire by status change.' };
        }
        if (RequiredTextRule.IsBlank(reason)) {
            return {
                Allowed: false,
                Reason: "Give the reason for changing this credential's status.",
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates a manual standing change on an active credential and requires a non-blank reason.
     */
    public static CanChangeStanding(
        status: CredentialStatus,
        from: Standing,
        to: Standing,
        reason: string | null
    ): RuleResult {
        if (status !== 'Active') {
            return { Allowed: false, Reason: 'Only an active credential has a standing.' };
        }
        if (from === to) {
            return { Allowed: false, Reason: `This credential already has ${from} standing.` };
        }
        if (RequiredTextRule.IsBlank(reason)) {
            return {
                Allowed: false,
                Reason: 'Give the reason for changing the standing.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Formats a credential standing in the program type's vocabulary (e.g. "Accredited with conditions").
     */
    public static StandingLabel(programType: ProgramType, standing: Standing): string {
        const base = DecisionRules.OutcomeWord('Approved', programType);
        switch (standing) {
            case 'Full':
                return base;
            case 'Conditional':
                return `${base} with conditions`;
            case 'Probation':
                return `${base} on probation`;
        }
    }

    /**
     * Determines the credential status outcome when a renewal application is approved and signed.
     */
    public static OnRenewalApproved(status: CredentialStatus): RenewalApprovalOutcome {
        switch (status) {
            case 'Active':
                return {
                    Allowed: true,
                    NewStatus: 'Active',
                    RecordStatusChange: false,
                    Reason: null,
                };
            case 'Expired':
                return {
                    Allowed: true,
                    NewStatus: 'Active',
                    RecordStatusChange: true,
                    Reason: 'Renewal approved.',
                };
            case 'Suspended':
                return {
                    Allowed: true,
                    NewStatus: 'Suspended',
                    RecordStatusChange: false,
                    Reason: null,
                };
            case 'Revoked':
                return {
                    Allowed: false,
                    Reason: 'A revoked credential cannot be renewed.',
                };
        }
    }

    /**
     * Computes the credential expiry date by adding `termMonths` UTC calendar months, clamping end-of-month.
     */
    public static ExpiresOn(issuedOn: Date, termMonths: number): Date {
        const year = issuedOn.getUTCFullYear();
        const month = issuedOn.getUTCMonth();
        const day = issuedOn.getUTCDate();

        const targetMonthIndex = month + termMonths;
        const targetYear = year + Math.floor(targetMonthIndex / 12);
        const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
        const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
        const clampedDay = Math.min(day, lastDayOfTargetMonth);

        return new Date(
            Date.UTC(
                targetYear,
                targetMonth,
                clampedDay,
                issuedOn.getUTCHours(),
                issuedOn.getUTCMinutes(),
                issuedOn.getUTCSeconds(),
                issuedOn.getUTCMilliseconds()
            )
        );
    }

    /**
     * Validates an externally issued credential's issuer name, optional reference, and issue/expiry dates (FR-12.3).
     */
    public static ValidateExternalCredential(input: ExternalCredentialFields): ExternalCredentialValidation {
        const issuer = typeof input.IssuerName === 'string' ? input.IssuerName.trim() : '';
        if (issuer.length === 0) {
            return { Valid: false, Reason: 'Enter the issuing organization or authority.' };
        }
        if (issuer.length > MAX_EXTERNAL_TEXT_LENGTH) {
            return { Valid: false, Reason: `The issuing organization cannot exceed ${MAX_EXTERNAL_TEXT_LENGTH} characters.` };
        }
        const trimmedRef = typeof input.Reference === 'string' ? input.Reference.trim() : '';
        if (trimmedRef.length > MAX_EXTERNAL_TEXT_LENGTH) {
            return { Valid: false, Reason: `The external reference cannot exceed ${MAX_EXTERNAL_TEXT_LENGTH} characters.` };
        }
        const reference = trimmedRef.length > 0 ? trimmedRef : null;
        const issuedOn = typeof input.IssuedOn === 'string' ? parseCalendarOrIsoDate(input.IssuedOn) : null;
        if (issuedOn == null) {
            return { Valid: false, Reason: 'Enter a valid issue date.' };
        }
        const expiresOn = typeof input.ExpiresOn === 'string' ? parseCalendarOrIsoDate(input.ExpiresOn) : null;
        if (expiresOn == null) {
            return { Valid: false, Reason: 'Enter a valid expiry date.' };
        }
        if (expiresOn.getTime() <= issuedOn.getTime()) {
            return { Valid: false, Reason: 'The expiry date must be after the issue date.' };
        }
        return {
            Valid: true,
            IssuerName: issuer,
            Reference: reference,
            IssuedOn: issuedOn,
            ExpiresOn: expiresOn,
        };
    }
}
