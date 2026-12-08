import { ChangeDetectorRef, Component, Input, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Metadata, type IMetadataProvider } from '@memberjunction/core';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective } from '@memberjunction/ng-ui-components';
import {
    GetOrganizationTemplatesOperation,
    SaveOrganizationTemplateOperation,
    type OrganizationTemplateKind,
    type OrganizationTemplateView,
} from '@mj-biz-apps/credentialing-core';
import { StudioMessages } from '../studio-messages';
import { UUIDsEqual } from '@memberjunction/global';

/** Editable local draft state for one organization template. */
export interface TemplateDraftItem extends OrganizationTemplateView {
    DraftBody: string;
}

@Component({
    standalone: true,
    selector: 'bizapps-cred-templates-panel',
    imports: [FormsModule, SharedGenericModule, MJAlertComponent, MJButtonDirective],
    templateUrl: './templates-panel.component.html',
    styleUrls: ['./templates-panel.component.scss'],
})
export class TemplatesPanelComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _organizationID: string | null = null;
    private _refreshKey: number | null = null;

    @Input() public Provider: IMetadataProvider | null = null;

    @Input()
    public get OrganizationID(): string | null {
        return this._organizationID;
    }
    public set OrganizationID(value: string | null) {
        if (!UUIDsEqual(value, this._organizationID)) {
            this._organizationID = value;
            if (value != null) {
                void this.Load();
            } else {
                this.Templates = [];
            }
        }
    }

    @Input()
    public get RefreshKey(): number | null {
        return this._refreshKey;
    }
    public set RefreshKey(value: number | null) {
        if (value !== this._refreshKey && this._refreshKey !== null && this._organizationID != null) {
            this._refreshKey = value;
            void this.Load(true);
            return;
        }
        this._refreshKey = value;
    }

    public Loading = false;
    public SavingKind: OrganizationTemplateKind | null = null;
    public ErrorMessage = '';
    public NoticeMessage = '';
    public Templates: TemplateDraftItem[] = [];

    private get providerToUse(): IMetadataProvider {
        return this.Provider ?? Metadata.Provider;
    }

    public FormatPlaceholders(placeholders: readonly string[]): string {
        return placeholders.map((p) => `{{${p}}}`).join(', ');
    }

    public IsDirty(item: TemplateDraftItem): boolean {
        return item.DraftBody.replace(/\r\n/g, '\n').trim() !== item.Body.replace(/\r\n/g, '\n').trim();
    }

    public ResetDraftToDefault(item: TemplateDraftItem): void {
        item.DraftBody = item.DefaultBody;
        this.NoticeMessage = '';
        this.cdr.markForCheck();
    }

    public async Load(silent = false): Promise<void> {
        if (this._organizationID == null) {
            this.Templates = [];
            return;
        }
        if (!silent) {
            this.Loading = true;
            this.ErrorMessage = '';
        }
        this.cdr.markForCheck();
        try {
            const res = await new GetOrganizationTemplatesOperation().Execute(
                { AccreditingOrganizationID: this._organizationID },
                { provider: this.providerToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not load organization templates.',
                    'load',
                );
                return;
            }
            this.Templates = res.Output.Templates.map((t) => ({
                ...t,
                DraftBody: t.Body,
            }));
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'load');
        } finally {
            this.Loading = false;
            this.cdr.markForCheck();
        }
    }

    public async SaveTemplate(item: TemplateDraftItem): Promise<void> {
        if (this._organizationID == null || this.SavingKind != null) {
            return;
        }
        this.SavingKind = item.Kind;
        this.ErrorMessage = '';
        this.NoticeMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new SaveOrganizationTemplateOperation().Execute(
                {
                    AccreditingOrganizationID: this._organizationID,
                    Kind: item.Kind,
                    Body: item.DraftBody,
                },
                { provider: this.providerToUse },
            );
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = StudioMessages.ForUser(
                    res.ErrorMessage || 'Could not save template.',
                    'save',
                );
                return;
            }
            const updated = res.Output;
            this.Templates = this.Templates.map((t) =>
                t.Kind === updated.Kind ? { ...updated, DraftBody: updated.Body } : t,
            );
            this.NoticeMessage = `${item.Kind} template saved.`;
        } catch (err: unknown) {
            this.ErrorMessage = StudioMessages.FromError(err, 'save');
        } finally {
            this.SavingKind = null;
            this.cdr.markForCheck();
        }
    }
}
