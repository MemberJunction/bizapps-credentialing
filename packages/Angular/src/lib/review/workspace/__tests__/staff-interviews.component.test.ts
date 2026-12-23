// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TestBed, getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    GetReviewWorkspaceOperation,
    GetTeamSpacesOperation,
    GetVisitInterviewsOperation,
    MarkVisitInterviewReadOperation,
    NOT_FOUND_REASON,
    PostObservationOperation,
    STALE_RECORD_REASON,
    type ObservationView,
    type ReviewWorkspace,
    type VisitInterviewDetailView,
} from '@mj-biz-apps/credentialing-core';
import { ConversationComponent } from '../../../shared/conversation/conversation.component';
import { DocumentViewerComponent } from '../../../shared/document-viewer.component';
import { ProvenancePanelComponent } from '../../../shared/provenance/provenance-panel.component';
import { TeamReportComponent } from '../../team-report/team-report.component';
import { ReviewWorkspacePage } from '../review-workspace.page';
import { StaffInterviewsComponent } from '../staff-interviews.component';
import type { StaffInterviewNotePosted } from '../staff-interviews.model';

const HERE = dirname(fileURLToPath(import.meta.url));
const SI_TEMPLATE = resolve(HERE, '../staff-interviews.component.html');
const RW_TEMPLATE = resolve(HERE, '../review-workspace.page.html');

function makeInterview(overrides: Partial<VisitInterviewDetailView> = {}): VisitInterviewDetailView {
    return {
        SiteVisitInterviewID: 'INT-1',
        ReviewTeamID: 'TEAM-1',
        StandardID: 'STD-42',
        StandardCode: '4.2',
        StandardStatement: 'Emergency drills are held twice a year.',
        PersonName: 'Rosa Diaz',
        PersonTitle: 'Charge Nurse',
        DueAt: '2029-05-10T18:00:00.000Z',
        Label: 'Finished',
        AnswersReference: 'REF-1',
        Answers: [
            {
                Point: 'Knows emergency cart location',
                Level: 'Strong',
                LevelRank: 2,
                Note: 'Named both cabinets.',
                Quotes: ['The main cart sits beside station B.'],
            },
        ],
        ...overrides,
    };
}

function makeObservation(overrides: Partial<ObservationView> = {}): ObservationView {
    return {
        ObservationID: 'OBS-NOTE-1',
        AuthorLabel: 'Reviewer 1',
        AuthorType: 'Human',
        Type: 'Comment',
        Severity: 'Low',
        Confidence: null,
        Body: 'Confirm night shift drill log on site.',
        Reasoning: null,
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
        CreatedAt: '2029-05-09T10:00:00.000Z',
        ReviewRunID: null,
        Replies: [],
        CanReact: false,
        CannotReactReason: null,
        ...overrides,
    };
}

function makeWorkspace(overrides: Partial<ReviewWorkspace> = {}): ReviewWorkspace {
    return {
        Header: {
            ProgramName: 'Sample Review Program',
            VersionLabel: '2026',
            SubjectLabel: 'Cedar Grove',
            Status: 'Site Visit',
            ConflictAttestedAt: '2026-11-18T10:00:00.000Z',
            Audience: 'Reviewer',
            CanPost: true,
            CannotPostReason: null,
            IsRenewal: false,
            AIReview: { State: 'Complete', Message: null, CanRequest: false },
        },
        Sections: [
            { SectionID: 'SEC-1', Number: '1', Name: 'Governance', InScope: true },
            { SectionID: 'SEC-2', Number: '2', Name: 'Safety', InScope: true },
        ],
        Standards: [
            {
                StandardID: 'STD-1',
                Code: '1.1',
                Statement: 'Maintain governance records.',
                Guidance: null,
                EvaluationMode: 'Human Only',
                Response: {
                    Status: 'Confirmed',
                    Text: 'Records maintained.',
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

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

async function flushMicrotasks(): Promise<void> {
    for (let i = 0; i < 6; i += 1) {
        await Promise.resolve();
    }
}

describe('StaffInterviewsComponent', () => {
    beforeAll(() => {
        try {
            getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
        } catch {
            // Already initialized in this worker.
        }
    });

    beforeEach(() => {
        TestBed.overrideComponent(StaffInterviewsComponent, {
            set: { template: readFileSync(SI_TEMPLATE, 'utf8'), templateUrl: undefined, styles: [], styleUrls: undefined },
        });
        TestBed.overrideComponent(ReviewWorkspacePage, {
            set: {
                template: readFileSync(RW_TEMPLATE, 'utf8'),
                templateUrl: undefined,
                styles: [],
                styleUrls: undefined,
            },
        });
        for (const dep of [DocumentViewerComponent, ProvenancePanelComponent, ConversationComponent, TeamReportComponent]) {
            TestBed.overrideComponent(dep, {
                set: { template: '', templateUrl: undefined, styles: [], styleUrls: undefined },
            });
        }
    });

    afterEach(() => {
        vi.useRealTimers();
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });

    function render(options: { ApplicationID?: string | null; CanNote?: boolean } = {}) {
        const fixture = TestBed.createComponent(StaffInterviewsComponent);
        fixture.componentRef.setInput('ApplicationID', options.ApplicationID ?? 'APP-1');
        fixture.componentRef.setInput('CanNote', options.CanNote ?? true);
        fixture.detectChanges();
        document.body.append(fixture.nativeElement);
        const show = (): void => {
            fixture.detectChanges();
        };
        return { fixture, comp: fixture.componentInstance, el: fixture.nativeElement as HTMLElement, show };
    }

    it('groups by standard then scoring point, sorts lowest rank first with null last, omits total/pass/fail, and escapes untrusted text', async () => {
        vi.spyOn(GetVisitInterviewsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                Interviews: [
                    makeInterview({
                        SiteVisitInterviewID: 'INT-A',
                        PersonName: 'Rosa Diaz',
                        PersonTitle: 'Day Nurse',
                        Label: 'Finished',
                        Answers: [
                            {
                                Point: 'Drills',
                                Level: 'Strong',
                                LevelRank: 2,
                                Note: '<img src=x onerror=alert(1)>',
                                Quotes: ['She said "we drill monthly".'],
                            },
                        ],
                    }),
                    makeInterview({
                        SiteVisitInterviewID: 'INT-B',
                        PersonName: 'Rosa Diaz',
                        PersonTitle: 'Night Nurse',
                        Label: 'Finished',
                        AnswersReference: 'REF-2',
                        Answers: [
                            {
                                Point: 'Drills',
                                Level: 'Gap',
                                LevelRank: 0,
                                Note: 'No drill log recalled.',
                                Quotes: ['I have not seen a drill.'],
                            },
                        ],
                    }),
                    makeInterview({
                        SiteVisitInterviewID: 'INT-C',
                        PersonName: 'Ben Cole',
                        PersonTitle: null,
                        Label: 'Cancelled',
                        AnswersReference: null,
                        Answers: null,
                    }),
                    makeInterview({
                        SiteVisitInterviewID: 'INT-D',
                        PersonName: 'Zoe Reed',
                        PersonTitle: 'Lead',
                        Label: 'Read',
                        AnswersReference: 'REF-4',
                        Answers: [
                            {
                                Point: 'Drills',
                                Level: null,
                                LevelRank: null,
                                Note: null,
                                Quotes: [],
                            },
                        ],
                    }),
                    makeInterview({
                        SiteVisitInterviewID: 'INT-E',
                        PersonName: 'Omar Khan',
                        PersonTitle: 'Clerk',
                        Label: 'Finished',
                        AnswersReference: 'REF-5',
                        Answers: [],
                    }),
                ],
            },
        });

        const { el, show } = render();
        await flushMicrotasks();
        show();

        const text = el.textContent ?? '';
        expect(text).toContain('Staff interviews');
        expect(text).toContain('4.2');
        expect(el.querySelector('.cred-si__standard-statement')!.textContent!.trim()).toBe(
            'Emergency drills are held twice a year.',
        );
        expect(text).toContain('Cancelled');
        expect(text).toContain('No answers were recorded.');
        expect(text).toContain('No level given');
        expect(text).not.toMatch(/\btotal\b/i);
        expect(text).not.toMatch(/\baverage\b/i);
        expect(text).not.toMatch(/\bpass\b/i);
        expect(text).not.toMatch(/\bfail\b/i);

        // Untrusted HTML is interpolated as text, never parsed.
        expect(el.querySelector('img')).toBeNull();
        expect(text).toContain('<img src=x onerror=alert(1)>');

        // Quotes are rendered as blockquote elements without extra hand-typed quotation marks.
        const quotes = Array.from(el.querySelectorAll('blockquote')).map((q) => q.textContent?.trim());
        expect(quotes).toEqual(['I have not seen a drill.', 'She said "we drill monthly".']);

        // Order within the scoring point: rank 0 (Night Nurse), rank 2 (Day Nurse), null (Zoe Reed).
        const pointEntries = Array.from(el.querySelectorAll('.cred-si__entry')).map((n) => n.textContent ?? '');
        expect(pointEntries).toHaveLength(3);
        expect(pointEntries[0]).toContain('Night Nurse');
        expect(pointEntries[1]).toContain('Day Nurse');
        expect(pointEntries[2]).toContain('Zoe Reed');
        expect(pointEntries[2]).toContain('No level given');
    });

    it('hides completely on NOT_FOUND_REASON or empty list, and shows heading + error + Try again on other failures', async () => {
        const execSpy = vi
            .spyOn(GetVisitInterviewsOperation.prototype, 'Execute')
            .mockResolvedValueOnce({ Success: false, ResultCode: 'REFUSED', ErrorMessage: NOT_FOUND_REASON })
            .mockResolvedValueOnce({ Success: true, ResultCode: 'OK', Output: { Interviews: [] } })
            .mockResolvedValueOnce({
                Success: false,
                ResultCode: 'ERROR',
                ErrorMessage: 'The interviews could not be read. Try again in a few minutes.',
            })
            .mockResolvedValueOnce({
                Success: true,
                ResultCode: 'OK',
                Output: { Interviews: [makeInterview()] },
            });

        const counts: number[] = [];
        const { fixture, comp, el, show } = render();
        comp.CountChanged.subscribe((n) => counts.push(n));

        await flushMicrotasks();
        show();
        expect(el.querySelector('.cred-si')).toBeNull();

        fixture.componentRef.setInput('ApplicationID', 'APP-2');
        await flushMicrotasks();
        show();
        expect(el.querySelector('.cred-si')).toBeNull();

        fixture.componentRef.setInput('ApplicationID', 'APP-3');
        await flushMicrotasks();
        show();
        expect(el.textContent).toContain('Staff interviews');
        expect(el.textContent).toContain('The interviews could not be read. Try again in a few minutes.');
        expect(el.textContent).not.toContain('no interviews');

        const tryAgain = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Try again',
        )!;
        tryAgain.click();
        await flushMicrotasks();
        show();

        expect(execSpy).toHaveBeenCalledTimes(4);
        expect(el.textContent).toContain('Rosa Diaz');
        expect(counts[counts.length - 1]).toBe(1);
    });

    it('sanitizes raw SQL failures through ApplicantMessages', async () => {
        vi.spyOn(GetVisitInterviewsOperation.prototype, 'Execute').mockResolvedValue({
            Success: false,
            ResultCode: 'EXECUTION_ERROR',
            ErrorMessage: 'Error executing SQL Error: Invalid object name foo. Query: SELECT 1',
        });
        const { el, show } = render();
        await flushMicrotasks();
        show();
        expect(el.textContent).not.toContain('Error executing SQL');
        expect(el.textContent).toContain('could not be loaded');
    });

    it('shows Mark as read only on Finished with AnswersReference, sends that reference, keeps answers, and focuses standard heading', async () => {
        vi.useFakeTimers();
        vi.spyOn(GetVisitInterviewsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                Interviews: [
                    makeInterview({ SiteVisitInterviewID: 'I-1', PersonName: 'Rosa Diaz', Label: 'Finished', AnswersReference: 'REF-SCREEN' }),
                    makeInterview({ SiteVisitInterviewID: 'I-2', PersonName: 'Ben Cole', Label: 'Finished', AnswersReference: null }),
                    makeInterview({ SiteVisitInterviewID: 'I-3', PersonName: 'Amy Chen', Label: 'Sent', AnswersReference: null, Answers: null }),
                ],
            },
        });
        const pending = deferred<{ Success: boolean; ResultCode: string; Output: { Label: 'Read' } }>();
        const markSpy = vi.spyOn(MarkVisitInterviewReadOperation.prototype, 'Execute').mockReturnValue(pending.promise);

        const { el, show } = render({ CanNote: false });
        await flushMicrotasks();
        show();

        const readButtons = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).filter((b) =>
            b.textContent?.includes('Mark as read'),
        );
        expect(readButtons).toHaveLength(1);
        expect(readButtons[0].getAttribute('aria-label')).toBe('Mark as read, Rosa Diaz');

        readButtons[0].focus();
        readButtons[0].click();
        show();
        expect(readButtons[0].disabled).toBe(true);
        expect(markSpy).toHaveBeenCalledWith(
            { SiteVisitInterviewID: 'I-1', AnswersReference: 'REF-SCREEN' },
            expect.anything(),
        );

        pending.resolve({ Success: true, ResultCode: 'OK', Output: { Label: 'Read' } });
        await flushMicrotasks();
        show();
        vi.runAllTimers();

        // Row takes returned label, answers stay, Mark as read is gone, focus moves to standard heading.
        expect(el.textContent).toContain('Read');
        expect(el.textContent).toContain('Named both cabinets.');
        expect(el.querySelector('button[aria-label="Mark as read, Rosa Diaz"]')).toBeNull();
        expect(document.activeElement).toBe(el.querySelector('[data-role="si-std-heading"]'));
    });

    it('shows STALE_RECORD_REASON with Reload interviews button and never auto-reloads', async () => {
        const loadSpy = vi
            .spyOn(GetVisitInterviewsOperation.prototype, 'Execute')
            .mockResolvedValue({
                Success: true,
                ResultCode: 'OK',
                Output: { Interviews: [makeInterview({ AnswersReference: 'REF-OLD' })] },
            });
        vi.spyOn(MarkVisitInterviewReadOperation.prototype, 'Execute').mockResolvedValue({
            Success: false,
            ResultCode: 'REFUSED',
            ErrorMessage: STALE_RECORD_REASON,
        });

        const { el, show } = render();
        await flushMicrotasks();
        show();

        const markBtn = el.querySelector<HTMLButtonElement>('button[aria-label="Mark as read, Rosa Diaz"]')!;
        markBtn.click();
        await flushMicrotasks();
        show();

        expect(loadSpy).toHaveBeenCalledTimes(1);
        expect(el.textContent).toContain(STALE_RECORD_REASON);
        const alert = el.querySelector('[role="alert"]');
        expect(alert).not.toBeNull();

        const reloadBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => b.textContent?.trim() === 'Reload interviews',
        )!;
        reloadBtn.click();
        await flushMicrotasks();
        show();
        expect(loadSpy).toHaveBeenCalledTimes(2);
    });

    it('writes a note with one box at a time, keeps text on close/failure, posts trimmed text, announces success, emits NotePosted, and restores focus', async () => {
        vi.useFakeTimers();
        vi.spyOn(GetVisitInterviewsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                Interviews: [
                    makeInterview({ SiteVisitInterviewID: 'I-1', StandardID: 'STD-42', StandardCode: '4.2' }),
                    makeInterview({ SiteVisitInterviewID: 'I-2', StandardID: 'STD-51', StandardCode: '5.1' }),
                ],
            },
        });
        const postedObs = makeObservation({ Body: 'Check night shift log.' });
        const postSpy = vi
            .spyOn(PostObservationOperation.prototype, 'Execute')
            .mockResolvedValueOnce({ Success: false, ResultCode: 'REFUSED', ErrorMessage: 'Not allowed right now.' })
            .mockResolvedValueOnce({ Success: true, ResultCode: 'OK', Output: postedObs });

        const emitted: StaffInterviewNotePosted[] = [];
        const { comp, el, show } = render({ CanNote: true });
        comp.NotePosted.subscribe((e) => emitted.push(e));
        await flushMicrotasks();
        show();

        const open42 = el.querySelector<HTMLButtonElement>('button[aria-label="Write a note, 4.2"]')!;
        const open51 = el.querySelector<HTMLButtonElement>('button[aria-label="Write a note, 5.1"]')!;
        open42.focus();
        open42.click();
        show();
        vi.runAllTimers();

        const box42 = el.querySelector<HTMLTextAreaElement>('textarea[id="cred-si-note-STD-42"]')!;
        expect(document.activeElement).toBe(box42);
        const label42 = el.querySelector<HTMLLabelElement>('label[for="cred-si-note-STD-42"]')!;
        expect(label42.textContent).toContain('4.2');

        // Empty note is refused locally.
        const save42 = el.querySelector<HTMLButtonElement>('button[aria-label="Save note, 4.2"]')!;
        save42.click();
        show();
        expect(postSpy).not.toHaveBeenCalled();
        expect(el.textContent).toContain('Write a note before posting.');

        // Type text, close, reopen -> text kept, focus restored.
        box42.value = '  Check night shift log.  ';
        box42.dispatchEvent(new Event('input'));
        show();

        const close42 = el.querySelector<HTMLButtonElement>('button[aria-label="Close, 4.2"]')!;
        close42.click();
        show();
        vi.runAllTimers();
        expect(el.querySelector('textarea')).toBeNull();
        expect(document.activeElement).toBe(open42);

        // Opening 5.1 keeps only one box open.
        open51.click();
        show();
        vi.runAllTimers();
        expect(el.querySelectorAll('textarea')).toHaveLength(1);
        expect(el.querySelector('textarea[id="cred-si-note-STD-51"]')).not.toBeNull();

        // Reopen 4.2 -> text is still there.
        open42.click();
        show();
        vi.runAllTimers();
        expect(el.querySelectorAll('textarea')).toHaveLength(1);
        const reopened = el.querySelector<HTMLTextAreaElement>('textarea[id="cred-si-note-STD-42"]')!;
        expect(reopened.value).toBe('  Check night shift log.  ');

        // Failed save keeps text and box open.
        const saveRetry = el.querySelector<HTMLButtonElement>('button[aria-label="Save note, 4.2"]')!;
        saveRetry.click();
        await flushMicrotasks();
        show();
        vi.runAllTimers();
        expect(postSpy).toHaveBeenCalledWith(
            { ApplicationID: 'APP-1', StandardID: 'STD-42', Body: 'Check night shift log.' },
            expect.anything(),
        );
        expect(el.textContent).toContain('Not allowed right now.');
        expect(el.querySelector<HTMLTextAreaElement>('textarea[id="cred-si-note-STD-42"]')?.value).toBe(
            '  Check night shift log.  ',
        );

        // Successful save closes box, announces politely, emits NotePosted, restores focus to opener.
        saveRetry.click();
        await flushMicrotasks();
        show();
        vi.runAllTimers();
        expect(el.querySelector('textarea')).toBeNull();
        expect(el.textContent).toContain('Note saved. The team report can include it.');
        expect(el.querySelector('[role="status"]')?.textContent).toContain(
            'Note saved. The team report can include it.',
        );
        expect(emitted).toEqual([{ StandardID: 'STD-42', Observation: postedObs }]);
        expect(document.activeElement).toBe(open42);
    });

    it('drops a late load and a late action after ApplicationID changes', async () => {
        const load1 = deferred<{ Success: boolean; ResultCode: string; Output: { Interviews: VisitInterviewDetailView[] } }>();
        const load2 = deferred<{ Success: boolean; ResultCode: string; Output: { Interviews: VisitInterviewDetailView[] } }>();
        const mark1 = deferred<{ Success: boolean; ResultCode: string; Output: { Label: 'Read' } }>();
        vi.spyOn(GetVisitInterviewsOperation.prototype, 'Execute')
            .mockReturnValueOnce(load1.promise)
            .mockReturnValueOnce(load2.promise);
        vi.spyOn(MarkVisitInterviewReadOperation.prototype, 'Execute').mockReturnValueOnce(mark1.promise);

        const { fixture, comp, el, show } = render({ ApplicationID: 'APP-1' });
        fixture.componentRef.setInput('ApplicationID', 'APP-2');
        load2.resolve({
            Success: true,
            ResultCode: 'OK',
            Output: { Interviews: [makeInterview({ SiteVisitInterviewID: 'I-APP2', PersonName: 'App Two Person' })] },
        });
        await flushMicrotasks();
        show();
        expect(el.textContent).toContain('App Two Person');

        // Late APP-1 load must be dropped.
        load1.resolve({
            Success: true,
            ResultCode: 'OK',
            Output: { Interviews: [makeInterview({ SiteVisitInterviewID: 'I-APP1', PersonName: 'App One Person' })] },
        });
        await flushMicrotasks();
        show();
        expect(el.textContent).toContain('App Two Person');
        expect(el.textContent).not.toContain('App One Person');

        // Start MarkAsRead on APP-2, switch to APP-3 before it resolves -> late result dropped.
        const load3 = deferred<{ Success: boolean; ResultCode: string; Output: { Interviews: VisitInterviewDetailView[] } }>();
        vi.spyOn(GetVisitInterviewsOperation.prototype, 'Execute').mockReturnValueOnce(load3.promise);
        const markBtn = el.querySelector<HTMLButtonElement>('button[aria-label="Mark as read, App Two Person"]')!;
        markBtn.click();
        fixture.componentRef.setInput('ApplicationID', 'APP-3');
        load3.resolve({
            Success: true,
            ResultCode: 'OK',
            Output: { Interviews: [makeInterview({ SiteVisitInterviewID: 'I-APP3', PersonName: 'App Three Person' })] },
        });
        mark1.resolve({ Success: true, ResultCode: 'OK', Output: { Label: 'Read' } });
        await flushMicrotasks();
        show();
        expect(comp.SuccessMessage).toBe('');
        expect(el.textContent).toContain('App Three Person');
    });

    it('hides Write a note when CanNote is false and disables all controls while an action runs', async () => {
        vi.spyOn(GetVisitInterviewsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { Interviews: [makeInterview()] },
        });
        const pending = deferred<{ Success: boolean; ResultCode: string; Output: { Label: 'Read' } }>();
        vi.spyOn(MarkVisitInterviewReadOperation.prototype, 'Execute').mockReturnValue(pending.promise);

        const { fixture, el, show } = render({ CanNote: false });
        await flushMicrotasks();
        show();
        expect(el.textContent).not.toContain('Write a note');

        fixture.componentRef.setInput('CanNote', true);
        show();
        const markBtn = el.querySelector<HTMLButtonElement>('button[aria-label="Mark as read, Rosa Diaz"]')!;
        const noteBtn = el.querySelector<HTMLButtonElement>('button[aria-label="Write a note, 4.2"]')!;
        markBtn.click();
        show();
        expect(markBtn.disabled).toBe(true);
        expect(noteBtn.disabled).toBe(true);

        pending.resolve({ Success: true, ResultCode: 'OK', Output: { Label: 'Read' } });
        await flushMicrotasks();
        show();
        expect(noteBtn.disabled).toBe(false);
    });

    it('restores focus to Mark as read button after a failed request even if disabled blurred it', async () => {
        vi.useFakeTimers();
        vi.spyOn(GetVisitInterviewsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { Interviews: [makeInterview()] },
        });
        const pending = deferred<{ Success: boolean; ResultCode: string; ErrorMessage: string }>();
        vi.spyOn(MarkVisitInterviewReadOperation.prototype, 'Execute').mockReturnValue(pending.promise);

        const { el, show } = render();
        await flushMicrotasks();
        show();

        const markBtn = el.querySelector<HTMLButtonElement>('button[aria-label="Mark as read, Rosa Diaz"]')!;
        markBtn.focus();
        markBtn.click();
        // Simulate browser blurring a disabled button during an in-flight request.
        markBtn.blur();
        show();

        pending.resolve({ Success: false, ResultCode: 'REFUSED', ErrorMessage: 'Try again shortly.' });
        await flushMicrotasks();
        show();
        vi.runAllTimers();

        expect(document.activeElement).toBe(markBtn);
    });
});

describe('ReviewWorkspacePage hosting StaffInterviewsComponent', () => {
    beforeAll(() => {
        try {
            getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
        } catch {
            // Already initialized in this worker.
        }
    });

    beforeEach(() => {
        TestBed.overrideComponent(StaffInterviewsComponent, {
            set: { template: readFileSync(SI_TEMPLATE, 'utf8'), templateUrl: undefined, styles: [], styleUrls: undefined },
        });
        TestBed.overrideComponent(ReviewWorkspacePage, {
            set: {
                template: readFileSync(RW_TEMPLATE, 'utf8'),
                templateUrl: undefined,
                styles: [],
                styleUrls: undefined,
            },
        });
        for (const dep of [DocumentViewerComponent, ProvenancePanelComponent, ConversationComponent, TeamReportComponent]) {
            TestBed.overrideComponent(dep, {
                set: { template: '', templateUrl: undefined, styles: [], styleUrls: undefined },
            });
        }
    });

    afterEach(() => {
        vi.useRealTimers();
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
        document.body.innerHTML = '';
    });

    it('keeps the section alive with a half-written note while another section loads, and jumps to heading from header button', async () => {
        vi.useFakeTimers();
        const sec2Deferred = deferred<{ Success: boolean; ResultCode: string; Output: ReviewWorkspace }>();
        vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockImplementation(async (input) => {
            if (input.SectionID === 'SEC-2') {
                return sec2Deferred.promise;
            }
            return { Success: true, ResultCode: 'OK', Output: makeWorkspace() };
        });
        vi.spyOn(GetTeamSpacesOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { Spaces: [] },
        });
        const interviewsSpy = vi.spyOn(GetVisitInterviewsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: {
                Interviews: [
                    makeInterview({ SiteVisitInterviewID: 'I-1' }),
                    makeInterview({ SiteVisitInterviewID: 'I-2', PersonName: 'Ben Cole', AnswersReference: 'REF-2' }),
                    makeInterview({ SiteVisitInterviewID: 'I-3', PersonName: 'Amy Chen', AnswersReference: 'REF-3' }),
                ],
            },
        });

        const fixture = TestBed.createComponent(ReviewWorkspacePage);
        fixture.componentRef.setInput('ApplicationID', 'APP-1');
        fixture.detectChanges();
        document.body.append(fixture.nativeElement);
        await flushMicrotasks();
        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        expect(interviewsSpy).toHaveBeenCalledTimes(1);
        const jumpBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
            b.textContent?.includes('Staff interviews (3)'),
        )!;
        expect(jumpBtn).toBeDefined();

        jumpBtn.click();
        expect(document.activeElement).toBe(el.querySelector('[data-role="si-heading"]'));

        // Start typing a note in Staff interviews.
        el.querySelector<HTMLButtonElement>('button[aria-label="Write a note, 4.2"]')!.click();
        fixture.detectChanges();
        vi.runAllTimers();
        const box = el.querySelector<HTMLTextAreaElement>('textarea[id="cred-si-note-STD-42"]')!;
        box.value = 'Half-written note';
        box.dispatchEvent(new Event('input'));
        fixture.detectChanges();

        // Switch section: page blanks behind IsLoading, but Staff interviews stays mounted with draft intact.
        void fixture.componentInstance.SelectSection('SEC-2');
        fixture.detectChanges();
        expect(fixture.componentInstance.IsLoading).toBe(true);
        expect(el.querySelector('textarea[id="cred-si-note-STD-42"]')).toBe(box);
        expect(box.value).toBe('Half-written note');

        sec2Deferred.resolve({ Success: true, ResultCode: 'OK', Output: makeWorkspace() });
        await flushMicrotasks();
        fixture.detectChanges();
        expect(interviewsSpy).toHaveBeenCalledTimes(1);
        expect(el.querySelector<HTMLTextAreaElement>('textarea[id="cred-si-note-STD-42"]')?.value).toBe(
            'Half-written note',
        );

        // Reloading the tab reads the interviews again and still keeps the note.
        fixture.componentRef.setInput('RefreshKey', 1);
        fixture.componentRef.setInput('RefreshKey', 2);
        fixture.detectChanges();
        await flushMicrotasks();
        fixture.detectChanges();
        expect(interviewsSpy).toHaveBeenCalledTimes(2);
        expect(el.querySelector<HTMLTextAreaElement>('textarea[id="cred-si-note-STD-42"]')?.value).toBe(
            'Half-written note',
        );
    });

    it('never calls GetVisitInterviews for Committee, Signatory, or unattested Reviewer', async () => {
        const interviewsSpy = vi.spyOn(GetVisitInterviewsOperation.prototype, 'Execute');
        vi.spyOn(GetTeamSpacesOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'OK',
            Output: { Spaces: [] },
        });

        for (const header of [
            { Audience: 'Committee' as const, ConflictAttestedAt: '2026-11-18T10:00:00.000Z' },
            { Audience: 'Signatory' as const, ConflictAttestedAt: '2026-11-18T10:00:00.000Z' },
            { Audience: 'Reviewer' as const, ConflictAttestedAt: null },
        ]) {
            vi.spyOn(GetReviewWorkspaceOperation.prototype, 'Execute').mockResolvedValue({
                Success: true,
                ResultCode: 'OK',
                Output: makeWorkspace({ Header: { ...makeWorkspace().Header, ...header } }),
            });
            const fixture = TestBed.createComponent(ReviewWorkspacePage);
            fixture.componentRef.setInput('ApplicationID', 'APP-1');
            fixture.detectChanges();
            await flushMicrotasks();
            fixture.detectChanges();
            expect(interviewsSpy).not.toHaveBeenCalled();
            fixture.destroy();
        }
    });
});
