import { Component } from '@angular/core';
import { mjBizAppsCredentialingApplicationClockPauseEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Application Clock Pauses') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingapplicationclockpause-form',
    templateUrl: './mjbizappscredentialingapplicationclockpause.form.component.html'
})
export class mjBizAppsCredentialingApplicationClockPauseFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingApplicationClockPauseEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'applicationInformation', sectionName: 'Application Information', isExpanded: true },
            { sectionKey: 'pauseDetails', sectionName: 'Pause Details', isExpanded: true },
            { sectionKey: 'resumeDetails', sectionName: 'Resume Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

