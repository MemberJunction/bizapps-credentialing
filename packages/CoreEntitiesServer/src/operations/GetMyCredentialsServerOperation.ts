import { BaseRemotableOperation, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_APPLICANT_ROLE,
    ConditionRules,
    CredentialingEntity,
    CredentialingOperation,
    CredentialRules,
    GetMyCredentialsOperation,
    NOT_FOUND_REASON,
    PublicVerificationRules,
    REGISTRY_NOTE,
    type ApplicantConditionView,
    type ConditionStatus,
    type CredentialStatus,
    type CycleStatus,
    type DecisionOutcome,
    type DecisionStatus,
    type GetMyCredentialsInput,
    type GetMyCredentialsOutput,
    type MyCredential,
    type ProgramType,
    type Standing,
} from '@mj-biz-apps/credentialing-core';
import { FormatDateOnlyIso, ProjectApplicantDecision } from '../decisions/DecisionProjection.js';
import { SubjectAccess } from '../guards/SubjectAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { IsoStringOrNull } from './PipelineSupport.js';
import { OperationSupport } from './OperationSupport.js';

interface CredentialRow {
    ID: string;
    ProgramID: string;
    Program: string;
    CredentialNumber: string;
    Status: CredentialStatus;
    Standing: Standing;
    IssuedOn: Date | string;
    ExpiresOn: Date | string;
    IssuingApplicationID: string | null;
    VerificationToken: string | null;
}

interface CycleRow {
    ID: string;
    CredentialID: string;
    Status: CycleStatus;
    WindowOpensOn: Date | string;
    WindowClosesOn: Date | string;
}

interface ApplicationRow {
    ID: string;
    CycleID: string | null;
    ProgramVersionID: string;
    Status: string;
}

interface DecisionRow {
    ID: string;
    ApplicationID: string;
    Status: DecisionStatus;
    ProgramOutcomeID: string | null;
    Outcome: DecisionOutcome | null;
    EffectiveDate: Date | string | null;
    LetterFileID: string | null;
    SignedAt: Date | string | null;
}

interface RecommendationRow {
    DecisionID: string;
    Body: string;
    IsIncluded: boolean;
    Sequence: number;
}

interface ProgramRow {
    ID: string;
    ProgramType: ProgramType;
}

interface ProgramOutcomeRow {
    ID: string;
    ProgramID: string;
    Label: string;
    Standing: Standing | null;
    IsActive: boolean | number;
}

interface ConditionRow {
    ID: string;
    DecisionID: string;
    Sequence: number;
    Body: string;
    DueOn: Date | string;
    Status: ConditionStatus;
    ResolvedAt: Date | string | null;
    ResolutionNote: string | null;
}

interface ConditionStandardRow {
    DecisionConditionID: string;
    StandardLineageKey: string;
}

interface StandardCodeRow {
    ProgramVersionID: string;
    Code: string;
    LineageKey: string;
}

interface CredentialScopeRow {
    CredentialID: string;
    Label: string;
}

type Row =
    | CredentialRow
    | CycleRow
    | ApplicationRow
    | DecisionRow
    | RecommendationRow
    | ProgramRow
    | ProgramOutcomeRow
    | ConditionRow
    | ConditionStandardRow
    | StandardCodeRow
    | CredentialScopeRow;

/** Renewal applications in these states no longer belong to an open cycle. */
const ENDED_APPLICATION_STATUSES: ReadonlySet<string> = new Set(['Withdrawn', 'Closed', 'Decided']);

/**
 * My Credentials (FR-12.4): every credential the subject holds, whatever its status, for a contact of
 * the subject. External roles hold no permission on credential tables, so after `SubjectAccess` admits
 * the caller as the subject's applicant every row is read as the system user, filtered by that subject,
 * and only applicant-safe fields are returned: the decision's outcome in the program's word, its
 * effective date, the included recommendations' bodies and whether a letter exists — no observation,
 * run, reviewer or staff data (the anonymity scan of `cred-issue` holds this to it).
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetMyCredentials)
export class GetMyCredentialsServerOperation extends GetMyCredentialsOperation {
    protected override async Authorize(_input: GetMyCredentialsInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_APPLICANT_ROLE);
    }

    protected override async InternalExecute(input: GetMyCredentialsInput, provider: IMetadataProvider, user: UserInfo): Promise<GetMyCredentialsOutput> {
        const subject = await SubjectAccess.Subject(input.SubjectID, provider, user);
        if ((await SubjectAccess.ActorFor(user, subject, provider)) !== 'Applicant') {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const system = SystemUser.Get('Reading the credentials of a subject for its contact');
        const credentials = (await GetMyCredentialsServerOperation.read(provider, system, [
            { EntityName: CredentialingEntity.Credential, ExtraFilter: `SubjectID = '${subject.ID}'`, Fields: ['ID', 'ProgramID', 'Program', 'CredentialNumber', 'Status', 'Standing', 'IssuedOn', 'ExpiresOn', 'IssuingApplicationID', 'VerificationToken'], OrderBy: 'IssuedOn DESC' },
        ]))[0] as CredentialRow[];
        if (credentials.length === 0) {
            return { Credentials: [], RegistryNote: REGISTRY_NOTE };
        }
        const [cycles, applications, decisions, recommendations, programs, outcomes, conditions, conditionStandards, standards, credentialScopes] =
            await GetMyCredentialsServerOperation.related(subject.ID, credentials, provider, system);
        const todayIso = FormatDateOnlyIso(new Date()) ?? new Date().toISOString().slice(0, 10);
        const verificationUrls = await GetMyCredentialsServerOperation.verificationUrls(credentials);
        return {
            Credentials: credentials.map((c) =>
                GetMyCredentialsServerOperation.project(
                    c,
                    cycles,
                    applications,
                    decisions,
                    recommendations,
                    programs,
                    outcomes,
                    conditions,
                    conditionStandards,
                    standards,
                    credentialScopes,
                    todayIso,
                    verificationUrls.get(c.ID) ?? null,
                ),
            ),
            RegistryNote: REGISTRY_NOTE,
        };
    }

    /** The subject's cycles, applications, signed decisions with their recommendations and conditions, and the credentials' program types. */
    private static async related(
        subjectID: string,
        credentials: readonly CredentialRow[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<
        [
            CycleRow[],
            ApplicationRow[],
            DecisionRow[],
            RecommendationRow[],
            ProgramRow[],
            ProgramOutcomeRow[],
            ConditionRow[],
            ConditionStandardRow[],
            StandardCodeRow[],
            CredentialScopeRow[],
        ]
    > {
        const programIDs = [...new Set(credentials.map((c) => `'${c.ProgramID}'`))].join(', ');
        const decisionsView = GetMyCredentialsServerOperation.view(CredentialingEntity.Decision, provider);
        const applicationsView = GetMyCredentialsServerOperation.view(CredentialingEntity.Application, provider);
        const results = await GetMyCredentialsServerOperation.read(provider, system, [
            { EntityName: CredentialingEntity.Cycle, ExtraFilter: `SubjectID = '${subjectID}'`, Fields: ['ID', 'CredentialID', 'Status', 'WindowOpensOn', 'WindowClosesOn'], OrderBy: 'WindowOpensOn DESC' },
            { EntityName: CredentialingEntity.Application, ExtraFilter: `SubjectID = '${subjectID}' AND IsHistorical = 0`, Fields: ['ID', 'CycleID', 'ProgramVersionID', 'Status'] },
            { EntityName: CredentialingEntity.Decision, ExtraFilter: `SubjectID = '${subjectID}' AND Status = 'Signed'`, Fields: ['ID', 'ApplicationID', 'Status', 'ProgramOutcomeID', 'Outcome', 'EffectiveDate', 'LetterFileID', 'SignedAt'], OrderBy: 'SignedAt DESC' },
            {
                EntityName: CredentialingEntity.Recommendation,
                ExtraFilter: `SubjectID = '${subjectID}' AND DecisionID IN (SELECT d.ID FROM ${decisionsView} d WHERE d.SubjectID = '${subjectID}' AND d.Status = 'Signed')`,
                Fields: ['DecisionID', 'Body', 'IsIncluded', 'Sequence'],
            },
            { EntityName: CredentialingEntity.Program, ExtraFilter: `ID IN (${programIDs})`, Fields: ['ID', 'ProgramType'] },
            { EntityName: CredentialingEntity.ProgramOutcome, ExtraFilter: `ProgramID IN (${programIDs})`, Fields: ['ID', 'ProgramID', 'Label', 'Standing', 'IsActive'], OrderBy: 'Sequence ASC' },
            {
                EntityName: CredentialingEntity.DecisionCondition,
                ExtraFilter: `SubjectID = '${subjectID}' AND DecisionID IN (SELECT d.ID FROM ${decisionsView} d WHERE d.SubjectID = '${subjectID}' AND d.Status = 'Signed')`,
                Fields: ['ID', 'DecisionID', 'Sequence', 'Body', 'DueOn', 'Status', 'ResolvedAt', 'ResolutionNote'],
                OrderBy: 'Sequence ASC, DueOn ASC',
            },
            {
                EntityName: CredentialingEntity.DecisionConditionStandard,
                ExtraFilter: `SubjectID = '${subjectID}'`,
                Fields: ['DecisionConditionID', 'StandardLineageKey'],
            },
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: `ProgramVersionID IN (SELECT a.ProgramVersionID FROM ${applicationsView} a WHERE a.SubjectID = '${subjectID}')`,
                Fields: ['ProgramVersionID', 'Code', 'LineageKey'],
            },
            {
                EntityName: CredentialingEntity.CredentialScope,
                ExtraFilter: `SubjectID = '${subjectID}' AND RemovedOn IS NULL`,
                Fields: ['CredentialID', 'Label'],
                OrderBy: 'Label ASC, __mj_CreatedAt ASC',
            },
        ]);
        return [
            results[0] as CycleRow[],
            results[1] as ApplicationRow[],
            results[2] as DecisionRow[],
            results[3] as RecommendationRow[],
            results[4] as ProgramRow[],
            results[5] as ProgramOutcomeRow[],
            results[6] as ConditionRow[],
            results[7] as ConditionStandardRow[],
            results[8] as StandardCodeRow[],
            results[9] as CredentialScopeRow[],
        ];
    }

    /** One credential as its holder sees it. */
    /**
     * Each credential's public verification URL, by credential ID. The server's link resolver composes it (MJ's
     * `ApiRoute`), so the link holds under `MJAPI_BASE_PATH` and `MJAPI_PUBLIC_URL`.
     */
    private static async verificationUrls(credentials: readonly CredentialRow[]): Promise<Map<string, string>> {
        const urls = new Map<string, string>();
        for (const credential of credentials) {
            const token = credential.VerificationToken?.trim() ?? '';
            if (token.length > 0) {
                urls.set(credential.ID, await CredentialingServices.PublicLink(PublicVerificationRules.VerificationPath(token)));
            }
        }
        return urls;
    }

    private static project(
        credential: CredentialRow,
        cycles: readonly CycleRow[],
        applications: readonly ApplicationRow[],
        decisions: readonly DecisionRow[],
        recommendations: readonly RecommendationRow[],
        programs: readonly ProgramRow[],
        outcomes: readonly ProgramOutcomeRow[],
        conditions: readonly ConditionRow[],
        conditionStandards: readonly ConditionStandardRow[],
        standards: readonly StandardCodeRow[],
        credentialScopes: readonly CredentialScopeRow[],
        todayIso: string,
        verificationUrl: string | null,
    ): MyCredential {
        const same = (a: string | null, b: string | null): boolean => a != null && b != null && a.toLowerCase() === b.toLowerCase();
        const own = cycles.filter((c) => same(c.CredentialID, credential.ID));
        const current = own.find((c) => c.Status !== 'Closed') ?? null;
        const cycleIDs = own.map((c) => c.ID.toLowerCase());
        const renewal = current != null ? applications.find((a) => same(a.CycleID, current.ID) && !ENDED_APPLICATION_STATUSES.has(a.Status)) : undefined;
        const decidingApplicationIDs = new Set(
            [credential.IssuingApplicationID, ...applications.filter((a) => a.CycleID != null && cycleIDs.includes(a.CycleID.toLowerCase())).map((a) => a.ID)]
                .filter((id): id is string => id != null)
                .map((id) => id.toLowerCase()),
        );
        const decision = decisions.find((d) => decidingApplicationIDs.has(d.ApplicationID.toLowerCase())) ?? null;
        const programType = programs.find((p) => same(p.ID, credential.ProgramID))?.ProgramType ?? 'Certification';
        const decisionOutcome = decision?.ProgramOutcomeID != null ? outcomes.find((o) => same(o.ID, decision.ProgramOutcomeID)) : undefined;
        const standing: Standing = credential.Standing ?? 'Full';
        const standingOutcome =
            outcomes.find((o) => same(o.ProgramID, credential.ProgramID) && (o.IsActive === true || o.IsActive === 1) && o.Standing === standing) ??
            outcomes.find((o) => same(o.ProgramID, credential.ProgramID) && o.Standing === standing);
        const standingLabel = standingOutcome?.Label ?? CredentialRules.StandingLabel(programType, standing);
        const decisionApp = decision != null ? applications.find((a) => same(a.ID, decision.ApplicationID)) : undefined;
        const projectedConditions: ApplicantConditionView[] =
            decision == null
                ? []
                : conditions
                      .filter((c) => same(c.DecisionID, decision.ID))
                      .map((c) => {
                          const dueOn = FormatDateOnlyIso(c.DueOn) ?? '';
                          const codes: string[] = [];
                          if (decisionApp != null) {
                              for (const link of conditionStandards) {
                                  if (!same(link.DecisionConditionID, c.ID)) continue;
                                  const match = standards.find(
                                      (s) => same(s.ProgramVersionID, decisionApp.ProgramVersionID) && same(s.LineageKey, link.StandardLineageKey),
                                  );
                                  if (match != null && !codes.includes(match.Code)) {
                                      codes.push(match.Code);
                                  }
                              }
                          }
                          return {
                              ConditionID: c.ID,
                              Body: c.Body,
                              DueOn: dueOn,
                              Status: c.Status,
                              IsOverdue: ConditionRules.IsOverdue({ Status: c.Status, DueOn: dueOn }, todayIso),
                              StandardCodes: codes,
                              ResolutionNote: c.ResolutionNote ?? null,
                              ResolvedAt: IsoStringOrNull(c.ResolvedAt),
                          };
                      });

        return {
            CredentialID: credential.ID,
            ProgramName: credential.Program,
            CredentialNumber: credential.CredentialNumber,
            Status: credential.Status,
            Standing: standing,
            StandingLabel: standingLabel,
            IssuedOn: FormatDateOnlyIso(credential.IssuedOn) ?? '',
            ExpiresOn: FormatDateOnlyIso(credential.ExpiresOn) ?? '',
            Cycle: current != null ? { Status: current.Status, WindowOpensOn: FormatDateOnlyIso(current.WindowOpensOn) ?? '', WindowClosesOn: FormatDateOnlyIso(current.WindowClosesOn) ?? '' } : null,
            Decision: ProjectApplicantDecision(
                decision,
                recommendations.filter((r) => decision != null && same(r.DecisionID, decision.ID)).map((r) => ({ Body: r.Body, IsIncluded: Boolean(r.IsIncluded), Sequence: r.Sequence })),
                programType,
                decisionOutcome?.Label,
            ),
            Conditions: projectedConditions,
            DecisionID: decision?.ID ?? null,
            RenewalApplicationID: renewal?.ID ?? null,
            VerificationURL: verificationUrl,
            CoveredSites: credentialScopes
                .filter((s) => same(s.CredentialID, credential.ID))
                .map((s) => s.Label),
        };
    }

    private static async read(provider: IMetadataProvider, system: UserInfo, params: Array<Omit<RunViewParams, 'ResultType'>>): Promise<Row[][]> {
        const results = await RunView.FromMetadataProvider(provider).RunViews<Row>(
            params.map((p) => ({ ...p, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true })),
            system,
        );
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Reading My Credentials failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }
        return results.map((r) => r.Results ?? []);
    }

    private static view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`GetMyCredentials needs the entity ${entityName}, and this server's metadata does not hold it.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
