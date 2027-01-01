/**
 * Pure state, form validation, paging helpers, and result formatting for the Staff People screen.
 */
import {
    INTERNAL_SIGN_IN_NOTE,
    InvitationRules,
    type PeopleLinkResult,
} from '@mj-biz-apps/credentialing-core';
import {
    FormatInvitationOutcome,
    type FormattedInvitationOutcome,
} from '../pipeline/invite-wizard-model';
import { PIPELINE_PAGE_SIZE, PageSlice, type PagedSlice } from '../pipeline/pipeline-data';

export const PEOPLE_PAGE_SIZE = PIPELINE_PAGE_SIZE;
export { PageSlice, type PagedSlice };

export type PeopleInviteKind = 'Reviewer' | 'Committee' | 'Signatory';

/** Formatted result panel outcome with the alert variant matching internal vs external vs failure. */
export interface FormattedPeopleOutcome extends FormattedInvitationOutcome {
    Variant: 'success' | 'info' | 'warning';
}

/** Formats the result panel shown after inviting a person or sending a review link. */
export function FormatPeopleOutcome(email: string, outcome: PeopleLinkResult): FormattedPeopleOutcome {
    const formatted = FormatInvitationOutcome(email, outcome);
    let variant: FormattedPeopleOutcome['Variant'] = 'success';
    if (!outcome.EmailSent && (outcome.InvitationUrl == null || outcome.InvitationUrl.trim().length === 0)) {
        variant = outcome.InvitationNote === INTERNAL_SIGN_IN_NOTE ? 'info' : 'warning';
    }
    return { ...formatted, Variant: variant };
}

/** Splits a display name into first and last name when re-sending a status update for an existing row. */
export function SplitPersonName(fullName: string): { FirstName: string; LastName: string } {
    const parts = fullName.trim().split(/\s+/).filter((p) => p.length > 0);
    if (parts.length === 0) {
        return { FirstName: 'Person', LastName: 'Person' };
    }
    if (parts.length === 1) {
        return { FirstName: parts[0], LastName: parts[0] };
    }
    return { FirstName: parts.slice(0, -1).join(' '), LastName: parts[parts.length - 1] };
}

/** Mutable form model for Invite reviewer, Add committee member, and Name a signatory dialogs. */
export class PeopleFormModel {
    public Kind: PeopleInviteKind = 'Reviewer';
    public CommitteeID = '';
    public CommitteeName = '';
    public Email = '';
    public FirstName = '';
    public LastName = '';
    public Title = '';

    public ValidationMessage(): string | null {
        const check = InvitationRules.ValidatePersonFields({
            Email: this.Email,
            FirstName: this.FirstName,
            LastName: this.LastName,
            RequireName: true,
            Title: this.Title,
            RequireTitle: this.Kind === 'Signatory',
        });
        return check.Allowed ? null : check.Reason;
    }

    public CanSubmit(): boolean {
        return this.ValidationMessage() == null;
    }
}
