import { describe, expect, it } from 'vitest';
import { CredentialNumbers } from '../decisions/CredentialNumbers.js';

describe('CredentialNumbers', () => {
    it('formats candidates as {PREFIX}-{label}-{sequence padded to 5}, consecutively from the start', () => {
        expect(CredentialNumbers.Candidates('psx', '2026', 1, 3)).toEqual([
            { Sequence: 1, Number: 'PSX-2026-00001' },
            { Sequence: 2, Number: 'PSX-2026-00002' },
            { Sequence: 3, Number: 'PSX-2026-00003' },
        ]);
    });

    it('takes the first candidate whose number no credential holds', () => {
        const candidates = CredentialNumbers.Candidates('PSX', '2026', 2, 3);
        expect(CredentialNumbers.FirstFree(candidates, new Set<string>())).toEqual({ Sequence: 2, Number: 'PSX-2026-00002' });
    });

    it('steps past a sequence whose number an imported credential already holds', () => {
        const candidates = CredentialNumbers.Candidates('PSX', '2026', 2, 3);
        expect(CredentialNumbers.FirstFree(candidates, new Set(['psx-2026-00002']))).toEqual({ Sequence: 3, Number: 'PSX-2026-00003' });
    });

    it('compares numbers ignoring case, as the database does', () => {
        const candidates = CredentialNumbers.Candidates('PSX', 'v1', 1, 2);
        expect(CredentialNumbers.FirstFree(candidates, new Set(['psx-v1-00001']))).toEqual({ Sequence: 2, Number: 'PSX-v1-00002' });
    });

    it('answers null when every candidate of the batch is taken', () => {
        const candidates = CredentialNumbers.Candidates('PSX', '2026', 1, 2);
        expect(CredentialNumbers.FirstFree(candidates, new Set(['psx-2026-00001', 'psx-2026-00002']))).toBeNull();
    });

    it('locks one stem per prefix and label, whatever the program', () => {
        expect(CredentialNumbers.Stem(' psx ', '2026')).toBe('PSX-2026');
        expect(CredentialNumbers.Stem('PSX', '2026-A')).toBe('PSX-2026-A');
    });
});
