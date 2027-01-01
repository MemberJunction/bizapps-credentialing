/**
 * Shows what applicants cited against a standard, confirmed answer count, and observation counts
 * along the standard's lineage across versions (FRD FR-2.9).
 */
import { ChangeDetectorRef, Component, Input, inject } from '@angular/core';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent } from '@memberjunction/ng-ui-components';
import { GetStandardUsageOperation, type GetStandardUsageOutput } from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../studio-messages';
import { UUIDsEqual } from '@memberjunction/global';

@Component({
    standalone: true,
    selector: 'bizapps-cred-standard-usage',
    imports: [SharedGenericModule, MJAlertComponent],
    templateUrl: './standard-usage.component.html',
    styleUrls: ['./standard-usage.component.scss'],
})
export class StandardUsageComponent extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _standardID: string | null = null;
    private loadToken = 0;

    @Input()
    public get StandardID(): string | null {
        return this._standardID;
    }
    public set StandardID(value: string | null) {
        const next = value?.trim() || null;
        if (!UUIDsEqual(next, this._standardID)) {
            this._standardID = next;
            if (next != null) {
                void this.load(next);
            } else {
                this.Usage = null;
                this.ErrorMessage = '';
            }
        }
    }

    public IsLoading = false;
    public ErrorMessage = '';
    public Usage: GetStandardUsageOutput | null = null;

    private async load(standardID: string): Promise<void> {
        const token = ++this.loadToken;
        this.IsLoading = true;
        this.ErrorMessage = '';
        this.Usage = null;
        this.cdr.markForCheck();
        try {
            const res = await new GetStandardUsageOperation().Execute(
                { StandardID: standardID },
                { provider: this.ProviderToUse },
            );
            if (token !== this.loadToken) return;
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(res.ErrorMessage || 'Usage details could not be loaded.', 'load');
                return;
            }
            this.Usage = res.Output;
        } catch (err: unknown) {
            if (token === this.loadToken) {
                this.ErrorMessage = StudioMessages.FromError(err, 'load');
            }
        } finally {
            if (token === this.loadToken) {
                this.IsLoading = false;
                this.cdr.markForCheck();
            }
        }
    }
}
