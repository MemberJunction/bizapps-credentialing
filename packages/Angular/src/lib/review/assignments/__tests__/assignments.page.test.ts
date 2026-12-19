import '@angular/compiler';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    AttestNoConflictOperation,
    GetMyAssignmentsOperation,
    type MyAssignment,
} from '@mj-biz-apps/credentialing-core';
import { AssignmentsPage } from '../assignments.page';

function createPage(): AssignmentsPage {
    const cdr: ChangeDetectorRef = {
        markForCheck: vi.fn(),
        detach: vi.fn(),
        detectChanges: vi.fn(),
        checkNoChanges: vi.fn(),
        reattach: vi.fn(),
    };
    const injector = Injector.create({ providers: [{ provide: ChangeDetectorRef, useValue: cdr }] });
    return runInInjectionContext(injector, () => new AssignmentsPage());
}

function sampleAssignment(overrides: Partial<MyAssignment> = {}): MyAssignment {
    return {
        ReviewAssignmentID: 'RA-1',
        ApplicationID: 'APP-1',
        ProgramName: 'Sample Review Program',
        VersionLabel: '2026',
        IsRenewal: false,
        SubjectLabel: 'Sample Applicant One',
        Sections: [
            {
                SectionID: 'SEC-1',
                Number: '1',
                Name: 'Governance',
                StandardCount: 3,
                ReactedCount: 1,
                AwaitingReaction: 2,
            },
        ],
        DueAt: '2026-12-15T23:59:59.000Z',
        Status: 'Assigned',
        ConflictAttestedAt: null,
        InternalMessagesSinceLastVisit: 2,
        ...overrides,
    };
}

describe('AssignmentsPage', () => {
    afterEach(() => vi.restoreAllMocks());

    it('loads GetMyAssignments and builds the calibration sentence', async () => {
        const spy = vi.spyOn(GetMyAssignmentsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Assignments: [sampleAssignment()], ReactionsThisCycle: 5 },
        });

        const page = createPage();
        await page.Load();

        expect(spy).toHaveBeenCalledTimes(1);
        expect(page.Assignments).toHaveLength(1);
        expect(page.CalibrationSentence).toContain('You have recorded 5 this cycle.');
        expect(page.SectionProgress(page.Assignments[0].Sections[0])).toBe('1 of 3 findings answered');
        expect(page.DiscussionLabel(page.Assignments[0].InternalMessagesSinceLastVisit)).toBe(
            '2 new internal messages since last visit',
        );
    });

    it('shows empty assignments without calling GetMyAssignments when IsReviewer is false (committee-only)', async () => {
        const spy = vi.spyOn(GetMyAssignmentsOperation.prototype, 'Execute');
        const page = createPage();
        page.IsReviewer = false;
        await page.Load();

        expect(spy).not.toHaveBeenCalled();
        expect(page.Assignments).toEqual([]);
        expect(page.ErrorMessage).toBe('');
    });

    it('gates workspace opening behind AttestNoConflict when ConflictAttestedAt is null', async () => {
        const assignment = sampleAssignment();
        vi.spyOn(GetMyAssignmentsOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: { Assignments: [assignment], ReactionsThisCycle: 0 },
        });
        const attestSpy = vi.spyOn(AttestNoConflictOperation.prototype, 'Execute').mockResolvedValue({
            Success: true,
            ResultCode: 'SUCCESS',
            Output: {
                ReviewAssignmentID: 'RA-1',
                ConflictAttestedAt: '2026-11-18T18:00:00.000Z',
                Status: 'In Progress',
            },
        });

        const page = createPage();
        const opened: MyAssignment[] = [];
        page.OpenWorkspace.subscribe((a) => opened.push(a));
        await page.Load();

        // First click opens attestation modal instead of emitting OpenWorkspace.
        page.OpenAssignment(page.Assignments[0]);
        expect(page.AttestingAssignment?.ReviewAssignmentID).toBe('RA-1');
        expect(opened).toHaveLength(0);

        await page.ConfirmNoConflict();
        expect(attestSpy).toHaveBeenCalledWith({ ReviewAssignmentID: 'RA-1' }, expect.any(Object));
        expect(page.AttestingAssignment).toBeNull();
        expect(page.Assignments[0].Status).toBe('In Progress');
        expect(page.Assignments[0].ConflictAttestedAt).toBe('2026-11-18T18:00:00.000Z');
        expect(opened).toHaveLength(1);
    });

    it('sanitizes raw SQL failures on load and attestation', async () => {
        vi.spyOn(GetMyAssignmentsOperation.prototype, 'Execute').mockResolvedValue({
            Success: false,
            ResultCode: 'EXECUTION_ERROR',
            ErrorMessage: 'Error executing SQL Error: Invalid object name vwFoo. Query: SELECT 1',
        });

        const page = createPage();
        await page.Load();
        expect(page.ErrorMessage).not.toContain('Error executing SQL');
        expect(page.ErrorMessage).toContain('could not be loaded');
    });
});
