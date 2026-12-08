/**
 * Staff People page — lists an organization's active reviewers (with open assignment counts),
 * committees with active members, and signatories (all paged at 50), with actions to invite a
 * reviewer, add/deactivate a committee member, name/deactivate/reactivate a signatory, and send a
 * new review-area sign-in link with B2's result panel.
 */
import { ChangeDetectorRef, Component, Input, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UUIDsEqual } from '@memberjunction/global';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJAlertComponent,
    MJButtonDirective,
    MJDialogActionsComponent,
    MJDialogComponent,
    MJDropdownComponent,
    MJEmptyStateComponent,
} from '@memberjunction/ng-ui-components';
import {
    GetPeopleOperation,
    InviteReviewerOperation,
    SendReviewLinkOperation,
    SetCommitteeMemberOperation,
    SetSignatoryOperation,
    type CommitteePeople,
    type GetPeopleOutput,
    type PeopleLinkResult,
    type Person,
    type ReviewLinkAudience,
    type SignatoryPerson,
} from '@mj-biz-apps/credentialing-core';
import type { StaffOrganization } from '../../application/area-nav';
import { StudioMessages } from '../studio-messages';
import {
    FormatPeopleOutcome,
    PEOPLE_PAGE_SIZE,
    PageSlice,
    PeopleFormModel,
    SplitPersonName,
    type FormattedPeopleOutcome,
    type PagedSlice,
    type PeopleInviteKind,
} from './people-model';
import { TemplatesPanelComponent } from './templates-panel.component';

@Component({
    standalone: true,
    selector: 'bizapps-cred-people',
    imports: [
        FormsModule,
        SharedGenericModule,
        MJAlertComponent,
        MJButtonDirective,
        MJDialogComponent,
        MJDialogActionsComponent,
        MJDropdownComponent,
        MJEmptyStateComponent,
        TemplatesPanelComponent,
    ],
    templateUrl: './people.page.html',
    styleUrls: ['./people.page.scss'],
})
export class PeoplePage extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _organizations: readonly StaffOrganization[] = [];
    private _refreshKey: number | null = null;
    private committeePageIndexes = new Map<string, number>();

    @Input()
    public get Organizations(): readonly StaffOrganization[] {
        return this._organizations;
    }
    public set Organizations(value: readonly StaffOrganization[]) {
        this._organizations = value ?? [];
        const stillValid =
            this.SelectedOrganizationID != null &&
            this._organizations.some((o) => UUIDsEqual(o.ID, this.SelectedOrganizationID!));
        if (!stillValid) {
            this.SelectedOrganizationID = this._organizations[0]?.ID ?? null;
            this.resetPageIndexes();
            if (this.SelectedOrganizationID != null) {
                void this.Load();
            }
        }
    }

    @Input()
    public get RefreshKey(): number | null {
        return this._refreshKey;
    }
    public set RefreshKey(value: number | null) {
        const previous = this._refreshKey;
        this._refreshKey = value;
        if (previous != null && value !== previous && this.SelectedOrganizationID != null) {
            void this.Load(true);
        }
    }

    public readonly PageSize = PEOPLE_PAGE_SIZE;
    public SelectedOrganizationID: string | null = null;
    public People: GetPeopleOutput = { Reviewers: [], Committees: [], Signatories: [] };
    public IsLoading = false;
    public ErrorMessage = '';
    public ActionError = '';

    public ReviewerPageIndex = 0;
    public SignatoryPageIndex = 0;

    public InviteDialogOpen = false;
    public Form = new PeopleFormModel();
    public FormStep: 'Form' | 'Result' = 'Form';
    public FormError = '';
    public IsSubmitting = false;

    public OutcomeDialogOpen = false;
    public OutcomeTitle = 'New sign-in link';
    public Outcome: FormattedPeopleOutcome | null = null;
    public CopiedLink = false;

    public BusyPersonKey: string | null = null;

    public get SelectedOrganizationName(): string {
        if (this.SelectedOrganizationID == null) return '';
        return this._organizations.find((o) => UUIDsEqual(o.ID, this.SelectedOrganizationID!))?.Name ?? '';
    }

    public get ReviewersPage(): PagedSlice<Person> {
        return PageSlice(this.People.Reviewers, this.ReviewerPageIndex, this.PageSize);
    }

    public get SignatoriesPage(): PagedSlice<SignatoryPerson> {
        return PageSlice(this.People.Signatories, this.SignatoryPageIndex, this.PageSize);
    }

    public CommitteeMembersPage(committee: CommitteePeople): PagedSlice<Person> {
        const index = this.committeePageIndexes.get(committee.CommitteeID.toLowerCase()) ?? 0;
        return PageSlice(committee.Members, index, this.PageSize);
    }

    public OnOrganizationChange(organizationID: string): void {
        if (!organizationID || UUIDsEqual(organizationID, this.SelectedOrganizationID ?? '')) {
            return;
        }
        this.SelectedOrganizationID = organizationID;
        this.resetPageIndexes();
        void this.Load();
    }

    public async Load(silent = false): Promise<void> {
        if (this.SelectedOrganizationID == null) return;
        if (!silent) {
            this.IsLoading = true;
            this.ErrorMessage = '';
            this.cdr.markForCheck();
        }
        try {
            const res = await new GetPeopleOperation().Execute(
                { AccreditingOrganizationID: this.SelectedOrganizationID },
                { provider: this.ProviderToUse },
            );
            if (res.Success && res.Output != null) {
                this.People = res.Output;
            } else if (!silent) {
                this.ErrorMessage = StudioMessages.ForUser(res.ErrorMessage || 'Could not load people.', 'load');
            }
        } catch (e) {
            if (!silent) {
                this.ErrorMessage = StudioMessages.FromError(e, 'load');
            }
        } finally {
            this.IsLoading = false;
            this.cdr.markForCheck();
        }
    }

    public SetReviewerPage(index: number): void {
        this.ReviewerPageIndex = Math.max(0, index);
    }

    public SetSignatoryPage(index: number): void {
        this.SignatoryPageIndex = Math.max(0, index);
    }

    public SetCommitteePage(committeeID: string, index: number): void {
        this.committeePageIndexes.set(committeeID.toLowerCase(), Math.max(0, index));
    }

    public OpenInviteDialog(kind: PeopleInviteKind, committee?: CommitteePeople): void {
        this.Form = new PeopleFormModel();
        this.Form.Kind = kind;
        this.Form.CommitteeID = committee?.CommitteeID ?? '';
        this.Form.CommitteeName = committee?.Name ?? '';
        this.FormStep = 'Form';
        this.FormError = '';
        this.Outcome = null;
        this.CopiedLink = false;
        this.InviteDialogOpen = true;
    }

    public CloseInviteDialog(): void {
        if (this.IsSubmitting) return;
        this.InviteDialogOpen = false;
    }

    public get InviteDialogTitle(): string {
        if (this.Form.Kind === 'Reviewer') return 'Invite reviewer';
        if (this.Form.Kind === 'Committee') {
            return this.Form.CommitteeName ? `Add member — ${this.Form.CommitteeName}` : 'Add committee member';
        }
        return 'Name a signatory';
    }

    public get InviteSubmitLabel(): string {
        if (this.Form.Kind === 'Reviewer') return 'Invite reviewer';
        if (this.Form.Kind === 'Committee') return 'Add member';
        return 'Name signatory';
    }

    public async SubmitInvite(): Promise<void> {
        if (this.IsSubmitting || this.SelectedOrganizationID == null) return;
        const message = this.Form.ValidationMessage();
        if (message != null) {
            this.FormError = message;
            return;
        }
        this.IsSubmitting = true;
        this.FormError = '';
        this.cdr.markForCheck();
        try {
            const output = await this.executeInvite(this.SelectedOrganizationID);
            if (output != null) {
                this.Outcome = FormatPeopleOutcome(this.Form.Email, output);
                this.FormStep = 'Result';
                this.CopiedLink = false;
                await this.Load(true);
            }
        } catch (e) {
            this.FormError = StudioMessages.FromError(e, 'save');
        } finally {
            this.IsSubmitting = false;
            this.cdr.markForCheck();
        }
    }

    public async SendNewLink(person: Person, asRole: ReviewLinkAudience): Promise<void> {
        if (this.BusyPersonKey != null || this.SelectedOrganizationID == null) return;
        this.BusyPersonKey = `${asRole}:${person.UserID}`;
        this.ActionError = '';
        this.cdr.markForCheck();
        try {
            const res = await new SendReviewLinkOperation().Execute(
                { UserID: person.UserID, AccreditingOrganizationID: this.SelectedOrganizationID, As: asRole },
                { provider: this.ProviderToUse },
            );
            if (res.Success && res.Output != null) {
                this.OutcomeTitle = `Sign-in link — ${person.Name}`;
                this.Outcome = FormatPeopleOutcome(person.Email, res.Output);
                this.CopiedLink = false;
                this.OutcomeDialogOpen = true;
            } else {
                this.ActionError = StudioMessages.ForUser(res.ErrorMessage || 'Could not create a new sign-in link.');
            }
        } catch (e) {
            this.ActionError = StudioMessages.FromError(e, 'save');
        } finally {
            this.BusyPersonKey = null;
            this.cdr.markForCheck();
        }
    }

    public async DeactivateCommitteeMember(committee: CommitteePeople, member: Person): Promise<void> {
        if (this.BusyPersonKey != null) return;
        this.BusyPersonKey = `cm:${committee.CommitteeID}:${member.UserID}`;
        this.ActionError = '';
        this.cdr.markForCheck();
        try {
            const names = SplitPersonName(member.Name);
            const res = await new SetCommitteeMemberOperation().Execute(
                {
                    CommitteeID: committee.CommitteeID,
                    Email: member.Email,
                    FirstName: names.FirstName,
                    LastName: names.LastName,
                    Active: false,
                },
                { provider: this.ProviderToUse },
            );
            if (res.Success) {
                await this.Load(true);
            } else {
                this.ActionError = StudioMessages.ForUser(res.ErrorMessage || 'Could not deactivate committee member.');
            }
        } catch (e) {
            this.ActionError = StudioMessages.FromError(e, 'save');
        } finally {
            this.BusyPersonKey = null;
            this.cdr.markForCheck();
        }
    }

    public async ToggleSignatory(signatory: SignatoryPerson, active: boolean): Promise<void> {
        if (this.BusyPersonKey != null || this.SelectedOrganizationID == null) return;
        this.BusyPersonKey = `sig:${signatory.UserID}`;
        this.ActionError = '';
        this.cdr.markForCheck();
        try {
            const names = SplitPersonName(signatory.Name);
            const res = await new SetSignatoryOperation().Execute(
                {
                    AccreditingOrganizationID: this.SelectedOrganizationID,
                    Email: signatory.Email,
                    FirstName: names.FirstName,
                    LastName: names.LastName,
                    Title: signatory.Title,
                    Active: active,
                },
                { provider: this.ProviderToUse },
            );
            if (res.Success && res.Output != null) {
                if (active) {
                    this.OutcomeTitle = `Sign-in link — ${signatory.Name}`;
                    this.Outcome = FormatPeopleOutcome(signatory.Email, res.Output);
                    this.CopiedLink = false;
                    this.OutcomeDialogOpen = true;
                }
                await this.Load(true);
            } else {
                this.ActionError = StudioMessages.ForUser(res.ErrorMessage || 'Could not update signatory.');
            }
        } catch (e) {
            this.ActionError = StudioMessages.FromError(e, 'save');
        } finally {
            this.BusyPersonKey = null;
            this.cdr.markForCheck();
        }
    }

    public CloseOutcomeDialog(): void {
        this.OutcomeDialogOpen = false;
    }

    public async CopyOutcomeLink(): Promise<void> {
        const url = this.Outcome?.InvitationUrl;
        if (!url) return;
        try {
            await navigator.clipboard.writeText(url);
            this.CopiedLink = true;
            this.cdr.markForCheck();
        } catch {
            // Leave the link selectable for manual copy.
        }
    }

    private async executeInvite(organizationID: string): Promise<PeopleLinkResult | null> {
        const email = this.Form.Email.trim();
        const firstName = this.Form.FirstName.trim();
        const lastName = this.Form.LastName.trim();
        const res =
            this.Form.Kind === 'Reviewer'
                ? await new InviteReviewerOperation().Execute(
                      { AccreditingOrganizationID: organizationID, Email: email, FirstName: firstName, LastName: lastName },
                      { provider: this.ProviderToUse },
                  )
                : this.Form.Kind === 'Committee'
                  ? await new SetCommitteeMemberOperation().Execute(
                        { CommitteeID: this.Form.CommitteeID, Email: email, FirstName: firstName, LastName: lastName, Active: true },
                        { provider: this.ProviderToUse },
                    )
                  : await new SetSignatoryOperation().Execute(
                        {
                            AccreditingOrganizationID: organizationID,
                            Email: email,
                            FirstName: firstName,
                            LastName: lastName,
                            Title: this.Form.Title.trim(),
                            Active: true,
                        },
                        { provider: this.ProviderToUse },
                    );
        if (res.Success && res.Output != null) {
            return res.Output;
        }
        this.FormError = StudioMessages.ForUser(res.ErrorMessage || 'Could not save this person.');
        return null;
    }

    private resetPageIndexes(): void {
        this.ReviewerPageIndex = 0;
        this.SignatoryPageIndex = 0;
        this.committeePageIndexes.clear();
    }
}
