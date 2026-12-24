import { Component } from '@angular/core';
import { mjBizAppsCredentialingReviewRunStandardEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Review Run Standards') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingreviewrunstandard-form',
    templateUrl: './mjbizappscredentialingreviewrunstandard.form.component.html'
})
export class mjBizAppsCredentialingReviewRunStandardFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingReviewRunStandardEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'evaluationDetails', sectionName: 'Evaluation Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

