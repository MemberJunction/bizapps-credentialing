import { ChangeDetectorRef, Component, Input, inject } from '@angular/core';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJButtonDirective } from '@memberjunction/ng-ui-components';
import { GetProvenanceOperation, type GetProvenanceInput, type ProvenanceView } from '@mj-biz-apps/credentialing-core';
import { ApplicantMessages } from '../../applicant/shared/applicant-messages';
import { DescribeProvenanceStep, DescribeRun, type ProvenanceStepText } from './provenance-model';
import { UUIDsEqual } from '@memberjunction/global';

/**
 * The How of an AI row's What / Why / How panel (review plan Task 8, FR-8.4): on request it loads
 * `Credentialing.GetProvenance` for one observation or extraction and shows the run and each model
 * call — prompt, template version, model, tokens, latency and cost (a cost the platform did not record
 * says so, never `$0`). Used by the review workspace; applicants keep the What / Why / How text of
 * their own workspace and never call this.
 */
@Component({
    standalone: true,
    selector: 'bizapps-cred-provenance-panel',
    imports: [SharedGenericModule, MJButtonDirective],
    templateUrl: './provenance-panel.component.html',
    styleUrls: ['./provenance-panel.component.scss'],
})
export class ProvenancePanelComponent extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _observationID: string | null = null;
    private _extractionID: string | null = null;

    public IsOpen = false;
    public IsLoading = false;
    public ErrorMessage = '';
    public RunText = '';
    public Steps: ProvenanceStepText[] = [];

    /** The observation whose provenance to show. */
    @Input()
    public get ObservationID(): string | null {
        return this._observationID;
    }
    public set ObservationID(value: string | null) {
        if (!UUIDsEqual(value, this._observationID)) {
            this._observationID = value;
            this.reset();
        }
    }

    /** The extraction whose provenance to show (when no observation is given). */
    @Input()
    public get ExtractionID(): string | null {
        return this._extractionID;
    }
    public set ExtractionID(value: string | null) {
        if (!UUIDsEqual(value, this._extractionID)) {
            this._extractionID = value;
            this.reset();
        }
    }

    /** The panel's own id prefix, for `aria-controls`. */
    public get RegionID(): string {
        return `cred-prov-${(this._observationID ?? this._extractionID ?? 'none').toLowerCase()}`;
    }

    /** Opens the panel, loading the provenance the first time; closes it when open. */
    public async Toggle(): Promise<void> {
        this.IsOpen = !this.IsOpen;
        if (this.IsOpen && this.Steps.length === 0 && this.RunText === '' && !this.IsLoading) {
            await this.Load();
        }
        this.cdr.detectChanges();
    }

    /** Loads the provenance of the row. */
    public async Load(): Promise<void> {
        const input = this.input();
        if (input == null) {
            return;
        }
        this.IsLoading = true;
        this.ErrorMessage = '';
        this.cdr.detectChanges();
        try {
            const result = await new GetProvenanceOperation().Execute(input, { provider: this.ProviderToUse });
            if (!result.Success || result.Output == null) {
                this.ErrorMessage = ApplicantMessages.ForUser(result.ErrorMessage || 'How this was produced could not be loaded.', 'load');
                return;
            }
            this.apply(result.Output);
        } catch (err: unknown) {
            this.ErrorMessage = ApplicantMessages.FromError(err, 'load');
        } finally {
            this.IsLoading = false;
            this.cdr.detectChanges();
        }
    }

    private apply(view: ProvenanceView): void {
        this.RunText = DescribeRun(view.How);
        this.Steps = view.How.Steps.map((step) => DescribeProvenanceStep(step));
    }

    private input(): GetProvenanceInput | null {
        if (this._observationID != null) {
            return { ObservationID: this._observationID };
        }
        if (this._extractionID != null) {
            return { ExtractionID: this._extractionID };
        }
        return null;
    }

    private reset(): void {
        this.IsOpen = false;
        this.RunText = '';
        this.Steps = [];
        this.ErrorMessage = '';
    }
}
