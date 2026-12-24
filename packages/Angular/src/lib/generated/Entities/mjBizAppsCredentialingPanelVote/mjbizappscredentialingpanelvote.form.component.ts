import { Component } from '@angular/core';
import { mjBizAppsCredentialingPanelVoteEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Panel Votes') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingpanelvote-form',
    templateUrl: './mjbizappscredentialingpanelvote.form.component.html'
})
export class mjBizAppsCredentialingPanelVoteFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingPanelVoteEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'voteInformation', sectionName: 'Vote Information', isExpanded: true },
            { sectionKey: 'applicationSubject', sectionName: 'Application & Subject', isExpanded: true },
            { sectionKey: 'timeline', sectionName: 'Timeline', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false }
        ]);
    }
}

