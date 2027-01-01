import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    COMPARABLE_ANSWERS_NOTE,
    CloseOralBoardOperation,
    GetComparableAnswersOperation,
    GetReviewWorkspaceOperation,
    GetTeamSpacesOperation,
    NOT_FOUND_REASON,
    PostObservationOperation,
    REACTION_CALIBRATION_CONFIRMATION,
    ReactToObservationOperation,
    RequestReviewRunOperation,
    ResolveObservationOperation,
    SubmitOralBoardScoreOperation,
    type ReviewWorkspace,
} from '@mj-biz-apps/credentialing-core';
import { ReviewWorkspacePage } from '../review-workspace.page';
import { UUIDsEqual } from '@memberjunction/global';

function createPage(): ReviewWorkspacePage {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new ReviewWorkspacePage());
}

function sampleWorkspace(overrides: Partial<ReviewWorkspace> = {}): ReviewWorkspace {
    return {
        Header: {
            ProgramName: 'Sample Review Program',
            VersionLabel: '2026',
            SubjectLabel: 'Sample Applicant One',
            Status: 'In Review',
            ConflictAttestedAt: '2026-11-18T10:00:00.000Z',
            Audience: 'Reviewer',
            CanPost: true,
            CannotPostReason: null,
            IsRenewal: false,
            AIReview: { State: 'Complete', Message: null, CanRequest: true },
        },
        Sections: [
            { SectionID: 'SEC-1', Number: '1', Name: 'Governance', InScope: true },
            { SectionID: 'SEC-2', Number: '2', Name: 'Operations', InScope: false },
        ],
        Standards: [
            {
                StandardID: 'STD-1',
                Code: '1.1',
                Statement: 'Maintain a documented governance policy.',
                Guidance: 'Verify annual review.',
                EvaluationMode: 'AI Assisted',
                Response: {
                    Status: 'Confirmed',
                    Text: 'Confirmed answer.',
                    SelfAssessment: 'Met',
                    ConfirmedAt: '2026-11-17T10:00:00.000Z',
                    SourceLabel: null,
                    IsCarriedForward: false,
                    Citations: [
                        {
                            CitationID: 'CIT-1',
                            EvidenceDocumentID: 'DOC-1',
                            SourceLabel: 'governance-policy.pdf',
                            PageReference: 'p. 2',
                            Excerpt: 'Board reviews annually.',
                            StartOffset: 0,
                            EndOffset: 23,
                        },
                    ],
                },
                Observations: [
                    {
                        ObservationID: 'OBS-AI-1',
                        AuthorLabel: 'Standards Reviewer',
                        AuthorType: 'Agent',
                        Type: 'Finding',
                        Severity: 'Medium',
                        Confidence: 0.88,
                        Body: 'Annual review date not stated.',
                        Reasoning: 'Checked section 3.',
                        Lane: 'Internal',
                        Status: 'Open',
                        IsBoardAction: false,
                        IsAutomatedResult: false,
                        Excerpt: null,
                        EvidenceDocumentID: null,
                        StartOffset: null,
                        EndOffset: null,
                        ExpectedValue: null,
                        FoundValue: null,
                        CreatedAt: '2026-11-18T09:00:00.000Z',
                        ReviewRunID: null,
                        Replies: [],
                        CanReact: true,
                        CannotReactReason: null,
                    },
                ],
                MyReactionByObservation: {},
                Tally: { 'OBS-AI-1': { Agree: 0, Disagree: 0, AgreeWithChanges: 0 } },
            },
            {
                StandardID: 'STD-2',
                Code: '1.2',
                Statement: 'Second standard.',
                Guidance: null,
                EvaluationMode: 'Human Only',
                Response: {
                    Status: 'Confirmed',
                    Text: 'Answer two.',
                    SelfAssessment: 'Met',
                    ConfirmedAt: '2026-11-17T10:00:00.000Z',
                    SourceLabel: null,
                    IsCarriedForward: false,
                    Citations: [],
                },
                Observations: [],
                MyReactionByObservation: {},
                Tally: {},
            },
        ],
        ...overrides,
    };
}

describe('ReviewWorkspacePage', () => {
    afterEach(() => vi.restoreAllMocks());

    it('shows the no-standing message when ApplicationID is omitted or server returns Record not found.', async () => {
        const page = createPage();
        await page.Load();
        expect(page.HasNoStanding).toBe(true);
        expect(page.NoStandingMessage).toBe('You have no assignment on this application.');

        vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: NOT_FOUND_REASON,
        });
        page.ApplicationID = 'APP-FOREIGN';
        await page.Load();
        expect(page.HasNoStanding).toBe(true);
    });

    it('a section the reviewer has no scope on (a stale tab parameter) reloads once without a section instead of reporting no assignment', async () => {
        const load = vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockImplementation(async (input) =>
            UUIDsEqual(input.SectionID, 'SEC-OF-ANOTHER-APPLICATION')
                ? { Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON }
                : { Success: true, ResultCode: 'SUCCESS', Output: sampleWorkspace() },
        );
        const page = createPage();
        page.ApplicationID = 'APP-1';
        await page.Load('SEC-OF-ANOTHER-APPLICATION');
        expect(load.mock.calls.map((c) => c[0].SectionID ?? null)).toEqual(['SEC-OF-ANOTHER-APPLICATION', null]);
        expect(page.HasNoStanding).toBe(false);
        expect(page.Workspace).not.toBeNull();
    });

    it('with no standing the reload without a section refuses too, and the page says so (as for a random ID)', async () => {
        const load = vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: NOT_FOUND_REASON,
        });
        const page = createPage();
        page.ApplicationID = 'APP-FOREIGN';
        await page.Load('SEC-ANY');
        expect(load).toHaveBeenCalledTimes(2);
        expect(page.HasNoStanding).toBe(true);
        expect(page.Workspace).toBeNull();
    });

    it('steps standards with Previous/Next and opens the shared viewer with ApplicationID on citation click', async () => {
        vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleWorkspace(),
        });

        const page = createPage();
        page.ApplicationID = 'APP-1';
        await page.Load();

        expect(page.CurrentStandard?.Code).toBe('1.1');
        expect(page.HasPreviousStandard).toBe(false);
        expect(page.HasNextStandard).toBe(true);

        page.OpenResponseCitation(page.CurrentStandard!.Response.Citations[0]);
        expect(page.ViewerOpen).toBe(true);
        expect(page.ViewerDocumentID).toBe('DOC-1');
        expect(page.ViewerCitationData?.Excerpt).toBe('Board reviews annually.');

        page.NextStandard();
        expect(page.CurrentStandard?.Code).toBe('1.2');
        page.PreviousStandard();
        expect(page.CurrentStandard?.Code).toBe('1.1');
    });

    it('requires rationale for Disagree, updates reaction tally, and shows the calibration confirmation', async () => {
        vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleWorkspace(),
        });
        const reactSpy = vi.spyOn(ReactToObservationOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Tally: { Agree: 1, Disagree: 0, AgreeWithChanges: 0 } },
        });

        const page = createPage();
        page.ApplicationID = 'APP-1';
        await page.Load();

        const obs = page.CurrentStandard!.Observations[0];
        page.OnReactionClick(obs, 'Disagree');
        expect(page.DisagreeingObservationID).toBe(obs.ObservationID);
        expect(reactSpy).not.toHaveBeenCalled();

        page.SubmitDisagree(obs);
        expect(page.ActionError).toBe('Say in one line why you disagree.');
        expect(reactSpy).not.toHaveBeenCalled();

        page.DisagreeRationale = 'Policy review cadence is on page 2.';
        page.SubmitDisagree(obs);
        await vi.waitFor(() => expect(reactSpy).toHaveBeenCalledTimes(1));

        expect(page.CurrentStandard!.MyReactionByObservation[obs.ObservationID]).toBe('Disagree');
        expect(page.CurrentStandard!.Tally[obs.ObservationID]).toEqual({ Agree: 1, Disagree: 0, AgreeWithChanges: 0 });
        expect(page.ReactedConfirmationIDs.has(obs.ObservationID)).toBe(true);
        expect(page.CalibrationConfirmation).toBe(REACTION_CALIBRATION_CONFIRMATION);
    });

    it('posts root comments, one-level replies, resolves observations, and loads comparable answers on expand', async () => {
        vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleWorkspace(),
        });
        vi.spyOn(PostObservationOperation.prototype, 'Execute')
            .mockResolvedValueOnce({
                Success: true,
                ResultCode: 'SUCCESS',
                Output: {
                    ...sampleWorkspace().Standards[0].Observations[0],
                    ObservationID: 'OBS-H-1',
                    AuthorLabel: 'Reviewer 1',
                    AuthorType: 'Human',
                    Type: 'Comment',
                    Body: 'Root comment.',
                    Replies: [],
                },
            })
            .mockResolvedValueOnce({
                Success: true,
                ResultCode: 'SUCCESS',
                Output: {
                    ...sampleWorkspace().Standards[0].Observations[0],
                    ObservationID: 'OBS-H-2',
                    AuthorLabel: 'Reviewer 1',
                    AuthorType: 'Human',
                    Type: 'Comment',
                    Body: 'Reply text.',
                    Replies: [],
                },
            });
        vi.spyOn(ResolveObservationOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { ObservationID: 'OBS-H-1', Status: 'Resolved' },
        });
        vi.spyOn(GetComparableAnswersOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                Answers: [{ Text: '[applicant] holds annual review.', ConfirmedOn: '2026-04-10T10:00:00Z' }],
                Note: COMPARABLE_ANSWERS_NOTE,
            },
        });

        const page = createPage();
        page.ApplicationID = 'APP-1';
        await page.Load();

        page.NewCommentBody = 'Root comment.';
        await page.SubmitComment();
        expect(page.Partitioned.HumanObservations).toHaveLength(1);

        const createdRoot = page.Partitioned.HumanObservations[0];
        page.OpenReplyComposer(createdRoot);
        page.ReplyBody = 'Reply text.';
        await page.SubmitReply(createdRoot);
        expect(page.Partitioned.HumanObservations[0].Replies).toHaveLength(1);

        await page.ResolveObservation(createdRoot);
        expect(page.Partitioned.HumanObservations).toHaveLength(0);
        expect(page.Partitioned.ResolvedObservations).toHaveLength(1);

        page.ToggleComparableAnswers();
        await vi.waitFor(() => expect(page.CurrentComparable()).not.toBeNull());
        expect(page.CurrentComparable()?.Note).toBe(COMPARABLE_ANSWERS_NOTE);
    });

    it('Re-run AI review asks for the current section and reloads to show the review is waiting', async () => {
        const load = vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({ Success: true, ResultCode: 'SUCCESS', Output: sampleWorkspace() });
        const request = vi.spyOn(RequestReviewRunOperation.prototype, 'Execute').mockResolvedValue({ Success: true, ResultCode: 'SUCCESS', Output: { ReviewRunID: 'RUN-1', AlreadyQueued: false } });
        const page = createPage();
        page.ApplicationID = 'APP-1';
        await page.Load();
        const loadsBefore = load.mock.calls.length;
        await page.RequestAIReview();
        expect(request).toHaveBeenCalledTimes(1);
        expect(request.mock.calls[0][0]).toEqual({ ApplicationID: 'APP-1', SectionID: page.CurrentSectionID });
        expect(page.RunRequestNotice).toBe('The AI review of this section will run shortly. You can keep reviewing meanwhile.');
        expect(load.mock.calls.length).toBe(loadsBefore + 1);
        expect(page.IsRequestingRun).toBe(false);
    });

    it('Re-run AI review says when a run is already waiting, and shows a refusal as an action error', async () => {
        vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({ Success: true, ResultCode: 'SUCCESS', Output: sampleWorkspace() });
        const request = vi.spyOn(RequestReviewRunOperation.prototype, 'Execute').mockResolvedValue({ Success: true, ResultCode: 'SUCCESS', Output: { ReviewRunID: 'RUN-1', AlreadyQueued: true } });
        const page = createPage();
        page.ApplicationID = 'APP-1';
        await page.Load();
        await page.RequestAIReview();
        expect(page.RunRequestNotice).toBe('An AI review of this section is already waiting to run.');
        request.mockResolvedValue({ Success: false, ResultCode: 'REFUSED', ErrorMessage: 'An AI review can run only on a submitted application that is in review.' });
        await page.RequestAIReview();
        expect(page.ActionError).toBe('An AI review can run only on a submitted application that is in review.');
    });

    it('surfaces Flagged response status with discrepancy values and clears when resolved', async () => {
        const flaggedWs = sampleWorkspace();
        flaggedWs.Standards[0].Response.Status = 'Flagged';
        flaggedWs.Standards[0].Observations = [
            {
                ...flaggedWs.Standards[0].Observations[0],
                ObservationID: 'OBS-DISC-1',
                AuthorLabel: 'Response Verifier',
                Type: 'Discrepancy',
                Confidence: 1,
                Body: 'Instance data says "9". The confirmed answer says "12".',
                Reasoning: null,
                ExpectedValue: '9',
                FoundValue: '12',
            },
        ];
        const confirmedWs = sampleWorkspace();
        confirmedWs.Standards[0].Observations = [];

        const loadSpy = vi
            .spyOn(GetReviewWorkspaceOperation.prototype, 'Execute')
            .mockResolvedValueOnce({ Success: true, ResultCode: 'SUCCESS', Output: flaggedWs })
            .mockResolvedValueOnce({ Success: true, ResultCode: 'SUCCESS', Output: confirmedWs });
        const resolveSpy = vi
            .spyOn(ResolveObservationOperation.prototype, 'Execute')
            .mockResolvedValue({ Success: true, ResultCode: 'SUCCESS', Output: { ObservationID: 'OBS-DISC-1', Status: 'Resolved' } });

        const page = createPage();
        page.ApplicationID = 'APP-1';
        await page.Load();
        expect(page.CurrentStandard?.Response.Status).toBe('Flagged');
        expect(page.Partitioned.AiObservations[0]).toMatchObject({ Type: 'Discrepancy', ExpectedValue: '9', FoundValue: '12' });

        await page.ResolveObservation(page.Partitioned.AiObservations[0]);
        expect(resolveSpy).toHaveBeenCalledWith({ ObservationID: 'OBS-DISC-1' }, expect.anything());
        expect(page.CurrentStandard?.Response.Status).toBe('Confirmed');

        // A subsequent reload from the server also reports Confirmed.
        await page.Load();
        expect(loadSpy).toHaveBeenCalledTimes(2);
        expect(page.CurrentStandard?.Response.Status).toBe('Confirmed');
    });

    it('loads GetTeamSpaces for Reviewer and exposes Open team space label', async () => {
        vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleWorkspace(),
        });
        const spacesSpy = vi.spyOn(GetTeamSpacesOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                Spaces: [{ SpaceID: 'SP-PNL', Kind: 'Review panel', Name: 'Sample Review Panel' }],
            },
        });

        const page = createPage();
        page.ApplicationID = 'APP-1';
        await page.Load();
        await Promise.resolve();

        expect(spacesSpy).toHaveBeenCalledWith({ ApplicationID: 'APP-1' }, expect.any(Object));
        expect(page.TeamSpacesLoaded).toBe(true);
        expect(page.TeamSpaces).toHaveLength(1);
        expect(page.TeamSpaceButtonLabel(page.TeamSpaces[0])).toBe('Open team space');
    });

    it('renders and submits an oral board rubric form and closes the board', async () => {
        const ws = sampleWorkspace();
        ws.Standards = [
            {
                ...ws.Standards[0],
                StandardID: 'STD-ORAL',
                ResponseType: 'Assessment',
                Assessment: {
                    Timing: 'During Review',
                    PassingScore: 0.7,
                    Status: 'Pending',
                    Score: null,
                    Source: null,
                    ExternalReference: null,
                    RecordedAt: null,
                },
                OralBoard: {
                    RubricID: 'RUB-1',
                    RubricName: 'Board Oral Rubric',
                    CanScore: true,
                    CannotScoreReason: null,
                    CanClose: true,
                    SubmittedEvaluationCount: 2,
                    Criteria: [
                        {
                            CriterionID: 'CRIT-1',
                            Name: 'Clinical reasoning',
                            Description: null,
                            ScoringType: 'Levels',
                            Weight: 1,
                            MinValue: null,
                            MaxValue: null,
                            Sequence: 1,
                            ScaleLevels: [
                                { ScaleLevelID: 'LVL-80', Label: 'Strong', Value: 0.8, Description: null, Sequence: 1 },
                                { ScaleLevelID: 'LVL-60', Label: 'Adequate', Value: 0.6, Description: null, Sequence: 2 },
                            ],
                        },
                    ],
                    MyAnswers: [],
                    MySubmittedAt: null,
                    MyNormalizedScore: null,
                },
            },
        ];

        vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: ws,
        });
        vi.spyOn(GetTeamSpacesOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Spaces: [] },
        });
        const submitSpy = vi.spyOn(SubmitOralBoardScoreOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { EvaluationID: 'EV-1', Status: 'Submitted', NormalizedScore: 0.8 },
        });
        const closeSpy = vi.spyOn(CloseOralBoardOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { AssessmentResultID: 'AR-1', Score: 0.7, Passed: true, SampleSize: 2, RecordedAt: '2026-11-20T12:00:00Z' },
        });

        const page = createPage();
        page.ApplicationID = 'APP-1';
        await page.Load();

        const std = page.CurrentStandard!;
        const crit = std.OralBoard!.Criteria[0];
        await page.SubmitOralBoardScore(std);
        expect(page.OralBoardError).toBe('Select a score level for "Clinical reasoning".');
        expect(submitSpy).not.toHaveBeenCalled();

        page.SelectOralBoardLevel(std, crit, 'LVL-80');
        page.OralBoardDraft(std, crit).Rationale = 'Clear justification.';
        await page.SubmitOralBoardScore(std);
        expect(submitSpy).toHaveBeenCalledWith(
            {
                ApplicationID: 'APP-1',
                StandardID: 'STD-ORAL',
                Answers: [
                    { CriterionID: 'CRIT-1', ScaleLevelID: 'LVL-80', RawValue: null, Rationale: 'Clear justification.' },
                ],
            },
            expect.any(Object),
        );

        await page.CloseOralBoard(std);
        expect(closeSpy).toHaveBeenCalledWith({ ApplicationID: 'APP-1', StandardID: 'STD-ORAL' }, expect.any(Object));
    });

    it('shows staff interviews for Staff and attested Reviewer, keeps them during section reload, and hides on error/no-standing/app switch', async () => {
        const page = createPage();
        expect(page.ShowStaffInterviews).toBe(false);

        vi.spyOn(GetTeamSpacesOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Spaces: [] },
        });
        const loadSpy = vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleWorkspace(),
        });

        page.ApplicationID = 'APP-1';
        await page.Load();
        expect(page.ShowStaffInterviews).toBe(true);
        expect(page.StaffInterviewsCanNote).toBe(true);

        page.OnStaffInterviewsCountChanged(3);
        expect(page.StaffInterviewsCount).toBe(3);

        // Selecting another section keeps ShowStaffInterviews true and CanNote at its last value.
        page.IsLoading = true;
        expect(page.ShowStaffInterviews).toBe(true);
        expect(page.StaffInterviewsCanNote).toBe(true);

        // Error hides the section and resets the count.
        loadSpy.mockResolvedValueOnce({ Success: false, ResultCode: 'ERROR', ErrorMessage: 'Boom' });
        await page.Load('SEC-1');
        expect(page.ShowStaffInterviews).toBe(false);
        expect(page.StaffInterviewsCount).toBe(0);

        // Reloading as Staff shows it again; changing ApplicationID hides and resets count.
        loadSpy.mockResolvedValueOnce({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleWorkspace({ Header: { ...sampleWorkspace().Header, Audience: 'Staff', CanPost: false } }),
        });
        await page.Load('SEC-1');
        expect(page.ShowStaffInterviews).toBe(true);
        expect(page.StaffInterviewsCanNote).toBe(false);
        page.OnStaffInterviewsCountChanged(2);
        expect(page.StaffInterviewsCount).toBe(2);

        page.ApplicationID = 'APP-2';
        expect(page.ShowStaffInterviews).toBe(false);
        expect(page.StaffInterviewsCount).toBe(0);
    });

    it('appends NotePosted observation to a loaded standard once without reload and ignores other standards or apps', async () => {
        vi.spyOn(GetTeamSpacesOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Spaces: [] },
        });
        const loadSpy = vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: sampleWorkspace(),
        });
        const page = createPage();
        page.ApplicationID = 'APP-1';
        await page.Load();
        const loadsBefore = loadSpy.mock.calls.length;

        const obs = {
            ...sampleWorkspace().Standards[0].Observations[0],
            ObservationID: 'OBS-FROM-INTERVIEW',
            AuthorType: 'Human' as const,
            Type: 'Comment' as const,
            Body: 'Follow up on emergency drills.',
            Replies: [],
        };

        page.OnStaffInterviewNotePosted({ StandardID: 'STD-1', Observation: obs });
        page.OnStaffInterviewNotePosted({ StandardID: 'STD-1', Observation: obs });
        page.OnStaffInterviewNotePosted({ StandardID: 'STD-OUTSIDE', Observation: { ...obs, ObservationID: 'OBS-OUT' } });
        expect(page.Workspace!.Standards[0].Observations.filter((o) => o.ObservationID === 'OBS-FROM-INTERVIEW')).toHaveLength(1);
        expect(loadSpy).toHaveBeenCalledTimes(loadsBefore);

        // Switching application blocks appending notes meant for the previous application.
        page.ApplicationID = 'APP-2';
        page.OnStaffInterviewNotePosted({ StandardID: 'STD-1', Observation: { ...obs, ObservationID: 'OBS-LATE' } });
        expect(page.Workspace!.Standards[0].Observations.some((o) => o.ObservationID === 'OBS-LATE')).toBe(false);
    });
});
