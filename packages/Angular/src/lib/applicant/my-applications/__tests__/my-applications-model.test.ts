import { describe, expect, it } from 'vitest';
import type { DocumentLedger, MyApplication, MyCredential, MySubject } from '@mj-biz-apps/credentialing-core';
import {
    NeedsYouBySubject,
    FormatApplicationAction,
    FormatApplicationProgress,
    FormatSiteVisitSummary,
    FormatVisitInterviewsSummary,
    NO_APPLICATIONS_MESSAGE,
    NO_SUBJECT_MESSAGE,
    PICKER_HEADING,
    ResolveApplicantView,
    VisibleSiteVisits,
} from '../my-applications-model';

const S1: MySubject = {
    SubjectID: '11111111-1111-1111-1111-111111111111',
    DisplayName: 'Sample Applicant One',
    SubjectType: 'Person',
    Applications: [],
};

const S2: MySubject = {
    SubjectID: '22222222-2222-2222-2222-222222222222',
    DisplayName: 'Sample Applicant Two',
    SubjectType: 'Person',
    Applications: [],
};

const FOREIGN = '99999999-9999-9999-9999-999999999999';

const draftApplication = (applicationID: string): MyApplication => ({
    ApplicationID: applicationID,
    ProgramName: 'Clinic',
    VersionLabel: '2027',
    OrganizationName: 'Sample Council',
    SubjectNoun: 'applicant',
    Status: 'Draft',
    SubmittedAt: null,
    ConfirmedCount: 0,
    StandardCount: 1,
    IsRenewal: false,
    RenewalBanner: null,
});

describe('ResolveApplicantView', () => {
    it('returns NotAvailable when the URL carries a subjectId the user has no contact row on', () => {
        expect(ResolveApplicantView({ subjectId: FOREIGN }, [S1], null)).toEqual({ Kind: 'NotAvailable' });
        expect(ResolveApplicantView({ subjectId: S1.SubjectID }, [], null)).toEqual({ Kind: 'NotAvailable' });
        expect(ResolveApplicantView({ subjectId: 'not-a-uuid' }, [S1, S2], S1.SubjectID)).toEqual({ Kind: 'NotAvailable' });
    });

    it('returns NoSubjects when the caller has zero subjects and no denied URL param', () => {
        expect(ResolveApplicantView({}, [], null)).toEqual({ Kind: 'NoSubjects' });
        expect(NO_SUBJECT_MESSAGE).toBe("Your account is not linked to an applicant record. Ask the program's staff to invite you.");
        expect(NO_APPLICATIONS_MESSAGE).toBe('You have no applications yet.');
        expect(PICKER_HEADING).toBe('Choose who you are working for');
    });

    it('never shows the picker when the user has a single subject and syncs subjectId to URL', () => {
        expect(ResolveApplicantView({}, [S1], null)).toEqual({
            Kind: 'Applications',
            Subject: S1,
            NeedsUrlSync: true,
            CanSwitch: false,
        });
        expect(ResolveApplicantView({ subjectId: S1.SubjectID }, [S1], S1.SubjectID)).toEqual({
            Kind: 'Applications',
            Subject: S1,
            NeedsUrlSync: false,
            CanSwitch: false,
        });
    });

    it('lands on PickSubject when the user has multiple subjects and none is selected', () => {
        expect(ResolveApplicantView({}, [S1, S2], null)).toEqual({
            Kind: 'PickSubject',
            Subjects: [S1, S2],
        });
    });

    it('opens the URL-named subject when multiple subjects exist, surviving reload and deep links', () => {
        expect(ResolveApplicantView({ subjectId: S2.SubjectID.toLowerCase() }, [S1, S2], null)).toEqual({
            Kind: 'Applications',
            Subject: S2,
            NeedsUrlSync: false,
            CanSwitch: true,
        });
    });

    it('carries the SubjectContext selection when returning to a tab without subjectId in params', () => {
        expect(ResolveApplicantView({}, [S1, S2], S2.SubjectID)).toEqual({
            Kind: 'Applications',
            Subject: S2,
            NeedsUrlSync: true,
            CanSwitch: true,
        });
    });

    describe('when the URL names an application and no subject', () => {
        const forPerson: MySubject = { ...S1, Applications: [draftApplication('AAAAAAAA-1111-1111-1111-111111111111')] };
        const forOrganization: MySubject = { ...S2, Applications: [draftApplication('BBBBBBBB-2222-2222-2222-222222222222')] };
        const subjects = [forPerson, forOrganization];

        it('opens the subject that owns the application instead of the picker', () => {
            expect(ResolveApplicantView({ applicationId: 'bbbbbbbb-2222-2222-2222-222222222222' }, subjects, null)).toEqual({
                Kind: 'Applications',
                Subject: forOrganization,
                NeedsUrlSync: true,
                CanSwitch: true,
            });
        });

        it('prefers the owner of the application over the subject chosen earlier', () => {
            const view = ResolveApplicantView({ applicationId: 'BBBBBBBB-2222-2222-2222-222222222222' }, subjects, forPerson.SubjectID);
            expect(view).toMatchObject({ Kind: 'Applications', Subject: { SubjectID: forOrganization.SubjectID } });
        });

        it('keeps the subject the URL names, even when another one owns the application', () => {
            const view = ResolveApplicantView(
                { subjectId: forPerson.SubjectID, applicationId: 'BBBBBBBB-2222-2222-2222-222222222222' },
                subjects,
                null,
            );
            expect(view).toMatchObject({ Kind: 'Applications', Subject: { SubjectID: forPerson.SubjectID } });
        });

        it('falls back to the picker for an application none of the subjects owns, and for a blank one', () => {
            expect(ResolveApplicantView({ applicationId: FOREIGN }, subjects, null).Kind).toBe('PickSubject');
            expect(ResolveApplicantView({ applicationId: '  ' }, subjects, null).Kind).toBe('PickSubject');
        });
    });
});

describe('application display helpers', () => {
    it('shows Continue for Draft and View for submitted statuses', () => {
        expect(FormatApplicationAction('Draft')).toBe('Continue');
        expect(FormatApplicationAction('Submitted')).toBe('View');
        expect(FormatApplicationAction('In Review')).toBe('View');
        expect(FormatApplicationAction('Decided')).toBe('View');
        expect(FormatApplicationAction('Withdrawn')).toBe('View');
    });

    it('formats confirmed progress count', () => {
        expect(FormatApplicationProgress({ ConfirmedCount: 2, StandardCount: 5 })).toBe('2 of 5 confirmed');
        expect(FormatApplicationProgress({ ConfirmedCount: 0, StandardCount: 3 })).toBe('0 of 3 confirmed');
    });

    it('filters out cancelled site visits and formats dates and format without team details', () => {
        const visits = VisibleSiteVisits([
            {
                StartsAt: '2027-04-02T14:00:00.000Z',
                EndsAt: '2027-04-02T17:00:00.000Z',
                Format: 'Virtual',
                Location: null,
                Status: 'Cancelled',
            },
            {
                StartsAt: '2027-04-05T14:00:00.000Z',
                EndsAt: '2027-04-05T17:00:00.000Z',
                Format: 'On Site',
                Location: 'HQ Building',
                Status: 'Confirmed',
            },
        ]);
        expect(visits).toHaveLength(1);
        const line = FormatSiteVisitSummary(visits[0]);
        expect(line).toContain('On Site');
        expect(line).toContain('Confirmed');
        expect(line).toContain('2027');
    });

    it('formats applicant staff interviews summary with only names and status, or null when missing/empty', () => {
        expect(FormatVisitInterviewsSummary(undefined)).toBeNull();
        expect(FormatVisitInterviewsSummary([])).toBeNull();
        expect(
            FormatVisitInterviewsSummary([
                { PersonName: 'Rosa Diaz', Finished: true },
                { PersonName: 'Ben Cole', Finished: false },
                { PersonName: 'Omar Khan', Finished: null },
            ]),
        ).toBe('Staff interviews: Rosa Diaz (finished), Ben Cole (not finished), Omar Khan (status unavailable)');
    });
});

describe('NeedsYouBySubject', () => {
    const app = (id: string, status: MyApplication['Status'], program = 'Clinic'): MyApplication => ({
        ApplicationID: id,
        ProgramName: program,
        VersionLabel: 'v1',
        OrganizationName: 'Board',
        SubjectNoun: 'clinic',
        Status: status,
        SubmittedAt: null,
        ConfirmedCount: 2,
        StandardCount: 2,
        IsRenewal: false,
        RenewalBanner: null,
    });

    it('lists each application its own needs: documents from its ledger, conditions from its credential', () => {
        const ledger: DocumentLedger = {
            ProgramName: 'Clinic',
            VersionLabel: 'v1',
            ApplicationID: 'A-DRAFT',
            ApplicationStatus: 'Draft',
            Rows: [{ RequirementID: 'R1', Name: 'Policy', Description: null, IsRequired: true, RestrictedAllowed: false, Document: null, Attestation: null, Locked: false, LockedReason: null }],
        };
        const credential: MyCredential = {
            CredentialID: 'C',
            ProgramName: 'Clinic',
            CredentialNumber: 'N1',
            Status: 'Active',
            Standing: 'Full',
            StandingLabel: 'Full',
            IssuedOn: '2026-01-01',
            ExpiresOn: '2029-01-01',
            Cycle: null,
            Decision: { Outcome: 'Approved', EffectiveDate: null, Recommendations: [], HasLetter: false },
            Conditions: [{ ConditionID: 'K1', Body: 'Train staff', DueOn: '2027-01-01', Status: 'Open', IsOverdue: false, StandardCodes: [], ResolutionNote: null, ResolvedAt: null }],
            DecisionID: 'D',
            RenewalApplicationID: null,
            VerificationURL: null,
        };
        const map = NeedsYouBySubject({ Applications: [app('A-DRAFT', 'Draft'), app('A-DONE', 'Decided'), app('A-RPT', 'Response to Report', 'Other')] }, [ledger], [credential]);
        expect(map.get('a-draft')?.map((i) => i.Key)).toEqual(['submit', 'document:R1']);
        expect(map.get('a-done')?.map((i) => i.Key)).toEqual(['condition:K1']);
        expect(map.get('a-rpt')?.map((i) => i.Key)).toEqual(['report-response']);
    });
});
