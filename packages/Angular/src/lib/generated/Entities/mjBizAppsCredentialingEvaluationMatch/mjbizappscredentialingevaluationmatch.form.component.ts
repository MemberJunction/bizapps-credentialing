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
            { sectionKey: 'evaluationDetails', sectionName: 'Evaluation Details', isExpanded: true },
            { sectionKey: 'observationReferences', sectionName: 'Observation References', isExpanded: true },
            { sectionKey: 'evaluationResults', sectionName: 'Evaluation Results', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

