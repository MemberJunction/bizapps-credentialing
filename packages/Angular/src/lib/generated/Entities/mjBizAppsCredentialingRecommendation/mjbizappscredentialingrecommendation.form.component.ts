import { Component } from '@angular/core';
import { mjBizAppsCredentialingRecommendationEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Recommendations') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingrecommendation-form',
    templateUrl: './mjbizappscredentialingrecommendation.form.component.html'
})
export class mjBizAppsCredentialingRecommendationFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingRecommendationEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'recommendationDetails', sectionName: 'Recommendation Details', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

