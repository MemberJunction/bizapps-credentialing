import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { SQLServerDataProvider } from '@memberjunction/sqlserver-dataprovider';

/**
 * Minimal structural contract for executing transaction-scoped SQL Server locking statements on a data provider.
 */
export interface SQLServerLockCapableProvider extends IMetadataProvider {
    readonly PlatformKey?: string;
    readonly ColocatedDialect?: string;
    ExecuteSQL<T = Record<string, unknown>>(
        query: string,
        parameters?: Record<string, unknown>,
        options?: { description?: string; ignoreLogging?: boolean },
        contextUser?: UserInfo,
    ): Promise<T[]>;
}

/**
 * Identifies a SQL Server data provider without relying solely on `instanceof SQLServerDataProvider`, which evaluates
 * to `false` when pnpm resolves separate physical copies of `@memberjunction/sqlserver-dataprovider` for sibling
 * packages (for example `packages/Server` vs `packages/CoreEntitiesServer`).
 */
export function asSQLServerLockProvider(provider: IMetadataProvider): SQLServerLockCapableProvider | null {
    const candidate = provider as Partial<SQLServerLockCapableProvider>;
    const isSqlServer =
        provider instanceof SQLServerDataProvider ||
        candidate.PlatformKey === 'sqlserver' ||
        candidate.ColocatedDialect === 'sqlserver';
    if (isSqlServer && typeof candidate.ExecuteSQL === 'function') {
        return candidate as SQLServerLockCapableProvider;
    }
    return null;
}
