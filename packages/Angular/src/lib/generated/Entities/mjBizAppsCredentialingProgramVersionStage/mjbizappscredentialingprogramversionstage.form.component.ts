import { Component } from '@angular/core';
import { mjBizAppsCredentialingProgramVersionStageEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Program Version Stages') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingprogramversionstage-form',
    templateUrl: './mjbizappscredentialingprogramversionstage.form.component.html'
})
export class mjBizAppsCredentialingProgramVersionStageFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingProgramVersionStageEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'stageConfiguration', sectionName: 'Stage Configuration', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

