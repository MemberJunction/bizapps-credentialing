import type { NotificationScreen, NotificationTarget } from '@mj-biz-apps/credentialing-core';

/**
 * The notification catalogue (FRD Appendix C, plan Task 11): for each event, who receives it, its
 * type, title, body and target, and its `EventKey`. Pure — no data access — so every row is
 * unit-tested; `Notifications.Queue` resolves the recipients and writes the outbox rows.
 *
 * **Each row defines its `EventKey` from the row that caused it**, so an event that legitimately
 * recurs (a second information request, a second released message, a second suspension) is a new
 * key every time and only a true repeat of the same cause is dropped. Applicant-facing bodies name
 * roles, never people.
 */

/** How a recipient stands toward the application the event is about; decides the body and the screen. */
export type RecipientAudience = 'Applicant' | 'Staff' | 'Reviewer' | 'Committee';

/** Who an event goes to, before the author is removed. */
export type RecipientSet =
    /** Every contact of the subject. */
    | { Kind: 'SubjectContacts' }
    /** Every staff member of the subject's accrediting organization. */
    | { Kind: 'OrganizationStaff' }
    /** Every reviewer with a non-withdrawn assignment on the application who is not a contact of the subject. */
    | { Kind: 'AssignedReviewers' }
    /** Active members of the version's committee who are not contacts of the subject, only while the application is at `Committee` or `Executive Sign-Off`. */
    | { Kind: 'CommitteeMembers' }
    /** Named users, each with the audience they are notified as. */
    | { Kind: 'Users'; Users: readonly { UserID: string; Audience: RecipientAudience }[] };

/** What every event names: the application it is about and who caused it. */
interface ApplicationWords {
    ApplicationID: string;
    /** The person (or the system user) whose action caused the event; never a recipient. */
    ActorUserID: string;
}

/** The application an event is about, as `Notifications.Queue` reads it (as the system user) for the words and the recipients. */
export interface NotificationContext {
    ApplicationID: string;
    SubjectID: string;
    SubjectName: string;
    ProgramName: string;
    VersionLabel: string;
    AccreditingOrganizationID: string;
    ApplicationStatus: string;
    CommitteeID: string | null;
}

/** Every event the catalogue knows, by kind. */
export type NotificationEvent =
    | (ApplicationWords & { Kind: 'Application submitted' })
    | (ApplicationWords & { Kind: 'Info requested'; ClockPauseID: string; Reason: string })
    | (ApplicationWords & { Kind: 'Review assigned'; AssignmentID: string; ReviewerUserID: string })
    | (ApplicationWords & {
          Kind: 'Agent run completed';
          ReviewRunID: string;
          /** The run's note (what it did not cover); null when there is none. */
          Note: string | null;
      })
    | (ApplicationWords & {
          Kind: 'Agent run failed';
          ReviewRunID: string;
          /** The run's note (why it failed, or what it did not cover); null when there is none. */
          Note: string | null;
      })
    | (ApplicationWords & {
          /** A reply run that could not answer: only the person who asked is told. */
          Kind: 'Agent reply failed';
          ReviewRunID: string;
          RequesterUserID: string;
          RequesterAudience: RecipientAudience;
      })
    | (ApplicationWords & {
          Kind: 'Applicant message posted';
          MessageID: string;
          StandardID: string | null;
          /** `Staff` notifies staff only; `Everyone` also the assigned reviewers and, at its stages, the committee. */
          Channel: 'Staff' | 'Everyone';
      })
    | (ApplicationWords & { Kind: 'Message for applicant'; MessageID: string; StandardID: string | null; AuthorRole: 'Staff' | 'Committee' | 'Assistant' })
    | (ApplicationWords & { Kind: 'Message awaiting release'; MessageID: string; StandardID: string | null })
    | (ApplicationWords & {
          Kind: 'Reviewer mentioned';
          /** The message or observation that mentions them. */
          SourceID: string;
          StandardID: string | null;
          MentionedUserIDs: readonly string[];
      })
    | (ApplicationWords & { Kind: 'Decision issued'; DecisionID: string })
    | (ApplicationWords & { Kind: 'Cycle opened'; CycleID: string; CredentialID: string })
    | (ApplicationWords & { Kind: 'Renewal created' })
    | (ApplicationWords & { Kind: 'Credential expiring'; CycleID: string; CredentialID: string; LeadDays: number; ExpiresOn: string })
    | (ApplicationWords & { Kind: 'Credential status changed'; StatusChangeID: string; CredentialID: string; NewStatus: string })
    | (ApplicationWords & { Kind: 'Committee objection raised'; ObjectionID: string })
    | (ApplicationWords & {
          Kind: 'Site visit scheduled';
          SiteVisitID: string;
          StartsAt: string;
          EndsAt: string;
          Format: 'On Site' | 'Virtual' | 'Hybrid';
          TeamUserIDs: readonly string[];
      })
    | (ApplicationWords & {
          Kind: 'Site visit changed';
          SiteVisitID: string;
          StartsAt: string;
          EndsAt: string;
          Format: 'On Site' | 'Virtual' | 'Hybrid';
          Status: 'Planned' | 'Confirmed' | 'Cancelled';
          ChangeKey: string;
          TeamUserIDs: readonly string[];
      })
    | (ApplicationWords & {
          Kind: 'Team report released';
          TeamReportID: string;
          ResponseDueOn: string | null;
      })
    | (ApplicationWords & {
          Kind: 'Response received';
          ReportResponseID: string;
      })
    | (ApplicationWords & {
          Kind: 'Condition overdue';
          ConditionID: string;
          DueOn: string;
          DayKey: string;
          BodyPreview: string;
      })
    | (ApplicationWords & {
          Kind: 'Follow-up requested';
          FollowUpKind: 'Monitoring Report' | 'Interim Report' | 'Substantive Change';
      })
    | (ApplicationWords & {
          Kind: 'Condition not met';
          ConditionCount: number;
      })
    | (ApplicationWords & {
          Kind: 'Panel vote empty roster';
          StageChangeID: string;
      })
    | (ApplicationWords & {
          Kind: 'Panel vote did not pass';
          PanelVoteID: string;
          Result: 'Failed' | 'Tied';
      });

/** One of the event kinds. */
export type NotificationEventKind = NotificationEvent['Kind'];

/** What the catalogue decided for one recipient. */
export interface CatalogueItem {
    EventKey: string;
    TypeName: string;
    Title: string;
    Body: string;
    Target: NotificationTarget;
}

/** One row of the catalogue. */
export interface CatalogueRow<E extends NotificationEvent> {
    /** The `MJ: User Notification Types` name is `Credentialing: {TypeName}`. */
    TypeName: string;
    /** The ID of the row that caused the event; every key contains it. */
    CauseID(event: E): string;
    Recipients(event: E): readonly RecipientSet[];
    Item(event: E, context: NotificationContext, userID: string, audience: RecipientAudience): CatalogueItem;
}

/** The prefix of every credentialing notification type's name. */
export const NOTIFICATION_TYPE_PREFIX = 'Credentialing: ';

/** The sentence that says where to look, for screens a notification cannot open directly on every host. */
export function WhereToLook(screen: NotificationScreen): string {
    return `Open ${screen} to see it.`;
}

function lower(id: string): string {
    return id.trim().toLowerCase();
}

function applicationLine(c: NotificationContext): string {
    return `${c.ProgramName} (${c.VersionLabel})`;
}

function formatVisitWindow(startsAt: string, endsAt: string): string {
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        return `${startsAt} to ${endsAt}`;
    }
    const day = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
    const time = new Intl.DateTimeFormat('en-US', { timeStyle: 'short', timeZone: 'UTC' });
    const startDay = day.format(start);
    const endDay = day.format(end);
    if (startDay === endDay) {
        return `${startDay}, ${time.format(start)}–${time.format(end)} (UTC)`;
    }
    return `${startDay}, ${time.format(start)} to ${endDay}, ${time.format(end)} (UTC)`;
}

function targetFor(screen: NotificationScreen, ids: Omit<NotificationTarget, 'Screen'>): NotificationTarget {
    const target: NotificationTarget = { Screen: screen };
    for (const [key, value] of Object.entries(ids) as [keyof Omit<NotificationTarget, 'Screen'>, string | undefined][]) {
        if (value != null && value.length > 0) {
            target[key] = value;
        }
    }
    return target;
}

function item(typeName: string, key: string, title: string, body: string, target: NotificationTarget): CatalogueItem {
    return { EventKey: key, TypeName: typeName, Title: title, Body: `${body} ${WhereToLook(target.Screen)}`, Target: target };
}

/** The screen an internal recipient opens an application on. */
function internalScreen(audience: RecipientAudience): NotificationScreen {
    switch (audience) {
        case 'Reviewer':
            return 'Workspace';
        case 'Committee':
            return 'Committee Docket';
        default:
            return 'Pipeline';
    }
}

type RowOf<K extends NotificationEventKind> = CatalogueRow<Extract<NotificationEvent, { Kind: K }>>;

/** The catalogue, one row per event kind. */
export const NOTIFICATION_CATALOGUE: { [K in NotificationEventKind]: RowOf<K> } = {
    'Application submitted': {
        TypeName: 'Application Submitted',
        CauseID: (e) => e.ApplicationID,
        Recipients: () => [{ Kind: 'OrganizationStaff' }],
        Item: (e, c, userID) =>
            item(
                'Application Submitted',
                `submitted:${lower(e.ApplicationID)}:${lower(userID)}`,
                'Application submitted',
                `${c.SubjectName} submitted the ${c.ProgramName} ${c.VersionLabel} application.`,
                targetFor('Pipeline', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Info requested': {
        TypeName: 'Info requested',
        CauseID: (e) => e.ClockPauseID,
        Recipients: () => [{ Kind: 'SubjectContacts' }],
        Item: (e, c, userID) =>
            item(
                'Info requested',
                `info-requested:${lower(e.ClockPauseID)}:${lower(userID)}`,
                'Information requested',
                `Staff requested additional information on your ${applicationLine(c)} application: ${e.Reason}`,
                targetFor('My Applications', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Review assigned': {
        TypeName: 'Review assigned',
        CauseID: (e) => e.AssignmentID,
        Recipients: (e) => [{ Kind: 'Users', Users: [{ UserID: e.ReviewerUserID, Audience: 'Reviewer' }] }],
        Item: (e, c) =>
            item(
                'Review assigned',
                `review-assigned:${lower(e.AssignmentID)}`,
                'Review assigned',
                `You have been assigned to review ${c.SubjectName} for ${applicationLine(c)}.`,
                targetFor('Workspace', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Agent run completed': {
        TypeName: 'Agent run completed',
        CauseID: (e) => e.ReviewRunID,
        Recipients: () => [{ Kind: 'OrganizationStaff' }],
        Item: (e, c, userID) =>
            item(
                'Agent run completed',
                `run:${lower(e.ReviewRunID)}:completed:${lower(userID)}`,
                'AI review finished',
                `The AI review of ${c.SubjectName} for ${applicationLine(c)} has finished.${e.Note != null ? ` ${e.Note}` : ''}`,
                targetFor('Pipeline', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Agent run failed': {
        TypeName: 'Agent run failed',
        CauseID: (e) => e.ReviewRunID,
        Recipients: () => [{ Kind: 'OrganizationStaff' }],
        Item: (e, c, userID) =>
            item(
                'Agent run failed',
                `run:${lower(e.ReviewRunID)}:failed:${lower(userID)}`,
                'AI review could not finish',
                `The AI review of ${c.SubjectName} for ${applicationLine(c)} could not finish: ${e.Note ?? 'no reason was recorded.'} Review can go ahead without it.`,
                targetFor('Pipeline', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Agent reply failed': {
        TypeName: 'Agent run failed',
        CauseID: (e) => e.ReviewRunID,
        Recipients: (e) => [{ Kind: 'Users', Users: [{ UserID: e.RequesterUserID, Audience: e.RequesterAudience }] }],
        Item: (e, c, userID, audience) =>
            item(
                'Agent run failed',
                `run:${lower(e.ReviewRunID)}:failed:${lower(userID)}`,
                'The assistant could not answer',
                audience === 'Applicant'
                    ? `The assistant could not answer your message about your ${applicationLine(c)} application. Staff can still answer it.`
                    : `The assistant could not answer your message on ${c.SubjectName} for ${applicationLine(c)}.`,
                audience === 'Applicant'
                    ? targetFor('My Applications', { ApplicationID: e.ApplicationID })
                    : targetFor(internalScreen(audience), { ApplicationID: e.ApplicationID }),
            ),
    },
    'Applicant message posted': {
        TypeName: 'Applicant message posted',
        CauseID: (e) => e.MessageID,
        Recipients: (e) =>
            e.Channel === 'Staff'
                ? [{ Kind: 'OrganizationStaff' }]
                : [{ Kind: 'OrganizationStaff' }, { Kind: 'AssignedReviewers' }, { Kind: 'CommitteeMembers' }],
        Item: (e, c, userID, audience) =>
            item(
                'Applicant message posted',
                `message:${lower(e.MessageID)}:${lower(userID)}`,
                'The applicant wrote',
                `${c.SubjectName} wrote in the conversation on ${applicationLine(c)}.`,
                targetFor(internalScreen(audience), { ApplicationID: e.ApplicationID, StandardID: e.StandardID ?? undefined }),
            ),
    },
    'Message for applicant': {
        TypeName: 'Message for applicant',
        CauseID: (e) => e.MessageID,
        Recipients: () => [{ Kind: 'SubjectContacts' }],
        Item: (e, c, userID) =>
            item(
                'Message for applicant',
                `message:${lower(e.MessageID)}:${lower(userID)}`,
                'New message on your application',
                `${e.AuthorRole === 'Assistant' ? 'The assistant' : e.AuthorRole} wrote to you about your ${applicationLine(c)} application.`,
                e.StandardID != null
                    ? targetFor('Standards', { ApplicationID: e.ApplicationID, StandardID: e.StandardID })
                    : targetFor('My Applications', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Message awaiting release': {
        TypeName: 'Message awaiting release',
        CauseID: (e) => e.MessageID,
        Recipients: () => [{ Kind: 'OrganizationStaff' }],
        Item: (e, c, userID) =>
            item(
                'Message awaiting release',
                `message:${lower(e.MessageID)}:${lower(userID)}`,
                'A message awaits release',
                `A reviewer wrote to ${c.SubjectName} on ${applicationLine(c)}. Release, rewrite or decline it before the applicant sees it.`,
                targetFor('Pipeline', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Reviewer mentioned': {
        TypeName: 'Reviewer mentioned',
        CauseID: (e) => e.SourceID,
        Recipients: (e) => [{ Kind: 'Users', Users: e.MentionedUserIDs.map((id) => ({ UserID: id, Audience: 'Reviewer' as const })) }],
        Item: (e, c, userID) =>
            item(
                'Reviewer mentioned',
                `mention:${lower(e.SourceID)}:${lower(userID)}`,
                'You were mentioned',
                `You were mentioned in the internal discussion of ${c.SubjectName} for ${applicationLine(c)}.`,
                targetFor('Workspace', { ApplicationID: e.ApplicationID, StandardID: e.StandardID ?? undefined }),
            ),
    },
    'Decision issued': {
        TypeName: 'Decision issued',
        CauseID: (e) => e.DecisionID,
        Recipients: () => [{ Kind: 'SubjectContacts' }, { Kind: 'OrganizationStaff' }],
        Item: (e, c, userID, audience) =>
            item(
                'Decision issued',
                `decision-issued:${lower(e.DecisionID)}:${lower(userID)}`,
                'Decision issued',
                audience === 'Applicant'
                    ? `A decision was issued on your ${applicationLine(c)} application.`
                    : `A decision was issued on ${c.SubjectName} for ${applicationLine(c)}.`,
                audience === 'Applicant' ? targetFor('My Credentials', { ApplicationID: e.ApplicationID }) : targetFor('Decisions', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Cycle opened': {
        TypeName: 'Cycle opened',
        CauseID: (e) => e.CycleID,
        Recipients: () => [{ Kind: 'SubjectContacts' }],
        Item: (e, c, userID) =>
            item(
                'Cycle opened',
                `cycle-opened:${lower(e.CycleID)}:${lower(userID)}`,
                'Renewal window open',
                `The renewal window for your ${applicationLine(c)} credential is open.`,
                targetFor('My Credentials', { CredentialID: e.CredentialID }),
            ),
    },
    'Renewal created': {
        TypeName: 'Renewal created',
        CauseID: (e) => e.ApplicationID,
        Recipients: () => [{ Kind: 'OrganizationStaff' }],
        Item: (e, c, userID) =>
            item(
                'Renewal created',
                `renewal-created:${lower(e.ApplicationID)}:${lower(userID)}`,
                'Renewal created',
                `A renewal application was created for ${c.SubjectName} for ${applicationLine(c)}.`,
                targetFor('Pipeline', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Credential expiring': {
        TypeName: 'Credential expiring',
        CauseID: (e) => e.CycleID,
        Recipients: () => [{ Kind: 'SubjectContacts' }],
        Item: (e, c, userID) =>
            item(
                'Credential expiring',
                `credential-expiring:${lower(e.CycleID)}:${Math.trunc(e.LeadDays)}:${lower(userID)}`,
                'Credential expiring',
                `Your ${applicationLine(c)} credential expires on ${e.ExpiresOn} (UTC).`,
                targetFor('My Credentials', { CredentialID: e.CredentialID }),
            ),
    },
    'Credential status changed': {
        TypeName: 'Credential status changed',
        CauseID: (e) => e.StatusChangeID,
        Recipients: () => [{ Kind: 'SubjectContacts' }, { Kind: 'OrganizationStaff' }],
        Item: (e, c, userID, audience) =>
            item(
                'Credential status changed',
                `credential-status:${lower(e.StatusChangeID)}:${lower(userID)}`,
                'Credential status changed',
                audience === 'Applicant'
                    ? `Your ${applicationLine(c)} credential is now ${e.NewStatus}.`
                    : `The ${applicationLine(c)} credential of ${c.SubjectName} is now ${e.NewStatus}.`,
                audience === 'Applicant'
                    ? targetFor('My Credentials', { CredentialID: e.CredentialID })
                    : targetFor('Pipeline', { ApplicationID: e.ApplicationID, CredentialID: e.CredentialID }),
            ),
    },
    'Committee objection raised': {
        TypeName: 'Committee objection raised',
        CauseID: (e) => e.ObjectionID,
        Recipients: () => [{ Kind: 'OrganizationStaff' }],
        Item: (e, c, userID) =>
            item(
                'Committee objection raised',
                `objection:${lower(e.ObjectionID)}:${lower(userID)}`,
                'Committee objection raised',
                `A committee member raised an objection on ${c.SubjectName} for ${applicationLine(c)}.`,
                targetFor('Pipeline', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Site visit scheduled': {
        TypeName: 'Site visit scheduled',
        CauseID: (e) => e.SiteVisitID,
        Recipients: (e) => [
            { Kind: 'SubjectContacts' },
            { Kind: 'Users', Users: e.TeamUserIDs.map((id) => ({ UserID: id, Audience: 'Reviewer' as const })) },
        ],
        Item: (e, c, userID, audience) => {
            const when = formatVisitWindow(e.StartsAt, e.EndsAt);
            const formatWord = e.Format.toLowerCase();
            return item(
                'Site visit scheduled',
                `site-visit-scheduled:${lower(e.SiteVisitID)}:${lower(userID)}`,
                'Site visit scheduled',
                audience === 'Applicant'
                    ? `A ${formatWord} site visit for your ${applicationLine(c)} application is scheduled for ${when}.`
                    : `A ${formatWord} site visit for ${c.SubjectName} (${applicationLine(c)}) is scheduled for ${when}.`,
                audience === 'Applicant'
                    ? targetFor('My Applications', { ApplicationID: e.ApplicationID })
                    : targetFor(internalScreen(audience), { ApplicationID: e.ApplicationID }),
            );
        },
    },
    'Site visit changed': {
        TypeName: 'Site visit changed',
        CauseID: (e) => e.SiteVisitID,
        Recipients: (e) => [
            { Kind: 'SubjectContacts' },
            { Kind: 'Users', Users: e.TeamUserIDs.map((id) => ({ UserID: id, Audience: 'Reviewer' as const })) },
        ],
        Item: (e, c, userID, audience) => {
            const when = formatVisitWindow(e.StartsAt, e.EndsAt);
            const formatWord = e.Format.toLowerCase();
            const isCancelled = e.Status === 'Cancelled';
            const title = isCancelled ? 'Site visit cancelled' : 'Site visit updated';
            const body = isCancelled
                ? audience === 'Applicant'
                    ? `The site visit for your ${applicationLine(c)} application was cancelled.`
                    : `The site visit for ${c.SubjectName} (${applicationLine(c)}) was cancelled.`
                : audience === 'Applicant'
                  ? `The ${formatWord} site visit for your ${applicationLine(c)} application was updated to ${when}.`
                  : `The ${formatWord} site visit for ${c.SubjectName} (${applicationLine(c)}) was updated to ${when}.`;
            return item(
                'Site visit changed',
                `site-visit-changed:${lower(e.SiteVisitID)}:${e.ChangeKey}:${lower(userID)}`,
                title,
                body,
                audience === 'Applicant'
                    ? targetFor('My Applications', { ApplicationID: e.ApplicationID })
                    : targetFor(internalScreen(audience), { ApplicationID: e.ApplicationID }),
            );
        },
    },
    'Team report released': {
        TypeName: 'Team report released',
        CauseID: (e) => e.TeamReportID,
        Recipients: () => [{ Kind: 'SubjectContacts' }],
        Item: (e, c, userID) =>
            item(
                'Team report released',
                `team-report-released:${lower(e.TeamReportID)}:${lower(userID)}`,
                'Team report released',
                `The review team's report for your ${applicationLine(c)} application has been released.`,
                targetFor('Standards', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Response received': {
        TypeName: 'Response received',
        CauseID: (e) => e.ReportResponseID,
        Recipients: () => [{ Kind: 'OrganizationStaff' }],
        Item: (e, c, userID) =>
            item(
                'Response received',
                `report-response-received:${lower(e.ReportResponseID)}:${lower(userID)}`,
                'Report response received',
                `${c.SubjectName} submitted a response to the team report for ${applicationLine(c)}.`,
                targetFor('Pipeline', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Condition overdue': {
        TypeName: 'Condition overdue',
        CauseID: (e) => e.ConditionID,
        Recipients: () => [{ Kind: 'OrganizationStaff' }],
        Item: (e, c, userID) =>
            item(
                'Condition overdue',
                `condition-overdue:${lower(e.ConditionID)}:${e.DayKey}:${lower(userID)}`,
                'Condition overdue',
                `A condition for ${c.SubjectName} (${applicationLine(c)}) was due on ${e.DueOn} (UTC): ${e.BodyPreview}`,
                targetFor('Pipeline', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Follow-up requested': {
        TypeName: 'Follow-up requested',
        CauseID: (e) => e.ApplicationID,
        Recipients: () => [{ Kind: 'SubjectContacts' }],
        Item: (e, c, userID) =>
            item(
                'Follow-up requested',
                `follow-up-requested:${lower(e.ApplicationID)}:${lower(userID)}`,
                `${e.FollowUpKind} requested`,
                `A ${e.FollowUpKind.toLowerCase()} has been requested for ${c.SubjectName} on ${applicationLine(c)}.`,
                targetFor('Standards', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Condition not met': {
        TypeName: 'Condition not met',
        CauseID: (e) => e.ApplicationID,
        Recipients: () => [{ Kind: 'OrganizationStaff' }],
        Item: (e, c, userID) =>
            item(
                'Condition not met',
                `condition-not-met:${lower(e.ApplicationID)}:${lower(userID)}`,
                'Condition not met',
                `${e.ConditionCount === 1 ? 'One condition' : `${e.ConditionCount} conditions`} for ${c.SubjectName} (${applicationLine(c)}) ${e.ConditionCount === 1 ? 'was' : 'were'} marked Not Met. Review the credential's standing if action is required.`,
                targetFor('Pipeline', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Panel vote empty roster': {
        TypeName: 'Panel vote',
        CauseID: (e) => e.StageChangeID,
        Recipients: () => [{ Kind: 'OrganizationStaff' }],
        Item: (e, c, userID) =>
            item(
                'Panel vote',
                `panel-vote-empty-roster:${lower(e.StageChangeID)}:${lower(userID)}`,
                'Panel vote could not open',
                `No committee member can vote on this application (${c.SubjectName}, ${applicationLine(c)}). Record the decision by hand.`,
                targetFor('Pipeline', { ApplicationID: e.ApplicationID }),
            ),
    },
    'Panel vote did not pass': {
        TypeName: 'Panel vote',
        CauseID: (e) => e.PanelVoteID,
        Recipients: () => [{ Kind: 'OrganizationStaff' }],
        Item: (e, c, userID) =>
            item(
                'Panel vote',
                `panel-vote-did-not-pass:${lower(e.PanelVoteID)}:${lower(userID)}`,
                `Panel vote ${e.Result.toLowerCase()}`,
                `The panel did not pass this application (${c.SubjectName}, ${applicationLine(c)}). Record the decision by hand.`,
                targetFor('Pipeline', { ApplicationID: e.ApplicationID }),
            ),
    },
};

/** A catalogue row applied to one event. */
export interface BoundCatalogueRow {
    TypeName: string;
    CauseID: string;
    Recipients: readonly RecipientSet[];
    Item(context: NotificationContext, userID: string, audience: RecipientAudience): CatalogueItem;
}

function bind<E extends NotificationEvent>(row: CatalogueRow<E>, event: E): BoundCatalogueRow {
    return {
        TypeName: row.TypeName,
        CauseID: row.CauseID(event),
        Recipients: row.Recipients(event),
        Item: (context, userID, audience) => row.Item(event, context, userID, audience),
    };
}

/** The catalogue row of `event`, applied to it. */
export function BindCatalogueRow(event: NotificationEvent): BoundCatalogueRow {
    switch (event.Kind) {
        case 'Application submitted':
            return bind(NOTIFICATION_CATALOGUE['Application submitted'], event);
        case 'Info requested':
            return bind(NOTIFICATION_CATALOGUE['Info requested'], event);
        case 'Review assigned':
            return bind(NOTIFICATION_CATALOGUE['Review assigned'], event);
        case 'Agent run completed':
            return bind(NOTIFICATION_CATALOGUE['Agent run completed'], event);
        case 'Agent run failed':
            return bind(NOTIFICATION_CATALOGUE['Agent run failed'], event);
        case 'Agent reply failed':
            return bind(NOTIFICATION_CATALOGUE['Agent reply failed'], event);
        case 'Applicant message posted':
            return bind(NOTIFICATION_CATALOGUE['Applicant message posted'], event);
        case 'Message for applicant':
            return bind(NOTIFICATION_CATALOGUE['Message for applicant'], event);
        case 'Message awaiting release':
            return bind(NOTIFICATION_CATALOGUE['Message awaiting release'], event);
        case 'Reviewer mentioned':
            return bind(NOTIFICATION_CATALOGUE['Reviewer mentioned'], event);
        case 'Decision issued':
            return bind(NOTIFICATION_CATALOGUE['Decision issued'], event);
        case 'Cycle opened':
            return bind(NOTIFICATION_CATALOGUE['Cycle opened'], event);
        case 'Renewal created':
            return bind(NOTIFICATION_CATALOGUE['Renewal created'], event);
        case 'Credential expiring':
            return bind(NOTIFICATION_CATALOGUE['Credential expiring'], event);
        case 'Credential status changed':
            return bind(NOTIFICATION_CATALOGUE['Credential status changed'], event);
        case 'Committee objection raised':
            return bind(NOTIFICATION_CATALOGUE['Committee objection raised'], event);
        case 'Site visit scheduled':
            return bind(NOTIFICATION_CATALOGUE['Site visit scheduled'], event);
        case 'Site visit changed':
            return bind(NOTIFICATION_CATALOGUE['Site visit changed'], event);
        case 'Team report released':
            return bind(NOTIFICATION_CATALOGUE['Team report released'], event);
        case 'Response received':
            return bind(NOTIFICATION_CATALOGUE['Response received'], event);
        case 'Condition overdue':
            return bind(NOTIFICATION_CATALOGUE['Condition overdue'], event);
        case 'Follow-up requested':
            return bind(NOTIFICATION_CATALOGUE['Follow-up requested'], event);
        case 'Condition not met':
            return bind(NOTIFICATION_CATALOGUE['Condition not met'], event);
        case 'Panel vote empty roster':
            return bind(NOTIFICATION_CATALOGUE['Panel vote empty roster'], event);
        case 'Panel vote did not pass':
            return bind(NOTIFICATION_CATALOGUE['Panel vote did not pass'], event);
    }
}

/** The notification type names the catalogue raises (each has a `Credentialing: {name}` metadata row). */
export function CatalogueTypeNames(): string[] {
    return [...new Set(Object.values(NOTIFICATION_CATALOGUE).map((row) => row.TypeName))];
}
