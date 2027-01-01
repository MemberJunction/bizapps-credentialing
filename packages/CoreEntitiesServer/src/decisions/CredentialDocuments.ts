import { LogError, RunView, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    CredentialRules,
    LetterFrame,
    NOT_FOUND_REASON,
    type CredentialStatus,
    type ProgramType,
    type Standing,
} from '@mj-biz-apps/credentialing-core';
import { ReviewAccess } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import { CredentialAccess } from './CredentialSupport.js';
import { FormatLetterDate } from './DecisionSupport.js';

/** A rendered or stored document, ready to send. */
export interface CredentialDocument {
    Bytes: Buffer;
    FileName: string;
}

/** A decision's letter reference. */
interface LetterRow {
    ApplicationID: string;
    Status: string;
    LetterFileID: string | null;
}

/** What a certificate prints, read as the system user. */
interface CertificateRow {
    ID: string;
    SubjectID: string;
    ProgramID: string;
    IssuingApplicationID: string | null;
    CredentialNumber: string;
    VersionLabel: string;
    Status: CredentialStatus;
    Standing: Standing;
    IssuedOn: Date | string;
    ExpiresOn: Date | string;
}

interface ProgramRow {
    Name: string;
    ProgramType: ProgramType;
    AccreditingOrganizationID: string;
    AccreditingOrganization: string;
}

interface SubjectRow {
    DisplayName: string;
}

interface SignerRow {
    ProgramOutcomeID: string | null;
    SignerName: string | null;
    SignerTitle: string | null;
}

interface ProgramOutcomeLabelRow {
    ID: string;
    Label: string;
    Standing: Standing | null;
    IsActive: boolean | number;
}

interface TemplateRow {
    Body: string;
}

interface ScopeLabelRow {
    Label: string;
}

type Row = CertificateRow | ProgramRow | SubjectRow | SignerRow | ProgramOutcomeLabelRow | TemplateRow | LetterRow | ScopeLabelRow;

/**
 * The two documents a credential has (FR-12.5, review plan Task 14), with the authorization of the
 * routes that serve them:
 *
 * - **Letter** — the signed decision's stored PDF, never re-rendered. Served to a contact of the subject,
 *   staff of its organization, and the committee and signatory of its application (`ReviewAccess`
 *   standings `Applicant`, `Staff`, `Committee`, `Signatory`; reviewers never). A decision with no stored
 *   letter does not exist as far as the caller can tell.
 * - **Certificate** — rendered on every request from the credential's live state (the organization's
 *   `Certificate` template or `LetterFrame.DefaultCertificateTemplate`), stamped with the status word for
 *   anything but `Active`, and stored nowhere. Served to a contact of the subject or staff of its
 *   organization (`CredentialAccess`).
 *
 * Anything else refuses with `NOT_FOUND_REASON`, as a document that does not exist.
 */
export class CredentialDocuments {
    public static async Letter(decisionID: string, provider: IMetadataProvider, caller: UserInfo): Promise<CredentialDocument> {
        if (decisionID == null || !IsValidUUID(decisionID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const system = SystemUser.Get('Reading a decision letter for an authorized caller');
        const [rows] = await CredentialDocuments.read(provider, system, [
            { EntityName: CredentialingEntity.Decision, ExtraFilter: `ID = '${decisionID}'`, Fields: ['ApplicationID', 'Status', 'LetterFileID'] },
        ]);
        const decision = rows[0] as LetterRow | undefined;
        if (decision == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const access = await ReviewAccess.Application(decision.ApplicationID, provider, caller);
        ReviewAccess.Require(access, 'Applicant', 'Staff', 'Committee', 'Signatory');
        if (decision.Status !== 'Signed' || decision.LetterFileID == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const bytes = await CredentialingServices.Store.GetLetter(decision.LetterFileID);
        return { Bytes: bytes, FileName: `decision-letter-${decisionID.toLowerCase()}.pdf` };
    }

    public static async Certificate(credentialID: string, provider: IMetadataProvider, caller: UserInfo): Promise<CredentialDocument> {
        const standing = await CredentialAccess.Load(credentialID, provider, caller);
        const text = await CredentialDocuments.CertificateText(standing.Credential.ID, provider);
        const bytes = await CredentialingServices.Documents.RenderCertificate({
            Text: text.Text,
            Title: text.Title,
            Status: text.Status,
            Watermark: text.Status === 'Active' ? null : text.Status,
        });
        return { Bytes: bytes, FileName: `certificate-${text.CredentialNumber.replace(/[^A-Za-z0-9._-]/g, '_')}.pdf` };
    }

    /** The certificate's text from live state, through the organization's template (or the default one). */
    public static async CertificateText(credentialID: string, provider: IMetadataProvider): Promise<{ Text: string; Title: string; Status: CredentialStatus; CredentialNumber: string }> {
        const system = SystemUser.Get('Rendering a certificate from live credential state');
        const [credentials] = await CredentialDocuments.read(provider, system, [
            {
                EntityName: CredentialingEntity.Credential,
                ExtraFilter: `ID = '${credentialID}'`,
                Fields: ['ID', 'SubjectID', 'ProgramID', 'IssuingApplicationID', 'CredentialNumber', 'VersionLabel', 'Status', 'Standing', 'IssuedOn', 'ExpiresOn'],
            },
        ]);
        const credential = credentials[0] as CertificateRow | undefined;
        if (credential == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const [programs, subjects, signers, outcomes, scopes] = await CredentialDocuments.read(provider, system, [
            { EntityName: CredentialingEntity.Program, ExtraFilter: `ID = '${credential.ProgramID}'`, Fields: ['Name', 'ProgramType', 'AccreditingOrganizationID', 'AccreditingOrganization'] },
            { EntityName: CredentialingEntity.Subject, ExtraFilter: `ID = '${credential.SubjectID}'`, Fields: ['DisplayName'] },
            CredentialDocuments.signerParams(credential, provider),
            { EntityName: CredentialingEntity.ProgramOutcome, ExtraFilter: `ProgramID = '${credential.ProgramID}' AND Disposition = 'Approved'`, Fields: ['ID', 'Label', 'Standing', 'IsActive'], OrderBy: 'Sequence ASC' },
            { EntityName: CredentialingEntity.CredentialScope, ExtraFilter: `CredentialID = '${credential.ID}' AND RemovedOn IS NULL`, Fields: ['Label'], OrderBy: 'Label ASC, __mj_CreatedAt ASC' },
        ]);
        const program = programs[0] as ProgramRow | undefined;
        const subject = subjects[0] as SubjectRow | undefined;
        if (program == null || subject == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const signer = signers[0] as SignerRow | undefined;
        const scopeRows = scopes as ScopeLabelRow[];
        const coveredSitesText = scopeRows.length > 0 ? `Covered sites: ${scopeRows.map((s) => s.Label).join(', ')}` : '';
        const outcomeRows = outcomes as ProgramOutcomeLabelRow[];
        const standing = credential.Standing ?? 'Full';
        const decisionOutcome = signer?.ProgramOutcomeID != null
            ? outcomeRows.find((o) => UUIDsEqual(o.ID, signer.ProgramOutcomeID) && (o.Standing ?? 'Full') === standing)
            : undefined;
        const matchingOutcome =
            decisionOutcome ??
            outcomeRows.find((o) => (o.IsActive === true || o.IsActive === 1) && o.Standing === standing) ??
            outcomeRows.find((o) => o.Standing === standing);
        const standingLabel = matchingOutcome?.Label ?? CredentialRules.StandingLabel(program.ProgramType, standing);
        const standingLine = program.ProgramType === 'Accreditation' || standing !== 'Full' ? standingLabel : '';
        const [templates] = await CredentialDocuments.read(provider, system, [
            { EntityName: CredentialingEntity.OrganizationTemplate, ExtraFilter: `AccreditingOrganizationID = '${program.AccreditingOrganizationID}' AND Kind = 'Certificate'`, Fields: ['Body'] },
        ]);
        const template = (templates[0] as TemplateRow | undefined)?.Body ?? LetterFrame.DefaultCertificateTemplate;
        const rendered = await CredentialingServices.Templates.Render(template, {
            OrganizationName: program.AccreditingOrganization,
            SubjectName: subject.DisplayName,
            ProgramName: program.Name,
            OutcomeWord: standingLabel,
            CertificateTitle: CredentialRules.CertificateTitle(program.ProgramType),
            CredentialNumber: credential.CredentialNumber,
            VersionLabel: credential.VersionLabel,
            IssuedOn: FormatLetterDate(credential.IssuedOn),
            ExpiresOn: FormatLetterDate(credential.ExpiresOn),
            Status: credential.Status,
            Standing: standing,
            StandingLine: standingLine,
            CoveredSites: coveredSitesText,
            SignerName: signer?.SignerName ?? '',
            SignerTitle: signer?.SignerTitle ?? '',
        });
        return {
            Text: rendered.replace(/\n{3,}/g, '\n\n').trim(),
            Title: CredentialRules.CertificateTitle(program.ProgramType),
            Status: credential.Status,
            CredentialNumber: credential.CredentialNumber,
        };
    }

    /** The most recent signed, approving decision of the credential's issuing or renewal applications: who signed it. */
    private static signerParams(credential: CertificateRow, provider: IMetadataProvider): Omit<RunViewParams, 'ResultType'> {
        const applications = CredentialDocuments.view(CredentialingEntity.Application, provider);
        const cycles = CredentialDocuments.view(CredentialingEntity.Cycle, provider);
        const issuing = credential.IssuingApplicationID != null ? `'${credential.IssuingApplicationID}'` : 'NULL';
        return {
            EntityName: CredentialingEntity.Decision,
            ExtraFilter:
                `Status = 'Signed' AND Outcome = 'Approved' AND (ApplicationID = ${issuing} OR ApplicationID IN ` +
                `(SELECT a.ID FROM ${applications} a INNER JOIN ${cycles} c ON a.CycleID = c.ID WHERE c.CredentialID = '${credential.ID}'))`,
            Fields: ['ProgramOutcomeID', 'SignerName', 'SignerTitle'],
            OrderBy: 'SignedAt DESC',
            MaxRows: 1,
        };
    }

    private static async read(provider: IMetadataProvider, system: UserInfo, params: Array<Omit<RunViewParams, 'ResultType'>>): Promise<Row[][]> {
        const results = await RunView.FromMetadataProvider(provider).RunViews<Row>(
            params.map((p) => ({ IgnoreMaxRows: p.MaxRows == null, ...p, ResultType: 'simple', SkipTotalRowCount: true })),
            system,
        );
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            LogError(`CredentialDocuments: a read failed: ${failed.ErrorMessage ?? 'unknown error'}`);
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return results.map((r) => r.Results ?? []);
    }

    private static view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`CredentialDocuments needs the entity ${entityName}, and this server's metadata does not hold it.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
