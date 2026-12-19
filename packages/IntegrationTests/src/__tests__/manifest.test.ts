import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

interface AppManifest {
    mjVersionRange: string;
    dependencies: Record<string, { version: string; repository?: string }>;
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

function readManifest(): AppManifest {
    return JSON.parse(readFileSync(resolve(root, 'mj-app.json'), 'utf8')) as AppManifest;
}

describe('mj-app.json manifest', () => {
    it('pins the dependency floors the layering design requires', () => {
        const manifest = readManifest();
        // MJ 6.3 is the floor. `next` builds on MJ Edge, and a prerelease sorts below its release
        // (6.3.0-edge.1 < 6.3.0), so the floor is written from the edge build that carries 6.3.
        expect(manifest.mjVersionRange).toBe('>=6.3.0-edge.1 <7.0.0');
        expect(manifest.dependencies['mj-bizapps-common'].version).toBe('>=5.66.0 <7.0.0');
        expect(manifest.dependencies['mj-bizapps-tasks'].version).toBe('>=1.13.0 <7.0.0');
    });

    it('declares Collaboration >=0.1.0 <7.0.0', () => {
        const manifest = readManifest();
        expect(manifest.dependencies['mj-bizapps-collaboration']).toEqual({
            version: '>=0.1.0 <7.0.0',
            repository: 'https://github.com/MemberJunction/bizapps-collaboration',
        });
    });

    it('declares Forms >=1.0.0 <7.0.0', () => {
        const manifest = readManifest();
        expect(manifest.dependencies['mj-bizapps-forms']).toEqual({
            version: '>=1.0.0 <7.0.0',
            repository: 'https://github.com/MemberJunction/bizapps-forms',
        });
    });

    it('declares no Orders or Caliber dependency', () => {
        const manifest = readManifest();
        expect(Object.keys(manifest.dependencies)).not.toContain('mj-bizapps-orders');
        expect(Object.keys(manifest.dependencies)).not.toContain('mj-bizapps-caliber');
    });
});
