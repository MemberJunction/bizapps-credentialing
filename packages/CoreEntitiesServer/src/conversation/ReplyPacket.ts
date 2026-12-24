import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type { ContextPacket } from '../review/ContextPacket.js';
import type { ReplyPacket, ReplyPacketMessage } from '../services/CredentialingServices.js';
import { IsoStringOrNull } from '../operations/PipelineSupport.js';
import {
    IsVisibleTo,
    MessageAuthorLabel,
    ReadAssignments,
    ReadConversation,
    ReadRows,
    ReviewerNumberMap,
    type MessageRow,
} from './ConversationSupport.js';

/** At most this many earlier messages reach the assistant (the most recent ones). */
export const REPLY_HISTORY_LIMIT = 30;

interface TriggerRow {
    ID: string;
    ApplicationID: string;
    StandardID: string | null;
    Lane: 'Internal' | 'With Applicant';
    Body: string;
    __mj_CreatedAt: Date | string;
}

interface ThreadRow {
    ID: string;
    StandardID: string | null;
    Lane: 'Internal' | 'With Applicant';
    ParentObservationID: string | null;
    AuthorType: 'Agent' | 'Human';
    AuthorUserID: string | null;
    AgentName: string | null;
    Body: string;
    __mj_CreatedAt: Date | string;
}

const THREAD_FIELDS = ['ID', 'StandardID', 'Lane', 'ParentObservationID', 'AuthorType', 'AuthorUserID', 'AgentName', 'Body', '__mj_CreatedAt'];

interface ProgramRow {
    Name: string;
    AccreditingOrganization: string | null;
    SubjectNoun: string;
    ProgramType: ContextPacket['Program']['ProgramType'];
}

interface StandardRow {
    Code: string;
    Statement: string;
    Guidance: string | null;
}

interface ResponseRow {
    ResponseText: string | null;
}

/**
 * Builds the packet a `Reply` run answers from (plan Task 11, FR-9.6, FR-10.4) — **composed only from
 * rows of the addressed lane**:
 *
 * - the trigger in the **applicant lane**: only the messages the applicant can read
 *   (`MessageRules.VisibleTo(…, 'Applicant')`), labelled as the applicant sees them (roles only), and
 *   the applicant's own answer to the standard; never an Internal row, a held, declined or released
 *   original, an observation, or a name;
 * - the trigger in the **Internal lane**: only Internal messages, labelled `Reviewer {n}`, `Staff`,
 *   `Assistant` (never a name), and the answer under review.
 *
 * Only messages written before the trigger are included, the most recent {@link REPLY_HISTORY_LIMIT}.
 * Read as the system user (the background queue has no caller).
 */
export class ReplyPacketBuilder {
    public static async Build(applicationID: string, triggerMessageID: string | null, provider: IMetadataProvider, system: UserInfo): Promise<ReplyPacket | null> {
        if (triggerMessageID == null || !IsValidUUID(triggerMessageID) || !IsValidUUID(applicationID)) {
            return null;
        }
        const [trigger] = await ReadRows<TriggerRow>(provider, system, {
            EntityName: CredentialingEntity.ReviewMessage,
            ExtraFilter: `ID = '${triggerMessageID}' AND ApplicationID = '${applicationID}'`,
            Fields: ['ID', 'ApplicationID', 'StandardID', 'Lane', 'Body', '__mj_CreatedAt'],
        });
        if (trigger == null) {
            return null;
        }
        const applications = ReplyPacketBuilder.view(CredentialingEntity.Application, provider);
        const versions = ReplyPacketBuilder.view(CredentialingEntity.ProgramVersion, provider);
        const app = `'${applicationID}'`;
        const [rows, assignments, programs, standards, responses] = await Promise.all([
            ReadConversation(provider, system, applicationID, trigger.StandardID),
            ReadAssignments(provider, system, applicationID),
            ReadRows<ProgramRow>(provider, system, {
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `ID IN (SELECT v.ProgramID FROM ${versions} v INNER JOIN ${applications} a ON a.ProgramVersionID = v.ID WHERE a.ID = ${app})`,
                Fields: ['Name', 'AccreditingOrganization', 'SubjectNoun', 'ProgramType'],
            }),
            trigger.StandardID == null
                ? Promise.resolve<StandardRow[]>([])
                : ReadRows<StandardRow>(provider, system, { EntityName: CredentialingEntity.Standard, ExtraFilter: `ID = '${trigger.StandardID}'`, Fields: ['Code', 'Statement', 'Guidance'] }),
            trigger.StandardID == null
                ? Promise.resolve<ResponseRow[]>([])
                : ReadRows<ResponseRow>(provider, system, {
                      EntityName: CredentialingEntity.StandardResponse,
                      ExtraFilter: `ApplicationID = ${app} AND StandardID = '${trigger.StandardID}'`,
                      Fields: ['ResponseText'],
                  }),
        ]);
        const program = programs[0];
        if (program == null) {
            return null;
        }
        const numbers = ReviewerNumberMap(assignments);
        const triggerAt = new Date(IsoStringOrNull(trigger.__mj_CreatedAt) ?? 0).getTime();
        const inLane = ReplyPacketBuilder.laneRows(rows, trigger.Lane).filter(
            (r) => !UUIDsEqual(r.ID, trigger.ID) && new Date(IsoStringOrNull(r.__mj_CreatedAt) ?? 0).getTime() <= triggerAt,
        );
        const viewer = trigger.Lane === 'With Applicant' ? 'Applicant' : 'Reviewer';
        const messages: ReplyPacketMessage[] = inLane.slice(-REPLY_HISTORY_LIMIT).map((r) => ({
            AuthorLabel: MessageAuthorLabel(r, viewer, numbers),
            Body: r.Body,
            CreatedAt: IsoStringOrNull(r.__mj_CreatedAt) ?? '',
        }));
        const standard = standards[0];
        const answer = responses[0]?.ResponseText?.trim();
        return {
            Lane: trigger.Lane,
            Program: { Name: program.Name, OrganizationName: program.AccreditingOrganization ?? '', SubjectNoun: program.SubjectNoun, ProgramType: program.ProgramType },
            Standard: standard == null ? null : { Code: standard.Code, Statement: standard.Statement, Guidance: standard.Guidance },
            Answer: answer != null && answer.length > 0 ? answer : null,
            Messages: messages,
            Question: trigger.Body,
        };
    }

    /**
     * The packet of a mention in a finding's thread: the thread's root and its current replies (the
     * Internal lane, where every thread a mention can start lives), labelled `Reviewer {n}`, `Staff` or
     * the agent's name, and the answer under review. Null when the thread is gone or is not Internal.
     */
    public static async BuildForThread(applicationID: string, triggerObservationID: string, provider: IMetadataProvider, system: UserInfo): Promise<ReplyPacket | null> {
        if (!IsValidUUID(triggerObservationID) || !IsValidUUID(applicationID)) {
            return null;
        }
        const [trigger] = await ReadRows<ThreadRow>(provider, system, {
            EntityName: CredentialingEntity.ReviewObservation,
            ExtraFilter: `ID = '${triggerObservationID}' AND ApplicationID = '${applicationID}'`,
            Fields: THREAD_FIELDS,
        });
        if (trigger == null || trigger.Lane !== 'Internal' || trigger.StandardID == null) {
            return null;
        }
        const rootID = trigger.ParentObservationID ?? trigger.ID;
        const applications = ReplyPacketBuilder.view(CredentialingEntity.Application, provider);
        const versions = ReplyPacketBuilder.view(CredentialingEntity.ProgramVersion, provider);
        const app = `'${applicationID}'`;
        const [thread, assignments, programs, standards, responses] = await Promise.all([
            ReadRows<ThreadRow>(provider, system, {
                EntityName: CredentialingEntity.ReviewObservation,
                ExtraFilter: `ApplicationID = ${app} AND Lane = 'Internal' AND IsSuperseded = 0 AND EvaluationRunID IS NULL AND (ID = '${rootID}' OR ParentObservationID = '${rootID}')`,
                Fields: THREAD_FIELDS,
                OrderBy: '__mj_CreatedAt ASC',
            }),
            ReadAssignments(provider, system, applicationID),
            ReadRows<ProgramRow>(provider, system, {
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `ID IN (SELECT v.ProgramID FROM ${versions} v INNER JOIN ${applications} a ON a.ProgramVersionID = v.ID WHERE a.ID = ${app})`,
                Fields: ['Name', 'AccreditingOrganization', 'SubjectNoun', 'ProgramType'],
            }),
            ReadRows<StandardRow>(provider, system, { EntityName: CredentialingEntity.Standard, ExtraFilter: `ID = '${trigger.StandardID}'`, Fields: ['Code', 'Statement', 'Guidance'] }),
            ReadRows<ResponseRow>(provider, system, {
                EntityName: CredentialingEntity.StandardResponse,
                ExtraFilter: `ApplicationID = ${app} AND StandardID = '${trigger.StandardID}'`,
                Fields: ['ResponseText'],
            }),
        ]);
        const program = programs[0];
        if (program == null) {
            return null;
        }
        const numbers = ReviewerNumberMap(assignments);
        const label = (row: ThreadRow): string => {
            if (row.AuthorType === 'Agent') {
                return row.AgentName?.trim() || 'Assistant';
            }
            const n = row.AuthorUserID != null ? numbers.get(row.AuthorUserID.toLowerCase()) : undefined;
            return n != null ? `Reviewer ${n}` : 'Staff';
        };
        const triggerAt = new Date(IsoStringOrNull(trigger.__mj_CreatedAt) ?? 0).getTime();
        const earlier = thread.filter((r) => !UUIDsEqual(r.ID, trigger.ID) && new Date(IsoStringOrNull(r.__mj_CreatedAt) ?? 0).getTime() <= triggerAt);
        const standard = standards[0];
        const answer = responses[0]?.ResponseText?.trim();
        return {
            Lane: 'Internal',
            Program: { Name: program.Name, OrganizationName: program.AccreditingOrganization ?? '', SubjectNoun: program.SubjectNoun, ProgramType: program.ProgramType },
            Standard: standard == null ? null : { Code: standard.Code, Statement: standard.Statement, Guidance: standard.Guidance },
            Answer: answer != null && answer.length > 0 ? answer : null,
            Messages: earlier.slice(-REPLY_HISTORY_LIMIT).map((r) => ({ AuthorLabel: label(r), Body: r.Body, CreatedAt: IsoStringOrNull(r.__mj_CreatedAt) ?? '' })),
            Question: trigger.Body,
        };
    }

    /** The rows of `lane` its readers see: in the applicant lane, only what the applicant can read. */
    public static laneRows(rows: readonly MessageRow[], lane: 'Internal' | 'With Applicant'): MessageRow[] {
        return lane === 'With Applicant' ? rows.filter((r) => IsVisibleTo(r, 'Applicant')) : rows.filter((r) => r.Lane === 'Internal');
    }

    private static view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`The reply packet needs the entity ${entityName}, and this server's metadata does not hold it.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
