import { LogError, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { BaseSingleton } from '@memberjunction/global';
import type {
    AgentVerdict,
    ReplayVerdict,
    CREDENTIALING_APPLICANT_ROLE,
    CREDENTIALING_COMMITTEE_ROLE,
    CREDENTIALING_REVIEWER_ROLE,
    IntakeMode,
    NotificationPriority,
    NotificationTarget,
    ResponseType,
} from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingApplicationEntity,
    mjBizAppsCredentialingDecisionEntity,
} from '@mj-biz-apps/credentialing-entities';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import type { ContextPacket } from '../review/ContextPacket.js';

/**
 * The registry of what `packages/Server` provides to the operations and the background queue of this
 * package: everything that needs `@memberjunction/server`, storage, document parsing, AI or
 * notifications. This package keeps its present dependencies; the server package registers the real
 * implementations at start, and tests register fixtures. Operations and the queue reach a service
 * only through this registry.
 *
 * Each interface below is specified by the plan task that implements it: the provider factory and the
 * invitation issuer by Task 4, the store and the text extractor by Task 7, the recognizer and the
 * reader by Task 9, the notifier by Task 11.
 */

/**
 * Fresh providers for work that has no request behind it. Each has its own transaction state and
 * shares the server's connection pool; `Release` drops that state again (MJ's
 * `CreateIsolatedProvider` / `ReleaseIndependentInstance`, mj/packages/MJServer/src/isolatedProvider.ts).
 */
export interface IsolatedProviderFactory {
    Create(): Promise<IMetadataProvider>;
    Release(provider: IMetadataProvider): Promise<void>;
}

/** The three external credentialing roles a magic-link invitation may grant. */
export type ExternalCredentialingRole =
    | typeof CREDENTIALING_APPLICANT_ROLE
    | typeof CREDENTIALING_REVIEWER_ROLE
    | typeof CREDENTIALING_COMMITTEE_ROLE;

/** Issues sign-in links; the role and the application are fixed inside the implementation (Task 4). */
export interface InvitationIssuer {
    IssueApplicantLink(email: string): Promise<{ EmailSent: boolean; InvitationUrl: string | null; ExpiresAt: Date }>;
    IssueRoleLink?(email: string, role: ExternalCredentialingRole): Promise<{ EmailSent: boolean; InvitationUrl: string | null; ExpiresAt: Date }>;
}

/** The text of an uploaded file, as the extractor found it (Task 7). */
export type ExtractedText =
    | { Status: 'Extracted' | 'Truncated'; Text: string; PageCount: number | null; Note: string | null }
    | { Status: 'Awaiting Recognition'; Text: null; PageCount: number | null; Note: string }
    | { Status: 'No Text Found' | 'Could Not Read'; Text: null; PageCount: number | null; Note: string };

/** The kinds of file the extractor reads. */
export type ExtractableKind = 'Pdf' | 'Word' | 'Spreadsheet' | 'Text' | 'Image';

/** Reads the text layer of an uploaded file; never throws, never takes longer than its time limit (Task 7). */
export interface TextExtractor {
    Extract(kind: ExtractableKind, bytes: Buffer): Promise<ExtractedText>;
}

/** Stores evidence file bytes as the system user, on the configured account (Task 7). */
export interface EvidenceStore {
    Put(bytes: Buffer, fileName: string, contentType: string): Promise<{ FileID: string }>;
    Get(fileID: string): Promise<Buffer>;
    /** Deletes the object and its `MJ: Files` row; best effort. */
    Remove(fileID: string): Promise<void>;
    RemoveOrphans(olderThanMinutes: number, referencedFileIDs: (candidateIDs: string[]) => Promise<Set<string>>): Promise<number>;
    /**
     * Stores a signed decision's letter under its own object prefix (`LETTER_OBJECT_PREFIX`), which the
     * evidence orphan pass never lists (review plan Task 14).
     */
    PutLetter(bytes: Buffer, fileName: string): Promise<{ FileID: string }>;
    /** Reads a letter this store wrote; throws for any file that is not a letter of the account. */
    GetLetter(fileID: string): Promise<Buffer>;
    /** Deletes a letter object and its `MJ: Files` row; best effort, never throws. */
    RemoveLetter(fileID: string): Promise<void>;
    /**
     * Removes each letter file created before `createdBefore` that `referencedFileIDs` does not name
     * (a stop between storing a letter and recording it, or a failed removal); returns how many.
     */
    RemoveLetterOrphans(createdBefore: Date, referencedFileIDs: (candidateIDs: string[]) => Promise<Set<string>>): Promise<number>;
}

/**
 * What text recognition of a scan gave (Task 9). `Truncated` is true when the transcription was cut
 * at the stored-text limit; `Unreadable` means the model answered but found no text; `CouldNotRun`
 * means it cannot run on this server as configured (no model or credential, the prompt not set up, a
 * file the assistant does not read), so retrying will not help until an administrator acts;
 * `Failed` means a run was attempted and failed in a way a retry can cure (a rate limit, a timeout,
 * a vendor or transport error), so the queue retries it.
 */
export type RecognitionResult =
    | { Kind: 'Recognized'; Text: string; PageCount: number | null; Truncated: boolean; PromptRunID: string | null }
    | { Kind: 'Unreadable'; PromptRunID: string | null }
    | { Kind: 'CouldNotRun'; Reason: string }
    | { Kind: 'Failed'; Reason: string };

/** Recognizes the text of a scanned PDF or an image (Task 9). */
export interface TextRecognizer {
    Recognize(file: { Bytes: Buffer; ContentType: string; FileName: string }, contextUser: UserInfo): Promise<RecognitionResult>;
}

/** One document read for one standard (Task 9). */
export interface ReadingRequest {
    Document: { ID: string; FileName: string; Text: string };
    Standard: { ID: string; Code: string; Statement: string; Guidance: string | null; EvidenceHint: string | null; IntakeMode: 'Locate' | 'Prefill' };
}

/**
 * What reading one document for one standard gave (Task 9). `CouldNotRun` and `Failed` mean what they
 * mean in {@link RecognitionResult}: no model or setup on this server, versus a failure a retry can cure.
 */
export type ReadingResult =
    | { Kind: 'Found'; Value: string; Excerpt: string; PageReference: string | null; HeadingPath: string | null; Confidence: number; Reasoning: string; PromptRunID: string | null }
    | { Kind: 'NothingFound'; PromptRunID: string | null }
    | { Kind: 'CouldNotRun'; Reason: string }
    | { Kind: 'Failed'; Reason: string };

/** Reads a document for evidence of one standard (Task 9). */
export interface EvidenceReader {
    Read(request: ReadingRequest, contextUser: UserInfo): Promise<ReadingResult>;
}

/** Optional Edge 10 Unified Inbox metadata forwarded when sending a notification. */
export interface NotifierSendOptions {
    Priority?: NotificationPriority;
    NeedsAction?: boolean;
    ResourceEntityName?: string;
    SourceApplicationID?: string;
}

/**
 * Delivers one notification to one user through the platform (review plan Task 11). Only the
 * notification outbox calls it (`Notifications.Deliver`); a failure throws, and the outbox records it
 * and tries again. `typeName` is the full `MJ: User Notification Types` name; `target` is the screen
 * and records the notification opens.
 */
export interface Notifier {
    Send(
        userID: string,
        typeName: string,
        title: string,
        body: string,
        target: NotificationTarget,
        options?: NotifierSendOptions,
    ): Promise<void>;
    /**
     * Drops whatever the notifier (or the platform under it) still holds in this process of the
     * notifications it sent. The outbox calls it after every page it delivers and when a pass ends,
     * so a long delivery never grows the server's memory per notification. Optional; never throws.
     */
    Release?(): void;
    /**
     * Stamps `ActionCompletedAt` on open `MJ: User Notifications` rows for a resolved domain record.
     * Optional; best-effort and never throws.
     */
    StampActionCompleted?(
        resourceRecordId: string,
        notificationTypeName?: string | readonly string[],
        contextUser?: UserInfo,
        userId?: string,
    ): Promise<number>;
}

/**
 * What the Standards Reviewer answered for one standard (plan Task 8). A verdict answer carries no
 * severity, type or lane: those come only from `ObservationRules.Route`. `Excerpt` is located by the
 * queue in the cited document's stored text (`ExcerptLocator`), never trusted as an offset.
 * `CouldNotRun` and `Failed` mean what they mean in {@link RecognitionResult}.
 */
export type ReviewerAnswer =
    | {
          Kind: 'Verdict';
          Verdict: AgentVerdict;
          Body: string;
          Reasoning: string;
          Confidence: number;
          BoardAction: boolean;
          Excerpt: string | null;
          DocumentID: string | null;
          PromptRunID: string | null;
      }
    | { Kind: 'CouldNotRun'; Reason: string }
    | { Kind: 'Failed'; Reason: string };

/** What the application summary prompt gave. */
export type SummaryAnswer = { Kind: 'Summary'; Text: string; PromptRunID: string | null } | { Kind: 'CouldNotRun' | 'Failed'; Reason: string };

/**
 * What a replay evaluation pins of the reviewer (review plan Task 17, FR-15.6): the reviewer prompt's
 * composed template as stored, and its model list in priority order (`<model>@<priority>`). Hashed
 * with the version ID into `EvaluationRun.ConfigurationHash`.
 */
export interface ReviewerConfiguration {
    Template: string;
    Models: string[];
}

/** Reviews one standard's context packet, and summarizes a run's findings (plan Task 8). */
export interface StandardsReviewer {
    Review(packet: ContextPacket, contextUser: UserInfo): Promise<ReviewerAnswer>;
    Summarize(findings: readonly string[], program: ContextPacket['Program'], contextUser: UserInfo): Promise<SummaryAnswer>;
    /**
     * The reviewer's configuration as an evaluation pins it; null when the reviewer is not set up on this
     * server. A reviewer without it cannot be evaluated (`StartEvaluation` refuses).
     */
    Configuration?(contextUser: UserInfo): Promise<ReviewerConfiguration | null>;
}

/** What the replay judge answered for one pair (review plan Task 17). `CouldNotRun` and `Failed` mean what they mean in {@link RecognitionResult}. */
export type ReplayJudgeAnswer = { Verdict: ReplayVerdict; PromptRunID: string | null } | { Kind: 'CouldNotRun' | 'Failed'; Reason: string };

/**
 * Compares one finding the assistant wrote on a historical application with one comment a past
 * reviewer wrote on the same standard (review plan Task 17, FR-15.6). Answers only a verdict from the
 * set, never wording; runs on a different model than the reviewer it judges.
 */
export interface ReplayJudge {
    Compare(agent: string, human: string, standard: { Statement: string }, contextUser: UserInfo): Promise<ReplayJudgeAnswer>;
}

/** One standard proposed from an uploaded handbook before version comparison. */
export interface HandbookProposalStandard {
    Code: string;
    Statement: string;
    Guidance: string | null;
    ResponseType: ResponseType;
    IntakeMode: IntakeMode;
    EvidenceHint: string | null;
}

/** One section proposed from an uploaded handbook. */
export interface HandbookProposalSection {
    Number: string;
    Name: string;
    Standards: HandbookProposalStandard[];
}

/** Request to parse a handbook's extracted text into proposed sections and standards (review plan Task 19). */
export interface HandbookReaderRequest {
    Program: { Name: string; OrganizationName: string; SubjectNoun: string; ProgramType: string };
    FileName: string;
    Text: string;
}

/** Result of reading a handbook with `Credentialing: Handbook Reader`. */
export type HandbookReaderResult =
    | { Kind: 'Proposed'; Sections: HandbookProposalSection[]; NotUsed: string[]; PromptRunID: string | null }
    | { Kind: 'CouldNotRun' | 'Failed'; Reason: string };

/** Reads extracted handbook text and proposes sections and standards without writing anything (review plan Task 19, FR-2.8). */
export interface HandbookReader {
    Read(request: HandbookReaderRequest, contextUser: UserInfo): Promise<HandbookReaderResult>;
}

/** Result returned by {@link EquivalenceJudge.SameFact} (plan Task 10). */
export type EquivalenceResult =
    | { Same: boolean; Confidence: number; PromptRunID: string | null }
    | { Kind: 'CouldNotRun' | 'Failed'; Reason: string };

/** Compares a confirmed answer against instance data when deterministic comparison needs judgement (plan Task 10). */
export interface EquivalenceJudge {
    SameFact(a: string, b: string, standard: { Statement: string }, contextUser: UserInfo): Promise<EquivalenceResult>;
}

/** One message of the conversation a reply is composed from, labelled as its lane's readers see it (never a name). */
export interface ReplyPacketMessage {
    AuthorLabel: string;
    Body: string;
    CreatedAt: string;
}

/**
 * What the assistant is given to answer a mention (review plan Task 11): only rows of the addressed
 * lane. In the applicant lane, only the rows the applicant can read and the applicant's own answer.
 */
export interface ReplyPacket {
    Lane: 'Internal' | 'With Applicant';
    Program: ContextPacket['Program'];
    /** The standard whose conversation it is; null for the application's own conversation. */
    Standard: { Code: string; Statement: string; Guidance: string | null } | null;
    /** The answer to that standard (the applicant's own, in the applicant lane); null when there is none. */
    Answer: string | null;
    Messages: ReplyPacketMessage[];
    /** The message that addressed the assistant. */
    Question: string;
}

/** What the reply prompt gave. `CouldNotRun` and `Failed` mean what they mean in {@link RecognitionResult}. */
export type ReplyAnswer = { Kind: 'Reply'; Text: string; PromptRunID: string | null } | { Kind: 'CouldNotRun' | 'Failed'; Reason: string };

/** Composes the assistant's reply in a conversation (review plan Task 11). */
export interface ConversationReplier {
    Reply(packet: ReplyPacket, contextUser: UserInfo): Promise<ReplyAnswer>;
}

/** Actor performing the SendToExecutive transition (System sweep or staff member). */
export type SendToExecutiveActor = 'System' | { UserID: string };

/** Inputs passed to the registered `SendToExecutive` move (implemented by Task 13). */
export interface SendToExecutiveContext {
    Scope: OperationWriteScope;
    Provider: IMetadataProvider;
    SystemUser: UserInfo;
    /** Calling user when invoked by staff (for record ownership/audit); falls back to SystemUser. */
    ActingUser?: UserInfo;
    Application: mjBizAppsCredentialingApplicationEntity;
    Decision: mjBizAppsCredentialingDecisionEntity;
    Actor: SendToExecutiveActor;
    Now: Date;
}

/** Moves an application and its drafted decision to executive sign-off inside the caller's transaction. */
export type SendToExecutiveMove = (context: SendToExecutiveContext) => Promise<void>;

/** Renders plain-text organization templates with HTML auto-escaping off (plan Task 13). */
export interface TextTemplateService {
    Render(template: string, data: Record<string, unknown>): Promise<string>;
    PlaceholdersOf(template: string): readonly string[];
}

/** What a decision letter PDF prints (review plan Task 14): the letter text and the server-stamped signature. */
export interface LetterRenderInput {
    Text: string;
    OrganizationName: string;
    SignerName: string;
    SignerTitle: string;
    /** The signature date as printed (`Nov 18, 2026`, UTC). */
    SignedOn: string;
}

/** What a certificate PDF prints (review plan Task 14): its text from live state, and the status stamp for anything but Active. */
export interface CertificateRenderInput {
    Text: string;
    /** The certificate's title (`CredentialRules.CertificateTitle`), printed as a heading wherever the text holds it. */
    Title: string;
    Status: string;
    Watermark: string | null;
}

/** Renders letters and certificates (`PdfRenderer` in `@mj-biz-apps/credentialing-server`). */
export interface DocumentRenderer {
    RenderLetter(input: LetterRenderInput): Promise<Buffer>;
    RenderCertificate(input: CertificateRenderInput): Promise<Buffer>;
}

/**
 * Composes the outward URL of one of this app's routes (`ApiRouteLinks` in `@mj-biz-apps/credentialing-server`, over
 * MJ's `ApiRoute`), so a link handed to a browser or written into an export holds wherever the host mounts the API
 * (`MJAPI_BASE_PATH`, `MJAPI_PUBLIC_URL`).
 */
export interface PublicLinkResolver {
    /** The absolute URL of `subpath`, a path under the API root with a leading slash. */
    Absolute(subpath: string): Promise<string>;
}

/** Every service the registry holds, by name. */
export interface RegisteredServices {
    Providers: IsolatedProviderFactory;
    Invitations: InvitationIssuer;
    Store: EvidenceStore;
    Text: TextExtractor;
    Recognizer: TextRecognizer;
    Reader: EvidenceReader;
    Notifier: Notifier;
    /** The Standards Reviewer and the application summary (Task 8 of the review plan). */
    Reviewer: StandardsReviewer;
    /** Equivalence judge for free-text verification (Task 10 of the review plan). */
    EquivalenceJudge: EquivalenceJudge;
    /** The assistant's conversation replies (Task 11 of the review plan). */
    Replier: ConversationReplier;
    /** The replay judge of evaluations (Task 17 of the review plan). */
    ReplayJudge: ReplayJudge;
    /** Proposes sections and standards from extracted handbook text (Task 19 of the review plan). */
    HandbookReader: HandbookReader;
    /**
     * Called after an evidence upload has committed, with the new document's ID: the reading queue
     * registers itself here (Task 9) so a new document is read without waiting for the next sweep.
     * Optional: with nothing registered, a stored document simply waits for the sweep.
     */
    OnEvidenceStored: (documentID: string) => void;
    /**
     * Called after the reading queue committed a document's reading, with the subject's ID: the prefill
     * runner registers itself here (Task 10) so a reading drafts answers with no call from the browser.
     * Optional: with nothing registered, nothing runs. Awaited by the queue; a failure is logged there
     * and the hook is run again for that subject by the queue's next sweep.
     */
    OnReadingCommitted: (subjectID: string) => Promise<void>;
    /**
     * Moves a committee application with a drafted decision to executive sign-off (Task 13 fills
     * `DecisionMoves.SendToExecutive`; until then `CommitteeWindow.AdvanceDue` counts it as waiting).
     */
    SendToExecutive: SendToExecutiveMove;
    /** Plain-text template rendering and placeholder analysis over `@memberjunction/templates` (Task 13). */
    Templates: TextTemplateService;
    /** Letter and certificate PDFs (Task 14 of the review plan). */
    Documents: DocumentRenderer;
    /** Outward URLs of this app's routes. Optional: with nothing registered, a link stays the path under the API root. */
    Links: PublicLinkResolver;
}

/**
 * One step of the reading queue's sweep that another part of the app contributes (Task 11 adds the
 * redispatch of submissions). `Phase` places it around the queue's own steps (requeue, orphan
 * removal, drain): `BeforeQueue` steps run first, `AfterQueue` steps last. Each step runs in its own
 * try/catch, so one failing never skips another.
 */
export interface SweepStep {
    Name: string;
    Phase: 'BeforeQueue' | 'AfterQueue';
    /** `atBoot` is true for the sweep that runs once after the server starts. */
    Run: (atBoot: boolean) => Promise<void>;
}

/** The sentence a getter throws for a service nobody registered. */
export function ServiceNotRegisteredReason(name: keyof RegisteredServices): string {
    return `The ${name} service is not registered on this server.`;
}

/**
 * The process-wide store behind {@link CredentialingServices}. A `BaseSingleton`, so a second loaded
 * copy of this module still shares one registry (mj CLAUDE.md, "Use BaseSingleton for all singletons").
 */
class ServiceStore extends BaseSingleton<ServiceStore> {
    public Services: Partial<RegisteredServices> = {};
    public SweepSteps: SweepStep[] = [];
    /** Called after every registration, by name (a second listener under one name replaces the first). */
    public Listeners = new Map<string, () => void>();

    protected constructor() {
        super();
    }

    public static get Instance(): ServiceStore {
        return super.getInstance<ServiceStore>();
    }
}

/** The service registry. */
export class CredentialingServices {
    /** Registers `services`; a later registration of a service replaces the earlier one (tests register fixtures). */
    public static Register(services: Partial<RegisteredServices>): void {
        const store = ServiceStore.Instance;
        store.Services = { ...store.Services, ...services };
        for (const [name, listener] of store.Listeners) {
            try {
                listener();
            } catch (err: unknown) {
                LogError(`CredentialingServices: the "${name}" registration listener failed: ${err instanceof Error ? err.message : String(err)}`);
            }
        }
    }

    /**
     * Calls `listener` after every later {@link Register}, under `name` (registering a name again replaces its
     * listener): background work that may start only once its services exist (`QueueHandlerGate`) waits on it.
     */
    public static OnRegistered(name: string, listener: () => void): void {
        ServiceStore.Instance.Listeners.set(name, listener);
    }

    /** Whether a service is registered (for code that runs only where it is, such as background work). */
    public static IsRegistered(name: keyof RegisteredServices): boolean {
        return ServiceStore.Instance.Services[name] != null;
    }

    public static get Providers(): IsolatedProviderFactory {
        return CredentialingServices.get('Providers');
    }

    public static get Invitations(): InvitationIssuer {
        return CredentialingServices.get('Invitations');
    }

    public static get Store(): EvidenceStore {
        return CredentialingServices.get('Store');
    }

    public static get Text(): TextExtractor {
        return CredentialingServices.get('Text');
    }

    public static get Recognizer(): TextRecognizer {
        return CredentialingServices.get('Recognizer');
    }

    public static get Reader(): EvidenceReader {
        return CredentialingServices.get('Reader');
    }

    public static get Notifier(): Notifier {
        return CredentialingServices.get('Notifier');
    }

    public static get Reviewer(): StandardsReviewer {
        return CredentialingServices.get('Reviewer');
    }

    public static get EquivalenceJudge(): EquivalenceJudge {
        return CredentialingServices.get('EquivalenceJudge');
    }

    public static get Replier(): ConversationReplier {
        return CredentialingServices.get('Replier');
    }

    public static get ReplayJudge(): ReplayJudge {
        return CredentialingServices.get('ReplayJudge');
    }

    public static get HandbookReader(): HandbookReader {
        return CredentialingServices.get('HandbookReader');
    }

    public static get Templates(): TextTemplateService {
        return CredentialingServices.get('Templates');
    }

    public static get Documents(): DocumentRenderer {
        return CredentialingServices.get('Documents');
    }

    /**
     * The outward URL of `subpath` (a path under the API root, such as a credential's verification path): absolute
     * where the server registered its link resolver, the path itself where none is registered (unit tests).
     */
    public static async PublicLink(subpath: string): Promise<string> {
        const links = ServiceStore.Instance.Services.Links;
        return links != null ? links.Absolute(subpath) : subpath;
    }

    /** The registered `SendToExecutive` move, or null until Task 13 registers it. */
    public static SendToExecutiveHook(): SendToExecutiveMove | null {
        return ServiceStore.Instance.Services.SendToExecutive ?? null;
    }

    /** Adds a sweep step; a step of the same name replaces the earlier one, so registering twice is harmless. */
    public static AddSweepStep(step: SweepStep): void {
        const store = ServiceStore.Instance;
        store.SweepSteps = [...store.SweepSteps.filter((s) => s.Name !== step.Name), step];
    }

    /** The registered sweep steps, in registration order. */
    public static get SweepSteps(): readonly SweepStep[] {
        return ServiceStore.Instance.SweepSteps;
    }

    /**
     * Runs the registered {@link RegisteredServices.OnReadingCommitted} hook for `subjectID`. Nothing
     * registered is not an error. A hook that throws throws here: the reading queue, whose reading has
     * already committed, logs it and runs the hook again from its next sweep.
     */
    public static async RunReadingCommitted(subjectID: string): Promise<void> {
        const hook = ServiceStore.Instance.Services.OnReadingCommitted;
        if (hook == null) {
            return;
        }
        await hook(subjectID);
    }

    /**
     * Tells the registered {@link RegisteredServices.OnEvidenceStored} hook that a document was
     * stored. Fire and forget: nothing registered is not an error, and a hook that throws is logged
     * here, never thrown into the upload that has already committed.
     */
    public static NotifyEvidenceStored(documentID: string): void {
        const hook = ServiceStore.Instance.Services.OnEvidenceStored;
        if (hook == null) {
            return;
        }
        try {
            hook(documentID);
        } catch (err: unknown) {
            LogError(`The evidence-stored hook failed for document ${documentID}: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    /**
     * Runs one unit of background work on a provider of its own, created for this call by the
     * registered factory and released through it when the work settles (also when it throws). Two
     * calls never share a provider, so their transactions never nest and their application locks
     * exclude each other. Nothing else is released: not the global provider, not a provider the work
     * made itself.
     */
    public static async InBackground<T>(work: (provider: IMetadataProvider) => Promise<T>): Promise<T> {
        const factory = CredentialingServices.Providers;
        const provider = await factory.Create();
        try {
            return await work(provider);
        } finally {
            await factory.Release(provider);
        }
    }

    private static get<K extends keyof RegisteredServices>(name: K): NonNullable<Partial<RegisteredServices>[K]> {
        const service = ServiceStore.Instance.Services[name];
        if (service == null) {
            throw new Error(ServiceNotRegisteredReason(name));
        }
        return service;
    }
}
