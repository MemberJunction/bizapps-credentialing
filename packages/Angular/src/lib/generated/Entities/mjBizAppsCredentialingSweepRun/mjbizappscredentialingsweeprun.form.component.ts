import { Component } from '@angular/core';
import { mjBizAppsCredentialingSweepRunEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Sweep Runs') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingsweeprun-form',
    templateUrl: './mjbizappscredentialingsweeprun.form.component.html'
})
export class mjBizAppsCredentialingSweepRunFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingSweepRunEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'details', sectionName: 'Details', isExpanded: true }
        ]);
    }
}

