/**
 * Reviewer Assignments screen (FR-9.1, FR-9.2).
 *
 * Lists the signed-in reviewer's assignments via `Credentialing.GetMyAssignments` (excluding any
 * assignment on a subject the caller is a contact of), shows per-section progress and internal
 * discussion counts, shows the calibration statement with the reviewer's cycle reaction count,
 * and requires `Credentialing.AttestNoConflict` before opening an unattested assignment.
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { UUIDsEqual } from '@memberjunction/global';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJButtonDirective,
    MJDialogActionsComponent,
    MJDialogComponent,
    MJEmptyStateComponent,
} from '@memberjunction/ng-ui-components';
import {
    AttestNoConflictOperation,
    GetMyAssignmentsOperation,
    type MyAssignment,
    type MyAssignmentSection,
    type ReviewAssignmentStatus,
} from '@mj-biz-apps/credentialing-core';
import { ApplicantMessages } from '../../applicant/shared/applicant-messages';
import {
    CONFLICT_PROMPT,
    FormatAssignmentActionLabel,
    FormatCalibrationSentence,
    FormatInternalDiscussion,
    FormatSectionProgress,
    NO_ASSIGNMENTS_MESSAGE,
} from './assignments-model';

const SHORT_DATE_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });
const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

@Component({
    standalone: true,
    selector: 'bizapps-cred-assignments',
    imports: [
        SharedGenericModule,
        MJAlertComponent,
        MJButtonDirective,
        MJDialogComponent,
        MJDialogActionsComponent,
        MJEmptyStateComponent,
    ],
    templateUrl: './assignments.page.html',
    styleUrls: ['./assignments.page.scss'],
})
export class AssignmentsPage extends BaseAngularComponent implements OnInit {
    private readonly cdr = inject(ChangeDetectorRef);
    private loaded = false;
    private _isReviewer = true;
    private _refreshKey: number | null = null;

    public readonly NoAssignmentsMessage = NO_ASSIGNMENTS_MESSAGE;
    public readonly ConflictPrompt = CONFLICT_PROMPT;

    public Assignments: MyAssignment[] = [];
    public ReactionsThisCycle = 0;
    public IsLoading = false;
    public ErrorMessage = '';
    public ReadyNotice = '';

    public AttestingAssignment: MyAssignment | null = null;
    public IsAttesting = false;
    public AttestError = '';

    @Input()
    public get IsReviewer(): boolean {
        return this._isReviewer;
    }
    public set IsReviewer(value: boolean) {
        const next = Boolean(value);
        const changed = next !== this._isReviewer;
        this._isReviewer = next;
        if (changed && this.loaded) {
            void this.Load();
        }
    }

    @Input()
    public get RefreshKey(): number | null {
        return this._refreshKey;
    }
    public set RefreshKey(value: number | null) {
        const previous = this._refreshKey;
        this._refreshKey = value;
        if (previous != null && value !== previous && this.loaded && this._isReviewer) {
            void this.Load(true);
        }
    }

    @Output() public readonly OpenWorkspace = new EventEmitter<MyAssignment>();

    public get CalibrationSentence(): string {
        return FormatCalibrationSentence(this.ReactionsThisCycle);
    }

    ngOnInit(): void {
        void this.Load();
    }

    public async Load(silent = false): Promise<void> {
        if (!this._isReviewer) {
            this.Assignments = [];
            this.ReactionsThisCycle = 0;
            this.IsLoading = false;
            this.ErrorMessage = '';
            this.loaded = true;
            this.cdr.markForCheck();
            return;
        }
        if (!silent) {
            this.IsLoading = true;
            this.ErrorMessage = '';
            this.cdr.markForCheck();
        }
        try {
            const res = await new GetMyAssignmentsOperation().Execute({}, { provider: this.ProviderToUse });
            if (!res.Success || res.Output == null) {
                if (!silent) {
                    this.ErrorMessage = ApplicantMessages.ForUser(
                        res.ErrorMessage || 'Could not load your review assignments.',
                        'load',
                    );
                }
                return;
            }
            this.Assignments = res.Output.Assignments;
            this.ReactionsThisCycle = res.Output.ReactionsThisCycle;
            this.loaded = true;
        } catch (err) {
            if (!silent) {
                this.ErrorMessage = ApplicantMessages.FromError(err, 'load');
            }
        } finally {
            this.IsLoading = false;
            this.cdr.markForCheck();
        }
    }

    public OpenAssignment(assignment: MyAssignment): void {
        this.ReadyNotice = '';
        if (assignment.ConflictAttestedAt == null) {
            this.AttestingAssignment = assignment;
            this.AttestError = '';
            this.cdr.markForCheck();
            return;
        }
        this.emitWorkspaceOpen(assignment);
    }

    public CloseAttestation(): void {
        if (this.IsAttesting) return;
        this.AttestingAssignment = null;
        this.AttestError = '';
        this.cdr.markForCheck();
    }

    public async ConfirmNoConflict(): Promise<void> {
        const target = this.AttestingAssignment;
        if (target == null || this.IsAttesting) return;
        this.IsAttesting = true;
        this.AttestError = '';
        this.cdr.markForCheck();
        try {
            const res = await new AttestNoConflictOperation().Execute(
                { ReviewAssignmentID: target.ReviewAssignmentID },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.AttestError = ApplicantMessages.ForUser(
                    res.ErrorMessage || 'Could not record your conflict attestation.',
                    'save',
                );
                return;
            }
            const updated: MyAssignment = {
                ...target,
                ConflictAttestedAt: res.Output.ConflictAttestedAt,
                Status: res.Output.Status,
            };
            this.Assignments = this.Assignments.map((item) =>
                UUIDsEqual(item.ReviewAssignmentID, target.ReviewAssignmentID) ? updated : item,
            );
            this.AttestingAssignment = null;
            this.emitWorkspaceOpen(updated);
        } catch (err) {
            this.AttestError = ApplicantMessages.FromError(err, 'save');
        } finally {
            this.IsAttesting = false;
            this.cdr.markForCheck();
        }
    }

    public SectionProgress(section: MyAssignmentSection): string {
        return FormatSectionProgress(section);
    }

    public DiscussionLabel(count: number): string {
        return FormatInternalDiscussion(count);
    }

    public ActionLabel(assignment: MyAssignment): string {
        return FormatAssignmentActionLabel(assignment);
    }

    public FormatDueDate(iso: string | null): string {
        if (!iso) return 'No due date';
        const parsed = new Date(iso);
        return Number.isNaN(parsed.getTime()) ? iso : `Due ${SHORT_DATE_FORMAT.format(parsed)}`;
    }

    public FormatAttested(iso: string | null): string | null {
        if (!iso) return null;
        const parsed = new Date(iso);
        return Number.isNaN(parsed.getTime()) ? iso : DATE_TIME_FORMAT.format(parsed);
    }

    public StatusIcon(status: ReviewAssignmentStatus): string {
        switch (status) {
            case 'Assigned':
                return 'fa-solid fa-clipboard-list';
            case 'In Progress':
                return 'fa-solid fa-pen-to-square';
            case 'Complete':
                return 'fa-solid fa-circle-check';
            case 'Withdrawn':
                return 'fa-solid fa-ban';
        }
    }

    private emitWorkspaceOpen(assignment: MyAssignment): void {
        const attestedLabel = this.FormatAttested(assignment.ConflictAttestedAt);
        this.ReadyNotice = attestedLabel
            ? `Conflict attested ${attestedLabel} for ${assignment.SubjectLabel} (${assignment.ProgramName} ${assignment.VersionLabel}).`
            : `Opened ${assignment.SubjectLabel} (${assignment.ProgramName} ${assignment.VersionLabel}).`;
        this.OpenWorkspace.emit(assignment);
        this.cdr.markForCheck();
    }
}
