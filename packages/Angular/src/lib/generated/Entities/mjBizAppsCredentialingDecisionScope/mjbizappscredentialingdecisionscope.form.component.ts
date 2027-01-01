import { Component } from '@angular/core';
import { mjBizAppsCredentialingDecisionScopeEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Decision Scopes') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingdecisionscope-form',
    templateUrl: './mjbizappscredentialingdecisionscope.form.component.html'
})
export class mjBizAppsCredentialingDecisionScopeFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingDecisionScopeEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'relationships', sectionName: 'Relationships', isExpanded: true },
            { sectionKey: 'scopeInformation', sectionName: 'Scope Information', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

