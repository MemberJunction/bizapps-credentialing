import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString } from '@memberjunction/global';
import { CredentialingEntity, CredentialRules } from '@mj-biz-apps/credentialing-core';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { SystemUser } from '../guards/SystemUser.js';

/** How many consecutive candidate numbers one read checks for an existing credential. */
const CANDIDATE_BATCH = 25;
/** Batches tried before giving up: 1000 consecutive numbers already taken is a fault, not a race. */
const MAX_BATCHES = 40;

/** A credential's sequence. */
interface SequenceRow {
    SequenceNumber: number;
}

/** A credential's number. */
interface NumberRow {
    CredentialNumber: string;
}

/** The sequence and number one issue takes. */
export interface AllocatedNumber {
    Sequence: number;
    Number: string;
}

/**
 * Allocates credential numbers (FR-12.1, BR-10): `{PREFIX}-{versionLabel}-{sequence padded to 5}`.
 *
 * Under `AuthoringLock.ForProgramSequence` and the number-stem lock (`ForCredentialNumberStem`: two
 * organizations' programs may share a prefix, and the database reads committed snapshots) the next sequence is one past the program's highest, then
 * steps past any sequence whose formatted number already exists anywhere — an imported credential keeps
 * the number string it was issued with, which need not match its sequence. The unique indexes
 * (`CredentialNumber`; `ProgramID`, `SequenceNumber`) are the backstop: a race this lock did not
 * prevent fails loudly instead of issuing a duplicate.
 *
 * Numbers are read as the system user: a number is unique across every organization, and a staff
 * member's row filter would hide another organization's credential that shares the prefix.
 */
export class CredentialNumbers {
    /** Takes the program's sequence lock (inside the caller's transaction) and returns the next free sequence and number. */
    public static async Next(program: { ID: string; CredentialPrefix: string }, versionLabel: string, provider: IMetadataProvider, user: UserInfo): Promise<AllocatedNumber> {
        await AuthoringLock.ForProgramSequence(program.ID, provider, user);
        await AuthoringLock.ForCredentialNumberStem(CredentialNumbers.Stem(program.CredentialPrefix, versionLabel), provider, user);
        const system = SystemUser.Get('Allocating a credential number');
        const highest = await CredentialNumbers.highestSequence(program.ID, provider, system);
        let start = highest + 1;
        for (let batch = 0; batch < MAX_BATCHES; batch++) {
            const candidates = CredentialNumbers.Candidates(program.CredentialPrefix, versionLabel, start, CANDIDATE_BATCH);
            const taken = await CredentialNumbers.existingNumbers(candidates.map((c) => c.Number), provider, system);
            const free = CredentialNumbers.FirstFree(candidates, taken);
            if (free != null) {
                return free;
            }
            start += CANDIDATE_BATCH;
        }
        throw new Error(`No free credential number was found for program ${program.ID} after ${CANDIDATE_BATCH * MAX_BATCHES} candidates.`);
    }

    /** The part of a number before its sequence: `{PREFIX}-{label}`, as `CredentialRules.Number` formats it. */
    public static Stem(prefix: string, versionLabel: string): string {
        return CredentialRules.Number(prefix, versionLabel, 1).replace(/-\d+$/, '');
    }

    /** `count` consecutive sequences from `start`, each with its formatted number. */
    public static Candidates(prefix: string, versionLabel: string, start: number, count: number): AllocatedNumber[] {
        const out: AllocatedNumber[] = [];
        for (let sequence = start; sequence < start + count; sequence++) {
            out.push({ Sequence: sequence, Number: CredentialRules.Number(prefix, versionLabel, sequence) });
        }
        return out;
    }

    /** The first candidate whose number is not taken (compared ignoring case, as the database compares it); null when all are. */
    public static FirstFree(candidates: readonly AllocatedNumber[], taken: ReadonlySet<string>): AllocatedNumber | null {
        return candidates.find((c) => !taken.has(c.Number.toLowerCase())) ?? null;
    }

    private static async highestSequence(programID: string, provider: IMetadataProvider, system: UserInfo): Promise<number> {
        const result = await RunView.FromMetadataProvider(provider).RunView<SequenceRow>(
            {
                EntityName: CredentialingEntity.Credential,
                ExtraFilter: `ProgramID = '${EscapeSQLString(programID)}'`,
                Fields: ['SequenceNumber'],
                OrderBy: 'SequenceNumber DESC',
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!result.Success) {
            throw new Error(`Reading the highest credential sequence failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        const top = result.Results[0]?.SequenceNumber;
        return typeof top === 'number' && Number.isFinite(top) ? top : 0;
    }

    private static async existingNumbers(numbers: readonly string[], provider: IMetadataProvider, system: UserInfo): Promise<Set<string>> {
        const list = numbers.map((n) => `'${EscapeSQLString(n)}'`).join(', ');
        const result = await RunView.FromMetadataProvider(provider).RunView<NumberRow>(
            {
                EntityName: CredentialingEntity.Credential,
                ExtraFilter: `CredentialNumber IN (${list})`,
                Fields: ['CredentialNumber'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!result.Success) {
            throw new Error(`Reading existing credential numbers failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        return new Set((result.Results ?? []).map((r) => r.CredentialNumber.toLowerCase()));
    }
}
