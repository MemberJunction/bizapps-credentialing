/**
 * Per-space data for Credentialing's Collaboration drivers, tabs and cards (Committees'
 * `CommitteeSpaceDataService` pattern): a bounded cache of {@link CredentialingSpaceBundle}s keyed by viewer and
 * space, with in-flight de-duplication, flushed when the signed-in user changes.
 */
import { Injectable, inject } from '@angular/core';
import { ApplicationManager } from '@memberjunction/ng-base-application';
import { NavigationService } from '@memberjunction/ng-shared';
import { type IMetadataProvider, Metadata, RunView } from '@memberjunction/core';
import { EscapeSQLString, UUIDsEqual } from '@memberjunction/global';
import {
    GetApplicationDetailOperation,
    GetConditionsOperation,
    GetDocumentLibraryOperation,
    GetMyCredentialsOperation,
    GetMySubjectsOperation,
    GetTeamReportOperation,
    type ApplicationDetail,
    type DecisionConditionView,
    type DocumentLedger,
    type MyCredential,
    type MySubject,
} from '@mj-biz-apps/credentialing-core';
import type { SpaceRootRow } from './application-space-tab.model';
import {
    EmptyCredentialingSpaceBundle,
    LoadCredentialingSpaceBundle,
    type CredentialingSpaceBundle,
    type CredentialingSpaceDataSource,
} from './credentialing-space-bundle';
import type { SpaceViewerBand } from './credentialing-space.model';
import { NavigateToPipelineSection, NavigateToTeamSpace } from './team-space-navigation';

const SPACES_ENTITY = 'MJ_BizApps_Collaboration: Spaces';
const SPACE_MEMBERS_ENTITY = 'MJ_BizApps_Collaboration: Space Members';
const MAX_CACHE_ENTRIES = 24;

interface SeatBandRow {
    Band: SpaceViewerBand;
}

/** A view an applicant tab is asked to open by a header action (`submit` or `report`). */
export type RequestedApplicantView = 'submit' | 'report';

/** The data source over the live provider: operations and views, run as the signed-in user. */
export class ProviderCredentialingSpaceDataSource implements CredentialingSpaceDataSource {
    constructor(private readonly provider: IMetadataProvider) {}

    public async ReadSpace(spaceID: string): Promise<SpaceRootRow | null> {
        const res = await RunView.FromMetadataProvider(this.provider).RunView<SpaceRootRow>({
            EntityName: SPACES_ENTITY,
            ExtraFilter: `ID = '${EscapeSQLString(spaceID)}'`,
            Fields: ['ID', 'RootParentID'],
            MaxRows: 1,
            ResultType: 'simple',
        });
        return res.Success ? (res.Results?.[0] ?? null) : null;
    }

    public async ReadSeatBand(spaceID: string): Promise<SpaceViewerBand | null> {
        const userID = this.provider.CurrentUser?.ID;
        if (!userID) {
            return null;
        }
        const res = await RunView.FromMetadataProvider(this.provider).RunView<SeatBandRow>({
            EntityName: SPACE_MEMBERS_ENTITY,
            ExtraFilter: `SpaceID = '${EscapeSQLString(spaceID)}' AND UserID = '${EscapeSQLString(userID)}' AND Status = 'Active'`,
            Fields: ['Band'],
            MaxRows: 1,
            ResultType: 'simple',
        });
        const band = res.Success ? res.Results?.[0]?.Band : undefined;
        return band === 'Team' || band === 'Shared' ? band : null;
    }

    public RoleNames(): readonly string[] {
        return (this.provider.CurrentUser?.UserRoles ?? []).map((r) => r.Role ?? '');
    }

    public async GetMySubjects(): Promise<MySubject[]> {
        const res = await new GetMySubjectsOperation().Execute({}, { provider: this.provider });
        return res.Success && res.Output ? res.Output.Subjects : [];
    }

    public async GetDocumentLedger(subjectID: string, applicationID: string): Promise<DocumentLedger | null> {
        const res = await new GetDocumentLibraryOperation().Execute({ SubjectID: subjectID }, { provider: this.provider });
        if (!res.Success || !res.Output) {
            return null;
        }
        return res.Output.Ledgers.find((l) => UUIDsEqual(l.ApplicationID, applicationID)) ?? null;
    }

    public async GetMyCredentials(subjectID: string): Promise<MyCredential[]> {
        const res = await new GetMyCredentialsOperation().Execute({ SubjectID: subjectID }, { provider: this.provider });
        return res.Success && res.Output ? res.Output.Credentials : [];
    }

    public async GetReportResponseDueOn(applicationID: string): Promise<string | null> {
        const res = await new GetTeamReportOperation().Execute({ ApplicationID: applicationID }, { provider: this.provider });
        if (!res.Success || !res.Output || res.Output.Audience !== 'Applicant') {
            return null;
        }
        return res.Output.Report?.ResponseDueOn ?? null;
    }

    public async GetApplicationDetail(applicationID: string): Promise<ApplicationDetail | null> {
        const res = await new GetApplicationDetailOperation().Execute({ ApplicationID: applicationID }, { provider: this.provider });
        return res.Success && res.Output ? res.Output : null;
    }

    public async GetConditions(applicationID: string): Promise<DecisionConditionView[]> {
        const res = await new GetConditionsOperation().Execute({ ApplicationID: applicationID, Filter: 'All' }, { provider: this.provider });
        return res.Success && res.Output ? res.Output.Conditions : [];
    }
}

let activeInstance: CredentialingSpaceDataService | null = null;

/** The service the drivers read synchronously (drivers are not created by Angular's injector). */
export function GetActiveCredentialingSpaceDataService(): CredentialingSpaceDataService | null {
    return activeInstance;
}

@Injectable({ providedIn: 'root' })
export class CredentialingSpaceDataService {
    private readonly appManager = inject(ApplicationManager, { optional: true });
    private readonly navigation = inject(NavigationService, { optional: true });
    private readonly cache = new Map<string, CredentialingSpaceBundle>();
    private readonly inFlight = new Map<string, Promise<CredentialingSpaceBundle>>();
    private readonly requestedViews = new Map<string, RequestedApplicantView>();
    private loadedForUserID: string | null = null;

    private readonly listeners = new Set<(spaceKey: string) => void>();

    /** Calls `listener` with the (lower-cased) space ID whenever that space's bundle or requested view changes; returns the unsubscribe. */
    public OnBundleChanged(listener: (spaceKey: string) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private notify(spaceKey: string): void {
        for (const listener of [...this.listeners]) {
            listener(spaceKey);
        }
    }

    constructor() {
        activeInstance = this;
    }

    /** The cached bundle of a space, or null before it has loaded. */
    public PeekBundleSync(spaceID: string): CredentialingSpaceBundle | null {
        const key = (spaceID ?? '').trim().toLowerCase();
        return key ? (this.cache.get(key) ?? null) : null;
    }

    public InvalidateCache(spaceID?: string): void {
        if (spaceID) {
            this.cache.delete(spaceID.trim().toLowerCase());
            return;
        }
        this.cache.clear();
    }

    /** Loads (or returns the cached) bundle of a space for the signed-in user. */
    public async LoadBundle(
        spaceIDInput: string,
        spaceTypeCode: string,
        provider: IMetadataProvider = Metadata.Provider,
        forceRefresh = false,
    ): Promise<CredentialingSpaceBundle> {
        const spaceID = (spaceIDInput ?? '').trim();
        if (!spaceID) {
            return EmptyCredentialingSpaceBundle(spaceID, spaceTypeCode);
        }
        const userID = provider.CurrentUser?.ID?.toLowerCase() ?? null;
        if (this.loadedForUserID !== userID) {
            this.cache.clear();
            this.inFlight.clear();
            this.loadedForUserID = userID;
        }
        const key = spaceID.toLowerCase();
        const cached = this.cache.get(key);
        if (!forceRefresh && cached) {
            return cached;
        }
        const pending = this.inFlight.get(key);
        if (!forceRefresh && pending) {
            return pending;
        }
        const load = LoadCredentialingSpaceBundle(new ProviderCredentialingSpaceDataSource(provider), spaceID, spaceTypeCode, new Date()).then((bundle) => {
            if (this.cache.size >= MAX_CACHE_ENTRIES && !this.cache.has(key)) {
                const oldest = this.cache.keys().next().value;
                if (oldest) {
                    this.cache.delete(oldest);
                }
            }
            this.cache.set(key, bundle);
            this.notify(key);
            return bundle;
        });
        this.inFlight.set(key, load);
        try {
            return await load;
        } finally {
            if (this.inFlight.get(key) === load) {
                this.inFlight.delete(key);
            }
        }
    }

    /** Asks the applicant tabs of a space to open `view` (from a header action). */
    public RequestApplicantView(spaceID: string, view: RequestedApplicantView): void {
        this.requestedViews.set(spaceID.trim().toLowerCase(), view);
        this.notify(spaceID.trim().toLowerCase());
    }

    /** The view a header action asked for, once: reading it clears it. */
    public TakeRequestedApplicantView(spaceID: string): RequestedApplicantView | null {
        const key = spaceID.trim().toLowerCase();
        const view = this.requestedViews.get(key) ?? null;
        this.requestedViews.delete(key);
        return view;
    }

    /** Opens tab `tab` of space `spaceID` in Credentialing's Team spaces. */
    public OpenSpaceTab(spaceID: string, tab: string): Promise<boolean> {
        return NavigateToTeamSpace(this.appManager, this.navigation, spaceID, tab);
    }

    /** Opens the Pipeline's detail of `applicationID` with `section` brought forward. */
    public OpenPipelineSection(applicationID: string, section: 'assign' | 'decision' | null): Promise<boolean> {
        return NavigateToPipelineSection(this.appManager, this.navigation, applicationID, section);
    }
}
