/**
 * Handbook import dialog for a Draft version in Program Studio (FRD FR-2.8, BR-1).
 * Uploads a PDF, Word, Excel, text, or Markdown handbook to `ProposeFromHandbook`, presents the
 * proposed section/standard tree with existing codes marked and any unplaced items listed, lets staff
 * select and edit rows, and writes only when the human clicks Apply (`ApplyHandbookProposal`).
 */
import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective, MJDialogActionsComponent, MJDialogComponent } from '@memberjunction/ng-ui-components';
import {
    ApplyHandbookProposalOperation,
    EvidenceFileRules,
    ProposeFromHandbookOperation,
    type ApplyHandbookProposalOutput,
    type IntakeMode,
    type ProposedStandard,
    type ResponseType,
} from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../studio-messages';

export interface EditableProposalStandard extends ProposedStandard {
    Selected: boolean;
}

export interface EditableProposalSection {
    Number: string;
    Name: string;
    Standards: EditableProposalStandard[];
}

const RESPONSE_TYPES: readonly ResponseType[] = ['Attestation', 'Narrative', 'Evidence', 'Composite'];
const INTAKE_MODES: readonly IntakeMode[] = ['Manual', 'Locate', 'Prefill'];

function bytesToBase64(bytes: Uint8Array): string {
    const chunkSize = 0x8000;
    const chunks: string[] = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
        chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
    }
    return btoa(chunks.join(''));
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-handbook-import',
    imports: [FormsModule, SharedGenericModule, MJAlertComponent, MJButtonDirective, MJDialogComponent, MJDialogActionsComponent],
    templateUrl: './handbook-import.component.html',
    styleUrls: ['./handbook-import.component.scss'],
})
export class HandbookImportComponent extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _visible = false;

    @Input()
    public get Visible(): boolean {
        return this._visible;
    }
    public set Visible(value: boolean) {
        if (value !== this._visible) {
            this._visible = value;
            if (value) {
                this.reset();
            }
        }
    }

    @Input() public VersionID = '';
    @Input() public VersionLabel = '';

    @Output() public Closed = new EventEmitter<void>();
    @Output() public Applied = new EventEmitter<ApplyHandbookProposalOutput>();

    public readonly ResponseTypes = RESPONSE_TYPES;
    public readonly IntakeModes = INTAKE_MODES;
    public SelectedFile: File | null = null;
    public IsProposing = false;
    public IsApplying = false;
    public ErrorMessage = '';
    public HasProposal = false;
    public Sections: EditableProposalSection[] = [];
    public NotUsed: string[] = [];

    public get SelectedCount(): number {
        let count = 0;
        for (const sec of this.Sections) {
            for (const std of sec.Standards) {
                if (std.Selected) count++;
            }
        }
        return count;
    }

    public get AnalyzeDisabledReason(): string | null {
        if (this.IsProposing) return 'Analyzing the handbook...';
        if (this.SelectedFile == null) return 'Choose a handbook file first.';
        return null;
    }

    public get ApplyDisabledReason(): string | null {
        if (this.IsApplying) return 'Applying selected standards...';
        if (this.SelectedCount === 0) return 'Select at least one standard to apply.';
        return null;
    }

    public OnFilePicked(event: Event): void {
        const input = event.target as HTMLInputElement | null;
        this.SelectedFile = input?.files?.[0] ?? null;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public async Analyze(): Promise<void> {
        const file = this.SelectedFile;
        if (file == null || this.IsProposing || !this.VersionID) {
            return;
        }
        this.ErrorMessage = '';
        if (file.size <= 0) {
            this.ErrorMessage = 'This file is empty.';
            this.cdr.markForCheck();
            return;
        }
        if (file.size > EvidenceFileRules.MaxBytes) {
            this.ErrorMessage = 'This file is larger than 25 MB.';
            this.cdr.markForCheck();
            return;
        }

        this.IsProposing = true;
        this.cdr.markForCheck();
        try {
            const bytes = new Uint8Array(await file.arrayBuffer());
            const base64 = bytesToBase64(bytes);
            const res = await new ProposeFromHandbookOperation().Execute(
                { ProgramVersionID: this.VersionID, FileName: file.name, Base64: base64 },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(res.ErrorMessage || 'The handbook could not be read.', 'save');
                return;
            }
            this.Sections = res.Output.Sections.map((sec) => ({
                Number: sec.Number,
                Name: sec.Name,
                Standards: sec.Standards.map((std) => ({
                    ...std,
                    Selected: !std.AlreadyExists,
                })),
            }));
            this.NotUsed = res.Output.NotUsed;
            this.HasProposal = true;
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.IsProposing = false;
            this.cdr.markForCheck();
        }
    }

    public ToggleSection(sec: EditableProposalSection, checked: boolean): void {
        for (const std of sec.Standards) {
            std.Selected = checked;
        }
        this.cdr.markForCheck();
    }

    public IsSectionAllSelected(sec: EditableProposalSection): boolean {
        return sec.Standards.length > 0 && sec.Standards.every((s) => s.Selected);
    }

    public BackToUpload(): void {
        this.HasProposal = false;
        this.Sections = [];
        this.NotUsed = [];
        this.ErrorMessage = '';
        this.cdr.markForCheck();
    }

    public async Apply(): Promise<void> {
        if (this.ApplyDisabledReason != null || !this.VersionID) {
            return;
        }
        this.ErrorMessage = '';
        const selectedSections = this.Sections
            .map((sec) => ({
                Number: sec.Number,
                Name: sec.Name,
                Standards: sec.Standards
                    .filter((s) => s.Selected)
                    .map((s) => ({
                        Code: s.Code,
                        Statement: s.Statement,
                        Guidance: s.Guidance,
                        ResponseType: s.ResponseType,
                        IntakeMode: s.IntakeMode,
                        EvidenceHint: s.EvidenceHint,
                    })),
            }))
            .filter((sec) => sec.Standards.length > 0);

        this.IsApplying = true;
        this.cdr.markForCheck();
        try {
            const res = await new ApplyHandbookProposalOperation().Execute(
                { ProgramVersionID: this.VersionID, Sections: selectedSections },
                { provider: this.ProviderToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(res.ErrorMessage || 'The proposal could not be applied.', 'save');
                return;
            }
            this.Applied.emit(res.Output);
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.IsApplying = false;
            this.cdr.markForCheck();
        }
    }

    public Close(): void {
        if (!this.IsProposing && !this.IsApplying) {
            this.Closed.emit();
        }
    }

    private reset(): void {
        this.SelectedFile = null;
        this.IsProposing = false;
        this.IsApplying = false;
        this.ErrorMessage = '';
        this.HasProposal = false;
        this.Sections = [];
        this.NotUsed = [];
    }
}
