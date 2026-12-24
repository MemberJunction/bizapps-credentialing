import { describe, expect, it } from 'vitest';
import type { ApplicationWorkspace, WorkspaceStandard, WorkspaceStandardResponse } from '@mj-biz-apps/credentialing-core';
import {
    AssessmentAction,
    ApplicationCounts,
    ApplyResponseUpdate,
    AssessmentStateLabel,
    CANNOT_PREFILL_BANNER,
    CONFIRMED_LOCKED_SENTENCE,
    FormatCitationChip,
    FormatRefreshSummary,
    IntakeSentence,
    MatchesRunnerFilter,
    NO_CHANGES_TO_SAVE_REASON,
    ParseRunnerFilter,
    ResolveCardActions,
    ResolveRunnerSelection,
    ResponseStateLabel,
    SAVE_DRAFT_BEFORE_CONFIRMING_REASON,
    SectionCounts,
    ShowRefreshPrefills,
} from '../runner-model';

function makeResponse(overrides: Partial<WorkspaceStandardResponse> = {}): WorkspaceStandardResponse {
    return {
        ResponseID: 'R1111111-1111-1111-1111-111111111111',
        Status: 'Empty',
        ResponseText: null,
        SelfAssessment: null,
        AuthorType: 'Human',
        ConfirmedByName: null,
        ConfirmedAt: null,
        UpdatedAt: '2026-11-17T10:00:00.000Z',
        SourceType: null,
        SourceLabel: null,
        SourceRetrievedAt: null,
        IsStale: false,
        ReopenReason: null,
        Explanation: null,
        Citations: [],
        ...overrides,
    };
}

function makeStandard(overrides: Partial<WorkspaceStandard> = {}): WorkspaceStandard {
    return {
        StandardID: 'S1111111-1111-1111-1111-111111111111',
        Code: '1.1',
        Statement: 'Maintain a written safety plan.',
        Guidance: 'Approved annually.',
        ResponseType: 'Narrative',
        IntakeMode: 'Manual',
        IsEligibility: false,
        IsNewForVersion: false,
        Flags: [],
        MessageCount: 0,
        EvidenceHint: null,
        Response: makeResponse(),
        ...overrides,
    };
}

function makeWorkspace(): ApplicationWorkspace {
    return {
        Application: {
            ApplicationID: 'A1111111-1111-1111-1111-111111111111',
            SubjectID: 'B1111111-1111-1111-1111-111111111111',
            ProgramName: 'Sample Applicant Program',
            VersionLabel: '2026',
            OrganizationName: 'Sample Body A',
            SubjectNoun: 'professional',
            Status: 'Draft',
            SubmittedAt: null,
            ConfirmedCount: 1,
            StandardCount: 3,
            IsRenewal: false,
            RenewalBanner: null,
            RequiresGoverningBodyAttestation: false,
            WithdrawalReason: null,
            CanPrefill: false,
        },
        Sections: [
            {
                SectionID: 'SEC11111-1111-1111-1111-111111111111',
                Number: '1',
                Name: 'Eligibility',
                Description: null,
                Standards: [
                    makeStandard({
                        StandardID: 'ST111111-1111-1111-1111-111111111111',
                        Code: '1.1',
                        IsEligibility: true,
                        IsNewForVersion: false,
                        Flags: [],
                        MessageCount: 0,
                        Response: makeResponse({ ResponseID: 'R1', Status: 'Confirmed', ConfirmedByName: 'Applicant A', ConfirmedAt: '2026-11-17T11:00:00.000Z' }),
                    }),
                    makeStandard({
                        StandardID: 'ST222222-2222-2222-2222-222222222222',
                        Code: '1.2',
                        IsNewForVersion: true,
                        Flags: [],
                        MessageCount: 0,
                        Response: makeResponse({ ResponseID: 'R2', Status: 'Drafted', ResponseText: 'Draft text', SelfAssessment: 'Met' }),
                    }),
                ],
            },
            {
                SectionID: 'SEC22222-2222-2222-2222-222222222222',
                Number: '2',
                Name: 'Practice',
                Description: 'Practice standards',
                Standards: [
                    makeStandard({
                        StandardID: 'ST333333-3333-3333-3333-333333333333',
                        Code: '2.1',
                        IsNewForVersion: false,
                        Flags: [],
                        MessageCount: 0,
                        Response: makeResponse({ ResponseID: 'R3', Status: 'Empty' }),
                    }),
                ],
            },
        ],
        ApplicationMessageCount: 0,
    };
}

describe('runner-model filters and counts', () => {
    it('parses filter params with Needs your review as default', () => {
        expect(ParseRunnerFilter(undefined)).toBe('needs-review');
        expect(ParseRunnerFilter('')).toBe('needs-review');
        expect(ParseRunnerFilter('unknown')).toBe('needs-review');
        expect(ParseRunnerFilter('confirmed')).toBe('confirmed');
        expect(ParseRunnerFilter('ALL')).toBe('all');
    });

    it('matches standards by filter membership', () => {
        const empty = makeStandard({ Response: makeResponse({ Status: 'Empty' }) });
        const drafted = makeStandard({ Response: makeResponse({ Status: 'Drafted' }) });
        const prefilled = makeStandard({ Response: makeResponse({ Status: 'Prefilled' }) });
        const confirmed = makeStandard({ Response: makeResponse({ Status: 'Confirmed' }) });

        expect(MatchesRunnerFilter(empty, 'needs-review')).toBe(true);
        expect(MatchesRunnerFilter(drafted, 'needs-review')).toBe(true);
        expect(MatchesRunnerFilter(prefilled, 'needs-review')).toBe(true);
        expect(MatchesRunnerFilter(confirmed, 'needs-review')).toBe(false);

        expect(MatchesRunnerFilter(confirmed, 'confirmed')).toBe(true);
        expect(MatchesRunnerFilter(drafted, 'confirmed')).toBe(false);

        expect(MatchesRunnerFilter(empty, 'all')).toBe(true);
        expect(MatchesRunnerFilter(confirmed, 'all')).toBe(true);

        const pendingAssessment = makeStandard({
            ResponseType: 'Assessment',
            Assessment: { Timing: 'Before Submission', Status: 'Pending', Source: null, RecordedAt: null, Score: null, Session: null },
        });
        const passedAssessment = makeStandard({
            ResponseType: 'Assessment',
            Assessment: { Timing: 'Before Submission', Status: 'Passed', Source: 'Exam', RecordedAt: '2026-12-08T10:00:00Z', Score: null, Session: null },
        });
        expect(MatchesRunnerFilter(pendingAssessment, 'needs-review')).toBe(true);
        expect(MatchesRunnerFilter(pendingAssessment, 'confirmed')).toBe(false);
        expect(MatchesRunnerFilter(passedAssessment, 'needs-review')).toBe(false);
        expect(MatchesRunnerFilter(passedAssessment, 'confirmed')).toBe(true);
    });

    it('excludes Assessment standards from confirmed/total response counts and maps assessment state labels', () => {
        const ws = makeWorkspace();
        ws.Sections[0].Standards.push(
            makeStandard({
                StandardID: 'ST-ASSESS',
                Code: '1.3',
                ResponseType: 'Assessment',
                Assessment: { Timing: 'During Review', Status: 'Pending', Source: null, RecordedAt: null, Score: null, Session: null },
            }),
        );
        expect(SectionCounts(ws.Sections[0])).toEqual({
            SectionID: ws.Sections[0].SectionID,
            Confirmed: 1,
            Total: 2,
            HasNew: true,
            Percent: 50,
        });
        expect(AssessmentStateLabel('Pending')).toBe('Pending');
        expect(AssessmentStateLabel('Passed')).toBe('Passed');
        expect(AssessmentStateLabel('Failed')).toBe('Did not pass');
    });

    it('computes section counts, NEW marker, and application totals', () => {
        const ws = makeWorkspace();
        expect(SectionCounts(ws.Sections[0])).toEqual({
            SectionID: ws.Sections[0].SectionID,
            Confirmed: 1,
            Total: 2,
            HasNew: true,
            Percent: 50,
        });
        expect(SectionCounts(ws.Sections[1])).toEqual({
            SectionID: ws.Sections[1].SectionID,
            Confirmed: 0,
            Total: 1,
            HasNew: false,
            Percent: 0,
        });
        expect(ApplicationCounts(ws)).toEqual({ Confirmed: 1, Total: 3, Percent: 33 });
    });

    it('resolves section and filter selection from URL and updates counts after response changes', () => {
        const ws = makeWorkspace();
        const defaultSel = ResolveRunnerSelection(ws, null, null);
        expect(defaultSel.SectionID).toBe(ws.Sections[0].SectionID);
        expect(defaultSel.Filter).toBe('needs-review');
        expect(defaultSel.VisibleStandards.map((s) => s.Code)).toEqual(['1.2']);

        const confirmedSel = ResolveRunnerSelection(ws, ws.Sections[0].SectionID.toLowerCase(), 'confirmed');
        expect(confirmedSel.VisibleStandards.map((s) => s.Code)).toEqual(['1.1']);

        const updatedWs = ApplyResponseUpdate(
            ws,
            makeResponse({ ResponseID: 'R2', Status: 'Confirmed', ResponseText: 'Draft text', SelfAssessment: 'Met' }),
        );
        expect(updatedWs.Application.ConfirmedCount).toBe(2);
        expect(SectionCounts(updatedWs.Sections[0]).Confirmed).toBe(2);
    });
});

describe('runner-model copy and card actions', () => {
    it('returns the exact intake mode sentences and non-prefill banner', () => {
        expect(CANNOT_PREFILL_BANNER).toBe('This program does not draft answers. Every answer is written by you.');
        expect(IntakeSentence('Manual')).toBe('Nothing is drafted for this standard. Write your own answer.');
        expect(IntakeSentence('Locate')).toBe('The assistant points to passages in your documents. It does not write this answer.');
        expect(IntakeSentence('Prefill')).toBe('The assistant may draft this answer from your documents. You confirm it.');
        expect(ResponseStateLabel('Empty')).toBe('Not started');
        expect(ResponseStateLabel('Confirmed')).toBe('Confirmed');
    });

    it('says an answer a renewal carried forward was carried, whatever the intake mode, until it is confirmed', () => {
        const carried = 'Carried forward from your previous application. Review it before you confirm it.';
        expect(IntakeSentence('Manual', { SourceType: 'Prior Response', Status: 'Prefilled' })).toBe(carried);
        expect(IntakeSentence('Prefill', { SourceType: 'Prior Response', Status: 'Prefilled' })).toBe(carried);
        expect(IntakeSentence('Manual', { SourceType: 'Prior Response', Status: 'Confirmed' })).toBe('Nothing is drafted for this standard. Write your own answer.');
        expect(IntakeSentence('Prefill', { SourceType: 'Document Extraction', Status: 'Prefilled' })).toBe('The assistant may draft this answer from your documents. You confirm it.');
    });

    it('allows Edit answer when not editing, disables Read and confirm with its reason when incomplete', () => {
        const emptyStd = makeStandard({ ResponseType: 'Narrative', Response: makeResponse({ Status: 'Empty' }) });
        const actions = ResolveCardActions({ Status: 'Draft', SubmittedAt: null }, emptyStd, false, false);
        expect(actions.ShowEditButton).toBe(true);
        expect(actions.ShowSaveCancel).toBe(false);
        expect(actions.ShowConfirmButton).toBe(true);
        expect(actions.ConfirmDisabled).toBe(true);
        expect(actions.ConfirmDisabledReason).toBe('Write an answer before confirming.');
    });

    it('disables Read and confirm while editing or with unsaved edits and enables it once draft is saved', () => {
        const savedDraft = makeStandard({
            ResponseType: 'Narrative',
            Response: makeResponse({ Status: 'Drafted', ResponseText: 'Saved text', SelfAssessment: 'Met' }),
        });

        const whileEditing = ResolveCardActions({ Status: 'Draft', SubmittedAt: null }, savedDraft, true, true);
        expect(whileEditing.ShowEditButton).toBe(false);
        expect(whileEditing.ShowSaveCancel).toBe(true);
        expect(whileEditing.SaveDisabled).toBe(false);
        expect(whileEditing.ConfirmDisabled).toBe(true);
        expect(whileEditing.ConfirmDisabledReason).toBe(SAVE_DRAFT_BEFORE_CONFIRMING_REASON);

        const noChanges = ResolveCardActions({ Status: 'Draft', SubmittedAt: null }, savedDraft, true, false);
        expect(noChanges.SaveDisabled).toBe(true);
        expect(noChanges.SaveDisabledReason).toBe(NO_CHANGES_TO_SAVE_REASON);

        const readyToConfirm = ResolveCardActions({ Status: 'Draft', SubmittedAt: null }, savedDraft, false, false);
        expect(readyToConfirm.ShowConfirmButton).toBe(true);
        expect(readyToConfirm.ConfirmDisabled).toBe(false);
        expect(readyToConfirm.ConfirmDisabledReason).toBeNull();
    });

    it('hides edit and confirm controls on Confirmed responses and shows the locked sentence', () => {
        const confirmed = makeStandard({
            Response: makeResponse({ Status: 'Confirmed', ResponseText: 'Final', SelfAssessment: 'Met' }),
        });
        const actions = ResolveCardActions({ Status: 'Draft', SubmittedAt: null }, confirmed, false, false);
        expect(actions.IsConfirmed).toBe(true);
        expect(actions.ShowEditButton).toBe(false);
        expect(actions.ShowSaveCancel).toBe(false);
        expect(actions.ShowConfirmButton).toBe(false);
        expect(actions.ConfirmedLockedSentence).toBe(CONFIRMED_LOCKED_SENTENCE);
    });

    it('locks all editing and confirming after submission with the Task 2 sentence', () => {
        const draftStd = makeStandard({
            Response: makeResponse({ Status: 'Drafted', ResponseText: 'Answer', SelfAssessment: 'Met' }),
        });
        const actions = ResolveCardActions(
            { Status: 'Submitted', SubmittedAt: '2026-11-17T12:00:00.000Z' },
            draftStd,
            false,
            false,
        );
        expect(actions.IsApplicationLocked).toBe(true);
        expect(actions.ShowEditButton).toBe(false);
        expect(actions.ShowConfirmButton).toBe(false);
        expect(actions.ApplicationLockedReason).toBe(
            'This application was submitted on Nov 17, 2026 (UTC). Its answers and documents are locked.',
        );
    });
});

describe('runner-model prefill and citation formatting', () => {
    it('formats citation chips with optional page references', () => {
        expect(FormatCitationChip({ SourceLabel: 'safety-policy.pdf', PageReference: null })).toBe(
            'safety-policy.pdf',
        );
        expect(FormatCitationChip({ SourceLabel: 'safety-policy.pdf', PageReference: '1' })).toBe(
            'safety-policy.pdf, p. 1',
        );
        expect(FormatCitationChip({ SourceLabel: 'safety-policy.pdf', PageReference: 'p. 3' })).toBe(
            'safety-policy.pdf, p. 3',
        );
    });

    it('hides Refresh prefills when CanPrefill is false or application is not Draft', () => {
        expect(ShowRefreshPrefills({ CanPrefill: true, Status: 'Draft' })).toBe(true);
        expect(ShowRefreshPrefills({ CanPrefill: false, Status: 'Draft' })).toBe(false);
        expect(ShowRefreshPrefills({ CanPrefill: true, Status: 'Submitted' })).toBe(false);
    });

    it('formats the refresh prefills summary sentence', () => {
        expect(
            FormatRefreshSummary({ Prefilled: 1, Located: 0, MarkedStale: 0, Cleared: 0, Unchanged: 2 }),
        ).toBe('1 answer drafted, 2 unchanged.');
        expect(
            FormatRefreshSummary({ Prefilled: 3, Located: 1, MarkedStale: 0, Cleared: 0, Unchanged: 0 }),
        ).toBe('3 answers drafted, 0 unchanged.');
    });
});

describe('AssessmentAction', () => {
    it.each([true, false])('offers the interview when it is ready, and says staff are reviewing a finished one (opened here: %s)', (here) => {
        expect(AssessmentAction('Ready', here)).toEqual({ Label: 'Start interview', Note: null });
        expect(AssessmentAction('Awaiting Review', here)).toEqual({ Label: null, Note: 'Finished. Staff are reviewing it.' });
        expect(AssessmentAction(null, here)).toEqual({ Label: null, Note: null });
    });

    it('continues an interview left in this tab, and warns that starting one open elsewhere begins again', () => {
        expect(AssessmentAction('In Progress', true)).toEqual({
            Label: 'Continue interview',
            Note: 'You have not finished this interview. Continue it soon, or it is scored as it is.',
        });
        expect(AssessmentAction('In Progress', false)).toEqual({
            Label: 'Start interview',
            Note: 'You have an interview open in another tab or browser. Go back there to continue it: starting here begins a new one.',
        });
    });
});
