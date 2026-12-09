import { Component } from '@angular/core';
import { mjBizAppsCredentialingApplicationCheckEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Application Checks') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingapplicationcheck-form',
    templateUrl: './mjbizappscredentialingapplicationcheck.form.component.html'
})
export class mjBizAppsCredentialingApplicationCheckFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingApplicationCheckEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'applicationReferences', sectionName: 'Application & References', isExpanded: true },
            { sectionKey: 'checkDetailsResults', sectionName: 'Check Details & Results', isExpanded: true },
            { sectionKey: 'timelineStatus', sectionName: 'Timeline & Status', isExpanded: true },
            { sectionKey: 'overrideInformation', sectionName: 'Override Information', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

