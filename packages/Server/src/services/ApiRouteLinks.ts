import type { PublicLinkResolver } from '@mj-biz-apps/credentialing-core-entities-server';

/**
 * Outward URLs of this app's routes, composed by MJ's `ApiRoute`. The API is not always at `/`: `MJAPI_BASE_PATH`
 * moves every route and `MJAPI_PUBLIC_URL` names the host a browser reaches, so a link is never built by hand.
 */
export class ApiRouteLinks implements PublicLinkResolver {
    public async Absolute(subpath: string): Promise<string> {
        // Dynamic import keeps importing @mj-biz-apps/credentialing-server safe in unit tests
        // where MJServer's top-level LoadConfig() has no mj.config.cjs.
        const { ApiRoute } = await import('@memberjunction/server');
        return ApiRoute(subpath, { absolute: true });
    }
}
