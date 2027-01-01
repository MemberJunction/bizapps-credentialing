import { Component } from '@angular/core';
import { mjBizAppsCredentialingAgreementStatisticEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Agreement Statistics') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingagreementstatistic-form',
    templateUrl: './mjbizappscredentialingagreementstatistic.form.component.html'
})
export class mjBizAppsCredentialingAgreementStatisticFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingAgreementStatisticEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'statisticDetails', sectionName: 'Statistic Details', isExpanded: true },
            { sectionKey: 'agreementMetrics', sectionName: 'Agreement Metrics', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

