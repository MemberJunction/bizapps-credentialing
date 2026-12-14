import { Component } from '@angular/core';
import { mjBizAppsCredentialingCommitteeObjectionEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Committee Objections') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingcommitteeobjection-form',
    templateUrl: './mjbizappscredentialingcommitteeobjection.form.component.html'
})
export class mjBizAppsCredentialingCommitteeObjectionFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingCommitteeObjectionEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'objectionDetails', sectionName: 'Objection Details', isExpanded: true },
            { sectionKey: 'resolutionDetails', sectionName: 'Resolution Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

