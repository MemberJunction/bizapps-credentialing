import { describe, expect, it } from 'vitest';
import { INTERNAL_SIGN_IN_NOTE, REVIEW_INVITATION_FAILED_NOTE } from '@mj-biz-apps/credentialing-core';
import { FormatPeopleOutcome, PEOPLE_PAGE_SIZE, PageSlice, PeopleFormModel, SplitPersonName } from '../people-model';

describe('people-model', () => {
    it('formats external link, internal account note, and issuer failure outcomes with matching variants', () => {
        const external = FormatPeopleOutcome('rev@example.test', {
            EmailSent: false,
            InvitationUrl: 'http://localhost:4050/magic-link/redeem?token=abc',
            ExpiresAt: '2026-11-20T12:00:00.000Z',
            InvitationNote: null,
        });
        expect(external.Variant).toBe('success');
        expect(external.InvitationUrl).toContain('token=abc');
        expect(external.PrimaryMessage).toContain('Copy this link and send it to rev@example.test.');

        const internal = FormatPeopleOutcome('exec@example.test', {
            EmailSent: false,
            InvitationUrl: null,
            ExpiresAt: null,
            InvitationNote: INTERNAL_SIGN_IN_NOTE,
        });
        expect(internal.Variant).toBe('info');
        expect(internal.InvitationUrl).toBeNull();
        expect(internal.PrimaryMessage).toBe(INTERNAL_SIGN_IN_NOTE);

        const failed = FormatPeopleOutcome('rev@example.test', {
            EmailSent: false,
            InvitationUrl: null,
            ExpiresAt: null,
            InvitationNote: REVIEW_INVITATION_FAILED_NOTE,
        });
        expect(failed.Variant).toBe('warning');
        expect(failed.PrimaryMessage).toBe(REVIEW_INVITATION_FAILED_NOTE);
    });

    it('validates reviewer, committee, and signatory form fields', () => {
        const form = new PeopleFormModel();
        form.Kind = 'Reviewer';
        expect(form.CanSubmit()).toBe(false);
        expect(form.ValidationMessage()).toBe("Enter the person's email address.");

        form.Email = 'r@example.test';
        form.FirstName = 'Riley';
        form.LastName = 'Reviewer';
        expect(form.CanSubmit()).toBe(true);

        form.Kind = 'Signatory';
        expect(form.CanSubmit()).toBe(false);
        expect(form.ValidationMessage()).toBe("Enter the signatory's title.");

        form.Title = 'Executive Director';
        expect(form.CanSubmit()).toBe(true);
    });

    it('splits display names and slices pages at 50', () => {
        expect(PEOPLE_PAGE_SIZE).toBe(50);
        expect(SplitPersonName('Jane Anne Doe')).toEqual({ FirstName: 'Jane Anne', LastName: 'Doe' });
        expect(SplitPersonName('Cher')).toEqual({ FirstName: 'Cher', LastName: 'Cher' });
        expect(SplitPersonName('')).toEqual({ FirstName: 'Person', LastName: 'Person' });

        const rows = Array.from({ length: 55 }, (_, i) => i + 1);
        const page2 = PageSlice(rows, 1, PEOPLE_PAGE_SIZE);
        expect(page2.Items).toEqual([51, 52, 53, 54, 55]);
        expect(page2.TotalPages).toBe(2);
    });
});
