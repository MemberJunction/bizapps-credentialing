import { Component } from '@angular/core';
import { mjBizAppsCredentialingEvaluationMatchEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Evaluation Matches') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingevaluationmatch-form',
    templateUrl: './mjbizappscredentialingevaluationmatch.form.component.html'
})
export class mjBizAppsCredentialingEvaluationMatchFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingEvaluationMatchEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'evaluationInformation', sectionName: 'Evaluation Information', isExpanded: true },
            { sectionKey: 'observationsComparison', sectionName: 'Observations Comparison', isExpanded: true },
            { sectionKey: 'judgeResults', sectionName: 'Judge Results', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

