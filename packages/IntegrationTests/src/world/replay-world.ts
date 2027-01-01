import type { BaseEntity, IMetadataProvider, UserInfo } from '@memberjunction/core';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingReviewObservationEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, Quote, RequireSave } from '../wire.js';
import { GetApplicantWorldWriter, type ApplicantWorldScope } from './applicant-world.js';
import type { ProgramTree, ProgramTreeSpec } from './program-tree.js';
import { SAMPLE_LINEAGE } from './sample-import.js';
import type { WorldCommittee, WorldOrganization } from './world.js';

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';

/** The world's replay program (review plan Task 17): two historical applications with past reviewers' comments. */
export const REPLAY_PROGRAM_NAME = 'Sample Replay Program';

/** One imported comment of a past reviewer on a standard. */
export interface HistoricalComment {
    Code: string;
    Body: string;
}

/** A historical application to write: the subject, its confirmed answers and the past reviewers' comments. */
export interface HistoricalApplicationSpec {
    Program: ProgramTree;
    AccreditingOrganizationID: string;
    DisplayName: string;
    /** The confirmed answer to each standard, by code; a standard not named gets a generic answer. */
    Answers: Readonly<Record<string, string>>;
    Comments: readonly HistoricalComment[];
    DecidedAt: Date;
}

/** A written historical application. */
export interface HistoricalApplication {
    ApplicationID: string;
    SubjectID: string;
    /** The imported human observations, by standard code (in the order written). */
    CommentIDs: Readonly<Record<string, string[]>>;
}

/** How a historical application is written: one transaction admitted as operation writes, as `User`. */
export interface HistoryWriter {
    User: UserInfo;
    Run<T>(provider: IMetadataProvider, work: (scope: ApplicantWorldScope) => Promise<T>): Promise<T>;
}

/** The replay world: the program and its two historical applications. Read-only to checks. */
export interface WorldReplay {
    One: HistoricalApplication;
    Two: HistoricalApplication;
}

/** The address on record for a historical subject (no account is made for it). */
export function HistoricalEmail(displayName: string): string {
    return `history.${displayName.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '')}@example.test`;
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

/**
 * The world's replay program: version `2026`, three standards (`R.1`, `R.2` with past comments; `R.3` without),
 * with fixed lineage keys so the sample import bundle (`sample-import/bundle.json`) answers them.
 */
export function ReplayProgramSpec(org: WorldOrganization, committee: WorldCommittee): ProgramTreeSpec {
    return {
        AccreditingOrganizationID: org.ID,
        Program: { Name: REPLAY_PROGRAM_NAME, ProgramType: 'Recognition', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: 'SRX' },
        Version: { Label: '2026', CommitteeID: committee.ID },
        Sections: [
            {
                Number: 'R',
                Name: 'Practice records',
                Sequence: 1,
                Standards: [
                    { Code: 'R.1', Statement: 'The practice keeps a written incident log reviewed every quarter.', ResponseType: 'Narrative', LineageKey: SAMPLE_LINEAGE['R.1'], Sequence: 1 },
                    { Code: 'R.2', Statement: 'Every staff member completes safety training each year.', ResponseType: 'Narrative', LineageKey: SAMPLE_LINEAGE['R.2'], Sequence: 2 },
                    { Code: 'R.3', Statement: 'The practice publishes its complaints procedure.', ResponseType: 'Narrative', LineageKey: SAMPLE_LINEAGE['R.3'], Sequence: 3 },
                ],
            },
        ],
        DocumentRequirements: [],
    };
}

/**
 * Writes one historical application in one transaction (review plan Task 17; Task 18's importer later
 * produces the same shape): a person and a subject with no contact, a `Decided` application flagged
 * `IsHistorical`, a confirmed answer to every standard, and the past reviewers' comments as imported
 * human observations (Internal, `IsImported`). No world persona is attached to any of it.
 */
export async function WriteHistoricalApplication(ctx: IntegrationCheckContext, writer: HistoryWriter, spec: HistoricalApplicationSpec): Promise<HistoricalApplication> {
    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
    const [first, ...rest] = spec.DisplayName.split(' ');
    person.FirstName = first;
    person.LastName = rest.join(' ') || first;
    person.Email = HistoricalEmail(spec.DisplayName);
    await RequireSave(person, `person of ${spec.DisplayName}`);
    const standards = spec.Program.Sections.flatMap((s) => s.Standards);
    return writer.Run(ctx.Provider, async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, writer.User);
        subject.AccreditingOrganizationID = spec.AccreditingOrganizationID;
        subject.SubjectType = 'Person';
        subject.DisplayName = spec.DisplayName;
        subject.PrimaryEmail = person.Email;
        subject.Status = 'Active';
        subject.PartyEntityID = ctx.Provider.EntityByName(PEOPLE_ENTITY)!.ID;
        subject.PartyRecordID = person.ID;
        await scope.Save(subject);

        const application = await newRecord<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, writer.User);
        application.SubjectID = subject.ID;
        application.ProgramVersionID = spec.Program.Version.ID;
        application.Status = 'Decided';
        application.IsHistorical = true;
        application.SubmittedAt = new Date(spec.DecidedAt.getTime() - 60 * 86_400_000);
        application.StageEnteredAt = spec.DecidedAt;
        application.DecidedAt = spec.DecidedAt;
        await scope.Save(application);

        for (const standard of standards) {
            const response = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, writer.User);
            response.ApplicationID = application.ID;
            response.StandardID = standard.ID;
            response.SubjectID = subject.ID;
            response.Status = 'Confirmed';
            response.AuthorType = 'Human';
            response.ResponseText = spec.Answers[standard.Code] ?? `${standard.Code}: confirmed answer.`;
            response.SelfAssessment = 'Met';
            response.ConfirmedAt = new Date(spec.DecidedAt.getTime() - 61 * 86_400_000);
            await scope.Save(response);
        }

        const commentIDs: Record<string, string[]> = {};
        for (const comment of spec.Comments) {
            const standard = standards.find((s) => s.Code === comment.Code);
            Assert(standard != null, `standard ${comment.Code} of ${spec.Program.Program.Name}`);
            const row = await newRecord<mjBizAppsCredentialingReviewObservationEntity>(ctx, CredentialingEntity.ReviewObservation, writer.User);
            row.ApplicationID = application.ID;
            row.SubjectID = subject.ID;
            row.StandardID = standard.ID;
            row.AuthorType = 'Human';
            row.AuthorUserID = null;
            row.ObservationType = 'Comment';
            row.Severity = 'Medium';
            row.Body = comment.Body;
            row.Lane = 'Internal';
            row.Status = 'Open';
            row.IsImported = true;
            row.IsSuperseded = false;
            await scope.Save(row);
            (commentIDs[comment.Code] ??= []).push(row.ID);
        }
        return { ApplicationID: application.ID, SubjectID: subject.ID, CommentIDs: commentIDs };
    });
}

/** The specification of the world's two historical applications on {@link REPLAY_PROGRAM_NAME}. */
function worldHistory(program: ProgramTree, orgID: string): HistoricalApplicationSpec[] {
    return [
        {
            Program: program,
            AccreditingOrganizationID: orgID,
            DisplayName: 'Sample Historical Practice One',
            DecidedAt: new Date('2025-06-30T00:00:00Z'),
            Answers: {
                'R.1': 'We keep an incident log in a spreadsheet. It was last reviewed two years ago.',
                'R.2': 'Most staff completed safety training last year; two new hires have not yet.',
                'R.3': 'Our complaints procedure is on our website.',
            },
            Comments: [
                { Code: 'R.1', Body: 'The log has not been reviewed every quarter; the last review was two years ago.' },
                { Code: 'R.2', Body: 'Two staff members have no safety training on record.' },
            ],
        },
        {
            Program: program,
            AccreditingOrganizationID: orgID,
            DisplayName: 'Sample Historical Practice Two',
            DecidedAt: new Date('2025-09-30T00:00:00Z'),
            Answers: {
                'R.1': 'Incidents are discussed at staff meetings when they happen.',
                'R.2': 'All staff completed safety training in March of this year.',
                'R.3': 'The complaints procedure is printed on the back of every invoice.',
            },
            Comments: [{ Code: 'R.1', Body: 'There is no written incident log; incidents are only discussed verbally.' }],
        },
    ];
}

/** Finds a world historical application written earlier (by subject name); null when it does not exist yet. */
async function findHistorical(ctx: IntegrationCheckContext, spec: HistoricalApplicationSpec): Promise<HistoricalApplication | null> {
    const apps = await FindRows<{ ID: string; SubjectID: string }>(
        ctx,
        CredentialingEntity.Application,
        `IsHistorical = 1 AND ProgramVersionID = '${Quote(spec.Program.Version.ID)}' AND SubjectID IN (SELECT s.ID FROM [__mj_BizAppsCredentialing].[vwSubjects] s WHERE s.DisplayName = '${Quote(spec.DisplayName)}' AND s.AccreditingOrganizationID = '${Quote(spec.AccreditingOrganizationID)}')`,
        ['ID', 'SubjectID'],
    );
    if (apps.length === 0) {
        return null;
    }
    Assert(apps.length === 1, `exactly one historical application of ${spec.DisplayName}`);
    const comments = await FindRows<{ ID: string; StandardID: string }>(
        ctx,
        CredentialingEntity.ReviewObservation,
        `ApplicationID = '${Quote(apps[0].ID)}' AND IsImported = 1 AND AuthorType = 'Human'`,
        ['ID', 'StandardID'],
    );
    const codeOf = new Map(spec.Program.Sections.flatMap((s) => s.Standards).map((s) => [s.ID.toLowerCase(), s.Code]));
    const commentIDs: Record<string, string[]> = {};
    for (const comment of comments) {
        (commentIDs[codeOf.get(comment.StandardID.toLowerCase()) ?? '?'] ??= []).push(comment.ID);
    }
    Assert(comments.length === spec.Comments.length, `${spec.DisplayName} carries its ${spec.Comments.length} imported comment(s)`);
    return { ApplicationID: apps[0].ID, SubjectID: apps[0].SubjectID, CommentIDs: commentIDs };
}

/**
 * The replay world (review plan Task 17): two historical, decided applications on `Sample Replay
 * Program` with confirmed answers and past reviewers' comments on `R.1` (both) and `R.2` (one); `R.3`
 * has none, so an evaluation leaves it `Not measured`. Written once on the server transport; a later
 * load finds it.
 */
export async function EnsureReplayWorld(ctx: IntegrationCheckContext, program: ProgramTree, org: WorldOrganization): Promise<WorldReplay> {
    const specs = worldHistory(program, org.ID);
    const found: HistoricalApplication[] = [];
    for (const spec of specs) {
        const existing = await findHistorical(ctx, spec);
        if (existing != null) {
            found.push(existing);
            continue;
        }
        const writer = GetApplicantWorldWriter();
        if (writer == null) {
            throw new Error(
                `The replay world (${spec.DisplayName}) is written only on the server transport: run ` +
                    `MJ_INTEGRATION_TEST=1 RUN_MUTATION_TESTS=1 corepack pnpm mj test run --name "CRD-31 - Replay" first.`,
            );
        }
        found.push(await WriteHistoricalApplication(ctx, { User: writer.WriterUser(), Run: (provider, work) => writer.Run(provider, work) }, spec));
    }
    return { One: found[0], Two: found[1] };
}
