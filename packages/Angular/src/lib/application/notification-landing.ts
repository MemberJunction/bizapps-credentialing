/**
 * Where a clicked credentialing notification opens (review plan Task 11; `docs/dev-instance.md`,
 * "Where a notification lands"). Pure, so every audience and screen is unit-tested.
 *
 * Explorer opens a `Records` notification by opening the record form of the entity its configuration
 * names — Credentialing's Application — on an empty key (MJ 6.2.2's `SimpleLoadFromURLSegment` drops a
 * bare UUID), so the form cannot learn which notification was clicked from its record. It reads it
 * from the user's notifications instead ({@link PickClickedNotification}), takes the target the server
 * stored in the notification's configuration, and opens the screen ({@link LandingFor}).
 */
import { ReadNotificationTarget, type NotificationScreen, type NotificationTarget } from '@mj-biz-apps/credentialing-core';
import { AreaNav, type Standing } from './area-nav';

/** A notification as the redirect reads it. */
export interface ClickedNotificationCandidate {
    Unread: boolean;
    Dirty: boolean;
    ReadAt: Date | string | null;
    UpdatedAt: Date | string | null;
    ResourceConfiguration: string | null;
}

/** How recently a notification must have been read to count as the one just clicked. */
export const CLICK_WINDOW_MS = 2 * 60_000;

/** Where to open: a navigation item of Credentialing, with its parameters. */
export interface Landing {
    Label: string;
    QueryParams: Record<string, string>;
    /** True when the target's screen is not one this user has, so the default screen opens instead. */
    IsFallback: boolean;
}

/** The query parameter names the screens read. */
const PARAMS: Record<keyof Omit<NotificationTarget, 'Screen'>, string> = {
    ApplicationID: 'applicationId',
    StandardID: 'standardId',
    SectionID: 'sectionId',
    CredentialID: 'credentialId',
};

function time(value: Date | string | null): number {
    if (value == null) return 0;
    const t = new Date(value).getTime();
    return Number.isNaN(t) ? 0 : t;
}

/** The target of a notification's configuration text, or null when it carries none. */
export function TargetOf(configuration: string | null): NotificationTarget | null {
    if (configuration == null || configuration.trim().length === 0) {
        return null;
    }
    try {
        const parsed: unknown = JSON.parse(configuration);
        return ReadNotificationTarget(parsed);
    } catch {
        return null;
    }
}

/**
 * The notification just clicked among `candidates`: the one the notifications list has just marked
 * read and is still saving (`Dirty`, no longer `Unread`); else the credentialing notification read
 * most recently, within {@link CLICK_WINDOW_MS} of `now`. Null when neither exists (a re-click of a
 * notification read long ago): the default screen opens rather than a guess.
 */
export function PickClickedNotification<T extends ClickedNotificationCandidate>(candidates: readonly T[], now: Date): T | null {
    const credentialing = candidates.filter((c) => TargetOf(c.ResourceConfiguration) != null);
    const saving = credentialing.find((c) => c.Dirty && !c.Unread);
    if (saving != null) {
        return saving;
    }
    const recent = credentialing
        .filter((c) => !c.Unread && now.getTime() - time(c.ReadAt ?? c.UpdatedAt) <= CLICK_WINDOW_MS)
        .sort((a, b) => time(b.ReadAt ?? b.UpdatedAt) - time(a.ReadAt ?? a.UpdatedAt));
    return recent[0] ?? null;
}

/** The screen a target names, when this user's navigation has it; otherwise the user's default item. */
export function LandingFor(target: NotificationTarget | null, standing: Standing): Landing | null {
    const items = AreaNav.ItemsFor(standing);
    if (items.length === 0) {
        return null;
    }
    const screen: NotificationScreen | null = target?.Screen ?? null;
    const item = screen != null ? items.find((i) => i.Label === screen) : undefined;
    const chosen = item ?? items.find((i) => i.IsDefault) ?? items[0];
    const query: Record<string, string> = {};
    if (item != null && target != null) {
        for (const [field, param] of Object.entries(PARAMS) as [keyof typeof PARAMS, string][]) {
            const value = target[field];
            if (value != null) {
                query[param] = value;
            }
        }
    }
    return { Label: chosen.Label, QueryParams: query, IsFallback: item == null };
}
