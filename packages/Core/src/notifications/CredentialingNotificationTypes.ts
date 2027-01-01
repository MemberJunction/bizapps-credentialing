import type { NotificationPriority } from './NotificationCardContracts.js';

/** Stable `MJ: Applications` ID for BizApps Credentialing (`metadata/applications/.credentialing-application.json`). */
export const CREDENTIALING_APPLICATION_ID = 'D72F9280-EAFE-4DB4-A80C-8E2092B89DD5';

/** Exact `MJ: Applications` name for BizApps Credentialing. */
export const CREDENTIALING_APPLICATION_NAME = 'Credentialing';

/** Prefix of every credentialing `MJ: User Notification Types` record. */
export const CREDENTIALING_NOTIFICATION_TYPE_PREFIX = 'Credentialing: ';

/** Custom card driver key for the 10 action-needed credentialing notification types (Wave 4B). */
export const CREDENTIALING_ACTION_CARD_DRIVER_KEY = 'CredentialingActionNotificationCard';

/** Canonical Edge 10 metadata descriptor for one of the 23 credentialing notification types. */
export interface CredentialingNotificationTypeDescriptor {
    readonly ID: string;
    readonly FullName: string;
    readonly ShortName: string;
    readonly DefaultPriority: NotificationPriority;
    readonly DefaultNeedsAction: boolean;
    readonly CardDriverClass: typeof CREDENTIALING_ACTION_CARD_DRIVER_KEY | null;
    readonly WrapInBrandKit: true;
    readonly Icon: string;
    readonly Color: string;
    readonly WorkflowStage: string;
    readonly PrimaryActionLabel: string;
}

/**
 * Canonical catalog of all 23 credentialing `MJ: User Notification Types` records (10 action-needed
 * types using `CredentialingActionNotificationCard` + 13 informational types using the Standard card).
 * Matches `metadata/user-notification-types/.credentialing-notification-types.json` 1-for-1.
 */
export const CREDENTIALING_NOTIFICATION_TYPES: readonly CredentialingNotificationTypeDescriptor[] = [
    // 10 Action-Needed Types (5 High + 5 Normal)
    {
        ID: 'E79E041E-68EE-406C-8EB4-FAA14B2E4E73',
        FullName: 'Credentialing: Agent run failed',
        ShortName: 'Agent run failed',
        DefaultPriority: 'High',
        DefaultNeedsAction: true,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        WrapInBrandKit: true,
        Icon: 'fa-triangle-exclamation',
        Color: '#B3261E',
        WorkflowStage: 'AI Review',
        PrimaryActionLabel: 'Review in Pipeline',
    },
    {
        ID: 'EBE3ABDB-1F4B-463C-900B-AD14290794D3',
        FullName: 'Credentialing: Condition overdue',
        ShortName: 'Condition overdue',
        DefaultPriority: 'High',
        DefaultNeedsAction: true,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        WrapInBrandKit: true,
        Icon: 'fa-calendar-xmark',
        Color: '#B26B00',
        WorkflowStage: 'Conditions',
        PrimaryActionLabel: 'Review Condition',
    },
    {
        ID: 'F2C81E49-9B31-4C4E-8F7A-6C4E120B79E2',
        FullName: 'Credentialing: Condition not met',
        ShortName: 'Condition not met',
        DefaultPriority: 'High',
        DefaultNeedsAction: true,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        WrapInBrandKit: true,
        Icon: 'fa-circle-exclamation',
        Color: '#B26B00',
        WorkflowStage: 'Conditions',
        PrimaryActionLabel: 'Review Standing',
    },
    {
        ID: '290B5F60-A2B8-4579-9FBE-A50921C26DD0',
        FullName: 'Credentialing: Committee objection raised',
        ShortName: 'Committee objection raised',
        DefaultPriority: 'High',
        DefaultNeedsAction: true,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        WrapInBrandKit: true,
        Icon: 'fa-gavel',
        Color: '#B26B00',
        WorkflowStage: 'Committee',
        PrimaryActionLabel: 'Resolve Objection',
    },
    {
        ID: '56131770-8431-4E91-9A48-71175ECF8B65',
        FullName: 'Credentialing: Panel vote',
        ShortName: 'Panel vote',
        DefaultPriority: 'High',
        DefaultNeedsAction: true,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        WrapInBrandKit: true,
        Icon: 'fa-check-to-slot',
        Color: '#B26B00',
        WorkflowStage: 'Panel Vote',
        PrimaryActionLabel: 'Record Decision',
    },
    {
        ID: 'BC4953AB-8BEA-418F-92B6-A70898C5A677',
        FullName: 'Credentialing: Info requested',
        ShortName: 'Info requested',
        DefaultPriority: 'Normal',
        DefaultNeedsAction: true,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        WrapInBrandKit: true,
        Icon: 'fa-circle-question',
        Color: '#B26B00',
        WorkflowStage: 'Information Request',
        PrimaryActionLabel: 'Respond to Request',
    },
    {
        ID: '2A403A5B-21C6-4389-815B-A402DDB99E9E',
        FullName: 'Credentialing: Review assigned',
        ShortName: 'Review assigned',
        DefaultPriority: 'Normal',
        DefaultNeedsAction: true,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        WrapInBrandKit: true,
        Icon: 'fa-clipboard-check',
        Color: '#264FAF',
        WorkflowStage: 'Peer Review',
        PrimaryActionLabel: 'Open Review Workspace',
    },
    {
        ID: '35B57506-1844-4779-BAF2-A94200AF6117',
        FullName: 'Credentialing: Message awaiting release',
        ShortName: 'Message awaiting release',
        DefaultPriority: 'Normal',
        DefaultNeedsAction: true,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        WrapInBrandKit: true,
        Icon: 'fa-hourglass-half',
        Color: '#B26B00',
        WorkflowStage: 'Release Queue',
        PrimaryActionLabel: 'Review Message',
    },
    {
        ID: 'D78E429B-9848-40F6-9EA8-D8AD35B3C675',
        FullName: 'Credentialing: Credential expiring',
        ShortName: 'Credential expiring',
        DefaultPriority: 'Normal',
        DefaultNeedsAction: true,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        WrapInBrandKit: true,
        Icon: 'fa-calendar-xmark',
        Color: '#B26B00',
        WorkflowStage: 'Renewal',
        PrimaryActionLabel: 'View Credential',
    },
    {
        ID: 'D4B3B917-58E2-4A9E-9A4B-8D7612C1A3F1',
        FullName: 'Credentialing: Follow-up requested',
        ShortName: 'Follow-up requested',
        DefaultPriority: 'Normal',
        DefaultNeedsAction: true,
        CardDriverClass: CREDENTIALING_ACTION_CARD_DRIVER_KEY,
        WrapInBrandKit: true,
        Icon: 'fa-clipboard-list',
        Color: '#264FAF',
        WorkflowStage: 'Follow-Up',
        PrimaryActionLabel: 'Open Follow-Up',
    },

    // 13 Informational Types (3 Normal + 10 Low; Standard card)
    {
        ID: '70E38C1A-1146-4DAE-8DA9-E737EA860045',
        FullName: 'Credentialing: Credential status changed',
        ShortName: 'Credential status changed',
        DefaultPriority: 'Normal',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-id-badge',
        Color: '#B3261E',
        WorkflowStage: 'Credential',
        PrimaryActionLabel: 'View Credential',
    },
    {
        ID: '87245181-4595-4A44-99D4-5A01069D0AEE',
        FullName: 'Credentialing: Reviewer mentioned',
        ShortName: 'Reviewer mentioned',
        DefaultPriority: 'Normal',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-at',
        Color: '#264FAF',
        WorkflowStage: 'Discussion',
        PrimaryActionLabel: 'Open Discussion',
    },
    {
        ID: 'AA4F07B8-58C7-4273-8759-B0A413A2FA41',
        FullName: 'Credentialing: Site visit changed',
        ShortName: 'Site visit changed',
        DefaultPriority: 'Normal',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-solid fa-calendar-day',
        Color: '#B26B00',
        WorkflowStage: 'Site Visit',
        PrimaryActionLabel: 'View Site Visit',
    },
    {
        ID: '1D92FBE7-822E-430E-BAFD-CB0B3CA80EFF',
        FullName: 'Credentialing: Application Submitted',
        ShortName: 'Application Submitted',
        DefaultPriority: 'Low',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-file-circle-check',
        Color: '#264FAF',
        WorkflowStage: 'Submission',
        PrimaryActionLabel: 'Open Pipeline',
    },
    {
        ID: '82F1C596-6FED-4AB9-A539-1400E38A1AB7',
        FullName: 'Credentialing: Decision issued',
        ShortName: 'Decision issued',
        DefaultPriority: 'Low',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-gavel',
        Color: '#264FAF',
        WorkflowStage: 'Decision',
        PrimaryActionLabel: 'View Decision',
    },
    {
        ID: '7D48C679-B433-45B6-AE3E-BA5BA8DBF17D',
        FullName: 'Credentialing: Cycle opened',
        ShortName: 'Cycle opened',
        DefaultPriority: 'Low',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-rotate',
        Color: '#264FAF',
        WorkflowStage: 'Renewal',
        PrimaryActionLabel: 'View Renewal',
    },
    {
        ID: '9C7538D0-6ED6-468C-BA77-A685693167D1',
        FullName: 'Credentialing: Renewal created',
        ShortName: 'Renewal created',
        DefaultPriority: 'Low',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-file-circle-plus',
        Color: '#264FAF',
        WorkflowStage: 'Renewal',
        PrimaryActionLabel: 'Open Pipeline',
    },
    {
        ID: '2E368D98-0225-4528-B8F9-AD0F6458C97B',
        FullName: 'Credentialing: Applicant message posted',
        ShortName: 'Applicant message posted',
        DefaultPriority: 'Low',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-comment',
        Color: '#264FAF',
        WorkflowStage: 'Conversation',
        PrimaryActionLabel: 'Open Conversation',
    },
    {
        ID: '37C1EC17-F86C-47CD-B832-9488A31B4954',
        FullName: 'Credentialing: Message for applicant',
        ShortName: 'Message for applicant',
        DefaultPriority: 'Low',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-comment-dots',
        Color: '#264FAF',
        WorkflowStage: 'Conversation',
        PrimaryActionLabel: 'Open Message',
    },
    {
        ID: '2FC3D92E-5445-4DC8-AE79-1539EC5D6CBD',
        FullName: 'Credentialing: Agent run completed',
        ShortName: 'Agent run completed',
        DefaultPriority: 'Low',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-robot',
        Color: '#264FAF',
        WorkflowStage: 'AI Review',
        PrimaryActionLabel: 'View AI Review',
    },
    {
        ID: 'B3F74A3D-0A12-4B84-9FB3-CBFB8CDA60EF',
        FullName: 'Credentialing: Site visit scheduled',
        ShortName: 'Site visit scheduled',
        DefaultPriority: 'Low',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-calendar-check',
        Color: '#264FAF',
        WorkflowStage: 'Site Visit',
        PrimaryActionLabel: 'View Site Visit',
    },
    {
        ID: 'EB706ECF-1183-4487-8B18-8359E13B1F64',
        FullName: 'Credentialing: Team report released',
        ShortName: 'Team report released',
        DefaultPriority: 'Low',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-file-lines',
        Color: '#264FAF',
        WorkflowStage: 'Team Report',
        PrimaryActionLabel: 'View Team Report',
    },
    {
        ID: 'A055634D-E7B7-41CD-9E95-67D28BD99EAB',
        FullName: 'Credentialing: Response received',
        ShortName: 'Response received',
        DefaultPriority: 'Low',
        DefaultNeedsAction: false,
        CardDriverClass: null,
        WrapInBrandKit: true,
        Icon: 'fa-reply',
        Color: '#264FAF',
        WorkflowStage: 'Team Report',
        PrimaryActionLabel: 'Review Response',
    },
] as const;

const BY_ID = new Map<string, CredentialingNotificationTypeDescriptor>(
    CREDENTIALING_NOTIFICATION_TYPES.map((t) => [t.ID.toLowerCase(), t]),
);

const BY_NAME = new Map<string, CredentialingNotificationTypeDescriptor>();
for (const entry of CREDENTIALING_NOTIFICATION_TYPES) {
    BY_NAME.set(entry.FullName.toLowerCase(), entry);
    BY_NAME.set(entry.ShortName.toLowerCase(), entry);
}

/**
 * Resolves a credentialing notification type descriptor by ID, full name (`Credentialing: ...`),
 * or short name (case-insensitive). Returns `null` when unknown.
 */
export function FindCredentialingNotificationType(
    nameOrId: string | null | undefined,
): CredentialingNotificationTypeDescriptor | null {
    if (typeof nameOrId !== 'string') {
        return null;
    }
    const key = nameOrId.trim().toLowerCase();
    if (key.length === 0) {
        return null;
    }
    return BY_ID.get(key) ?? BY_NAME.get(key) ?? null;
}

/** True when `typeId` is one of the 23 known credentialing `MJ: User Notification Types` IDs. */
export function IsCredentialingNotificationTypeID(typeId: string | null | undefined): boolean {
    if (typeof typeId !== 'string') {
        return false;
    }
    return BY_ID.has(typeId.trim().toLowerCase());
}

/** All 10 action-needed credentialing notification type descriptors. */
export const CREDENTIALING_ACTION_NOTIFICATION_TYPES: readonly CredentialingNotificationTypeDescriptor[] =
    CREDENTIALING_NOTIFICATION_TYPES.filter((t) => t.DefaultNeedsAction);

/** All 13 informational credentialing notification type descriptors. */
export const CREDENTIALING_INFORMATIONAL_NOTIFICATION_TYPES: readonly CredentialingNotificationTypeDescriptor[] =
    CREDENTIALING_NOTIFICATION_TYPES.filter((t) => !t.DefaultNeedsAction);
