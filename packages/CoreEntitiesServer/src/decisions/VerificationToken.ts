import { randomBytes } from 'node:crypto';

/** Mints a 256-bit cryptographically random verification token (64 hex characters) for public verification. */
export function MintVerificationToken(): string {
    return randomBytes(32).toString('hex');
}
