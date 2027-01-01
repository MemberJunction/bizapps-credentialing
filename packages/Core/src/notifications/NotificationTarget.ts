/**
 * Where a credentialing notification lands (plan Task 11). A target is a screen of this application
 * plus record parameters — never a platform record link, because the external roles hold no
 * permission to open any record. The server stores it as JSON on the outbox row and copies it into
 * the platform notification's `ResourceConfiguration` under {@link NOTIFICATION_TARGET_CONFIG_KEY};
 * the client reads it back when the notification is clicked (`docs/dev-instance.md`, "Where a
 * notification lands").
 */

/** The screens a notification may open. */
export const NOTIFICATION_SCREENS = [
    'Pipeline',
    'Decisions',
    'Workspace',
    'Committee Docket',
    'My Applications',
    'Standards',
    'My Credentials',
] as const;

/** One of {@link NOTIFICATION_SCREENS}. */
export type NotificationScreen = (typeof NOTIFICATION_SCREENS)[number];

/** A screen and the records it opens on. */
export interface NotificationTarget {
    Screen: NotificationScreen;
    ApplicationID?: string;
    StandardID?: string;
    SectionID?: string;
    CredentialID?: string;
}

/** The key of the target inside a platform notification's `ResourceConfiguration`. */
export const NOTIFICATION_TARGET_CONFIG_KEY = 'CredentialingTarget';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ID_FIELDS = ['ApplicationID', 'StandardID', 'SectionID', 'CredentialID'] as const;

/** Narrows a parsed JSON value to a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The target held in `value` — a target object, or a platform notification's configuration object
 * that carries one under {@link NOTIFICATION_TARGET_CONFIG_KEY} — or null when it holds none or names
 * a screen this app does not have. An ID that is not a UUID is dropped, never passed on.
 */
export function ReadNotificationTarget(value: unknown): NotificationTarget | null {
    if (!isRecord(value)) {
        return null;
    }
    const inner = value[NOTIFICATION_TARGET_CONFIG_KEY];
    const source = isRecord(inner) ? inner : value;
    const screen = source['Screen'];
    if (typeof screen !== 'string') {
        return null;
    }
    const known = NOTIFICATION_SCREENS.find((s) => s === screen);
    if (known == null) {
        return null;
    }
    const target: NotificationTarget = { Screen: known };
    for (const field of ID_FIELDS) {
        const id = source[field];
        if (typeof id === 'string' && UUID_PATTERN.test(id.trim())) {
            target[field] = id.trim();
        }
    }
    return target;
}

/** {@link ReadNotificationTarget} over JSON text; null for text that is not JSON. */
export function ParseNotificationTarget(json: string | null | undefined): NotificationTarget | null {
    if (json == null || json.trim().length === 0) {
        return null;
    }
    try {
        const parsed: unknown = JSON.parse(json);
        return ReadNotificationTarget(parsed);
    } catch {
        return null;
    }
}
