import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { TERMINAL_TASK_GRAPH_STATUSES } from '@memberjunction/ai-core-plus';
import { IsValidUUID } from '@memberjunction/global';
import type { CredentialingTopic } from './CredentialingWorkQueue.js';

/**
 * How long after a row was written the drain-only sweeps also take it when nothing else is working it. A row
 * written after its switch marker is the durable step's or the work queue's; it becomes the sweep's only when it
 * is older than this, still owed, and has no live step or message: its step or message ended without finishing
 * the work (every attempt failed within seconds), or a server still on the code before the switch wrote it with
 * no step or message at all (between the migration and that server's restart).
 */
export const SAFETY_NET_GRACE_MINUTES = 10;

/** Most IDs or names one live-work query names in its `IN` list. */
const QUERY_CHUNK = 200;

/**
 * The time before which a drain-only sweep selects rows: every row when its switch marker is not written yet
 * (`null`), otherwise the later of the marker and {@link SAFETY_NET_GRACE_MINUTES} ago. Rows before the marker are
 * the drain's outright; later ones only once the caller has seen that no step or message is working them.
 */
export function DrainCutoff(switchedAt: Date | null, now: Date, graceMinutes: number = SAFETY_NET_GRACE_MINUTES): Date | null {
    if (switchedAt == null) {
        return null;
    }
    const grace = now.getTime() - graceMinutes * 60_000;
    return new Date(Math.max(switchedAt.getTime(), grace));
}

/** Whether a row written at `writtenAt` predates the switch marker (its operation enqueued no step or message). */
export function IsPreSwitch(writtenAt: Date, switchedAt: Date | null): boolean {
    return switchedAt == null || writtenAt.getTime() < switchedAt.getTime();
}

/**
 * Of `rows`, the IDs a drain-only sweep works: every pre-switch row, and each later row only when `live` (the
 * lower-cased IDs a step or message is still working) does not name it. `rows` are already limited to
 * {@link DrainCutoff}.
 */
export function DrainSelection<T extends { ID: string; WrittenAt: Date }>(rows: readonly T[], switchedAt: Date | null, live: ReadonlySet<string>): T[] {
    return rows.filter((row) => IsPreSwitch(row.WrittenAt, switchedAt) || !live.has(row.ID.toLowerCase()));
}

/** The rows of `rows` written after the switch marker: the ones whose live step or message the sweep must look up. */
export function PostSwitchIDs<T extends { ID: string; WrittenAt: Date }>(rows: readonly T[], switchedAt: Date | null): string[] {
    return rows.filter((row) => !IsPreSwitch(row.WrittenAt, switchedAt)).map((row) => row.ID);
}

function chunks<T>(items: readonly T[]): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += QUERY_CHUNK) {
        out.push(items.slice(i, i + QUERY_CHUNK));
    }
    return out;
}

function quoted(value: string): string {
    return `N'${value.replace(/'/g, "''")}'`;
}

function view(provider: IMetadataProvider, entityName: string): string {
    const entity = provider.EntityByName(entityName);
    if (entity == null) {
        throw new Error(`Looking for live work needs the entity ${entityName}, and this server's metadata does not hold it.`);
    }
    return `[${entity.SchemaName}].[${entity.BaseView}]`;
}

/**
 * What is still working a row after its switch: a durable task graph not yet ended (MJ: Tasks), or a
 * work-queue message with a delivery still Pending or InFlight (Database transport, where Credentialing's
 * topics live). Read as `user` on `provider`.
 */
export class LiveWork {
    /**
     * The lower-cased names among `workflowNames` that have a durable graph not yet ended: its parent task's
     * status is not one of MJ's terminal graph statuses, so its step is still pending, waiting out a retry's
     * backoff, or running.
     */
    public static async Graphs(workflowNames: readonly string[], provider: IMetadataProvider, user: UserInfo): Promise<Set<string>> {
        const live = new Set<string>();
        const terminal = TERMINAL_TASK_GRAPH_STATUSES.map((s) => quoted(s)).join(', ');
        for (const names of chunks(workflowNames)) {
            const result = await RunView.FromMetadataProvider(provider).RunView<{ Name: string }>(
                {
                    EntityName: 'MJ: Tasks',
                    ExtraFilter: `ParentID IS NULL AND Status NOT IN (${terminal}) AND Name IN (${names.map((n) => quoted(n)).join(', ')})`,
                    Fields: ['Name'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                },
                user,
            );
            if (!result.Success) {
                throw new Error(`Looking for live durable steps failed: ${result.ErrorMessage ?? 'unknown error'}`);
            }
            for (const row of result.Results ?? []) {
                live.add(row.Name.toLowerCase());
            }
        }
        return live;
    }

    /**
     * The lower-cased IDs among `ids` that a message of `topic` names in its payload field `payloadField` and that
     * still has a delivery Pending or InFlight (a message waiting out a retry's delay is Pending).
     */
    public static async Messages(topic: CredentialingTopic, payloadField: string, ids: readonly string[], provider: IMetadataProvider, user: UserInfo): Promise<Set<string>> {
        const live = new Set<string>();
        if (!/^[A-Za-z]+$/.test(payloadField)) {
            throw new Error(`Not a payload field: ${payloadField}`);
        }
        const valid = ids.filter((id) => IsValidUUID(id));
        if (valid.length === 0) {
            return live;
        }
        const topics = view(provider, 'MJ: Work Queue Topics');
        const deliveries = view(provider, 'MJ: Work Queue Deliveries');
        for (const part of chunks(valid)) {
            const result = await RunView.FromMetadataProvider(provider).RunView<{ Payload: string | null }>(
                {
                    EntityName: 'MJ: Work Queue Messages',
                    ExtraFilter:
                        `TopicID IN (SELECT ID FROM ${topics} WHERE Name = ${quoted(topic)})` +
                        ` AND TRY_CONVERT(UNIQUEIDENTIFIER, JSON_VALUE(Payload, '$.${payloadField}')) IN (${part.map((id) => `'${id}'`).join(', ')})` +
                        ` AND ID IN (SELECT MessageID FROM ${deliveries} WHERE Status IN ('Pending', 'InFlight'))`,
                    Fields: ['Payload'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                },
                user,
            );
            if (!result.Success) {
                throw new Error(`Looking for live ${topic} messages failed: ${result.ErrorMessage ?? 'unknown error'}`);
            }
            for (const row of result.Results ?? []) {
                const id = LiveWork.PayloadID(row.Payload, payloadField);
                if (id != null) {
                    live.add(id);
                }
            }
        }
        return live;
    }

    /** The lower-cased UUID a message payload holds in `payloadField`, or null. */
    public static PayloadID(payload: string | null, payloadField: string): string | null {
        if (payload == null) {
            return null;
        }
        try {
            const parsed: unknown = JSON.parse(payload);
            if (parsed == null || typeof parsed !== 'object') {
                return null;
            }
            const value: unknown = (parsed as Record<string, unknown>)[payloadField];
            return typeof value === 'string' && IsValidUUID(value) ? value.toLowerCase() : null;
        } catch {
            return null;
        }
    }
}
