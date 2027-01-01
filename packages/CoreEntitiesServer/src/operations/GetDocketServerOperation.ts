import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_COMMITTEE_ROLE,
    CommitteeWindowRules,
    CredentialingEntity,
    CredentialingOperation,
    DecisionRules,
    GetDocketOperation,
    RequiredTextRule,
    type ApplicationStatus,
    type DecisionStatus,
    type DocketRow,
    type GetDocketInput,
    type GetDocketOutput,
    type PanelVoteStatus,
} from '@mj-biz-apps/credentialing-core';
import { CommitteeWindow } from '../committee/CommitteeWindow.js';
import { PersonUserLink } from '../guards/PersonUserLink.js';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { StagePlanLoader } from '../stages/StagePlanLoader.js';
import { OperationSupport } from './OperationSupport.js';
import { IsoStringOrNull, ParseDateOrNull } from './PipelineSupport.js';

const MEMBERSHIPS_ENTITY = 'Committees: Memberships';
const TERMS_ENTITY = 'Committees: Terms';

interface MembershipRow {
    TermID: string;
}

/** A term is a child space of its committee, so `ParentID` is the committee. */
interface TermRow {
    ID: string;
    ParentID: string | null;
}

interface SignatoryOrgRow {
    AccreditingOrganizationID: string;
}

interface RawAppRow {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    Status: ApplicationStatus;
    CommitteeWindowClosesAt: Date | string | null;
    IsRenewal: boolean | number;
}

interface RawSubjectRow {
    ID: string;
    DisplayName: string;
    AccreditingOrganizationID: string;
}

interface RawVersionRow {
    ID: string;
    Program: string | null;
    Label: string;
}

interface RawObjectionRow {
    ApplicationID: string;
}

interface RawDecisionRow {
    ApplicationID: string;
    Status: DecisionStatus;
    Outcome: string | null;
    LetterText: string | null;
}

interface RawPanelVoteRow {
    ApplicationID: string;
    Status: PanelVoteStatus;
}

/**
 * Lists applications at `Committee` and `Executive Sign-Off` for the caller's active committees
 * and signatory organizations, excluding any subject the caller is a contact of.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetDocket)
export class GetDocketServerOperation extends GetDocketOperation {
    protected override async Authorize(_input: GetDocketInput, user: UserInfo): Promise<boolean> {
        return user != null;
    }

    protected override async InternalExecute(
        _input: GetDocketInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetDocketOutput> {
        if (user == null || !IsValidUUID(user.ID)) {
            return { Applications: [] };
        }
        const system = SystemUser.Get('Loading committee docket');
        const me = EscapeSQLString(user.ID);
        const [committeeIDs, signatoryOrgIDs] = await Promise.all([
            this.loadActiveCommitteeIDs(provider, user, system),
            this.loadSignatoryOrgIDs(provider, me, system),
        ]);
        if (committeeIDs.length === 0 && signatoryOrgIDs.length === 0) {
            return { Applications: [] };
        }

        const scopeClauses: string[] = [];
        if (committeeIDs.length > 0) {
            const versionsView = this.view(CredentialingEntity.ProgramVersion, provider);
            const quoted = committeeIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
            scopeClauses.push(`ProgramVersionID IN (SELECT v.ID FROM ${versionsView} v WHERE v.CommitteeID IN (${quoted}))`);
        }
        if (signatoryOrgIDs.length > 0) {
            const subjectsView = this.view(CredentialingEntity.Subject, provider);
            const quoted = signatoryOrgIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
            scopeClauses.push(`SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID IN (${quoted}))`);
        }
        const contactsView = this.view(CredentialingEntity.SubjectContact, provider);
        const rv = RunView.FromMetadataProvider(provider);
        const appRes = await rv.RunView<RawAppRow>(
            {
                EntityName: CredentialingEntity.Application,
                ExtraFilter:
                    `Status IN ('Committee', 'Executive Sign-Off') AND IsHistorical = 0 ` +
                    `AND (${scopeClauses.join(' OR ')}) ` +
                    `AND SubjectID NOT IN (SELECT sc.SubjectID FROM ${contactsView} sc WHERE sc.UserID = '${me}')`,
                Fields: ['ID', 'SubjectID', 'ProgramVersionID', 'Status', 'CommitteeWindowClosesAt', 'IsRenewal'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!appRes.Success) {
            throw new Error(`Loading docket applications failed: ${appRes.ErrorMessage ?? 'unknown error'}`);
        }
        // A relationship conflict (Employee, Board Member or Consultant of the subject's organization family)
        // hides the row, as ReviewAccess refuses to open it; contacts are excluded in the filter above.
        const listed = appRes.Results ?? [];
        const conflictedSubjects = await ReviewAccess.RelationshipConflictedSubjectIDs(user, listed.map((a) => a.SubjectID), provider);
        const apps = listed.filter((a) => !conflictedSubjects.has(a.SubjectID.toLowerCase()));
        if (apps.length === 0) {
            return { Applications: [] };
        }

        const appIDs = apps.map((a) => `'${EscapeSQLString(a.ID)}'`).join(', ');
        const subjectIDs = [...new Set(apps.map((a) => `'${EscapeSQLString(a.SubjectID)}'`))].join(', ');
        const versionIDs = [...new Set(apps.map((a) => `'${EscapeSQLString(a.ProgramVersionID)}'`))].join(', ');

        const [plansByVersion, [subjRes, verRes, objRes, decRes, voteRes]] = await Promise.all([
            StagePlanLoader.ForVersions(
                apps.map((a) => a.ProgramVersionID),
                provider,
                user,
            ),
            rv.RunViews<unknown>(
                [
                    {
                        EntityName: CredentialingEntity.Subject,
                        ExtraFilter: `ID IN (${subjectIDs})`,
                        Fields: ['ID', 'DisplayName', 'AccreditingOrganizationID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.ProgramVersion,
                        ExtraFilter: `ID IN (${versionIDs})`,
                        Fields: ['ID', 'Program', 'Label'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.CommitteeObjection,
                        ExtraFilter: `ApplicationID IN (${appIDs}) AND Status = 'Open'`,
                        Fields: ['ApplicationID'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.Decision,
                        ExtraFilter: `ApplicationID IN (${appIDs})`,
                        Fields: ['ApplicationID', 'Status', 'Outcome', 'LetterText'],
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        ResultType: 'simple',
                    },
                    {
                        EntityName: CredentialingEntity.PanelVote,
                        ExtraFilter: `ApplicationID IN (${appIDs})`,
                        Fields: ['ApplicationID', 'Status'],
                        OrderBy: 'OpenedAt DESC, __mj_CreatedAt DESC',
                        IgnoreMaxRows: true,
                        SkipTotalRowCount: true,
                        BypassCache: true,
                        ResultType: 'simple',
                    },
                ],
                system,
            ),
        ]);
        if (!subjRes.Success || !verRes.Success || !objRes.Success || !decRes.Success || !voteRes.Success) {
            const msg =
                subjRes.ErrorMessage ||
                verRes.ErrorMessage ||
                objRes.ErrorMessage ||
                decRes.ErrorMessage ||
                voteRes.ErrorMessage ||
                'unknown error';
            throw new Error(`Loading docket details failed: ${msg}`);
        }

        const subjectsByID = new Map((subjRes.Results as RawSubjectRow[]).map((s) => [s.ID.toLowerCase(), s]));
        const versionsByID = new Map((verRes.Results as RawVersionRow[]).map((v) => [v.ID.toLowerCase(), v]));
        const decisionsByApp = new Map((decRes.Results as RawDecisionRow[]).map((d) => [d.ApplicationID.toLowerCase(), d]));
        const panelVotesByApp = new Map<string, PanelVoteStatus>();
        for (const row of voteRes.Results as RawPanelVoteRow[]) {
            const key = row.ApplicationID.toLowerCase();
            if (!panelVotesByApp.has(key)) {
                panelVotesByApp.set(key, row.Status);
            }
        }
        const openObjectionsByApp = new Map<string, number>();
        for (const row of objRes.Results as RawObjectionRow[]) {
            const key = row.ApplicationID.toLowerCase();
            openObjectionsByApp.set(key, (openObjectionsByApp.get(key) ?? 0) + 1);
        }

        const sigOrgSet = new Set(signatoryOrgIDs.map((id) => id.toLowerCase()));
        const now = CommitteeWindow.Now();
        const rows: DocketRow[] = [];

        for (const app of apps) {
            const subject = subjectsByID.get(app.SubjectID.toLowerCase());
            const version = versionsByID.get(app.ProgramVersionID.toLowerCase());
            if (subject == null || version == null) {
                continue;
            }
            const openObjections = openObjectionsByApp.get(app.ID.toLowerCase()) ?? 0;
            const decision = decisionsByApp.get(app.ID.toLowerCase()) ?? null;
            const closesAt = ParseDateOrNull(app.CommitteeWindowClosesAt);
            const hasOutcomeAndLetter =
                decision != null &&
                !RequiredTextRule.IsBlank(decision.Outcome) &&
                !RequiredTextRule.IsBlank(decision.LetterText);
            const isSignatory = sigOrgSet.has(subject.AccreditingOrganizationID.toLowerCase());
            const awaitingMySignature =
                isSignatory &&
                decision != null &&
                DecisionRules.CanSign({
                    DecisionStatus: decision.Status,
                    ApplicationStatus: app.Status,
                    IsActiveSignatory: true,
                }).Allowed;

            const plan = plansByVersion.get(app.ProgramVersionID.toLowerCase());
            const decisionMode = plan?.DecisionMode ?? 'Passive Window';
            const panelVoteStatus = panelVotesByApp.get(app.ID.toLowerCase()) ?? null;
            rows.push({
                ApplicationID: app.ID,
                SubjectName: subject.DisplayName,
                ProgramName: version.Program ?? '',
                VersionLabel: version.Label,
                IsRenewal: app.IsRenewal === true || app.IsRenewal === 1,
                Status: app.Status,
                WindowClosesAt: IsoStringOrNull(closesAt),
                WindowSentence: CommitteeWindowRules.WindowSentence({
                    ApplicationStatus: app.Status,
                    Now: now,
                    ClosesAt: closesAt,
                    OpenObjections: openObjections,
                    DecisionStatus: decision?.Status ?? null,
                    DecisionHasOutcomeAndLetter: hasOutcomeAndLetter,
                    RequiresExecutiveApproval: plan != null && plan.Enabled.has('Executive Sign-Off'),
                    DecisionMode: decisionMode,
                    PanelVoteStatus: panelVoteStatus,
                }),
                OpenObjections: openObjections,
                DecisionStatus: decision?.Status ?? null,
                AwaitingMySignature: awaitingMySignature,
                DecisionMode: decisionMode,
                PanelVoteStatus: panelVoteStatus,
            });
        }

        rows.sort((a, b) => {
            if (a.AwaitingMySignature !== b.AwaitingMySignature) {
                return a.AwaitingMySignature ? -1 : 1;
            }
            if (a.WindowClosesAt != null && b.WindowClosesAt != null) {
                return a.WindowClosesAt.localeCompare(b.WindowClosesAt);
            }
            if (a.WindowClosesAt != null) return -1;
            if (b.WindowClosesAt != null) return 1;
            return a.SubjectName.localeCompare(b.SubjectName);
        });

        return { Applications: rows };
    }

    private async loadActiveCommitteeIDs(
        provider: IMetadataProvider,
        user: UserInfo,
        system: UserInfo,
    ): Promise<string[]> {
        if (!OperationSupport.HoldsRole(user, CREDENTIALING_COMMITTEE_ROLE)) {
            return [];
        }
        if (provider.EntityByName(MEMBERSHIPS_ENTITY) == null || provider.EntityByName(TERMS_ENTITY) == null) {
            return [];
        }
        const personID = await PersonUserLink.PersonIDForUser(user.ID, provider, system);
        if (personID == null) {
            return [];
        }
        const termsView = this.view(TERMS_ENTITY, provider);
        const rv = RunView.FromMetadataProvider(provider);
        const memRes = await rv.RunView<MembershipRow>(
            {
                EntityName: MEMBERSHIPS_ENTITY,
                ExtraFilter:
                    `Status = 'Active' AND (EndDate IS NULL OR EndDate >= CAST(GETUTCDATE() AS DATE)) ` +
                    `AND PersonID = '${EscapeSQLString(personID)}' ` +
                    `AND TermID IN (SELECT t.ID FROM ${termsView} t WHERE t.Status = 'Active')`,
                Fields: ['TermID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!memRes.Success) {
            throw new Error(`Loading committee memberships failed: ${memRes.ErrorMessage ?? 'unknown error'}`);
        }
        const termIDs = [...new Set((memRes.Results ?? []).map((m) => m.TermID))];
        if (termIDs.length === 0) {
            return [];
        }
        const quotedTerms = termIDs.map((id) => `'${EscapeSQLString(id)}'`).join(', ');
        const termRes = await rv.RunView<TermRow>(
            {
                EntityName: TERMS_ENTITY,
                ExtraFilter: `ID IN (${quotedTerms}) AND Status = 'Active' AND ParentID IS NOT NULL`,
                Fields: ['ID', 'ParentID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!termRes.Success) {
            throw new Error(`Loading committee terms failed: ${termRes.ErrorMessage ?? 'unknown error'}`);
        }
        return [...new Set((termRes.Results ?? []).flatMap((t) => (t.ParentID == null ? [] : [t.ParentID])))];
    }

    private async loadSignatoryOrgIDs(
        provider: IMetadataProvider,
        escapedUserID: string,
        system: UserInfo,
    ): Promise<string[]> {
        const res = await RunView.FromMetadataProvider(provider).RunView<SignatoryOrgRow>(
            {
                EntityName: CredentialingEntity.OrganizationSignatory,
                ExtraFilter: `UserID = '${escapedUserID}' AND IsActive = 1`,
                Fields: ['AccreditingOrganizationID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Loading signatory organizations failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        return [...new Set((res.Results ?? []).map((r) => r.AccreditingOrganizationID))];
    }

    private view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`GetDocket needs entity ${entityName}, which is not registered.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
