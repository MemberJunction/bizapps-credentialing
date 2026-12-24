import type { mjBizAppsCredentialingSiteVisitInterviewEntity } from '@mj-biz-apps/credentialing-entities';
import type { ApplicationStatus } from './ApplicationLifecycleRules.js';
import { InvitationRules } from './InvitationRules.js';
import type { RuleResult } from './RuleResult.js';
import { SiteVisitRules } from './SiteVisitRules.js';

/** What the interview system reports. 'Unknown' means it could not be read. */
export type VisitInterviewState =
    | 'Not Sent'
    | 'Sending'
    | 'Sent'
    | 'In Progress'
    | 'Scoring'
    | 'Finished'
    | 'Failed'
    | 'Unknown';

/**
 * What happened to one link. 'Superseded': the interview was cancelled or sent again meanwhile.
 * 'Failed': no email went out and no link works.
 */
export type VisitInterviewSendOutcome = 'Sent' | 'Superseded' | 'Failed';

export type VisitInterviewStatus = mjBizAppsCredentialingSiteVisitInterviewEntity['Status']; // 'Open' | 'Read' | 'Cancelled'

export type VisitInterviewLabel =
    | 'Email failed'
    | 'Sending'
    | 'Sent'
    | 'In progress'
    | 'Being scored'
    | 'Finished'
    | 'Could not be scored'
    | 'Read'
    | 'Did not take part'
    | 'Cancelled'
    | 'Status unavailable';

/** Shown when the standards with staff interview questions could not be read. */
export const VISIT_INTERVIEW_TOPICS_UNAVAILABLE_REASON =
    'The interview questions could not be checked. Try again in a few minutes.';

/** Maximum number of people that can be requested in a single batch. */
export const MAX_VISIT_INTERVIEW_PEOPLE = 50;

/** Maximum length of an interviewed person's name. */
export const MAX_VISIT_INTERVIEW_NAME_LENGTH = 200;

/** Maximum length of an interviewed person's title. */
export const MAX_VISIT_INTERVIEW_TITLE_LENGTH = 200;

/** Maximum length of an interviewed person's email address. */
export const MAX_VISIT_INTERVIEW_EMAIL_LENGTH = 255;

/** One person included in a staff interview request. */
export interface VisitInterviewPersonInput {
    Name: string;
    Title: string | null;
    Email: string;
}

/** Input shared by requesting and resending staff interviews. */
export interface VisitInterviewResendInput {
    ApplicationStatus: ApplicationStatus;
    SiteVisitEnabled: boolean;
    TeamKind: string;
    TeamStatus: string;
    DueAt: Date;
    Now: Date;
}

const SINGLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

function validatePeople(people: readonly VisitInterviewPersonInput[]): RuleResult {
    if (people.length === 0) {
        return {
            Allowed: false,
            Reason: 'Add at least one person to interview.',
        };
    }
    if (people.length > MAX_VISIT_INTERVIEW_PEOPLE) {
        return {
            Allowed: false,
            Reason: `Ask at most ${MAX_VISIT_INTERVIEW_PEOPLE} people at a time.`,
        };
    }

    const seen = new Set<string>();
    for (const person of people) {
        const name = person.Name.trim();
        if (name.length === 0) {
            return {
                Allowed: false,
                Reason: 'Give the name of every person.',
            };
        }
        if (name.length > MAX_VISIT_INTERVIEW_NAME_LENGTH) {
            return {
                Allowed: false,
                Reason: `Each person's name must be at most ${MAX_VISIT_INTERVIEW_NAME_LENGTH} characters.`,
            };
        }
        if (person.Title != null && person.Title.trim().length > MAX_VISIT_INTERVIEW_TITLE_LENGTH) {
            return {
                Allowed: false,
                Reason: `Each person's title must be at most ${MAX_VISIT_INTERVIEW_TITLE_LENGTH} characters.`,
            };
        }
        const email = person.Email.trim();
        if (email.length > MAX_VISIT_INTERVIEW_EMAIL_LENGTH) {
            return {
                Allowed: false,
                Reason: `Each person's email must be at most ${MAX_VISIT_INTERVIEW_EMAIL_LENGTH} characters.`,
            };
        }
        if (!SINGLE_EMAIL_PATTERN.test(email)) {
            return {
                Allowed: false,
                Reason: 'Give a valid email address for every person.',
            };
        }
        const normalized = InvitationRules.NormalizeEmail(email);
        if (seen.has(normalized)) {
            return {
                Allowed: false,
                Reason: 'Each person can be listed only once.',
            };
        }
        seen.add(normalized);
    }

    return { Allowed: true };
}

/**
 * Pure domain rules for labelling, requesting, resending, and marking read staff interviews on a site visit.
 */
export class VisitInterviewRules {
    /**
     * Derives the staff-facing label from the row status, live interview state, and due date.
     */
    public static Label(input: {
        Status: VisitInterviewStatus;
        State: VisitInterviewState;
        DueAt: Date;
        Now: Date;
    }): VisitInterviewLabel {
        if (input.Status === 'Cancelled') {
            return 'Cancelled';
        }
        if (input.Status === 'Read') {
            return 'Read';
        }
        switch (input.State) {
            case 'Not Sent':
                return 'Email failed';
            case 'Sending':
                return 'Sending';
            case 'In Progress':
                return 'In progress';
            case 'Scoring':
                return 'Being scored';
            case 'Finished':
                return 'Finished';
            case 'Failed':
                return 'Could not be scored';
            case 'Unknown':
                return 'Status unavailable';
            case 'Sent':
                return input.DueAt.getTime() <= input.Now.getTime() ? 'Did not take part' : 'Sent';
            default: {
                const exhaustive: never = input.State;
                throw new Error(`Unhandled visit interview state: ${String(exhaustive)}`);
            }
        }
    }

    /**
     * Validates sending a new link for an existing staff interview.
     */
    public static CanResend(input: VisitInterviewResendInput): RuleResult {
        const canAdd = SiteVisitRules.CanAddPart(input);
        if (!canAdd.Allowed) {
            return canAdd;
        }
        const dueTime = input.DueAt.getTime();
        const nowTime = input.Now.getTime();
        if (Number.isNaN(dueTime) || Number.isNaN(nowTime) || dueTime <= nowTime) {
            return {
                Allowed: false,
                Reason: 'Choose a due date in the future.',
            };
        }
        return { Allowed: true };
    }

    /**
     * Validates requesting staff interviews for a batch of people.
     */
    public static CanRequest(input: VisitInterviewResendInput & { People: readonly VisitInterviewPersonInput[] }): RuleResult {
        const canResend = VisitInterviewRules.CanResend(input);
        if (!canResend.Allowed) {
            return canResend;
        }
        return validatePeople(input.People);
    }

    /**
     * Validates marking an interview as read. Only a `Finished` interview may be marked read.
     */
    public static CanMarkRead(label: VisitInterviewLabel): RuleResult {
        if (label !== 'Finished') {
            return {
                Allowed: false,
                Reason: 'Only a finished interview can be marked as read.',
            };
        }
        return { Allowed: true };
    }
}
