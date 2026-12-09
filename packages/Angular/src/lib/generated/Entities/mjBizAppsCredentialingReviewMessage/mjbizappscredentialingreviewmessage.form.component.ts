import { Component } from '@angular/core';
import { mjBizAppsCredentialingReviewMessageEntity } from '@mj-biz-apps/credentialing-entities';
import { RegisterClass } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import {  } from "@memberjunction/ng-entity-viewer"

@RegisterClass(BaseFormComponent, 'MJ_BizApps_Credentialing: Review Messages') // Tell MemberJunction about this class
@Component({
    standalone: false,
    selector: 'gen-mjbizappscredentialingreviewmessage-form',
    templateUrl: './mjbizappscredentialingreviewmessage.form.component.html'
})
export class mjBizAppsCredentialingReviewMessageFormComponent extends BaseFormComponent {
    public record!: mjBizAppsCredentialingReviewMessageEntity;

    override async ngOnInit() {
        await super.ngOnInit();
        this.initSections([
            { sectionKey: 'authorshipAndContext', sectionName: 'Authorship and Context', isExpanded: true },
            { sectionKey: 'messageContentAndState', sectionName: 'Message Content and State', isExpanded: true },
            { sectionKey: 'threadAndReleaseHierarchy', sectionName: 'Thread and Release Hierarchy', isExpanded: true },
            { sectionKey: 'systemMetadata', sectionName: 'System Metadata', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewRuns', sectionName: 'Review Runs', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingMessageReleases', sectionName: 'Message Releases', isExpanded: false },
            { sectionKey: 'mJBizAppsCredentialingReviewMessages', sectionName: 'Review Messages', isExpanded: false }
        ]);
    }
}

