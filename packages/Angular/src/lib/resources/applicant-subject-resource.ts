/**
 * Shared base for Applicant-area resources other than My Applications (`Standards`, `Documents`).
 *
 * Ensures the active subject is resolved from the URL's `subjectId` or {@link SubjectContext},
 * refuses a deep link naming a subject the caller holds no contact row on (`This area is not
 * available to your account.`), shows the subject picker when multiple subjects exist without a
 * selection, and keeps `subjectId` on the URL across reloads and navigation.
 */
import { Directive, inject } from '@angular/core';
import type { IMetadataProvider } from '@memberjunction/core';
import { GetMySubjectsOperation, type MySubject } from '@mj-biz-apps/credentialing-core';
import type { Standing } from '../application/area-nav';
import { PICKER_HEADING, ResolveApplicantView, type ApplicantViewResolution } from '../applicant/my-applications/my-applications-model';
import { SUBJECT_ID_PARAM, SubjectContext } from '../shared/subject-context.service';
import { type AreaResourceState, CredentialingAreaResource } from './credentialing-area-resource';

/** Host callbacks required by {@link ApplicantSubjectController}. */
export interface ApplicantSubjectHost {
    readonly Provider: IMetadataProvider | undefined;
    readonly SubjectContext: SubjectContext;
    GetQueryParams(): Record<string, string>;
    UpdateQueryParams(params: Record<string, string | null>): void;
    GetState(): AreaResourceState;
    SetState(state: AreaResourceState): void;
    OnSubjectResolved(subject: MySubject, params: Record<string, string>): Promise<void>;
    MarkForCheck(): void;
}

/**
 * Composable subject-resolution controller shared by Applicant-area resources (`Standards`, `Documents`).
 * Resolves the active subject from URL `subjectId` or {@link SubjectContext}, gates foreign subject deep
 * links, and keeps `subjectId` synchronized with the URL.
 */
export class ApplicantSubjectController {
    public readonly PickerHeading = PICKER_HEADING;
    public Subjects: readonly MySubject[] = [];
    public Resolution: ApplicantViewResolution = { Kind: 'NoSubjects' };
    public QueryParams: Record<string, string> = {};

    /** Loads the caller's subjects and resolves the active subject from query parameters. */
    public async Open(host: ApplicantSubjectHost): Promise<void> {
        this.QueryParams = host.GetQueryParams();
        const res = await new GetMySubjectsOperation().Execute({}, { provider: host.Provider });
        if (!res.Success || res.Output == null) {
            throw new Error(res.ErrorMessage || 'Could not load your applicant context.');
        }
        this.Subjects = res.Output.Subjects;
        const freshParams = host.GetQueryParams();
        if (Object.keys(freshParams).length > 0) {
            this.QueryParams = freshParams;
        }
        await this.applyParams(this.QueryParams, host);
    }

    /** Selects a subject from the picker and synchronizes URL query parameters. */
    public async SelectSubject(subject: MySubject, host: ApplicantSubjectHost): Promise<void> {
        host.SubjectContext.Choose(subject.SubjectID);
        this.QueryParams = { ...this.QueryParams, [SUBJECT_ID_PARAM]: subject.SubjectID };
        host.UpdateQueryParams({ [SUBJECT_ID_PARAM]: subject.SubjectID });
        await this.applyParams(this.QueryParams, host, false);
    }

    /** Re-evaluates subject resolution when Explorer delivers updated query parameters. */
    public OnQueryParamsChanged(params: Record<string, string>, host: ApplicantSubjectHost): void {
        this.QueryParams = params;
        if (host.GetState() === 'Open' || this.Subjects.length > 0) {
            void this.applyParams(params, host);
        }
    }

    private async applyParams(params: Record<string, string>, host: ApplicantSubjectHost, syncUrl: boolean = true): Promise<void> {
        const resolution = ResolveApplicantView(params, this.Subjects, host.SubjectContext.SubjectID());
        this.Resolution = resolution;
        if (resolution.Kind === 'NotAvailable') {
            host.SubjectContext.Clear();
            host.SetState('NotAvailable');
            host.MarkForCheck();
            return;
        }
        if (host.GetState() === 'NotAvailable') {
            // An earlier URL named a subject the user holds no contact on; this one is theirs.
            host.SetState('Open');
        }
        if (resolution.Kind === 'Applications') {
            host.SubjectContext.Choose(resolution.Subject.SubjectID);
            if (syncUrl && resolution.NeedsUrlSync) {
                host.UpdateQueryParams({ [SUBJECT_ID_PARAM]: resolution.Subject.SubjectID });
            }
            await host.OnSubjectResolved(resolution.Subject, params);
        }
        host.MarkForCheck();
    }
}

@Directive()
export abstract class ApplicantSubjectResource extends CredentialingAreaResource {
    protected readonly subjectContext = inject(SubjectContext);
    protected readonly subjectController = new ApplicantSubjectController();

    public get PickerHeading(): string {
        return this.subjectController.PickerHeading;
    }

    public get Subjects(): readonly MySubject[] {
        return this.subjectController.Subjects;
    }
    public set Subjects(value: readonly MySubject[]) {
        this.subjectController.Subjects = value;
    }

    public get Resolution(): ApplicantViewResolution {
        return this.subjectController.Resolution;
    }
    public set Resolution(value: ApplicantViewResolution) {
        this.subjectController.Resolution = value;
    }

    public get QueryParams(): Record<string, string> {
        return this.subjectController.QueryParams;
    }
    public set QueryParams(value: Record<string, string>) {
        this.subjectController.QueryParams = value;
    }

    /** Called once a subject has been resolved for this resource. */
    protected async OnSubjectResolved(_subject: MySubject, _params: Record<string, string>): Promise<void> {  // case-violation-ok-legacy-back-compat: Legacy protected member (>14d) — renaming breaks existing subclasses
        // Subclasses load their subject-scoped data here.
    }

    protected override async OnOpen(_standing: Standing): Promise<void> {
        await this.subjectController.Open(this.subjectHost());
    }

    public async SelectSubject(subject: MySubject): Promise<void> {
        await this.subjectController.SelectSubject(subject, this.subjectHost());
    }

    protected override OnQueryParamsChanged(params: Record<string, string>, _source: 'popstate' | 'deeplink'): void {
        this.subjectController.OnQueryParamsChanged(params, this.subjectHost());
    }

    private subjectHost(): ApplicantSubjectHost {
        return {
            Provider: this.ProviderToUse,
            SubjectContext: this.subjectContext,
            GetQueryParams: () => this.GetQueryParams(),
            UpdateQueryParams: (params) => this.UpdateQueryParams(params),
            GetState: () => this.State,
            SetState: (state) => {
                this.State = state;
            },
            OnSubjectResolved: (subject, params) => this.OnSubjectResolved(subject, params),
            MarkForCheck: () => this.cdr.markForCheck(),
        };
    }
}
