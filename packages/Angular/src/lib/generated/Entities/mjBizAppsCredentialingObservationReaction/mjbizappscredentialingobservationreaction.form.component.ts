import { Component } from '@angular/core';
import { mjBizAppsCredentialingObservationReactionEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Observation Reactions') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingobservationreaction-form',
    templateUrl: './mjbizappscredentialingobservationreaction.form.component.html'
})
export class mjBizAppsCredentialingObservationReactionFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingObservationReactionEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'observationDetails', sectionName: 'Observation Details', isExpanded: true },
            { sectionKey: 'reviewerInformation', sectionName: 'Reviewer Information', isExpanded: true },
            { sectionKey: 'calibrationReaction', sectionName: 'Calibration Reaction', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

