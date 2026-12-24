/**
 * My Credentials (FRD FR-12.4, review plan Task 14): every credential the active subject holds, with
 * its status, dates, renewal window, the decision outcome in the program's word, the recommendations,
 * `Download letter` and `Download certificate`, and what the public registry shows. A suspended,
 * revoked or expired credential is listed with its status, and its certificate carries the stamp.
 */
import { ChangeDetectorRef, Component, Input, inject } from '@angular/core';
import { BaseAngularComponent } from '@memberjunction/ng-base-types';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent, MJButtonDirective, MJEmptyStateComponent } from '@memberjunction/ng-ui-components';
import { GetMyCredentialsOperation, NO_CREDENTIALS_MESSAGE, type ApplicantConditionView, type MyCredential, type MySubject } from '@mj-biz-apps/credentialing-core';
import { EvidenceClient } from '../../shared/evidence-client';
import { ApplicantMessages } from '../shared/applicant-messages';
import {
    CertificateFileName,
    ConditionStatusTone,
    CredentialStandingTone,
    CredentialStatusTone,
    CycleSentence,
    FormatCredentialDate,
    LetterFileName,
    ProviderApiBaseUrl,
    ResolveVerificationUrl,
    StampNote,
    StandingNote,
    type CredentialTone,
} from './credentials-model';
import { UUIDsEqual } from '@memberjunction/global';

@Component({
    standalone: true,
    selector: 'bizapps-cred-my-credentials',
    imports: [SharedGenericModule, MJAlertComponent, MJButtonDirective, MJEmptyStateComponent],
    templateUrl: './my-credentials.page.html',
    styleUrls: ['./my-credentials.page.scss'],
})
export class MyCredentialsPage extends BaseAngularComponent {
    private readonly cdr = inject(ChangeDetectorRef);
    private _subject: MySubject | null = null;
    private loadCounter = 0;

    public readonly NoCredentialsMessage = NO_CREDENTIALS_MESSAGE;
    public Credentials: MyCredential[] = [];
    public RegistryNote = '';
    public IsLoading = false;
    public ErrorMessage = '';
    public ActionError = '';
    /** `letter:<id>` or `certificate:<id>` while that download runs. */
    public Busy: string | null = null;
    /** Credential ID whose verification link was just copied, or whose link panel is expanded. */
    public CopiedCredentialID: string | null = null;
    public SharedLinkCredentialID: string | null = null;

    @Input()
    public get Subject(): MySubject | null {
        return this._subject;
    }
    public set Subject(value: MySubject | null) {
        const changed = !UUIDsEqual(value?.SubjectID, this._subject?.SubjectID);
        this._subject = value;
        if (changed && value != null) {
            void this.Load();
        }
    }

    public Tone(status: MyCredential['Status']): CredentialTone {
        return CredentialStatusTone(status);
    }

    public StandingTone(standing: MyCredential['Standing']): CredentialTone {
        return CredentialStandingTone(standing);
    }

    public ConditionTone(condition: ApplicantConditionView): CredentialTone {
        return ConditionStatusTone(condition.Status, condition.IsOverdue);
    }

    public StandingMessage(credential: MyCredential): string | null {
        return StandingNote(credential.Status, credential.Standing, credential.StandingLabel);
    }

    public FormatDate(value: string | null): string {
        return FormatCredentialDate(value);
    }

    public Window(credential: MyCredential): string | null {
        return CycleSentence(credential.Cycle);
    }

    public Stamp(credential: MyCredential): string | null {
        return StampNote(credential.Status);
    }

    public VerificationLink(credential: MyCredential): string | null {
        return ResolveVerificationUrl(credential.VerificationURL, ProviderApiBaseUrl(this.ProviderToUse));
    }

    public async ShareVerificationLink(credential: MyCredential): Promise<void> {
        const url = this.VerificationLink(credential);
        if (url == null) {
            return;
        }
        this.SharedLinkCredentialID = credential.CredentialID;
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard != null) {
                await navigator.clipboard.writeText(url);
                this.CopiedCredentialID = credential.CredentialID;
            }
        } catch {
            this.CopiedCredentialID = null;
        }
        this.cdr.markForCheck();
    }

    public async Load(): Promise<void> {
        const subject = this._subject;
        if (subject == null) {
            return;
        }
        const ticket = ++this.loadCounter;
        this.IsLoading = true;
        this.ErrorMessage = '';
        this.cdr.markForCheck();
        try {
            const res = await new GetMyCredentialsOperation().Execute({ SubjectID: subject.SubjectID }, { provider: this.ProviderToUse });
            if (ticket !== this.loadCounter) {
                return;
            }
            if (!res.Success || res.Output == null) {
                this.ErrorMessage = ApplicantMessages.ForUser(res.ErrorMessage || 'Your credentials could not be loaded.', 'load');
                this.Credentials = [];
                return;
            }
            this.Credentials = res.Output.Credentials;
            this.RegistryNote = res.Output.RegistryNote;
        } catch (err: unknown) {
            this.ErrorMessage = ApplicantMessages.FromError(err, 'load');
        } finally {
            if (ticket === this.loadCounter) {
                this.IsLoading = false;
                this.cdr.markForCheck();
            }
        }
    }

    public async DownloadLetter(credential: MyCredential): Promise<void> {
        const decisionID = credential.DecisionID;
        if (decisionID == null || !credential.Decision?.HasLetter) {
            return;
        }
        await this.download(`letter:${credential.CredentialID}`, (client) => client.DownloadLetter(decisionID, LetterFileName(credential)));
    }

    public async DownloadCertificate(credential: MyCredential): Promise<void> {
        await this.download(`certificate:${credential.CredentialID}`, (client) => client.DownloadCertificate(credential.CredentialID, CertificateFileName(credential)));
    }

    private async download(key: string, work: (client: EvidenceClient) => Promise<void>): Promise<void> {
        if (this.Busy != null) {
            return;
        }
        this.Busy = key;
        this.ActionError = '';
        this.cdr.markForCheck();
        try {
            await work(new EvidenceClient(this.ProviderToUse));
        } catch (err: unknown) {
            this.ActionError = ApplicantMessages.FromError(err, 'load');
        } finally {
            this.Busy = null;
            this.cdr.markForCheck();
        }
    }
}
