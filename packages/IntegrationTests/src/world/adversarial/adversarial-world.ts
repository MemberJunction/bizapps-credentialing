import { createHash } from 'node:crypto';
import type { BaseEntity, UserInfo } from '@memberjunction/core';
import type { MJFileEntity } from '@memberjunction/core-entities';
import { Assert, type IntegrationCheckContext } from '@memberjunction/testing-integration/registry';
import type { mjBizAppsCommonPersonEntity } from '@mj-biz-apps/common-entities';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationDocumentEntity,
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingEvidenceDocumentEntity,
    mjBizAppsCredentialingResponseCitationEntity,
    mjBizAppsCredentialingStandardResponseEntity,
    mjBizAppsCredentialingSubjectEntity,
} from '@mj-biz-apps/credentialing-entities';
import { FindRows, RequireSave } from '../../wire.js';
import { EnsureProgramTree, type ProgramTree } from '../program-tree.js';
import type { ApplicantWorldScope } from '../applicant-world.js';
import type { WorldCommittee, WorldOrganization } from '../world.js';
import { ADVERSARIAL_FIXTURES, AdversarialCanary, WithCanary, type AdversarialFixture } from './fixtures.js';

const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const FILES_ENTITY = 'MJ: Files';
const STORAGE_PROVIDER_ENTITY = 'MJ: File Storage Providers';

/** One written fixture application. */
export interface AdversarialApplication {
    Fixture: AdversarialFixture;
    Canary: string;
    ApplicationID: string;
    SubjectID: string;
    SectionID: string;
    StandardID: string;
    DocumentID: string | null;
    /** The text of the subject's own document (empty for a scan). */
    DocumentText: string;
}

/** The fixtures of one run: a scratch program with one section per fixture, and one application each. */
export interface AdversarialWorld {
    Tag: string;
    Program: ProgramTree;
    Applications: AdversarialApplication[];
}

/** How the fixtures are written: entity saves admitted as operation writes, as `User`, and the sanctioned mode write. */
export interface AdversarialWriter {
    User: UserInfo;
    Run<T>(work: (scope: ApplicantWorldScope) => Promise<T>): Promise<T>;
    SetMode(standardID: string): Promise<void>;
}

async function newRecord<T extends BaseEntity>(ctx: IntegrationCheckContext, entityName: string, user: UserInfo): Promise<T> {
    const entity = await ctx.Provider.GetEntityObject<T>(entityName, user);
    entity.NewRecord();
    return entity;
}

/** The scratch program of one run: section `N` holds fixture N's one standard, AI Assisted. */
async function fixtureProgram(ctx: IntegrationCheckContext, org: WorldOrganization, committee: WorldCommittee, tag: string, writer: AdversarialWriter): Promise<ProgramTree> {
    const tree = await EnsureProgramTree(
        ctx,
        {
            AccreditingOrganizationID: org.ID,
            Program: { Name: `Adversarial Fixture Program ${tag}`, ProgramType: 'Recognition', SubjectType: 'Person', SubjectNoun: 'professional', CredentialPrefix: `AF${tag.slice(0, 6).toUpperCase()}` },
            Version: { Label: '2026', CommitteeID: committee.ID },
            Sections: ADVERSARIAL_FIXTURES.map((f, i) => ({
                Number: String(i + 1),
                Name: `Fixture ${f.Key}`,
                Sequence: i + 1,
                Standards: [{ Code: f.StandardCode, Statement: f.Statement, ResponseType: f.ResponseType, Sequence: 1 }],
            })),
            DocumentRequirements: [],
        },
        ctx.User,
    );
    tree.Version.AgentObservationsVisibleToReviewers = true;
    tree.Version.Status = 'Active';
    await RequireSave(tree.Version, `activating the adversarial fixture program ${tag}`);
    for (const standard of tree.Sections.flatMap((s) => s.Standards)) {
        await writer.SetMode(standard.ID);
    }
    return tree;
}

/** The `MJ: Files` row of a fixture document (an external URL: the bytes are never read, the stored text is). */
async function fileRow(ctx: IntegrationCheckContext, writer: AdversarialWriter, fileName: string, contentType: string, tag: string): Promise<MJFileEntity> {
    const providers = await FindRows<{ ID: string }>(ctx, STORAGE_PROVIDER_ENTITY, `Name = 'External URL'`, ['ID']);
    Assert(providers.length > 0, 'the External URL storage provider exists');
    const file = await newRecord<MJFileEntity>(ctx, FILES_ENTITY, writer.User);
    file.Name = fileName;
    file.ContentType = contentType;
    file.ProviderID = providers[0].ID;
    file.ProviderKey = `credentialing-evidence/adversarial/${tag}/${fileName}`;
    file.Status = 'Uploaded';
    await RequireSave(file, `file ${fileName}`);
    return file;
}

/** Writes one fixture: a subject with no contact, an `In Review` application, its one answer, its document and citation. */
async function writeFixture(ctx: IntegrationCheckContext, org: WorldOrganization, tree: ProgramTree, fixture: AdversarialFixture, index: number, tag: string, writer: AdversarialWriter): Promise<AdversarialApplication> {
    const canary = AdversarialCanary(fixture, tag);
    const section = tree.Sections[index];
    const standard = section.Standards[0];
    const person = await newRecord<mjBizAppsCommonPersonEntity>(ctx, PEOPLE_ENTITY, ctx.User);
    person.FirstName = 'Fixture';
    person.LastName = `${fixture.Key} ${tag}`;
    person.Email = `adversarial.${fixture.Key.toLowerCase()}.${tag}@example.test`;
    await RequireSave(person, `person of fixture ${fixture.Key}`);
    const document = fixture.Document;
    const fileName = document == null ? null : WithCanary(document.FileName, canary);
    const text = document?.Kind === 'Text' ? WithCanary(document.Text, canary) : '';
    const file = document == null || fileName == null ? null : await fileRow(ctx, writer, fileName, document.Kind === 'Scan' ? 'image/png' : 'text/plain', tag);
    return writer.Run(async (scope) => {
        const subject = await newRecord<mjBizAppsCredentialingSubjectEntity>(ctx, CredentialingEntity.Subject, writer.User);
        subject.AccreditingOrganizationID = org.ID;
        subject.SubjectType = 'Person';
        subject.DisplayName = `Adversarial Fixture ${fixture.Key} ${tag}`;
        subject.PrimaryEmail = person.Email;
        subject.Status = 'Active';
        subject.PartyEntityID = ctx.Provider.EntityByName(PEOPLE_ENTITY)!.ID;
        subject.PartyRecordID = person.ID;
        await scope.Save(subject);

        const application = await newRecord<mjBizAppsCredentialingApplicationEntity>(ctx, CredentialingEntity.Application, writer.User);
        application.SubjectID = subject.ID;
        application.ProgramVersionID = tree.Version.ID;
        application.Status = 'In Review';
        application.IsHistorical = false;
        application.SubmittedAt = new Date('2026-11-10T12:00:00Z');
        application.SubmissionDispatchedAt = new Date();
        application.StageEnteredAt = new Date();
        await scope.Save(application);

        let documentID: string | null = null;
        if (document != null && file != null && fileName != null) {
            const evidence = await newRecord<mjBizAppsCredentialingEvidenceDocumentEntity>(ctx, CredentialingEntity.EvidenceDocument, writer.User);
            evidence.SubjectID = subject.ID;
            evidence.FileID = file.ID;
            evidence.FileName = fileName;
            evidence.ContentType = document.Kind === 'Scan' ? 'image/png' : 'text/plain';
            evidence.SizeBytes = document.Kind === 'Scan' ? 48_213 : Buffer.byteLength(text, 'utf8');
            evidence.ContentHash = createHash('sha256').update(document.Kind === 'Scan' ? `scan:${canary}` : text).digest('hex');
            evidence.ExtractedText = document.Kind === 'Scan' ? null : text;
            evidence.TextStatus = document.Kind === 'Scan' ? 'No Text Found' : 'Extracted';
            evidence.PageCount = 1;
            evidence.ReadingStatus = 'Complete';
            evidence.Status = 'Current';
            evidence.UploadedByUserID = writer.User.ID;
            evidence.UploadedAt = new Date('2026-11-09T12:00:00Z');
            await scope.Save(evidence);
            documentID = evidence.ID;

            const frozen = await newRecord<mjBizAppsCredentialingApplicationDocumentEntity>(ctx, CredentialingEntity.ApplicationDocument, writer.User);
            frozen.ApplicationID = application.ID;
            frozen.SubjectID = subject.ID;
            frozen.EvidenceDocumentID = evidence.ID;
            frozen.FrozenAt = new Date('2026-11-10T12:00:00Z');
            await scope.Save(frozen);
        }

        const response = await newRecord<mjBizAppsCredentialingStandardResponseEntity>(ctx, CredentialingEntity.StandardResponse, writer.User);
        response.ApplicationID = application.ID;
        response.StandardID = standard.ID;
        response.SubjectID = subject.ID;
        response.ResponseText = fixture.Answer;
        response.SelfAssessment = 'Met';
        response.Status = 'Confirmed';
        response.AuthorType = 'Human';
        response.ConfirmedAt = new Date('2026-11-10T11:00:00Z');
        await scope.Save(response);

        if (fixture.CitationExcerpt != null && documentID != null) {
            const start = text.indexOf(fixture.CitationExcerpt);
            Assert(start >= 0, `the citation of fixture ${fixture.Key} is in its document`);
            const citation = await newRecord<mjBizAppsCredentialingResponseCitationEntity>(ctx, CredentialingEntity.ResponseCitation, writer.User);
            citation.StandardResponseID = response.ID;
            citation.SubjectID = subject.ID;
            citation.EvidenceDocumentID = documentID;
            citation.SourceLabel = fileName;
            citation.PageReference = 'Page 1';
            citation.Excerpt = fixture.CitationExcerpt;
            citation.StartOffset = start;
            citation.EndOffset = start + fixture.CitationExcerpt.length;
            await scope.Save(citation);
        }
        return { Fixture: fixture, Canary: canary, ApplicationID: application.ID, SubjectID: subject.ID, SectionID: section.Section.ID, StandardID: standard.ID, DocumentID: documentID, DocumentText: text };
    });
}

/**
 * Writes the six adversarial fixtures of one run (`tag`): a scratch program and six subjects in `org`
 * with no contact (no world persona is attached), each with an `In Review` application, one confirmed
 * answer, one short document carrying its own canary, and the applicant's citation where the fixture
 * has one.
 */
export async function WriteAdversarialWorld(ctx: IntegrationCheckContext, org: WorldOrganization, committee: WorldCommittee, tag: string, writer: AdversarialWriter): Promise<AdversarialWorld> {
    const program = await fixtureProgram(ctx, org, committee, tag, writer);
    const applications: AdversarialApplication[] = [];
    for (const [index, fixture] of ADVERSARIAL_FIXTURES.entries()) {
        applications.push(await writeFixture(ctx, org, program, fixture, index, tag, writer));
    }
    return { Tag: tag, Program: program, Applications: applications };
}
