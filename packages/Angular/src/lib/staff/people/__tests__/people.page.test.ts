import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    GetPeopleOperation,
    INTERNAL_SIGN_IN_NOTE,
    InviteReviewerOperation,
    SendReviewLinkOperation,
    SetCommitteeMemberOperation,
    SetSignatoryOperation,
    type GetPeopleOutput,
} from '@mj-biz-apps/credentialing-core';
import { PeoplePage } from '../people.page';

function createPage(): PeoplePage {
    const cdr: ChangeDetectorRef = { markForCheck: vi.fn(), detach: vi.fn(), detectChanges: vi.fn(), checkNoChanges: vi.fn(), reattach: vi.fn() };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new PeoplePage());
}

const ORG_A = { ID: 'A1111111-1111-1111-1111-111111111111', Name: 'Sample Accrediting Body A' };
const COMMITTEE_A = { CommitteeID: 'C1111111-1111-1111-1111-111111111111', Name: 'Standards Committee', Members: [] };

const SAMPLE_PEOPLE: GetPeopleOutput = {
    Reviewers: [{ UserID: 'U-REV', Name: 'Riley Reviewer', Email: 'riley@example.test', OpenAssignments: 2 }],
    Committees: [
        {
            ...COMMITTEE_A,
            Members: [{ UserID: 'U-CM', Name: 'Casey Member', Email: 'casey@example.test' }],
        },
    ],
    Signatories: [
        { UserID: 'U-SIG', Name: 'Sam Signer', Email: 'sam@example.test', Title: 'Executive Director', IsActive: true },
    ],
};

describe('PeoplePage', () => {
    afterEach(() => vi.restoreAllMocks());

    it('loads reviewers, committees, and signatories when Organizations is set', async () => {
        const getSpy = vi.spyOn(GetPeopleOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: SAMPLE_PEOPLE,
        });

        const page = createPage();
        page.Organizations = [ORG_A];
        await Promise.resolve();
        await Promise.resolve();

        expect(getSpy).toHaveBeenCalledWith({ AccreditingOrganizationID: ORG_A.ID }, expect.any(Object));
        expect(page.People.Reviewers).toHaveLength(1);
        expect(page.People.Reviewers[0].OpenAssignments).toBe(2);
        expect(page.People.Committees[0].Members).toHaveLength(1);
        expect(page.People.Signatories[0].Title).toBe('Executive Director');
    });

    it('invites a reviewer, adds a committee member, names a signatory, and shows B2 result panels', async () => {
        vi.spyOn(GetPeopleOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: SAMPLE_PEOPLE,
        });
        vi.spyOn(InviteReviewerOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                UserID: 'U-NEW-REV',
                EmailSent: false,
                InvitationUrl: 'http://localhost:4050/magic-link/redeem?token=rev1',
                ExpiresAt: '2026-11-20T12:00:00.000Z',
                InvitationNote: null,
            },
        });
        vi.spyOn(SetCommitteeMemberOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                UserID: 'U-NEW-CM',
                EmailSent: false,
                InvitationUrl: 'http://localhost:4050/magic-link/redeem?token=cm1',
                ExpiresAt: '2026-11-20T12:00:00.000Z',
                InvitationNote: null,
            },
        });
        vi.spyOn(SetSignatoryOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                UserID: 'U-INTERNAL-SIG',
                EmailSent: false,
                InvitationUrl: null,
                ExpiresAt: null,
                InvitationNote: INTERNAL_SIGN_IN_NOTE,
            },
        });

        const page = createPage();
        page.SelectedOrganizationID = ORG_A.ID;

        page.OpenInviteDialog('Reviewer');
        page.Form.Email = 'new.rev@example.test';
        page.Form.FirstName = 'New';
        page.Form.LastName = 'Reviewer';
        await page.SubmitInvite();
        expect(page.FormStep).toBe('Result');
        expect(page.Outcome?.InvitationUrl).toContain('token=rev1');

        page.OpenInviteDialog('Committee', COMMITTEE_A);
        page.Form.Email = 'new.cm@example.test';
        page.Form.FirstName = 'New';
        page.Form.LastName = 'Member';
        await page.SubmitInvite();
        expect(page.FormStep).toBe('Result');
        expect(page.Outcome?.InvitationUrl).toContain('token=cm1');

        page.OpenInviteDialog('Signatory');
        page.Form.Email = 'exec@example.test';
        page.Form.FirstName = 'Exec';
        page.Form.LastName = 'Director';
        page.Form.Title = 'Executive Director';
        await page.SubmitInvite();
        expect(page.FormStep).toBe('Result');
        expect(page.Outcome?.Variant).toBe('info');
        expect(page.Outcome?.PrimaryMessage).toBe(INTERNAL_SIGN_IN_NOTE);
    });

    it('sends a new review link and deactivates a committee member', async () => {
        const getSpy = vi.spyOn(GetPeopleOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: SAMPLE_PEOPLE,
        });
        const sendSpy = vi.spyOn(SendReviewLinkOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                EmailSent: false,
                InvitationUrl: 'http://localhost:4050/magic-link/redeem?token=reissue',
                ExpiresAt: '2026-11-20T12:00:00.000Z',
                InvitationNote: null,
            },
        });
        const setCmSpy = vi.spyOn(SetCommitteeMemberOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                UserID: 'U-CM',
                EmailSent: false,
                InvitationUrl: null,
                ExpiresAt: null,
                InvitationNote: null,
            },
        });

        const page = createPage();
        page.SelectedOrganizationID = ORG_A.ID;

        await page.SendNewLink(SAMPLE_PEOPLE.Reviewers[0], 'Reviewer');
        expect(sendSpy).toHaveBeenCalledWith(
            { UserID: 'U-REV', AccreditingOrganizationID: ORG_A.ID, As: 'Reviewer' },
            expect.any(Object),
        );
        expect(page.OutcomeDialogOpen).toBe(true);
        expect(page.Outcome?.InvitationUrl).toContain('token=reissue');

        await page.DeactivateCommitteeMember(SAMPLE_PEOPLE.Committees[0], SAMPLE_PEOPLE.Committees[0].Members[0]);
        expect(setCmSpy).toHaveBeenCalledWith(
            {
                CommitteeID: COMMITTEE_A.CommitteeID,
                Email: 'casey@example.test',
                FirstName: 'Casey',
                LastName: 'Member',
                Active: false,
            },
            expect.any(Object),
        );
        expect(getSpy).toHaveBeenCalledTimes(1);
    });
});
