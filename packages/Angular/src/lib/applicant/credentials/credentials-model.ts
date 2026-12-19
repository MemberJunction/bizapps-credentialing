/**
 * My Credentials' pure view logic (FR-12.4): status tone, date and window sentences, file names.
 * No Angular, no data access, so every case is unit-tested.
 */
import type { ConditionStatus, CredentialStatus, MyCredential, MyCredentialCycle, Standing } from '@mj-biz-apps/credentialing-core';

/** How a status or standing badge reads. */
export type CredentialTone = 'success' | 'warning' | 'danger' | 'neutral';

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

/** The badge tone of a credential status: never hidden, always marked. */
export function CredentialStatusTone(status: CredentialStatus): CredentialTone {
    switch (status) {
        case 'Active':
            return 'success';
        case 'Suspended':
            return 'warning';
        case 'Revoked':
            return 'danger';
        case 'Expired':
            return 'neutral';
    }
}

/** The badge tone of a credential standing (`Full`, `Conditional`, `Probation`). */
export function CredentialStandingTone(standing: Standing): CredentialTone {
    switch (standing) {
        case 'Full':
            return 'success';
        case 'Conditional':
            return 'warning';
        case 'Probation':
            return 'danger';
    }
}

/** The badge tone of a decision condition's status and overdue state. */
export function ConditionStatusTone(status: ConditionStatus, isOverdue: boolean): CredentialTone {
    if (isOverdue && status === 'Open') {
        return 'danger';
    }
    switch (status) {
        case 'Met':
            return 'success';
        case 'Open':
        case 'Submitted':
            return 'warning';
        case 'Not Met':
            return 'danger';
        case 'Waived':
            return 'neutral';
    }
}

/** Highlighted note for active credentials carrying non-Full standing, or null otherwise. */
export function StandingNote(status: CredentialStatus, standing: Standing, standingLabel?: string | null): string | null {
    if (status !== 'Active' || standing === 'Full') {
        return null;
    }
    return `This credential is active with standing: ${standingLabel ?? standing}.`;
}

/** A `YYYY-MM-DD` date as `Dec 15, 2026` (UTC), or the text as given when it is not a date. */
export function FormatCredentialDate(value: string | null): string {
    if (value == null || value.trim().length === 0) {
        return '';
    }
    const date = new Date(`${value.trim().slice(0, 10)}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) ? value : DATE_FORMAT.format(date);
}

/**
 * The renewal window as one sentence, or null when there is no current cycle. A cycle stays open past
 * its window's close (the expiry date) while its renewal is still in progress (review plan Task 15), so
 * an open window whose close is before `today` says the credential expired and the renewal is open.
 */
export function CycleSentence(cycle: MyCredentialCycle | null, today: Date = new Date()): string | null {
    if (cycle == null) {
        return null;
    }
    const opens = FormatCredentialDate(cycle.WindowOpensOn);
    const closes = FormatCredentialDate(cycle.WindowClosesOn);
    if (cycle.Status !== 'Open') {
        return `Your renewal window opens on ${opens} and closes on ${closes} (UTC).`;
    }
    const todayDay = today.toISOString().slice(0, 10);
    return cycle.WindowClosesOn.slice(0, 10) < todayDay
        ? `This credential expired on ${closes} (UTC). Your renewal is still open: completing it reinstates the credential.`
        : `Your renewal window is open until ${closes} (UTC).`;
}

/** What a credential that is not Active says about its certificate. */
export function StampNote(status: CredentialStatus): string | null {
    return status === 'Active' ? null : `This credential is ${status.toLowerCase()}. Its certificate is stamped ${status.toUpperCase()}.`;
}

/** The saved file name of a credential's decision letter. */
export function LetterFileName(credential: Pick<MyCredential, 'CredentialNumber'>): string {
    return `decision-letter-${SafeName(credential.CredentialNumber)}.pdf`;
}

/** The saved file name of a credential's certificate. */
export function CertificateFileName(credential: Pick<MyCredential, 'CredentialNumber'>): string {
    return `certificate-${SafeName(credential.CredentialNumber)}.pdf`;
}

function SafeName(value: string): string {
    return value.replace(/[^A-Za-z0-9._-]/g, '_');
}

/** Resolves a credential's verification path against MJAPI's base URL when relative. */
export function ResolveVerificationUrl(verificationUrl: string | null | undefined, apiBaseUrl: string | null | undefined): string | null {
    const trimmed = verificationUrl?.trim() ?? '';
    if (trimmed.length === 0) {
        return null;
    }
    if (/^https?:\/\//i.test(trimmed)) {
        return trimmed;
    }
    const base = (apiBaseUrl ?? '').trim().replace(/\/+$/, '');
    if (base.length === 0) {
        return trimmed;
    }
    return trimmed.startsWith('/') ? `${base}${trimmed}` : `${base}/${trimmed}`;
}

/** Extracts MJAPI's base URL from a `GraphQLDataProvider`-shaped provider object, or null when absent. */
export function ProviderApiBaseUrl(provider: unknown): string | null {
    if (provider == null || typeof provider !== 'object' || !('ConfigData' in provider)) {
        return null;
    }
    const configData = (provider as { ConfigData?: { MJAPIURL?: string; URL?: string } }).ConfigData;
    const mjapiUrl = configData?.MJAPIURL?.trim();
    if (mjapiUrl) {
        return mjapiUrl.replace(/\/+$/, '');
    }
    const gqlUrl = configData?.URL?.trim();
    if (gqlUrl) {
        return gqlUrl.replace(/\/graphql\/?$/i, '').replace(/\/+$/, '');
    }
    return null;
}
