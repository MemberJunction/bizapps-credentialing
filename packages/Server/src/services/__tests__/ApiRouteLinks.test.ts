import { describe, expect, it, vi } from 'vitest';

const routeCalls: Array<{ Subpath: string; Absolute: boolean }> = [];

vi.mock('@memberjunction/server', () => ({
    ApiRoute: (subpath: string, options?: { absolute?: boolean }): string => {
        routeCalls.push({ Subpath: subpath, Absolute: options?.absolute === true });
        return options?.absolute === true ? `https://host.example.test/api${subpath}` : `/api${subpath}`;
    },
}));

import { ApiRouteLinks } from '../ApiRouteLinks.js';

describe('ApiRouteLinks', () => {
    it('composes an absolute URL through MJ\'s ApiRoute, so the base path and the public URL are the host\'s', async () => {
        const url = await new ApiRouteLinks().Absolute('/credentialing/verify/0123456789abcdef');

        expect(url).toBe('https://host.example.test/api/credentialing/verify/0123456789abcdef');
        expect(routeCalls).toEqual([{ Subpath: '/credentialing/verify/0123456789abcdef', Absolute: true }]);
    });
});
