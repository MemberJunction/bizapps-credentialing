import { UUIDsEqual } from '@memberjunction/global';
import {
    MAX_VISIT_INTERVIEW_PEOPLE,
    VisitInterviewRules,
    type ApplicationStatus,
    type VisitInterviewLabel,
    type VisitInterviewPersonInput,
    type VisitInterviewTopic,
    type VisitInterviewView,
} from '@mj-biz-apps/credentialing-core';

const DUE_DATE_TIME = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
});

/** Action availability derived from an interview's label, management permission, and topic availability. */
export interface VisitInterviewActionAvailability {
    CanSend: boolean;
    SendLabel: 'Send again' | 'Ask again' | null;
    CanCancel: boolean;
    NeedsConfirm: boolean;
}

/** One group of interviews sharing a standard and due date. */
export interface VisitInterviewGroup {
    Key: string;
    StandardID: string;
    StandardCode: string;
    Statement: string | null;
    DueAt: string;
    DueLabel: string;
    FinishedCount: number;
    ActiveCount: number;
    CountLabel: string;
    People: VisitInterviewView[];
}

/** Pure helper message emitted from `VisitInterviewsComponent` to its parent panel. */
export interface VisitInterviewResultMessage {
    Variant: 'error' | 'warning';
    Message: string;
}

/** Pure validation input for requesting staff interviews. */
export interface ValidateVisitInterviewRequestInput {
    ApplicationStatus: ApplicationStatus;
    SiteVisitEnabled: boolean;
    TeamKind: string;
    TeamStatus: string;
    StandardID: string;
    DueAtLocal: string;
    People: readonly VisitInterviewPersonInput[];
    Now?: Date;
}

/** Pure validation input for resending or asking again. */
export interface ValidateVisitInterviewResendInput {
    ApplicationStatus: ApplicationStatus;
    SiteVisitEnabled: boolean;
    TeamKind: string;
    TeamStatus: string;
    DueAtLocal: string;
    Now?: Date;
}

/**
 * Pure projection, action gating, formatting, and validation helpers for the staff interviews section.
 */
export class VisitInterviewsModel {
    public static readonly MAX_PEOPLE = MAX_VISIT_INTERVIEW_PEOPLE;
    public static readonly ASK_EXPLANATION =
        'Each person gets an email with a link that works until the due date. They need no account.';
    public static readonly LINK_STILL_OFF_MESSAGE =
        'The interview is cancelled. Its link is still being turned off.';
    public static readonly KEEP_INTERVIEW_LABEL = 'Keep the interview';

    /** True when `standardID` is still present in `topics`. */
    public static HasTopic(topics: readonly VisitInterviewTopic[], standardID: string): boolean {
        return topics.some((t) => UUIDsEqual(t.StandardID, standardID));
    }

    /** Computes which actions a person row offers. */
    public static ActionsFor(
        label: VisitInterviewLabel,
        options: { CanManage: boolean; HasTopic: boolean },
    ): VisitInterviewActionAvailability {
        if (!options.CanManage) {
            return { CanSend: false, SendLabel: null, CanCancel: false, NeedsConfirm: false };
        }

        let sendLabel: 'Send again' | 'Ask again' | null = null;
        let canCancel = false;
        let needsConfirm = false;

        switch (label) {
            case 'Email failed':
            case 'Sent':
                sendLabel = 'Send again';
                canCancel = true;
                break;
            case 'Sending':
                break;
            case 'In progress':
            case 'Status unavailable':
                sendLabel = 'Send again';
                canCancel = true;
                needsConfirm = true;
                break;
            case 'Being scored':
            case 'Finished':
            case 'Could not be scored':
                sendLabel = 'Ask again';
                canCancel = true;
                break;
            case 'Read':
            case 'Did not take part':
            case 'Cancelled':
                sendLabel = 'Ask again';
                break;
            default: {
                const exhaustive: never = label;
                throw new Error(`Unhandled visit interview label: ${String(exhaustive)}`);
            }
        }

        const canSend = sendLabel !== null && options.HasTopic;
        return {
            CanSend: canSend,
            SendLabel: canSend ? sendLabel : null,
            CanCancel: canCancel,
            NeedsConfirm: needsConfirm,
        };
    }

    /** Confirmation sentence shown before cancelling or sending a new link when an interview may be live. */
    public static ConfirmPrompt(
        label: VisitInterviewLabel,
        action: 'send' | 'cancel',
        personName: string,
    ): string {
        const subject =
            label === 'Status unavailable'
                ? `We cannot tell whether ${personName} is being interviewed now.`
                : `${personName} is being interviewed now.`;
        const consequence =
            action === 'cancel'
                ? 'If you cancel, their link stops working and this interview is not used.'
                : 'If you send a new link, this one stops working.';
        return `${subject} ${consequence}`;
    }

    /**
     * Groups interviews by standard and due date. Finished and Read count toward the numerator;
     * Cancelled people remain listed but count toward neither total.
     */
    public static GroupByStandardAndDue(
        interviews: readonly VisitInterviewView[],
        topics: readonly VisitInterviewTopic[],
    ): VisitInterviewGroup[] {
        const buckets = new Map<
            string,
            {
                Key: string;
                StandardID: string;
                StandardCode: string;
                DueAt: string;
                DueMs: number;
                People: VisitInterviewView[];
            }
        >();

        for (const interview of interviews) {
            const parsedMs = Date.parse(interview.DueAt);
            const dueKey = Number.isNaN(parsedMs) ? interview.DueAt : String(parsedMs);
            const key = `${interview.StandardID.toLowerCase()}|${dueKey}`;
            const existing = buckets.get(key);
            if (existing) {
                existing.People.push(interview);
            } else {
                buckets.set(key, {
                    Key: key,
                    StandardID: interview.StandardID,
                    StandardCode: interview.StandardCode,
                    DueAt: interview.DueAt,
                    DueMs: Number.isNaN(parsedMs) ? Number.MAX_SAFE_INTEGER : parsedMs,
                    People: [interview],
                });
            }
        }

        const groups: VisitInterviewGroup[] = [];
        for (const bucket of buckets.values()) {
            const topic = topics.find((t) => UUIDsEqual(t.StandardID, bucket.StandardID));
            const people = [...bucket.People].sort((a, b) => a.PersonName.localeCompare(b.PersonName));
            let finishedCount = 0;
            let activeCount = 0;
            for (const person of people) {
                if (person.Label === 'Cancelled') {
                    continue;
                }
                activeCount += 1;
                if (person.Label === 'Finished' || person.Label === 'Read') {
                    finishedCount += 1;
                }
            }
            groups.push({
                Key: bucket.Key,
                StandardID: bucket.StandardID,
                StandardCode: bucket.StandardCode,
                Statement: topic ? topic.Statement : null,
                DueAt: bucket.DueAt,
                DueLabel: VisitInterviewsModel.FormatDueAt(bucket.DueAt),
                FinishedCount: finishedCount,
                ActiveCount: activeCount,
                CountLabel: `${finishedCount} of ${activeCount} finished`,
                People: people,
            });
        }

        return groups.sort(
            (a, b) =>
                a.StandardCode.localeCompare(b.StandardCode) ||
                a.DueAt.localeCompare(b.DueAt),
        );
    }

    /** Formats an ISO due date for display in the viewer's local time zone. */
    public static FormatDueAt(iso: string): string {
        const parsed = new Date(iso);
        if (Number.isNaN(parsed.getTime())) {
            return iso;
        }
        return DUE_DATE_TIME.format(parsed);
    }

    /** Returns the viewer's IANA time zone name for labelling due-date inputs. */
    public static LocalTimeZoneName(): string {
        try {
            return Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time';
        } catch {
            return 'local time';
        }
    }

    /** Converts an ISO timestamp to a `YYYY-MM-DDTHH:mm` value in local time. */
    public static ToLocalInput(iso: string): string {
        const parsed = new Date(iso);
        if (Number.isNaN(parsed.getTime())) {
            return '';
        }
        const pad = (n: number): string => String(n).padStart(2, '0');
        return (
            `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}` +
            `T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`
        );
    }

    /** Returns the existing due date in local input form when still ahead, otherwise empty. */
    public static DefaultDueLocal(iso: string, now: Date = new Date()): string {
        const parsed = new Date(iso);
        if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= now.getTime()) {
            return '';
        }
        return VisitInterviewsModel.ToLocalInput(iso);
    }

    /** Converts a `datetime-local` input string in the viewer's time zone to a UTC ISO moment. */
    public static LocalInputToIso(localValue: string): string {
        const trimmed = localValue.trim();
        if (trimmed.length === 0) {
            return '';
        }
        const parsed = new Date(trimmed);
        return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
    }

    /** Validates the Ask people form with `VisitInterviewRules`. */
    public static ValidateRequest(input: ValidateVisitInterviewRequestInput): string | null {
        if (input.StandardID.trim().length === 0) {
            return 'Choose a standard.';
        }
        const dueAt = VisitInterviewsModel.parseLocalDate(input.DueAtLocal);
        const result = VisitInterviewRules.CanRequest({
            ApplicationStatus: input.ApplicationStatus,
            SiteVisitEnabled: input.SiteVisitEnabled,
            TeamKind: input.TeamKind,
            TeamStatus: input.TeamStatus,
            DueAt: dueAt,
            Now: input.Now ?? new Date(),
            People: input.People,
        });
        return result.Allowed ? null : result.Reason;
    }

    /** Validates the Send again / Ask again due-date form with `VisitInterviewRules`. */
    public static ValidateResend(input: ValidateVisitInterviewResendInput): string | null {
        const dueAt = VisitInterviewsModel.parseLocalDate(input.DueAtLocal);
        const result = VisitInterviewRules.CanResend({
            ApplicationStatus: input.ApplicationStatus,
            SiteVisitEnabled: input.SiteVisitEnabled,
            TeamKind: input.TeamKind,
            TeamStatus: input.TeamStatus,
            DueAt: dueAt,
            Now: input.Now ?? new Date(),
        });
        return result.Allowed ? null : result.Reason;
    }

    /** Formats the warning message after requesting interviews when some emails were not sent. */
    public static FormatRequestResultMessage(results: readonly { Sent: boolean }[]): string | null {
        const total = results.length;
        const failed = results.filter((r) => !r.Sent).length;
        if (failed === 0) {
            return null;
        }
        if (total === 1 && failed === 1) {
            return '1 of 1 email could not be sent. Use Send again on this person.';
        }
        return `${failed} of ${total} emails could not be sent. Use Send again on those people.`;
    }

    /** Formats the warning message after resending a single interview when the email was not sent. */
    public static FormatResendResultMessage(sent: boolean): string | null {
        if (sent) {
            return null;
        }
        return '1 of 1 email could not be sent. Use Send again on this person.';
    }

    private static parseLocalDate(localValue: string): Date {
        const trimmed = localValue.trim();
        return trimmed.length > 0 ? new Date(trimmed) : new Date(Number.NaN);
    }
}
