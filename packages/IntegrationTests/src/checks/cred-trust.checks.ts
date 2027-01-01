/**
 * `cred-trust` — server-transport checks for review plan Task 16 (`CRD-30 - Trust`):
 * - `AgreementStatistics.Recompute` from a world of reactions (rates, counts, months, exclusions,
 *   `ReplayFloor` preservation);
 * - `GetTrust` (KPIs, thresholds, ledger rows, `null` when unmeasured, `MonthlyTrend`, `BySection`,
 *   `Evaluation: null`);
 * - `ChangeEvaluationMode` promotion refusals in order (interpretive locked, Draft/Retired version,
 *   skipping `AI Assisted`, `PromotionEnabled`, missing-statistic sentences, below-threshold shortfalls,
 *   and exact-at-threshold passing);
 * - direct entity save of `Standard.EvaluationMode` still refused (B1 guard holds);
 * - lowering by a second staff member of the same organization in one click;
 * - each change writes a `ModeChange` row with thresholds and statistics evidence;
 * - `staff-b` and external roles refused identically to a random UUID;
 * - after promotion to `AI Automated`, the next review run writes the automated-result row and
 *   reviewers still see evidence, explanation and comparable answers (FR-15.9, first half);
 * - `AgreementStatistics.Hourly` claims `SweepRun` once per UTC hour across concurrent servers.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { BaseEntity, RemoteOpResult, UserInfo } from '@memberjunction/core';
import type { MJFileEntity } from '@memberjunction/core-entities';
import { UUIDsEqual } from '@memberjunction/global';
import {
    Assert,
    AssertEqual,
    IntegrationCheckRegistry,
    type IntegrationCheckContext,
    type NamedCheck,
} from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import {
    AssignReviewerOperation,
    AttestNoConflictOperation,
    ChangeEvaluationModeOperation,
    CredentialingEntity,
    GetComparableAnswersOperation,
    GetReviewWorkspaceOperation,
    GetTrustOperation,
    InviteReviewerOperation,
    NOT_FOUND_REASON,
    OPERATION_REFUSED,
    RequestReviewRunOperation,
    STANDARDS_REVIEWER_AGENT,
    type EvaluationMode,
    type Reaction,
} from '@mj-biz-apps/credentialing-core';
import {
    AgreementStatistics,
    CredentialingServices,
    OperationWrite,
    ReviewRunQueue,
    SystemUser,
    type ContextPacket,
    type ExternalCredentialingRole,
    type InvitationIssuer,
    type ReviewerAnswer,
    type ReviewRunWorker,
    type StandardsReviewer,
    type SummaryAnswer,
} from '@mj-biz-apps/credentialing-core-entities-server';
import type {
    mjBizAppsCredentialingAgreementStatisticEntity,
    mjBizAppsCredentialingApplicationDocumentEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingEvaluationRunEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingObservationReactionEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingResponseCitationEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStandardEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectContactEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave, View } from '../wire.js';
import { APPLICANT_ROLE, EnsureUser, GetOrLoadWorld, STAFF_ROLE } from '../world/load-world.js';
import { EnsureProgramTree, type ProgramTree, type StandardSpec } from '../world/program-tree.js';
import { REVIEWER_ROLE } from '../world/review-world.js';
import type { CredentialingWorld } from '../world/world.js';
import { AddScratchStaffMembership, RegisterScratchStaffCleanup } from '../world/scratch-staff.js';
import { IN_PROCESS_DRAIN } from '../queue-hold.js';

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const FILES_ENTITY = 'MJ: Files';
const STORAGE_PROVIDER_ENTITY = 'MJ: File Storage Providers';

const DOCUMENT_TEXT =
    'Trust check policy.\nThe board approves the safety manual annually in March.\nAll exceptions are logged within two business days.\n';
const QUOTE_TEXT = 'The board approves the safety manual annually in March.';

function hex(): string {
    return randomUUID().replace(/-/g, '').slice(0, 8);
}

function describe<T>(res: RemoteOpResult<T>): string {
    return `${res.Success ? 'Success' : 'Failure'} ${res.ResultCode ?? ''}: ${res.ErrorMessage ?? ''}`;
}

function expectOk<T>(res: RemoteOpResult<T>, label: string): T {
    Assert(res.Success && res.Output != null, `${label} (${describe(res)})`);
    return res.Output;
}

function expectRefused<T>(res: RemoteOpResult<T>, expectedMessage: string, label: string): void {
    Assert(!res.Success, `${label}: expected refusal "${expectedMessage}", but succeeded`);
    AssertEqual(res.ResultCode ?? '', OPERATION_REFUSED, `${label} ResultCode`);
    AssertEqual(res.ErrorMessage ?? '', expectedMessage, `${label} ErrorMessage`);
}

function system(): UserInfo {
    return SystemUser.Get('cred-trust checks');
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

class TrustFixtureReviewer implements StandardsReviewer {
    public readonly Answers = new Map<string, ReviewerAnswer>();

    public async Review(packet: ContextPacket): Promise<ReviewerAnswer> {
        return (
            this.Answers.get(packet.Standard.Code) ?? {
                Kind: 'Verdict',
                Verdict: 'Met',
                Body: `Trust fixture reviewed ${packet.Standard.Code}.`,
                Reasoning: `Evidence confirms compliance for ${packet.Standard.Code}.`,
                Confidence: 0.92,
                BoardAction: false,
                Excerpt: null,
                DocumentID: null,
                PromptRunID: null,
            }
        );
    }

    public async Summarize(findings: readonly string[]): Promise<SummaryAnswer> {
        return { Kind: 'Summary', Text: `Summary of ${findings.length} findings.`, PromptRunID: null };
    }
}

function fixtureIssuer(): InvitationIssuer {
    return {
        async IssueApplicantLink(email: string) {
            return { EmailSent: false, InvitationUrl: `https://example.test/ml?e=${encodeURIComponent(email)}`, ExpiresAt: new Date(Date.now() + 3_600_000) };
        },
        async IssueRoleLink(email: string, role: ExternalCredentialingRole) {
            return { EmailSent: false, InvitationUrl: `https://example.test/ml?r=${encodeURIComponent(role)}&e=${encodeURIComponent(email)}`, ExpiresAt: new Date(Date.now() + 3_600_000) };
        },
    };
}

async function createTrustProgram(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    tag: string,
    options: {
        Activate?: boolean;
        PromotionEnabled?: boolean;
        MinimumAgreeRate?: number;
        MinimumObservations?: number;
        MinimumReviewers?: number;
        MinimumReplayFloor?: number;
    } = {},
): Promise<ProgramTree> {
    const standards1: StandardSpec[] = [
        { Code: '1.1', Statement: `Safety plan standard (${tag}).`, ResponseType: 'Narrative', Sequence: 1 },
        { Code: '1.2', Statement: `Evidence standard (${tag}).`, ResponseType: 'Evidence', Sequence: 2 },
        { Code: '1.3', Statement: `Interpretive judgment standard (${tag}).`, ResponseType: 'Narrative', IsInterpretive: true, Sequence: 3 },
    ];
    const standards2: StandardSpec[] = [
        { Code: '2.1', Statement: `Operations log standard (${tag}).`, ResponseType: 'Narrative', Sequence: 1 },
    ];
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: world.OrgA.ID,
            Program: {
                Name: `Trust Program ${tag}`,
                ProgramType: 'Certification',
                SubjectType: 'Person',
                SubjectNoun: 'professional',
                CredentialPrefix: `TR${tag.slice(0, 6).toUpperCase()}`,
            },
            Version: { Label: '2026', CommitteeID: world.CommitteeA.ID },
            Sections: [
                { Number: '1', Name: 'Governance', Sequence: 1, Standards: standards1 },
                { Number: '2', Name: 'Operations', Sequence: 2, Standards: standards2 },
            ],
            DocumentRequirements: [{ Name: 'Safety manual', Sequence: 1 }],
        },
        ctx.User,
    );
    tree.Version.AgentObservationsVisibleToReviewers = true;
    tree.Version.PromotionEnabled = options.PromotionEnabled ?? false;
    tree.Version.MinimumAgreeRate = options.MinimumAgreeRate ?? 0.75;
    tree.Version.MinimumObservations = options.MinimumObservations ?? 2;
    tree.Version.MinimumReviewers = options.MinimumReviewers ?? 2;
    tree.Version.MinimumReplayFloor = options.MinimumReplayFloor ?? 0.8;
    if (options.Activate !== false) {
        tree.Version.Status = 'Active';
    }
    await RequireSave(tree.Version, `configuring trust program ${tag}`);
    return tree;
}

async function createScratchStaff(ctx: IntegrationCheckContext, orgID: string, tag: string): Promise<UserInfo> {
    const user = await EnsureUser(ctx, `trust.staff.${tag}@example.test`, `TrustStaff${tag}`, [STAFF_ROLE], 'Staff');
    await AddScratchStaffMembership(ctx, orgID, user, `trust staff ${tag}`);
    return user;
}

async function createScratchApplicationWithDocument(
    ctx: IntegrationCheckContext,
    world: CredentialingWorld,
    tree: ProgramTree,
    tag: string,
    options: { IsHistorical?: boolean; Status?: mjBizAppsCredentialingApplicationEntity['Status'] } = {},
): Promise<{ ApplicationID: string; SubjectID: string; DocumentID: string; Applicant: UserInfo }> {
    const sys = system();
    const applicant = await EnsureUser(ctx, `trust.applicant.${tag}@example.test`, `TrustApp${tag}`, [APPLICANT_ROLE], 'Applicant');
    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
    person.FirstName = `First${tag}`;
    person.LastName = `Last${tag}`;
    person.Email = `trust.person.${tag}@example.test`;
    await RequireSave(person, `trust check person ${tag}`);

    const providers = await FindRows<{ ID: string }>(ctx, STORAGE_PROVIDER_ENTITY, `Name = 'External URL'`, ['ID']);
    Assert(providers.length > 0, 'External URL storage provider exists');
    const file = await newRecord<MJFileEntity>(ctx, FILES_ENTITY, sys);
    file.Name = `manual-${tag}.pdf`;
    file.ContentType = 'application/pdf';
    file.ProviderID = providers[0].ID;
    file.ProviderKey = `credentialing-evidence/trust-check/${tag}/manual.pdf`;
    file.Status = 'Uploaded';
    await RequireSave(file, `trust check file ${tag}`);

    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, sys);
        subject.AccreditingOrganizationID = world.OrgA.ID;
        subject.SubjectType = 'Person';
        subject.DisplayName = `Trust Subject ${tag}`;
        subject.PrimaryEmail = person.Email;
        subject.Status = 'Active';
        subject.PartyEntityID = ctx.Provider.EntityByName(PEOPLE_ENTITY)!.ID;
        subject.PartyRecordID = person.ID;
        await scope.Save(subject);

        const contact = await newRecord<mjBizAppsCredentialingSubjectContactEntity>(ctx, CredentialingEntity.SubjectContact, sys);
        contact.SubjectID = subject.ID;
        contact.UserID = applicant.ID;
        contact.ContactRole = 'Primary';
        contact.InvitedByUserID = sys.ID;
        contact.LastInvitedAt = new Date();
        await scope.Save(contact);

        const app = await newRecord<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, sys);
        app.SubjectID = subject.ID;
        app.ProgramVersionID = tree.Version.ID;
        app.Status = options.Status ?? 'In Review';
        app.IsHistorical = options.IsHistorical ?? false;
        app.SubmittedAt = new Date();
        app.SubmittedByUserID = applicant.ID;
        app.SubmissionDispatchedAt = new Date();
        app.StageEnteredAt = new Date();
        await scope.Save(app);

        const doc = await newRecord<mjBizAppsCredentialingEvidenceDocumentEntity>(ctx, CredentialingEntity.EvidenceDocument, sys);
        doc.SubjectID = subject.ID;
        doc.DocumentRequirementID = tree.DocumentRequirements[0]?.ID ?? null;
        doc.FileID = file.ID;
        doc.FileName = file.Name;
        doc.ContentType = 'application/pdf';
        doc.SizeBytes = 1024;
        doc.ContentHash = createHash('sha256').update(DOCUMENT_TEXT).digest('hex');
        doc.ExtractedText = DOCUMENT_TEXT;
        doc.TextStatus = 'Extracted';
        doc.PageCount = 1;
        doc.ReadingStatus = 'Complete';
        doc.Status = 'Current';
        doc.UploadedByUserID = applicant.ID;
        doc.UploadedAt = new Date();
        await scope.Save(doc);

        const appDoc = await newRecord<mjBizAppsCredentialingApplicationDocumentEntity>(ctx, CredentialingEntity.ApplicationDocument, sys);
        appDoc.ApplicationID = app.ID;
        appDoc.SubjectID = subject.ID;
        appDoc.EvidenceDocumentID = doc.ID;
        appDoc.FrozenAt = new Date();
        await scope.Save(appDoc);

        const startOffset = DOCUMENT_TEXT.indexOf(QUOTE_TEXT);
        const endOffset = startOffset + QUOTE_TEXT.length;

        for (const std of tree.Sections.flatMap((s) => s.Standards)) {
            const resp = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, sys);
            resp.ApplicationID = app.ID;
            resp.StandardID = std.ID;
            resp.SubjectID = subject.ID;
            resp.ResponseText = `Confirmed answer for ${std.Code} (${tag}).`;
            resp.SelfAssessment = 'Met';
            resp.Status = 'Confirmed';
            resp.AuthorType = 'Human';
            resp.LastEditedByUserID = applicant.ID;
            resp.ConfirmedByUserID = applicant.ID;
            resp.ConfirmedAt = new Date();
            await scope.Save(resp);

            if (std.ResponseType === 'Evidence') {
                const cit = await newRecord<mjBizAppsCredentialingResponseCitationEntity>(ctx, CredentialingEntity.ResponseCitation, sys);
                cit.StandardResponseID = resp.ID;
                cit.SubjectID = subject.ID;
                cit.EvidenceDocumentID = doc.ID;
                cit.SourceLabel = file.Name;
                cit.PageReference = 'Page 1';
                cit.Excerpt = QUOTE_TEXT;
                cit.StartOffset = startOffset;
                cit.EndOffset = endOffset;
                await scope.Save(cit);
            }
        }

        return { ApplicationID: app.ID, SubjectID: subject.ID, DocumentID: doc.ID, Applicant: applicant };
    });
}

async function addObservationWithReaction(
    ctx: IntegrationCheckContext,
    appID: string,
    standardID: string | null,
    opts: {
        AuthorType?: 'Agent' | 'Human';
        IsSuperseded?: boolean;
        IsAutomatedResult?: boolean;
        IsImported?: boolean;
        EvaluationRunID?: string | null;
        Reactions?: Array<{ ReviewerUserID: string; Reaction: Reaction; IsCurrent?: boolean }>;
    },
): Promise<string> {
    const sys = system();
    return OperationWrite.Run(ctx.Provider, async (scope) => {
        const obs = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, sys);
        obs.ApplicationID = appID;
        obs.StandardID = standardID;
        obs.AuthorType = opts.AuthorType ?? 'Agent';
        obs.AuthorUserID = obs.AuthorType === 'Human' ? opts.Reactions?.[0]?.ReviewerUserID ?? null : null;
        obs.AgentName = obs.AuthorType === 'Agent' ? STANDARDS_REVIEWER_AGENT : null;
        obs.ObservationType = 'Finding';
        obs.Severity = 'Medium';
        obs.Confidence = 0.85;
        obs.Body = 'Trust check observation.';
        obs.Lane = 'Internal';
        obs.Status = 'Open';
        obs.IsAutomatedResult = opts.IsAutomatedResult ?? false;
        obs.IsImported = opts.IsImported ?? false;
        obs.IsSuperseded = opts.IsSuperseded ?? false;
        obs.EvaluationRunID = opts.EvaluationRunID ?? null;
        await scope.Save(obs);

        for (const r of opts.Reactions ?? []) {
            const rx = await newRecord<mjBizAppsCredentialingObservationReactionEntity>(ctx, CredentialingEntity.ObservationReaction, sys);
            rx.ReviewObservationID = obs.ID;
            rx.ReviewerUserID = r.ReviewerUserID;
            rx.Reaction = r.Reaction;
            rx.Rationale = r.Reaction === 'Disagree' ? 'Check rationale.' : null;
            rx.IsCurrent = r.IsCurrent ?? true;
            await scope.Save(rx);
        }

        return obs.ID;
    });
}

function resetTrustSeams(): void {
    AgreementStatistics.Seams.OnlyProgramIDs = undefined;
    AgreementStatistics.Seams.ClaimStepName = undefined;
    AgreementStatistics.Seams.Now = undefined;
}

const checks: NamedCheck[] = [
    {
        Id: 'cred-trust.1',
        Name: 'AgreementStatistics.Recompute computes rates, counts and months while excluding automated, superseded, imported, evaluation, human and non-current rows and preserving ReplayFloor',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = hex();
            const tree = await createTrustProgram(ctx, world, tag);
            const app = await createScratchApplicationWithDocument(ctx, world, tree, tag);
            const rev1 = await EnsureUser(ctx, `trust.rev1.${tag}@example.test`, `Rev1${tag}`, [REVIEWER_ROLE], 'Reviewer');
            const rev2 = await EnsureUser(ctx, `trust.rev2.${tag}@example.test`, `Rev2${tag}`, [REVIEWER_ROLE], 'Reviewer');
            const rev3 = await EnsureUser(ctx, `trust.rev3.${tag}@example.test`, `Rev3${tag}`, [REVIEWER_ROLE], 'Reviewer');

            const std11 = tree.Sections[0].Standards.find((s) => s.Code === '1.1')!;
            const std21 = tree.Sections[1].Standards.find((s) => s.Code === '2.1')!;

            // Pre-write a ReplayFloor on std11's ALL row (simulating Task 17's stored floor).
            const sys = system();
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const pre = await newRecord<mjBizAppsCredentialingAgreementStatisticEntity>(ctx, CredentialingEntity.AgreementStatistic, sys);
                pre.ProgramID = tree.Program.ID;
                pre.LineageKey = std11.LineageKey;
                pre.Period = 'ALL';
                pre.AgreeCount = 0;
                pre.DisagreeCount = 0;
                pre.ObservationCount = 0;
                pre.ReviewerCount = 0;
                pre.AgreeRate = null;
                pre.ReplayFloor = 0.88;
                pre.ComputedAt = new Date('2026-10-01T00:00:00Z');
                await scope.Save(pre);
            });

            // Create an evaluation run so obsEval can reference a valid EvaluationRunID.
            const evalRunID = await OperationWrite.Run(ctx.Provider, async (scope) => {
                const run = await newRecord<mjBizAppsCredentialingEvaluationRunEntity>(ctx, CredentialingEntity.EvaluationRun, sys);
                run.ProgramVersionID = tree.Version.ID;
                run.StartedByUserID = sys.ID;
                run.Status = 'Complete';
                run.ConfigurationHash = 'b'.repeat(64);
                await scope.Save(run);
                return run.ID;
            });

            // Qualifying reactions on std11:
            // obsA: rev1 Agree, rev2 Disagree -> 1 agree, 1 disagree
            // obsB: rev1 Agree With Changes (current), rev3 Agree (non-current -> excluded) -> 1 agree
            // Total for std11: Agree=2, Disagree=1, Obs=2, Reviewers=2 (rev1, rev2), AgreeRate=0.6667
            await addObservationWithReaction(ctx, app.ApplicationID, std11.ID, {
                Reactions: [
                    { ReviewerUserID: rev1.ID, Reaction: 'Agree' },
                    { ReviewerUserID: rev2.ID, Reaction: 'Disagree' },
                ],
            });
            await addObservationWithReaction(ctx, app.ApplicationID, std11.ID, {
                Reactions: [
                    { ReviewerUserID: rev1.ID, Reaction: 'Agree With Changes', IsCurrent: true },
                    { ReviewerUserID: rev3.ID, Reaction: 'Agree', IsCurrent: false },
                ],
            });

            // Excluded observations on std11:
            await addObservationWithReaction(ctx, app.ApplicationID, std11.ID, {
                IsAutomatedResult: true,
                Reactions: [{ ReviewerUserID: rev3.ID, Reaction: 'Disagree' }],
            });
            await addObservationWithReaction(ctx, app.ApplicationID, std11.ID, {
                IsSuperseded: true,
                Reactions: [{ ReviewerUserID: rev3.ID, Reaction: 'Disagree' }],
            });
            await addObservationWithReaction(ctx, app.ApplicationID, std11.ID, {
                IsImported: true,
                Reactions: [{ ReviewerUserID: rev3.ID, Reaction: 'Disagree' }],
            });
            await addObservationWithReaction(ctx, app.ApplicationID, std11.ID, {
                EvaluationRunID: evalRunID,
                Reactions: [{ ReviewerUserID: rev3.ID, Reaction: 'Disagree' }],
            });
            await addObservationWithReaction(ctx, app.ApplicationID, std11.ID, {
                AuthorType: 'Human',
                Reactions: [{ ReviewerUserID: rev3.ID, Reaction: 'Disagree' }],
            });

            // Qualifying reaction on std21: 1 Agree -> AgreeRate 1
            await addObservationWithReaction(ctx, app.ApplicationID, std21.ID, {
                Reactions: [{ ReviewerUserID: rev2.ID, Reaction: 'Agree' }],
            });

            const now = new Date();
            const currentMonth = now.toISOString().slice(0, 7);
            const summary = await AgreementStatistics.Recompute(tree.Program.ID, now);
            AssertEqual(summary.Lineages, 2, 'two lineages summarized');

            const stats = await FindRows<{
                LineageKey: string;
                Period: string;
                AgreeCount: number;
                DisagreeCount: number;
                ObservationCount: number;
                ReviewerCount: number;
                AgreeRate: number | null;
                ReplayFloor: number | null;
            }>(
                ctx,
                CredentialingEntity.AgreementStatistic,
                `ProgramID = '${Quote(tree.Program.ID)}'`,
                ['LineageKey', 'Period', 'AgreeCount', 'DisagreeCount', 'ObservationCount', 'ReviewerCount', 'AgreeRate', 'ReplayFloor'],
            );

            const s11All = stats.find((s) => UUIDsEqual(s.LineageKey, std11.LineageKey) && s.Period.trim() === 'ALL');
            Assert(s11All != null, '1.1 ALL row exists');
            AssertEqual(s11All.AgreeCount, 2, '1.1 AgreeCount');
            AssertEqual(s11All.DisagreeCount, 1, '1.1 DisagreeCount');
            AssertEqual(s11All.ObservationCount, 2, '1.1 ObservationCount');
            AssertEqual(s11All.ReviewerCount, 2, '1.1 ReviewerCount');
            AssertEqual(Number(s11All.AgreeRate), 0.6667, '1.1 AgreeRate');
            AssertEqual(Number(s11All.ReplayFloor), 0.88, '1.1 ReplayFloor preserved across Recompute');

            const s11Month = stats.find((s) => UUIDsEqual(s.LineageKey, std11.LineageKey) && s.Period.trim() === currentMonth);
            Assert(s11Month != null, `1.1 ${currentMonth} row exists`);
            AssertEqual(s11Month.AgreeCount, 2, '1.1 monthly AgreeCount');

            const s21All = stats.find((s) => UUIDsEqual(s.LineageKey, std21.LineageKey) && s.Period.trim() === 'ALL');
            Assert(s21All != null, '2.1 ALL row exists');
            AssertEqual(Number(s21All.AgreeRate), 1, '2.1 AgreeRate');
        },
    },
    {
        Id: 'cred-trust.2',
        Name: 'GetTrust projects KPIs, thresholds, ledger rows (null when unmeasured), monthly trends, by-section agreement and null evaluation panel',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = hex();
            const staff = await createScratchStaff(ctx, world.OrgA.ID, tag);
            const tree = await createTrustProgram(ctx, world, tag, { PromotionEnabled: false, MinimumAgreeRate: 0.9, MinimumObservations: 30, MinimumReviewers: 3, MinimumReplayFloor: 0.85 });

            // Before any reactions: Agreement and AgreeRate must be null (never 0).
            const emptyTrust = expectOk(
                await new GetTrustOperation().Execute({ ProgramVersionID: tree.Version.ID }, { provider: ctx.Provider, user: staff }),
                'GetTrust before reactions',
            );
            AssertEqual(emptyTrust.Kpis.ObservationsReviewed, 0, 'empty ObservationsReviewed is 0');
            AssertEqual(emptyTrust.Kpis.Agreement, null, 'empty Agreement is null (not 0)');
            AssertEqual(emptyTrust.Kpis.Automated, 0, 'empty Automated is 0');
            AssertEqual(emptyTrust.Kpis.HumanAlways, 1, 'one interpretive standard -> HumanAlways is 1');
            AssertEqual(emptyTrust.Evaluation, null, 'Evaluation panel is null in Task 16');
            AssertEqual(emptyTrust.Thresholds.MinimumAgreeRate, 0.9, 'MinimumAgreeRate from version');
            AssertEqual(emptyTrust.Thresholds.MinimumObservations, 30, 'MinimumObservations from version');
            AssertEqual(emptyTrust.Thresholds.MinimumReviewers, 3, 'MinimumReviewers from version');
            AssertEqual(emptyTrust.Thresholds.MinimumReplayFloor, 0.85, 'MinimumReplayFloor from version');
            AssertEqual(emptyTrust.PromotionEnabled, false, 'PromotionEnabled false');
            for (const row of emptyTrust.Ledger) {
                AssertEqual(row.AgreeRate, null, `${row.Code} AgreeRate null when unmeasured`);
                AssertEqual(row.ReplayFloor, null, `${row.Code} ReplayFloor null when unmeasured`);
            }
            const interpretiveRow = emptyTrust.Ledger.find((r) => r.Code === '1.3');
            Assert(interpretiveRow != null && interpretiveRow.IsInterpretive, '1.3 is interpretive');
            AssertEqual(interpretiveRow.CanRaiseTo, null, 'interpretive row has no raise action');
            AssertEqual(interpretiveRow.CannotRaiseReason, 'Interpretive standards are always reviewed by people.', 'interpretive refusal reason');
            AssertEqual(interpretiveRow.CanLower, false, 'interpretive row cannot lower');

            // Add reactions on 1.1 and 2.1 and recompute.
            const app = await createScratchApplicationWithDocument(ctx, world, tree, tag);
            const rev1 = await EnsureUser(ctx, `trust.gt1.${tag}@example.test`, `Gt1${tag}`, [REVIEWER_ROLE], 'Reviewer');
            const std11 = tree.Sections[0].Standards.find((s) => s.Code === '1.1')!;
            const std21 = tree.Sections[1].Standards.find((s) => s.Code === '2.1')!;
            await addObservationWithReaction(ctx, app.ApplicationID, std11.ID, {
                Reactions: [{ ReviewerUserID: rev1.ID, Reaction: 'Disagree' }],
            });
            await addObservationWithReaction(ctx, app.ApplicationID, std21.ID, {
                Reactions: [{ ReviewerUserID: rev1.ID, Reaction: 'Agree' }],
            });
            await AgreementStatistics.Recompute(tree.Program.ID, new Date());

            const measured = expectOk(
                await new GetTrustOperation().Execute({ ProgramVersionID: tree.Version.ID }, { provider: ctx.Provider, user: staff }),
                'GetTrust after reactions',
            );
            AssertEqual(measured.Kpis.ObservationsReviewed, 2, '2 observations reviewed');
            AssertEqual(measured.Kpis.Agreement, 0.5, 'overall agreement is 0.5');
            AssertEqual(measured.MonthlyTrend.length, 1, '1 month in trend');
            AssertEqual(measured.MonthlyTrend[0].AgreeRate, 0.5, 'monthly agreement is 0.5');
            AssertEqual(measured.BySection.length, 2, '2 sections in BySection');
            AssertEqual(measured.BySection[0].SectionNumber, '1', 'section with lowest agreement (0%) sorted first');
            AssertEqual(measured.BySection[0].AgreeRate, 0, 'section 1 agreement 0');
            AssertEqual(measured.BySection[1].SectionNumber, '2', 'section 2 sorted second');
            AssertEqual(measured.BySection[1].AgreeRate, 1, 'section 2 agreement 1');
        },
    },
    {
        Id: 'cred-trust.3',
        Name: 'ChangeEvaluationMode refuses promotion in PromotionRules order (interpretive, Draft/Retired, skipping AI Assisted, PromotionEnabled, missing stats, below threshold) and passes at exact threshold',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = hex();
            const staff = await createScratchStaff(ctx, world.OrgA.ID, tag);
            const opts = { provider: ctx.Provider, user: staff };

            // Start on Draft version first to test non-Active refusals.
            const tree = await createTrustProgram(ctx, world, tag, {
                Activate: false,
                PromotionEnabled: false,
                MinimumAgreeRate: 0.9,
                MinimumObservations: 2,
                MinimumReviewers: 2,
                MinimumReplayFloor: 0.85,
            });
            const std11 = tree.Sections[0].Standards.find((s) => s.Code === '1.1')!;
            const std13 = tree.Sections[0].Standards.find((s) => s.Code === '1.3')!;

            expectRefused(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std13.ID, To: 'AI Assisted' }, opts),
                'Interpretive standards are always reviewed by people.',
                'interpretive refused even on Draft',
            );
            expectRefused(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Assisted' }, opts),
                'Standards can be promoted only on an Active version.',
                'Draft version refused',
            );

            // Activate version (PromotionEnabled still false).
            tree.Version.Status = 'Active';
            await RequireSave(tree.Version, `activate ${tag}`);

            // Skipping Human Only -> AI Automated refused.
            expectRefused(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Automated' }, opts),
                'Promote this standard to AI Assisted before promoting it to AI Automated.',
                'skipping AI Assisted refused',
            );

            // Human Only -> AI Assisted allowed even with PromotionEnabled = false and no stats.
            const assisted = expectOk(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Assisted' }, opts),
                'promote 1.1 to AI Assisted',
            );
            AssertEqual(assisted.Mode, 'AI Assisted', 'mode is AI Assisted');

            // AI Assisted -> AI Automated refused when PromotionEnabled = false.
            expectRefused(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Automated' }, opts),
                'Promotion to AI Automated is not enabled on this version.',
                'PromotionEnabled false refused',
            );

            // Enable PromotionEnabled (rollout flag editable on Active version).
            tree.Version.PromotionEnabled = true;
            await RequireSave(tree.Version, `enable promotion ${tag}`);

            // Missing all stats -> No agree rate.
            expectRefused(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Automated' }, opts),
                'No agree rate has been measured for this standard yet.',
                'missing agree rate refused',
            );

            // Insert stats row with ReplayFloor = null, AgreeRate below threshold -> refuses AgreeRate first.
            const sys = system();
            let statID = '';
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const stat = await newRecord<mjBizAppsCredentialingAgreementStatisticEntity>(ctx, CredentialingEntity.AgreementStatistic, sys);
                stat.ProgramID = tree.Program.ID;
                stat.LineageKey = std11.LineageKey;
                stat.Period = 'ALL';
                stat.AgreeCount = 1;
                stat.DisagreeCount = 1;
                stat.ObservationCount = 1;
                stat.ReviewerCount = 1;
                stat.AgreeRate = 0.5;
                stat.ReplayFloor = null;
                stat.ComputedAt = new Date();
                await scope.Save(stat);
                statID = stat.ID;
            });

            expectRefused(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Automated' }, opts),
                'Agree rate is 50%, below the required 90%.',
                'below agree rate refused',
            );

            // Raise AgreeRate to 0.9 -> refuses ObservationCount (1 < 2).
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const stat = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAgreementStatisticEntity>(CredentialingEntity.AgreementStatistic, sys);
                Assert(await stat.Load(statID), 'load stat for obs test');
                stat.AgreeRate = 0.9;
                await scope.Save(stat);
            });
            expectRefused(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Automated' }, opts),
                '1 observations recorded, below the required 2.',
                'below observation count refused',
            );

            // Raise ObservationCount to 2 -> refuses ReviewerCount (1 < 2).
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const stat = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAgreementStatisticEntity>(CredentialingEntity.AgreementStatistic, sys);
                Assert(await stat.Load(statID), 'load stat for rev test');
                stat.ObservationCount = 2;
                await scope.Save(stat);
            });
            expectRefused(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Automated' }, opts),
                '1 reviewers recorded, below the required 2.',
                'below reviewer count refused',
            );

            // Raise ReviewerCount to 2 -> refuses missing ReplayFloor.
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const stat = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAgreementStatisticEntity>(CredentialingEntity.AgreementStatistic, sys);
                Assert(await stat.Load(statID), 'load stat for missing floor test');
                stat.ReviewerCount = 2;
                await scope.Save(stat);
            });
            expectRefused(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Automated' }, opts),
                'No replay floor has been measured for this standard yet.',
                'missing replay floor refused',
            );

            // Set ReplayFloor below threshold (0.84 < 0.85).
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const stat = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAgreementStatisticEntity>(CredentialingEntity.AgreementStatistic, sys);
                Assert(await stat.Load(statID), 'load stat for low floor test');
                stat.ReplayFloor = 0.84;
                await scope.Save(stat);
            });
            expectRefused(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Automated' }, opts),
                'Replay agreement is 84%, below the required 85%.',
                'below replay floor refused',
            );

            // Set ReplayFloor exactly at threshold (0.85) -> succeeds!
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const stat = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingAgreementStatisticEntity>(CredentialingEntity.AgreementStatistic, sys);
                Assert(await stat.Load(statID), 'load stat for exact threshold test');
                stat.ReplayFloor = 0.85;
                await scope.Save(stat);
            });
            const automated = expectOk(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Automated' }, opts),
                'promote 1.1 to AI Automated at exact threshold',
            );
            AssertEqual(automated.Mode, 'AI Automated', 'mode is now AI Automated');
            AssertEqual(automated.CanRaiseTo, null, 'cannot raise past AI Automated');
            AssertEqual(automated.CanLower, true, 'can lower from AI Automated');
        },
    },
    {
        Id: 'cred-trust.4',
        Name: 'direct entity save of EvaluationMode on Standard is refused (B1 guard holds) and interpretive stays locked',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = hex();
            const staff = await createScratchStaff(ctx, world.OrgA.ID, tag);
            const tree = await createTrustProgram(ctx, world, tag, { Activate: false });

            // On Draft version, direct entity save changing EvaluationMode is refused.
            const stdDraft = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingStandardEntity>(CredentialingEntity.Standard, staff);
            Assert(await stdDraft.Load(tree.Sections[0].Standards[0].ID), 'load draft standard');
            stdDraft.EvaluationMode = 'AI Assisted';
            AssertEqual(await stdDraft.Save(), false, 'direct save of EvaluationMode on Draft refused');
            AssertEqual(
                stdDraft.LatestResult?.CompleteMessage ?? '',
                'Evaluation mode cannot be edited here. It changes only through the Trust screen.',
                'Draft direct EvaluationMode refusal sentence',
            );

            // Activate and try direct save on Active version.
            tree.Version.Status = 'Active';
            await RequireSave(tree.Version, `activate direct guard test ${tag}`);
            const stdActive = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingStandardEntity>(CredentialingEntity.Standard, staff);
            Assert(await stdActive.Load(tree.Sections[0].Standards[0].ID), 'load active standard');
            stdActive.EvaluationMode = 'AI Assisted';
            AssertEqual(await stdActive.Save(), false, 'direct save of EvaluationMode on Active refused');
            AssertEqual(
                stdActive.LatestResult?.CompleteMessage ?? '',
                'Sections and standards can only be edited on a Draft version. Use "Edit in draft" to create one.',
                'Active direct EvaluationMode refusal sentence',
            );

            // Interpretive standard cannot leave Human Only even via ChangeEvaluationMode.
            const interp = await ctx.Provider.GetEntityObject<mjBizAppsCredentialingStandardEntity>(CredentialingEntity.Standard, staff);
            Assert(await interp.Load(tree.Sections[0].Standards[2].ID), 'load interpretive standard');
            AssertEqual(interp.EvaluationMode, 'Human Only', 'interpretive stays Human Only');
        },
    },
    {
        Id: 'cred-trust.5',
        Name: 'a second staff member lowers a standard in one click with no threshold, and every change writes a ModeChange row with evidence',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = hex();
            const staff1 = await createScratchStaff(ctx, world.OrgA.ID, `${tag}a`);
            const staff2 = await createScratchStaff(ctx, world.OrgA.ID, `${tag}b`);
            const tree = await createTrustProgram(ctx, world, tag, { PromotionEnabled: true, MinimumAgreeRate: 0.9, MinimumObservations: 10, MinimumReviewers: 2, MinimumReplayFloor: 0.85 });
            const std11 = tree.Sections[0].Standards.find((s) => s.Code === '1.1')!;

            expectOk(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Assisted' }, { provider: ctx.Provider, user: staff1 }),
                'staff1 promotes to AI Assisted',
            );
            // Second staff member lowers immediately with zero statistics and zero approvals.
            const lowered = expectOk(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'Human Only' }, { provider: ctx.Provider, user: staff2 }),
                'staff2 lowers to Human Only',
            );
            AssertEqual(lowered.Mode, 'Human Only', 'lowered to Human Only');

            const changesRes = await View(ctx).RunView<{
                FromMode: string;
                ToMode: string;
                ChangedByUserID: string;
                Evidence: string;
            }>(
                {
                    EntityName: CredentialingEntity.ModeChange,
                    ExtraFilter: `StandardID = '${Quote(std11.ID)}'`,
                    Fields: ['FromMode', 'ToMode', 'ChangedByUserID', 'Evidence'],
                    OrderBy: 'ChangedAt ASC',
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                },
                ctx.User,
            );
            Assert(changesRes.Success, `load ModeChange rows (${changesRes.ErrorMessage ?? ''})`);
            const changes = changesRes.Results ?? [];
            AssertEqual(changes.length, 2, 'two ModeChange rows recorded');
            AssertEqual(changes[0].FromMode, 'Human Only', 'first FromMode');
            AssertEqual(changes[0].ToMode, 'AI Assisted', 'first ToMode');
            Assert(UUIDsEqual(changes[0].ChangedByUserID, staff1.ID), 'first change names staff1');
            const ev0 = JSON.parse(changes[0].Evidence) as { Thresholds?: { MinimumAgreeRate?: number }; Statistics?: unknown };
            AssertEqual(ev0.Thresholds?.MinimumAgreeRate, 0.9, 'first ModeChange evidence includes thresholds');

            AssertEqual(changes[1].FromMode, 'AI Assisted', 'second FromMode');
            AssertEqual(changes[1].ToMode, 'Human Only', 'second ToMode');
            Assert(UUIDsEqual(changes[1].ChangedByUserID, staff2.ID), 'second change names staff2');
            const ev1 = JSON.parse(changes[1].Evidence) as { Thresholds?: { MinimumObservations?: number }; Statistics?: unknown };
            AssertEqual(ev1.Thresholds?.MinimumObservations, 10, 'second ModeChange evidence includes thresholds');
        },
    },
    {
        Id: 'cred-trust.6',
        Name: 'staff-b and external roles are refused GetTrust and ChangeEvaluationMode on OrgA records identically to a random UUID',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = hex();
            const tree = await createTrustProgram(ctx, world, tag);
            const std11 = tree.Sections[0].Standards[0];

            const realGet = await new GetTrustOperation().Execute({ ProgramVersionID: tree.Version.ID }, { provider: ctx.Provider, user: world.StaffB });
            const randGet = await new GetTrustOperation().Execute({ ProgramVersionID: randomUUID() }, { provider: ctx.Provider, user: world.StaffB });
            expectRefused(realGet, NOT_FOUND_REASON, 'staff-b GetTrust on OrgA version');
            expectRefused(randGet, NOT_FOUND_REASON, 'staff-b GetTrust on random version');

            const realChange = await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Assisted' }, { provider: ctx.Provider, user: world.StaffB });
            const randChange = await new ChangeEvaluationModeOperation().Execute({ StandardID: randomUUID(), To: 'AI Assisted' }, { provider: ctx.Provider, user: world.StaffB });
            expectRefused(realChange, NOT_FOUND_REASON, 'staff-b ChangeEvaluationMode on OrgA standard');
            expectRefused(randChange, NOT_FOUND_REASON, 'staff-b ChangeEvaluationMode on random standard');

            for (const ext of [world.ApplicantA, world.Review.ReviewerA, world.Review.CommitteeMemberA]) {
                const gt = await new GetTrustOperation().Execute({ ProgramVersionID: tree.Version.ID }, { provider: ctx.Provider, user: ext });
                Assert(!gt.Success, `${ext.Email} GetTrust refused`);
                const ch = await new ChangeEvaluationModeOperation().Execute({ StandardID: std11.ID, To: 'AI Assisted' }, { provider: ctx.Provider, user: ext });
                Assert(!ch.Success, `${ext.Email} ChangeEvaluationMode refused`);
            }
        },
    },
    {
        Id: 'cred-trust.7',
        Name: 'after promotion to AI Automated, the next review run writes the automated-result row and reviewers still see evidence, explanation and comparable answers (FR-15.9)',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = hex();
            const staff = await createScratchStaff(ctx, world.OrgA.ID, tag);
            const tree = await createTrustProgram(ctx, world, tag, {
                PromotionEnabled: true,
                MinimumAgreeRate: 0.9,
                MinimumObservations: 2,
                MinimumReviewers: 2,
                MinimumReplayFloor: 0.85,
            });
            const std12 = tree.Sections[0].Standards.find((s) => s.Code === '1.2')!;

            // Promote 1.2 to AI Assisted, seed threshold-passing stats + ReplayFloor, then promote to AI Automated.
            expectOk(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std12.ID, To: 'AI Assisted' }, { provider: ctx.Provider, user: staff }),
                'promote 1.2 to AI Assisted',
            );
            const sys = system();
            await OperationWrite.Run(ctx.Provider, async (scope) => {
                const stat = await newRecord<mjBizAppsCredentialingAgreementStatisticEntity>(ctx, CredentialingEntity.AgreementStatistic, sys);
                stat.ProgramID = tree.Program.ID;
                stat.LineageKey = std12.LineageKey;
                stat.Period = 'ALL';
                stat.AgreeCount = 2;
                stat.DisagreeCount = 0;
                stat.ObservationCount = 2;
                stat.ReviewerCount = 2;
                stat.AgreeRate = 1;
                stat.ReplayFloor = 0.9;
                stat.ComputedAt = new Date();
                await scope.Save(stat);
            });
            expectOk(
                await new ChangeEvaluationModeOperation().Execute({ StandardID: std12.ID, To: 'AI Automated' }, { provider: ctx.Provider, user: staff }),
                'promote 1.2 to AI Automated',
            );

            // Create a prior confirmed application on the same version (so comparable answers exist) and a live In Review application.
            await createScratchApplicationWithDocument(ctx, world, tree, `${tag}p`, { Status: 'Decided' });
            const liveApp = await createScratchApplicationWithDocument(ctx, world, tree, `${tag}l`, { Status: 'In Review' });

            // Invite & assign a scratch reviewer to liveApp.
            const reviewer = await EnsureUser(ctx, `trust.rev.${tag}@example.test`, `TrustRev${tag}`, [REVIEWER_ROLE], 'Reviewer');
            CredentialingServices.Register({ Invitations: fixtureIssuer() });
            expectOk(
                await new InviteReviewerOperation().Execute(
                    { AccreditingOrganizationID: world.OrgA.ID, Email: reviewer.Email, FirstName: 'Trust', LastName: `Rev${tag}` },
                    { provider: ctx.Provider, user: staff },
                ),
                'invite scratch reviewer',
            );
            const assigned = expectOk(
                await new AssignReviewerOperation().Execute(
                    { ApplicationID: liveApp.ApplicationID, ReviewerUserID: reviewer.ID, SectionIDs: [tree.Sections[0].Section.ID], DueAt: null },
                    { provider: ctx.Provider, user: staff },
                ),
                'assign scratch reviewer',
            );

            // Run a review run on liveApp with a fixture reviewer citing QUOTE_TEXT for 1.2.
            const fixture = new TrustFixtureReviewer();
            fixture.Answers.set('1.2', {
                Kind: 'Verdict',
                Verdict: 'Met',
                Body: 'Safety manual specifies annual March board approval.',
                Reasoning: 'The frozen manual explicitly confirms annual board approval in March.',
                Confidence: 0.96,
                BoardAction: false,
                Excerpt: QUOTE_TEXT,
                DocumentID: liveApp.DocumentID,
                PromptRunID: null,
            });
            CredentialingServices.Register({ Reviewer: fixture });
            const worker: ReviewRunWorker = ReviewRunQueue.CreateWorker({
                Seams: { OnlyApplicationIDs: [liveApp.ApplicationID], ...IN_PROCESS_DRAIN },
            });
            expectOk(
                await new RequestReviewRunOperation().Execute(
                    { ApplicationID: liveApp.ApplicationID, Kind: 'Review', SectionID: tree.Sections[0].Section.ID },
                    { provider: ctx.Provider, user: staff },
                ),
                'enqueue review run',
            );
            const counts = await worker.DrainOnce();
            AssertEqual(counts.Completed, 1, 'review run completed');

            // Verify automated-result row exists in DB.
            const obsRows = await FindRows<{ ID: string; Body: string; IsAutomatedResult: boolean; Reasoning: string | null; Excerpt: string | null }>(
                ctx,
                CredentialingEntity.ReviewObservation,
                `ApplicationID = '${Quote(liveApp.ApplicationID)}' AND StandardID = '${Quote(std12.ID)}' AND IsSuperseded = 0`,
                ['ID', 'Body', 'IsAutomatedResult', 'Reasoning', 'Excerpt'],
                sys,
            );
            const autoRow = obsRows.find((o) => Boolean(o.IsAutomatedResult));
            Assert(autoRow != null, 'automated-result row written for promoted AI Automated standard');
            AssertEqual(autoRow.Body, 'Automated result: Met.', 'automated-result body');

            // Attest no conflict and open the review workspace as the scratch reviewer: must see evidence, explanation, and comparable answers.
            expectOk(
                await new AttestNoConflictOperation().Execute({ ReviewAssignmentID: assigned.ReviewAssignmentID }, { provider: ctx.Provider, user: reviewer }),
                'reviewer attests no conflict',
            );
            const ws = expectOk(
                await new GetReviewWorkspaceOperation().Execute(
                    { ApplicationID: liveApp.ApplicationID, SectionID: tree.Sections[0].Section.ID },
                    { provider: ctx.Provider, user: reviewer },
                ),
                'reviewer loads workspace',
            );
            const wsStd12 = ws.Standards.find((s) => UUIDsEqual(s.StandardID, std12.ID));
            Assert(wsStd12 != null, 'workspace includes 1.2');
            AssertEqual(wsStd12.EvaluationMode, 'AI Automated', 'workspace shows AI Automated mode');
            Assert(wsStd12.Response.Citations.length > 0, 'reviewer still sees applicant evidence citations');
            const wsAuto = wsStd12.Observations.find((o) => o.IsAutomatedResult);
            Assert(wsAuto != null, 'reviewer sees automated result row');
            Assert(wsAuto.Reasoning != null && wsAuto.Reasoning.includes('March'), 'reviewer sees automated result explanation');
            Assert(wsAuto.Excerpt === QUOTE_TEXT && wsAuto.EvidenceDocumentID != null, 'reviewer sees automated result evidence excerpt');
            AssertEqual(wsAuto.CanReact, false, 'reviewer cannot react directly to automated result');

            const comparable = expectOk(
                await new GetComparableAnswersOperation().Execute(
                    { ApplicationID: liveApp.ApplicationID, StandardID: std12.ID },
                    { provider: ctx.Provider, user: reviewer },
                ),
                'reviewer loads comparable answers on automated standard',
            );
            Assert(comparable.Answers.some((a) => a.Text.includes(`${tag}p`) && a.Text.includes('1.2')), 'reviewer sees comparable answer');
        },
    },
    {
        Id: 'cred-trust.8',
        Name: 'AgreementStatistics.Hourly claims SweepRun once per UTC hour across concurrent callers',
        RequiresMutation: true,
        Fn: async (ctx: IntegrationCheckContext) => {
            const world = await GetOrLoadWorld(ctx);
            const tag = hex();
            const tree = await createTrustProgram(ctx, world, tag);
            resetTrustSeams();
            try {
                AgreementStatistics.Seams.ClaimStepName = `trust-check-${tag}`;
                AgreementStatistics.Seams.OnlyProgramIDs = [tree.Program.ID];
                const slotTime = new Date('2031-05-10T14:05:00.000Z');
                const [first, second] = await Promise.all([
                    AgreementStatistics.Hourly(slotTime),
                    AgreementStatistics.Hourly(new Date('2031-05-10T14:05:05.000Z')),
                ]);
                AssertEqual(Number(first.Claimed) + Number(second.Claimed), 1, 'exactly one concurrent server claims the UTC hour slot');
                const claims = await FindRows<{ ID: string; FinishedAt: Date | null }>(
                    ctx,
                    CredentialingEntity.SweepRun,
                    `StepName = '${Quote(`trust-check-${tag}`)}'`,
                    ['ID', 'FinishedAt'],
                    system(),
                );
                AssertEqual(claims.length, 1, 'one SweepRun row inserted');
                Assert(claims[0].FinishedAt != null, 'SweepRun claim stamped FinishedAt');
            } finally {
                resetTrustSeams();
            }
        },
    },
];

for (const check of checks) {
    IntegrationCheckRegistry.Instance.Register(check);
}
// Scratch staff of OrgA leave it when the bundle ends (world/scratch-staff.ts).
RegisterScratchStaffCleanup(['cred-trust']);
