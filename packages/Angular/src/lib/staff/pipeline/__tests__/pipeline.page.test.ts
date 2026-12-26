// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ChangeDetectorRef, ElementRef, Injector, NO_ERRORS_SCHEMA, runInInjectionContext } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { MJDropdownComponent } from '@memberjunction/ng-ui-components';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    AdvanceApplicationOperation,
    AssignReviewerOperation,
    CloseApplicationOperation,
    ClosePanelVoteOperation,
    GetApplicationDetailOperation,
    GetConditionsOperation,
    GetDecisionOperation,
    GetDocumentLibraryOperation,
    GetPeopleOperation,
    GetPipelineOperation,
    GetTeamSpacesOperation,
    INVALID_PIPELINE_SEARCH_REASON,
    NOT_FOUND_REASON,
    RecordAssessmentResultOperation,
    ReissueInvitationOperation,
    ReopenResponseOperation,
    RequestInformationOperation,
    ResolveObjectionOperation,
    ResumeReviewOperation,
    SendToExecutiveOperation,
    WaiveConditionOperation,
    WithdrawApplicationOperation,
    WithdrawAssignmentOperation,
    type ApplicationDetail,
    type DocumentLibrary,
    type GetPipelineOutput,
    type PipelineRenewalRow,
    type PipelineRow,
    type WorkspaceStandard,
} from '@mj-biz-apps/credentialing-core';
import { PipelinePage } from '../pipeline.page';
import { SampleApplicationDetail as sampleDetail } from '../../../__tests__/support/Fixtures';

function createPage(markForCheck: () => void = vi.fn()): PipelinePage {
    const cdr: ChangeDetectorRef = {
        markForCheck,
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new PipelinePage());
}

const ORG_A = { ID: 'A1111111-1111-1111-1111-111111111111', Name: 'Sample Accrediting Body A' };

function sampleRow(overrides: Partial<PipelineRow> = {}): PipelineRow {
    return {
        ApplicationID: 'APP-1',
        SubjectID: 'S-1',
        SubjectName: 'Sample Applicant One',
        ProgramID: 'P-1',
        ProgramName: 'Sample Applicant Program',
        VersionLabel: '2026',
        RequiresScreening: false,
        RequiresExecutiveApproval: true,
        Status: 'In Review',
        IsRenewal: false,
        SubmittedAt: '2026-11-01T00:00:00.000Z',
        StageEnteredAt: '2026-11-02T00:00:00.000Z',
        RunningDays: 5,
        PausedDays: 0,
        ReviewersAssigned: 0,
        ReviewersTarget: 2,
        OpenFindings: 0,
        PrimaryAction: 'Send to committee',
        ...overrides,
    };
}

function samplePipeline(rows: PipelineRow[] = [sampleRow()]): GetPipelineOutput {
    return {
        Kpis: {
            Active: rows.length,
            InCommitteeWindow: 0,
            ClocksPaused: 0,
            MedianCycleDays: 10,
            MedianCycleDaysPriorYear: 12,
            CredentialsExpiringIn90Days: 1,
            OpenCyclesWithoutApplication: 0,
        },
        Rows: rows,
        Total: rows.length,
        Programs: [{ ID: 'P-1', Name: 'Sample Applicant Program' }],
        Notices: [],
        Renewals: [],
        LikelihoodUnavailable: false,
    };
}


const SAMPLE_LIBRARY: DocumentLibrary = {
    Ledgers: [
        {
            ProgramName: 'Sample Applicant Program',
            VersionLabel: '2026',
            ApplicationID: 'APP-1',
            ApplicationStatus: 'In Review',
            Rows: [
                {
                    RequirementID: 'REQ-1',
                    Name: 'Degree certificate',
                    Description: null,
                    IsRequired: true,
                    RestrictedAllowed: false,
                    Document: {
                        EvidenceDocumentID: 'DOC-1',
                        FileName: 'degree.pdf',
                        ContentType: 'application/pdf',
                        UploadedAt: '2026-11-01T00:00:00.000Z',
                        UploadedByName: 'Applicant A',
                        Status: 'Current',
                        ContentHash: 'c'.repeat(64),
                        TextStatus: 'Extracted',
                        TextNote: null,
                        ReadingStatus: 'Pending',
                        ReadingNote: null,
                        CitationCount: 0,
                        Versions: [
                            {
                                EvidenceDocumentID: 'DOC-1',
                                UploadedAt: '2026-11-01T00:00:00.000Z',
                                UploadedByName: 'Applicant A',
                                ContentHash: 'c'.repeat(64),
                                OrderIsRecorded: true,
                            },
                        ],
                    },
                    Attestation: null,
                    Locked: false,
                    LockedReason: null,
                },
            ],
        },
    ],
    General: [],
};

describe('PipelinePage', () => {
    afterEach(() => vi.restoreAllMocks());

    it('switches to the Renewals ledger and prints UTC dates without shifting a day', () => {
        const page = createPage();
        expect(page.Ledger).toBe('Applications');
        page.ShowLedger('Renewals');
        expect(page.Ledger).toBe('Renewals');
        expect(page.FormatDateOnly('2027-01-19')).toBe('Jan 19, 2027');
        expect(page.FormatDateOnly(null)).toBe('—');
    });

    it('loads GetPipeline when Organizations is set and validates search before querying', async () => {
        const pipeSpy = vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: samplePipeline(),
        });

        const page = createPage();
        page.Organizations = [ORG_A];
        await Promise.resolve();
        await Promise.resolve();

        expect(pipeSpy).toHaveBeenCalledTimes(1);
        expect(page.Pipeline.Rows).toHaveLength(1);

        page.SearchQuery = "'; DROP";
        page.ApplySearch();
        expect(page.SearchError).toBe(INVALID_PIPELINE_SEARCH_REASON);
        expect(pipeSpy).toHaveBeenCalledTimes(1);
    });

    it('marks the view for check when the condition counts land, before GetPipeline answers (NG0100 on a hidden tab)', async () => {
        type PipelineResult = Awaited<ReturnType<GetPipelineOperation['Execute']>>;
        let answerPipeline: ((result: PipelineResult) => void) | null = null;
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockImplementation(
            () => new Promise<PipelineResult>((resolve) => { answerPipeline = resolve; }),
        );
        vi.spyOn(GetConditionsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Conditions: [], Counts: { Open: 130, Overdue: 2, Submitted: 7, Resolved: 0 } },
        });
        const marks: string[] = [];
        const page = createPage(() => marks.push(`${page.ConditionsCounts.Open + page.ConditionsCounts.Submitted}/${page.Pipeline.Total}`));

        page.Organizations = [ORG_A];
        for (let i = 0; i < 5; i++) await Promise.resolve();

        // Explorer detaches a hidden tab's view; a change made unmarked there is not refreshed when the tab is
        // reattached inside a tick, and dev mode's check then sees "Conditions due (0)" against 137.
        expect(answerPipeline).not.toBeNull();
        expect(marks).toEqual(['0/0', '137/0']);

        answerPipeline!({ Success: true, ResultCode: 'SUCCESS', Output: samplePipeline() });
        for (let i = 0; i < 5; i++) await Promise.resolve();

        expect(marks.slice(2)).toEqual(['137/1', '137/1']);
        expect(page.IsLoading).toBe(false);
    });

    it('sets RequestedNotFoundMessage when a deep-linked application returns Record not found.', async () => {
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: samplePipeline([]),
        });
        vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute').mockResolvedValue({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: NOT_FOUND_REASON,
        });

        const page = createPage();
        page.SelectedOrganizationID = ORG_A.ID;
        page.SelectedApplicationID = 'FFD1C514-16BB-4FC5-A9CC-15B41592F05D';
        await Promise.resolve();
        await Promise.resolve();

        expect(page.RequestedNotFoundMessage).toBe(NOT_FOUND_REASON);
        expect(page.DetailPanelOpen).toBe(false);
    });

    it('executes primary actions (advance, close) and pause/resume/two-step withdraw/reopen/links in slide panels', async () => {
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: samplePipeline(),
        });
        vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleDetail(),
        });
        vi.spyOn(GetDocumentLibraryOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: SAMPLE_LIBRARY,
        });
        const advSpy = vi.spyOn(AdvanceApplicationOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Status: 'Committee', StageEnteredAt: '2026-11-05T00:00:00Z', CommitteeWindowClosesAt: '2026-11-19T00:00:00Z' },
        });
        const closeSpy = vi.spyOn(CloseApplicationOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Status: 'Closed', ClosedAt: '2026-11-06T00:00:00Z', StageEnteredAt: '2026-11-06T00:00:00Z' },
        });
        const pauseSpy = vi.spyOn(RequestInformationOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Status: 'Info Requested', StageEnteredAt: '2026-11-03T00:00:00Z', ClockPauseID: 'P-1', PausedAt: '2026-11-03T00:00:00Z', MessageID: 'M-1' },
        });
        const resumeSpy = vi.spyOn(ResumeReviewOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Status: 'In Review', StageEnteredAt: '2026-11-04T00:00:00Z', ClockPauseID: 'P-1', ResumedAt: '2026-11-04T00:00:00Z' },
        });
        const withdrawSpy = vi.spyOn(WithdrawApplicationOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { ApplicationID: 'APP-1', Status: 'Withdrawn', WithdrawnAt: '2026-11-05T00:00:00Z', WithdrawalReason: 'Applicant asked to withdraw' },
        });
        const reissueSpy = vi.spyOn(ReissueInvitationOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { EmailSent: false, InvitationUrl: 'http://localhost:4050/magic-link/redeem?token=abc', ExpiresAt: '2026-11-20T00:00:00Z', InvitationNote: null },
        });
        const reopenSpy = vi.spyOn(ReopenResponseOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                Response: {
                    ...sampleDetail().Sections[0].Standards[0].Response,
                    Status: 'Drafted',
                    ConfirmedByName: null,
                    ConfirmedAt: null,
                    ReopenReason: 'Clarify scope',
                },
            },
        });

        const page = createPage();
        page.SelectedOrganizationID = ORG_A.ID;

        const inReviewRow = sampleRow();
        await page.RunPrimaryAction(inReviewRow);
        expect(advSpy).toHaveBeenCalledWith(
            { ApplicationID: 'APP-1', To: 'Committee', ExpectedStatus: 'In Review' },
            expect.any(Object),
        );

        await page.RunPrimaryAction(sampleRow({ Status: 'Decided', PrimaryAction: 'Close' }));
        expect(closeSpy).toHaveBeenCalledWith({ ApplicationID: 'APP-1' }, expect.any(Object));

        // Pause slide panel
        page.OpenPausePanel(inReviewRow);
        expect(page.RowPanelKind).toBe('pause');
        page.PauseReason = '   ';
        await page.SubmitPause();
        expect(page.PauseError).toBe('Say what information is needed.');
        expect(pauseSpy).not.toHaveBeenCalled();

        page.PauseReason = 'Need board minutes.';
        await page.SubmitPause();
        expect(pauseSpy).toHaveBeenCalledWith({ ApplicationID: 'APP-1', Reason: 'Need board minutes.' }, expect.any(Object));
        expect(page.RowPanelKind).toBeNull();

        await page.ResumeRow(inReviewRow);
        expect(resumeSpy).toHaveBeenCalledWith({ ApplicationID: 'APP-1' }, expect.any(Object));

        // Two-step withdraw slide panel
        page.OpenWithdrawPanel(inReviewRow);
        expect(page.RowPanelKind).toBe('withdraw');
        expect(page.WithdrawStep).toBe('reason');
        page.WithdrawReason = 'Applicant asked to withdraw';
        page.AdvanceWithdrawStep();
        expect(page.WithdrawStep).toBe('confirm');
        await page.ConfirmWithdraw();
        expect(withdrawSpy).toHaveBeenCalledWith(
            { ApplicationID: 'APP-1', Reason: 'Applicant asked to withdraw' },
            expect.any(Object),
        );
        expect(page.RowPanelKind).toBeNull();

        // Detail panel + documents + reopen (when Info Requested) + links
        vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute').mockResolvedValueOnce({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                ...sampleDetail(),
                Application: { ...sampleDetail().Application, Status: 'Info Requested' },
            },
        });
        await page.OpenDetail(inReviewRow);
        expect(page.DetailPanelOpen).toBe(true);
        expect(page.FormatPause(page.Detail!.Pauses[0])).toBe('Paused 6 days: Board minutes needed.');
        expect(page.DetailLedger?.Rows[0]?.Document?.FileName).toBe('degree.pdf');

        page.OpenReopenPanel(page.Detail!.Sections[0].Standards[0]);
        page.ReopenReason = 'Clarify scope';
        await page.ConfirmReopen();
        expect(reopenSpy).toHaveBeenCalledWith({ ResponseID: 'R-1', Reason: 'Clarify scope' }, expect.any(Object));
        expect(page.Detail?.Sections[0].Standards[0].Response.Status).toBe('Drafted');

        await page.OpenLinksPanel(inReviewRow);
        expect(page.RowPanelKind).toBe('links');
        await page.Reissue(page.LinkContacts[0]);
        expect(reissueSpy).toHaveBeenCalledWith({ SubjectContactID: 'SC-1' }, expect.any(Object));
        expect(page.ReissueOutcome?.InvitationUrl).toContain('token=abc');
    });

    it('renders Not measured for null median cycle KPIs instead of 0 or a dash', () => {
        const page = createPage();
        expect(page.FormatDaysLabel(null)).toBe('Not measured');
        expect(page.FormatDaysLabel(0)).toBe('0 days');
        expect(page.FormatDaysLabel(1)).toBe('1 day');
        expect(page.FormatDaysLabel(12)).toBe('12 days');
    });

    it('opens Assign reviewers panel as primary action, assigns a reviewer, shows refusals, and withdraws', async () => {
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: samplePipeline([sampleRow({ PrimaryAction: 'Assign reviewers' })]),
        });
        vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                ...sampleDetail(),
                Reviewers: [
                    {
                        ReviewAssignmentID: 'RA-1',
                        ReviewerNumber: 1,
                        ReviewerName: 'Reviewer A',
                        Status: 'Assigned',
                        DueAt: null,
                        ConflictAttestedAt: null,
                    },
                ],
            },
        });
        vi.spyOn(GetDocumentLibraryOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: SAMPLE_LIBRARY,
        });
        vi.spyOn(GetPeopleOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                Reviewers: [
                    { UserID: 'REV-A', Name: 'Reviewer A', Email: 'reviewer.a@example.test', OpenAssignments: 1 },
                    { UserID: 'REV-B', Name: 'Reviewer B', Email: 'reviewer.b@example.test', OpenAssignments: 0 },
                ],
                Committees: [],
                Signatories: [],
            },
        });
        const assignSpy = vi
            .spyOn(AssignReviewerOperation.prototype, 'Execute')
            .mockResolvedValueOnce({
                Success: false,
                ResultCode: 'REFUSED',
                ErrorMessage: 'This reviewer is connected to the applicant and cannot review this application.',
            })
            .mockResolvedValueOnce({
                Success: true,
                ResultCode: 'SUCCESS',
                Output: { ReviewAssignmentID: 'RA-2', ReviewerNumber: 2 },
            });
        const withdrawSpy = vi.spyOn(WithdrawAssignmentOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { ReviewAssignmentID: 'RA-1', Status: 'Withdrawn' },
        });

        const page = createPage();
        page.Organizations = [ORG_A];
        await Promise.resolve();
        await Promise.resolve();

        await page.RunPrimaryAction(page.Pipeline.Rows[0]);
        expect(page.RowPanelKind).toBe('assign');
        expect(page.AssignSections).toHaveLength(1);
        expect(page.SelectedSectionIDs).toEqual(['SEC-1']);
        expect(page.ReviewerChoices).toHaveLength(2);

        page.SelectedReviewerUserID = 'REV-A';
        await page.SubmitAssign();
        expect(page.AssignError).toBe('This reviewer is connected to the applicant and cannot review this application.');

        page.SelectedReviewerUserID = 'REV-B';
        page.AssignDueDate = '2026-12-20';
        await page.SubmitAssign();
        expect(assignSpy).toHaveBeenLastCalledWith(
            {
                ApplicationID: 'APP-1',
                ReviewerUserID: 'REV-B',
                SectionIDs: ['SEC-1'],
                DueAt: '2026-12-20T23:59:59.000Z',
            },
            expect.any(Object),
        );
        expect(page.AssignSuccess).toBe('Assigned as Reviewer 2.');

        await page.WithdrawReviewerAssignment(page.AssignCurrentReviewers[0], 'APP-1');
        expect(withdrawSpy).toHaveBeenCalledWith({ ReviewAssignmentID: 'RA-1' }, expect.any(Object));
    });

    it('resolves an open committee objection from the detail panel and refreshes detail', async () => {
        const initialDetail = sampleDetail('APP-1');
        initialDetail.Objections = [
            {
                ObjectionID: 'OBJ-1',
                RaisedByName: 'Committee Member A',
                Note: 'Verify financial audit attachment.',
                Status: 'Open',
                Outcome: null,
                ResolvedByName: null,
                CreatedAt: '2026-11-18T10:00:00.000Z',
                ResolvedAt: null,
            },
        ];
        const resolvedDetail = sampleDetail('APP-1');
        resolvedDetail.Objections = [
            {
                ...initialDetail.Objections[0],
                Status: 'Resolved',
                Outcome: 'Confirmed attachment is present.',
                ResolvedByName: 'Staff A',
                ResolvedAt: '2026-11-18T11:00:00.000Z',
            },
        ];
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: samplePipeline(),
        });
        vi.spyOn(GetDocumentLibraryOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: SAMPLE_LIBRARY,
        });
        vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute')
            .mockResolvedValueOnce({ Success: true, ResultCode: 'SUCCESS', Output: initialDetail })
            .mockResolvedValueOnce({ Success: true, ResultCode: 'SUCCESS', Output: resolvedDetail });
        const resolveSpy = vi.spyOn(ResolveObjectionOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {},
        });

        const page = createPage();
        page.Organizations = [ORG_A];
        await Promise.resolve();
        await Promise.resolve();

        await page.OpenDetail(page.Pipeline.Rows[0]);
        expect(page.Detail?.Objections[0].Status).toBe('Open');

        await page.ResolveCommitteeObjection(initialDetail.Objections[0], 'APP-1');
        expect(page.ObjectionResolveError).toContain('Enter a resolution outcome');
        expect(resolveSpy).not.toHaveBeenCalled();

        page.SetObjectionOutcome('OBJ-1', '  Confirmed attachment is present.  ');
        await page.ResolveCommitteeObjection(initialDetail.Objections[0], 'APP-1');
        expect(resolveSpy).toHaveBeenCalledWith(
            { ObjectionID: 'OBJ-1', Outcome: 'Confirmed attachment is present.' },
            expect.any(Object),
        );
        expect(page.Detail?.Objections[0].Status).toBe('Resolved');
    });

    it('handles Draft decision and Send to executive primary actions on Committee rows', async () => {
        const committeeRow = sampleRow({
            ApplicationID: 'APP-COM',
            Status: 'Committee',
            DecisionID: 'DEC-COM',
            PrimaryAction: 'Draft decision',
        });
        const sendRow = sampleRow({
            ApplicationID: 'APP-SEND',
            Status: 'Committee',
            DecisionID: 'DEC-SEND',
            PrimaryAction: 'Send to executive',
        });
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: samplePipeline([committeeRow, sendRow]),
        });
        vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleDetail('APP-COM'),
        });
        vi.spyOn(GetDocumentLibraryOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: SAMPLE_LIBRARY,
        });
        const sendSpy = vi.spyOn(SendToExecutiveOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                DecisionID: 'DEC-SEND',
                ApplicationID: 'APP-SEND',
                Status: 'With Executive',
                ProgramOutcomeID: null,
                Outcome: 'Approved',
                OutcomeWord: 'Recognized',
                Conditions: null,
                EffectiveDate: '2026-12-15',
                LetterText: 'Official letter.',
                HasLetterFile: false,
                SignedAt: null,
                SignerName: null,
                SignerTitle: null,
                ReturnedAt: null,
                ReturnNote: null,
                UpdatedAt: '2026-11-18T12:00:00.000Z',
                CanEdit: false,
                CannotEditReason: null,
                Recommendations: [],
            },
        });
        vi.spyOn(GetDecisionOperation.prototype, 'Execute');

        const page = createPage();
        page.Organizations = [ORG_A];
        await Promise.resolve();
        await Promise.resolve();

        await page.RunPrimaryAction(committeeRow);
        expect(page.DetailPanelOpen).toBe(true);
        expect(page.Detail?.Application.ApplicationID).toBe('APP-COM');

        await page.RunPrimaryAction(sendRow);
        expect(sendSpy).toHaveBeenCalledWith({ DecisionID: 'DEC-SEND' }, expect.any(Object));
    });

    it('brings a new error into view, once, because the row that failed can be far below it', () => {
        const page = createPage();
        const scrollIntoView = vi.fn();
        const alert = new ElementRef({ scrollIntoView });

        page.ActionAlert = alert;
        page.ActionAlert = alert;
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });

        page.ActionAlert = undefined;
        page.ActionAlert = alert;
        expect(scrollIntoView).toHaveBeenCalledTimes(2);
    });

    it('loads TeamSpaces on detail open and shows empty-state text when none exist', async () => {
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: samplePipeline([sampleRow({ ApplicationID: 'APP-1' })]),
        });
        vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleDetail('APP-1'),
        });
        vi.spyOn(GetDocumentLibraryOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: SAMPLE_LIBRARY,
        });
        const spacesSpy = vi
            .spyOn(GetTeamSpacesOperation.prototype, 'Execute')
            .mockResolvedValueOnce({
                Success: true,
                ResultCode: 'SUCCESS',
                Output: {
                    Spaces: [
                        { SpaceID: 'SP-APP', Kind: 'Application', Name: 'App Space' },
                        { SpaceID: 'SP-PNL', Kind: 'Review panel', Name: 'Panel Space' },
                    ],
                },
            })
            .mockResolvedValueOnce({
                Success: true,
                ResultCode: 'SUCCESS',
                Output: { Spaces: [] },
            });

        const page = createPage();
        page.Organizations = [ORG_A];
        await Promise.resolve();
        await Promise.resolve();

        await page.OpenDetailByID('APP-1');
        expect(spacesSpy).toHaveBeenCalledWith({ ApplicationID: 'APP-1' }, expect.any(Object));
        expect(page.TeamSpacesLoaded).toBe(true);
        expect(page.TeamSpaces).toHaveLength(2);
        expect(page.TeamSpaceButtonLabel(page.TeamSpaces[0])).toBe('Open team space (Application)');
        expect(page.TeamSpaceButtonLabel(page.TeamSpaces[1])).toBe('Open team space (Review panel)');

        await page.OpenDetailByID('APP-1');
        expect(page.TeamSpacesLoaded).toBe(true);
        expect(page.TeamSpaces).toEqual([]);
        expect(page.EmptyTeamSpacesMessage).toBe('You have no team space on this application yet.');
    });

    it('switches to the Conditions due ledger, filters conditions, and waives one with a reason', async () => {
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: samplePipeline([sampleRow({ ApplicationID: 'APP-1' })]),
        });
        const condSpy = vi.spyOn(GetConditionsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                Conditions: [
                    {
                        ConditionID: 'COND-1',
                        DecisionID: 'DEC-1',
                        ApplicationID: 'APP-1',
                        SubjectID: 'S-1',
                        SubjectName: 'Sample Applicant One',
                        ProgramName: 'Hospital Accreditation',
                        CredentialID: 'CRED-1',
                        CredentialNumber: 'HA-2026-00001',
                        Sequence: 1,
                        Body: 'Submit board minutes.',
                        DueOn: '2026-11-10',
                        Status: 'Open',
                        IsOverdue: true,
                        MonitoringApplicationID: null,
                        ResolvedByName: null,
                        ResolvedAt: null,
                        ResolutionNote: null,
                        StandardLineageKeys: ['LK-1'],
                        StandardCodes: ['1.1'],
                    },
                ],
                Counts: { Open: 1, Overdue: 1, Submitted: 0, Resolved: 0 },
            },
        });
        const waiveSpy = vi.spyOn(WaiveConditionOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                Condition: {
                    ConditionID: 'COND-1',
                    DecisionID: 'DEC-1',
                    ApplicationID: 'APP-1',
                    SubjectID: 'S-1',
                    SubjectName: 'Sample Applicant One',
                    ProgramName: 'Hospital Accreditation',
                    CredentialID: 'CRED-1',
                    CredentialNumber: 'HA-2026-00001',
                    Sequence: 1,
                    Body: 'Submit board minutes.',
                    DueOn: '2026-11-10',
                    Status: 'Waived',
                    IsOverdue: false,
                    MonitoringApplicationID: null,
                    ResolvedByName: 'Staff A',
                    ResolvedAt: '2026-11-20T12:00:00.000Z',
                    ResolutionNote: 'Covered by audit.',
                    StandardLineageKeys: ['LK-1'],
                    StandardCodes: ['1.1'],
                },
            },
        });

        const page = createPage();
        page.Organizations = [ORG_A];
        await vi.waitFor(() => expect(page.IsLoading).toBe(false));

        page.ShowLedger('ConditionsDue');
        expect(page.Ledger).toBe('ConditionsDue');
        await vi.waitFor(() => expect(page.Conditions).toHaveLength(1));
        expect(condSpy).toHaveBeenCalledWith(
            { AccreditingOrganizationID: ORG_A.ID, Filter: 'Due' },
            expect.any(Object),
        );

        page.OpenWaiveConditionDialog(page.Conditions[0]);
        page.WaiveConditionReason = '';
        await page.SubmitWaiveCondition();
        expect(waiveSpy).not.toHaveBeenCalled();
        expect(page.WaiveConditionError).toContain('reason');

        page.WaiveConditionReason = 'Covered by audit.';
        await page.SubmitWaiveCondition();
        expect(waiveSpy).toHaveBeenCalledWith(
            { ConditionID: 'COND-1', Reason: 'Covered by audit.' },
            expect.any(Object),
        );
    });

    it('opens the finished interview of its own standard only, and shows the recorded result once staff are done', async () => {
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({ Success: true, Output: samplePipeline([sampleRow()]) });
        const detail = sampleDetail();
        detail.AssessmentReviews = [{ StandardID: 'std-asm', Reference: 'review-1' }];
        const reviewed = { ...sampleDetail(), AssessmentReviews: [] };
        const load = vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute').mockResolvedValue({ Success: true, Output: reviewed });
        const page = createPage();
        const standard = { StandardID: 'STD-ASM' } as WorkspaceStandard;
        expect(page.AssessmentReviewReference(detail, standard)).toBe('review-1');
        expect(page.AssessmentReviewReference(detail, { StandardID: 'STD-OTHER' } as WorkspaceStandard)).toBeNull();

        page.Detail = detail;
        page.DetailPanelOpen = true;
        await page.OnAssessmentReviewed(detail);
        expect(load).toHaveBeenCalledTimes(1);
        expect(page.Detail).toBe(reviewed);
    });

    it('says how many have voted before it closes the vote, then shows the recorded result', async () => {
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({ Success: true, Output: samplePipeline([sampleRow()]) });
        const detail = sampleDetail();
        const open = { PanelVoteID: 'VOTE-1', Status: 'Open' as const, Turnout: { Cast: 2, Eligible: 3 } };
        detail.PanelVote = open;
        const closed = { ...sampleDetail(), PanelVote: { ...open, Status: 'Passed' as const, Turnout: null } };
        vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute').mockResolvedValue({ Success: true, Output: closed });
        const close = vi.spyOn(ClosePanelVoteOperation.prototype, 'Execute');
        const page = createPage();
        page.Detail = detail;
        page.DetailPanelOpen = true;

        expect(page.PanelVoteText(open)).toBe('2 of 3 members have voted.');
        expect(page.PanelVoteText({ ...open, Turnout: { Cast: 1, Eligible: 1 } })).toBe('1 of 1 member has voted.');
        expect(page.PanelVoteText({ ...open, Turnout: null })).toBe('The vote is open.');
        expect(page.PanelVoteText(closed.PanelVote)).toBe('Result: Passed');

        page.IsClosingVoteDialogOpen = true;
        close.mockResolvedValueOnce({ Success: false, ErrorMessage: 'The challenge window has not ended yet.' });
        await page.ClosePanelVote(detail, open);
        expect(page.PanelVoteError).toBe('The challenge window has not ended yet.');
        expect(page.IsClosingVoteDialogOpen).toBe(true);
        expect(page.Detail).toBe(detail);

        close.mockResolvedValue({ Success: true, Output: { Result: 'Passed' } });
        await Promise.all([page.ClosePanelVote(detail, open), page.ClosePanelVote(detail, open)]);
        expect(close).toHaveBeenCalledTimes(2);
        expect(close).toHaveBeenLastCalledWith({ ApplicationID: detail.Application.ApplicationID, PanelVoteID: 'VOTE-1' }, expect.any(Object));
        expect(page.IsClosingVoteDialogOpen).toBe(false);
        expect(page.Detail).toBe(closed);
    });

    it('validates and submits an assessment result from application detail', async () => {
        vi.spyOn(GetPipelineOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: samplePipeline([sampleRow({ Status: 'Draft' })]),
        });
        const detail = sampleDetail();
        detail.Application.Status = 'Draft';
        detail.Sections = [
            {
                SectionID: 'SEC-1',
                Number: '1',
                Name: 'Foundations',
                Description: null,
                Standards: [
                    {
                        StandardID: 'STD-ASM',
                        Code: '1.2',
                        Statement: 'Pass exam.',
                        Guidance: null,
                        ResponseType: 'Assessment',
                        IntakeMode: 'Manual',
                        IsEligibility: false,
                        IsNewForVersion: false,
                        EvidenceHint: null,
                        Response: {
                            ResponseID: 'R-ASM',
                            Status: 'Empty',
                            ResponseText: null,
                            SelfAssessment: null,
                            AuthorType: 'Human',
                            ConfirmedByName: null,
                            ConfirmedAt: null,
                            UpdatedAt: '2026-11-01T00:00:00.000Z',
                            SourceType: null,
                            SourceLabel: null,
                            SourceRetrievedAt: null,
                            IsStale: false,
                            ReopenReason: null,
                            Explanation: null,
                            Citations: [],
                        },
                        Assessment: {
                            Timing: 'Before Submission',
                            Status: 'Pending',
                            Source: null,
                            RecordedAt: null,
                            Score: null,
                            Session: null,
                        },
                        Flags: [],
                        MessageCount: 0,
                    },
                ],
            },
        ];
        vi.spyOn(GetApplicationDetailOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: detail,
        });
        const recSpy = vi.spyOn(RecordAssessmentResultOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            Output: { AssessmentResultID: 'AR-1', RecordedAt: '2026-11-20T12:00:00.000Z' },
        });

        const page = createPage();
        page.Organizations = [ORG_A];
        await vi.waitFor(() => expect(page.IsLoading).toBe(false));
        await page.OpenDetailByID('APP-1');
        expect(page.CanRecordAssessment(page.Detail!, page.Detail!.Sections[0].Standards[0])).toBe(true);

        page.OpenAssessmentPanel(page.Detail!.Sections[0].Standards[0]);
        expect(page.RowPanelKind).toBe('assessment');
        page.AssessmentReason = '  ';
        await page.ConfirmAssessmentResult();
        expect(recSpy).not.toHaveBeenCalled();
        expect(page.AssessmentError).toContain('reason');

        page.AssessmentPassed = true;
        page.AssessmentScoreInput = 0.85;
        page.AssessmentSource = 'Exam board';
        page.AssessmentExternalReference = 'EX-1';
        page.AssessmentReason = 'Verified official score report';
        await page.ConfirmAssessmentResult();

        expect(recSpy).toHaveBeenCalledWith(
            {
                ApplicationID: 'APP-1',
                StandardID: 'STD-ASM',
                Passed: true,
                Score: 0.85,
                Source: 'Exam board',
                ExternalReference: 'EX-1',
                Reason: 'Verified official score report',
            },
            expect.any(Object),
        );
        expect(page.RowPanelKind).toBeNull();
    });
});

const PIPELINE_TEMPLATE = resolve(dirname(fileURLToPath(import.meta.url)), '../pipeline.page.html');

function initTestBedEnv(): void {
    try {
        getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
        // Already initialized in this worker.
    }
}

function sampleRenewalRow(overrides: Partial<PipelineRenewalRow> = {}): PipelineRenewalRow {
    return {
        CredentialID: 'CRED-1',
        SubjectID: 'SUB-1',
        SubjectName: 'Sample Applicant One',
        ProgramName: 'Sample Program',
        CredentialNumber: 'SP-2026-0001',
        CredentialStatus: 'Active',
        ExpiresOn: '2027-02-01',
        CycleStatus: 'Open',
        WindowOpensOn: '2026-11-01',
        WindowClosesOn: '2027-02-01',
        State: 'Renewal in progress',
        Note: null,
        RenewalApplicationID: 'APP-R1',
        RenewalApplicationStatus: 'Draft',
        Likelihood: null,
        ...overrides,
    };
}

describe('PipelinePage Renewals table likelihood column', () => {
    beforeAll(() => {
        initTestBedEnv();
    });

    beforeEach(() => {
        TestBed.overrideComponent(PipelinePage, {
            set: {
                imports: [FormsModule, SharedGenericModule, MJDropdownComponent],
                schemas: [NO_ERRORS_SCHEMA],
                template: readFileSync(PIPELINE_TEMPLATE, 'utf8'),
                templateUrl: undefined,
                styles: [],
                styleUrls: undefined,
            },
        });
    });

    afterEach(() => {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });

    function renderRenewals(renewals: PipelineRenewalRow[], likelihoodUnavailable = false): HTMLElement {
        const fixture = TestBed.createComponent(PipelinePage);
        const page = fixture.componentInstance;
        page.Pipeline = {
            ...samplePipeline([]),
            Renewals: renewals,
            LikelihoodUnavailable: likelihoodUnavailable,
        };
        page.Ledger = 'Renewals';
        page.IsLoading = false;
        page.ErrorMessage = '';
        fixture.detectChanges();
        document.body.append(fixture.nativeElement);
        return fixture.nativeElement as HTMLElement;
    }

    it('renders the Likely to renew header with scope="col" and all four states with their classes', () => {
        const host = renderRenewals(
            [
                sampleRenewalRow({
                    CredentialID: 'C-LIKELY',
                    Likelihood: { Score: 70, Label: 'Likely', ScoredAt: '2026-12-26T05:30:00.000Z' },
                }),
                sampleRenewalRow({
                    CredentialID: 'C-UNCERTAIN',
                    Likelihood: { Score: 45, Label: 'Uncertain', ScoredAt: '2026-12-26T05:30:00.000Z' },
                }),
                sampleRenewalRow({
                    CredentialID: 'C-UNLIKELY',
                    Likelihood: { Score: 10, Label: 'Unlikely', ScoredAt: '2026-12-26T05:30:00.000Z' },
                }),
                sampleRenewalRow({
                    CredentialID: 'C-UNSCORED',
                    Likelihood: null,
                }),
                sampleRenewalRow({
                    CredentialID: 'C-CLOSED',
                    CycleStatus: null,
                    WindowOpensOn: null,
                    WindowClosesOn: null,
                    RenewalApplicationID: null,
                    RenewalApplicationStatus: null,
                    State: 'Expiring',
                    Likelihood: null,
                }),
                sampleRenewalRow({
                    CredentialID: 'C-NO-APP',
                    CycleStatus: 'Open',
                    RenewalApplicationID: null,
                    RenewalApplicationStatus: null,
                    State: 'Window open, no application',
                    Likelihood: null,
                }),
            ],
            false,
        );

        const headers = Array.from(host.querySelectorAll('table[aria-label="Renewals"] thead th'));
        const headerTexts = headers.map((th) => th.textContent?.trim());
        expect(headerTexts).toEqual([
            'Applicant',
            'Credential',
            'Expires (UTC)',
            'Renewal window (UTC)',
            'Likely to renew',
            'Renewal',
            'Actions',
        ]);
        expect(headers[4].getAttribute('scope')).toBe('col');

        const rows = Array.from(host.querySelectorAll('table[aria-label="Renewals"] tbody tr'));
        expect(rows).toHaveLength(6);

        const likelyCell = rows[0].querySelectorAll('td')[4];
        const likelyBadge = likelyCell.querySelector('.cred-pipeline__badge');
        expect(likelyBadge?.textContent?.trim()).toBe('70 · Likely');
        expect(likelyBadge?.classList.contains('cred-pipeline__badge--flush')).toBe(true);
        expect(likelyBadge?.classList.contains('cred-pipeline__badge--success')).toBe(true);
        expect(likelyCell.querySelector('.cred-pipeline__muted')?.textContent?.trim()).toBe('Scored Dec 26, 2026 (UTC)');

        const uncertainBadge = rows[1].querySelectorAll('td')[4].querySelector('.cred-pipeline__badge');
        expect(uncertainBadge?.textContent?.trim()).toBe('45 · Uncertain');
        expect(uncertainBadge?.classList.contains('cred-pipeline__badge--warning')).toBe(true);

        const unlikelyBadge = rows[2].querySelectorAll('td')[4].querySelector('.cred-pipeline__badge');
        expect(unlikelyBadge?.textContent?.trim()).toBe('10 · Unlikely');
        expect(unlikelyBadge?.classList.contains('cred-pipeline__badge--overdue')).toBe(true);

        const unscoredCell = rows[3].querySelectorAll('td')[4];
        expect(unscoredCell.querySelector('.cred-pipeline__badge')).toBeNull();
        expect(unscoredCell.querySelector('.cred-pipeline__muted')?.textContent?.trim()).toBe('Not scored yet');
        expect(unscoredCell.textContent).not.toContain('Scored ');

        const closedCell = rows[4].querySelectorAll('td')[4];
        expect(closedCell.querySelector('.cred-pipeline__badge')).toBeNull();
        expect(closedCell.querySelector('.cred-pipeline__muted')?.textContent?.trim()).toBe('—');

        const noAppCell = rows[5].querySelectorAll('td')[4];
        expect(noAppCell.querySelector('.cred-pipeline__badge')).toBeNull();
        expect(noAppCell.querySelector('.cred-pipeline__muted')?.textContent?.trim()).toBe('—');
    });

    it('renders Unavailable for open renewals and dash for closed/no-app renewals when score read failed', () => {
        const host = renderRenewals(
            [
                sampleRenewalRow({ CredentialID: 'C-OPEN', Likelihood: null }),
                sampleRenewalRow({
                    CredentialID: 'C-NO-APP',
                    CycleStatus: 'Open',
                    RenewalApplicationID: null,
                    RenewalApplicationStatus: null,
                    State: 'Window open, no application',
                    Likelihood: null,
                }),
                sampleRenewalRow({
                    CredentialID: 'C-EXPIRING',
                    CycleStatus: null,
                    WindowOpensOn: null,
                    WindowClosesOn: null,
                    RenewalApplicationID: null,
                    RenewalApplicationStatus: null,
                    State: 'Expiring',
                    Likelihood: null,
                }),
            ],
            true,
        );

        const rows = Array.from(host.querySelectorAll('table[aria-label="Renewals"] tbody tr'));
        const openCell = rows[0].querySelectorAll('td')[4];
        expect(openCell.querySelector('.cred-pipeline__badge')).toBeNull();
        expect(openCell.querySelector('.cred-pipeline__muted')?.textContent?.trim()).toBe('Unavailable');

        const noAppCell = rows[1].querySelectorAll('td')[4];
        expect(noAppCell.querySelector('.cred-pipeline__badge')).toBeNull();
        expect(noAppCell.querySelector('.cred-pipeline__muted')?.textContent?.trim()).toBe('—');

        const expiringCell = rows[2].querySelectorAll('td')[4];
        expect(expiringCell.querySelector('.cred-pipeline__badge')).toBeNull();
        expect(expiringCell.querySelector('.cred-pipeline__muted')?.textContent?.trim()).toBe('—');
    });
});
