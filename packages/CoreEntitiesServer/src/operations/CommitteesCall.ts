import { RemoteOperationError, type RemoteOpResult } from '@memberjunction/core';
import { COMMITTEES_OPERATION_REFUSED } from '@mj-biz-apps/committees-core';
import { OPERATION_REFUSED } from '@mj-biz-apps/credentialing-core';

/**
 * The `ResultCode` BizApps Committees gives when the caller may not act for the organization it named
 * (`COMMITTEES_OPERATION_FORBIDDEN` in `@mj-biz-apps/committees-core-entities-server`); MJ gives the same
 * code when an operation's `Authorize` refuses.
 */
export const COMMITTEES_FORBIDDEN = 'FORBIDDEN';

/**
 * Turns the result of a BizApps Committees Remote Operation that a credentialing operation called
 * in-process into its output, or into this operation's own failure:
 *
 * - `REFUSED` (a Committees rule: a duplicate name, no type, a committee the caller may not manage) is
 *   refused with Committees' sentence, as `REFUSED`;
 * - `FORBIDDEN` (the caller may not act for the organization) is refused with Committees' sentence, as
 *   `FORBIDDEN`;
 * - anything else (`EXECUTION_ERROR`, `UNKNOWN_OPERATION` when the Committees server package is not
 *   loaded) is thrown as an error, which the operation reports as `EXECUTION_ERROR`.
 *
 * Each refusal rolls back the calling operation's transaction, and with it everything Committees wrote
 * inside it.
 */
export class CommitteesCall {
    public static Output<T>(result: RemoteOpResult<T>, what: string): T {
        if (result.Success && result.Output != null) {
            return result.Output;
        }
        const message = result.ErrorMessage || `${what} failed.`;
        switch (result.ResultCode) {
            case COMMITTEES_OPERATION_REFUSED:
                throw new RemoteOperationError(OPERATION_REFUSED, message);
            case COMMITTEES_FORBIDDEN:
                throw new RemoteOperationError(COMMITTEES_FORBIDDEN, message);
            default:
                throw new Error(`${what} failed (${result.ResultCode}): ${message}`);
        }
    }
}
