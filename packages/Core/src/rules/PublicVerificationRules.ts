import type { CredentialStatus, Standing } from './CredentialRules.js';

/** Exact sentence returned (HTTP 404) when a verification token is malformed or unknown. */
export const PUBLIC_VERIFICATION_NOT_FOUND_REASON = 'This verification link is not valid.';

/** Exact property whitelist returned by public credential verification (FR-12.6). */
export const PUBLIC_VERIFICATION_KEYS = [
    'Valid',
    'CredentialNumber',
    'SubjectName',
    'Program',
    'CertificateTitle',
    'Status',
    'Standing',
    'IssuedOn',
    'ExpiresOn',
    'VersionLabel',
    'OrganizationName',
    'CoveredSites',
] as const;

const TOKEN_HEX_PATTERN = /^[0-9a-f]{64}$/i;

/** Source fields required to project a public credential verification record. */
export interface PublicVerificationSource {
    Status: CredentialStatus;
    Standing: Standing;
    CredentialNumber: string;
    SubjectName: string;
    ProgramName: string;
    CertificateTitle: string;
    IssuedOn: Date | string;
    ExpiresOn: Date | string;
    VersionLabel: string;
    OrganizationName: string;
    CoveredSites?: readonly string[];
}

/** Public credential verification payload (FR-12.6 whitelist only; never application content). */
export interface PublicVerification {
    Valid: boolean;
    CredentialNumber: string;
    SubjectName: string;
    Program: string;
    CertificateTitle: string;
    Status: CredentialStatus;
    Standing: Standing;
    IssuedOn: string;
    ExpiresOn: string;
    VersionLabel: string;
    OrganizationName: string;
    CoveredSites: string[];
}

/**
 * Pure domain rules for the public credential verification page (FR-12.6).
 */
export class PublicVerificationRules {
    /**
     * Projects a credential record onto FR-12.6's exact whitelist.
     * `Valid` is true only when `Status === 'Active'`; a revoked credential stays `Revoked`.
     */
    public static Project(row: PublicVerificationSource): PublicVerification {
        return {
            Valid: row.Status === 'Active',
            CredentialNumber: row.CredentialNumber,
            SubjectName: row.SubjectName,
            Program: row.ProgramName,
            CertificateTitle: row.CertificateTitle,
            Status: row.Status,
            Standing: row.Standing,
            IssuedOn: PublicVerificationRules.formatDateOnly(row.IssuedOn),
            ExpiresOn: PublicVerificationRules.formatDateOnly(row.ExpiresOn),
            VersionLabel: row.VersionLabel,
            OrganizationName: row.OrganizationName,
            CoveredSites: (row.CoveredSites ?? [])
                .map((site) => site.trim())
                .filter((site) => site.length > 0),
        };
    }

    /** Returns true when `token` is a 64-character hexadecimal verification token. */
    public static IsValidTokenFormat(token: string | null | undefined): boolean {
        if (token == null) {
            return false;
        }
        return TOKEN_HEX_PATTERN.test(token.trim());
    }

    /** Returns the relative verification route path for `token`. */
    public static VerificationPath(token: string): string {
        return `/credentialing/verify/${encodeURIComponent(token.trim())}`;
    }

    private static formatDateOnly(value: Date | string): string {
        if (typeof value === 'string') {
            const trimmed = value.trim();
            const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
            if (match != null) {
                return match[1];
            }
        }
        const parsed = value instanceof Date ? value : new Date(value);
        if (Number.isNaN(parsed.getTime())) {
            return '';
        }
        const year = parsed.getUTCFullYear();
        const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
        const day = String(parsed.getUTCDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }
}
