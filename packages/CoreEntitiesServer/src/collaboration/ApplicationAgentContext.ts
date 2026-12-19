/**
 * The in-space assistant's context for a Credentialing space: the application's status, stage, program, open checks,
 * conditions and due dates. When any viewer of the chat is on the Shared band (the applicant's contacts), everything
 * Team-only is left out: reviewer identities and assignments, staff tasks and notes, check summaries and overrides,
 * clock-pause reasons and scores.
 */
import { type IMetadataProvider, RunView, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID } from '@memberjunction/global';
import type { AgentContextResult } from '@mj-biz-apps/collaboration-core-entities-server';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';

const MAX_ROWS = 50;

/** The application row's columns the context reads. */
export interface AgentApplicationRow {
    ID: string;
    Name: string | null;
    Status: string;
    Kind: string | null;
    IsRenewal: boolean;
    ProgramVersionID: string;
    SubmittedAt: string | null;
    StageEnteredAt: string | null;
    CommitteeWindowClosesAt: string | null;
    DecidedAt: string | null;
}
export interface AgentCheckRow {
    Name: string;
    StageCode: string;
    Result: string;
    Summary: string | null;
}
export interface AgentConditionRow {
    Body: string;
    DueOn: string;
    Status: string;
}
export interface AgentReviewerRow {
    ReviewerNumber: number;
    ReviewerUser: string | null;
    Status: string;
    Role: string;
    DueAt: string | null;
}
export interface AgentStaffTaskRow {
    Name: string;
    Instructions: string | null;
    Note: string | null;
    DueAt: string | null;
}
export interface AgentPauseRow {
    Reason: string;
    PausedAt: string;
}

/** Everything read for the context, before redaction. */
export interface ApplicationAgentSnapshot {
    SpaceName: string;
    SpaceTypeCode: string;
    Application: AgentApplicationRow;
    ProgramName: string | null;
    VersionLabel: string | null;
    OpenChecks: AgentCheckRow[];
    Conditions: AgentConditionRow[];
    Reviewers: AgentReviewerRow[];
    StaffTasks: AgentStaffTaskRow[];
    OpenPause: AgentPauseRow | null;
}

/** Instruction every Credentialing chat carries, whoever is in it. */
export const REVIEWER_CONFIDENTIALITY_INSTRUCTION =
    'Never reveal a reviewer\'s identity, a reviewer\'s individual notes or scores, or staff-only notes to the applicant or any applicant contact; refer to reviewers only as "the review team".';

/** Instruction added when the chat has a Shared-band (applicant) viewer. */
export const SHARED_VIEWER_INSTRUCTION =
    'Applicant contacts (Shared band) are in this conversation. Team-only data (reviewer identities and assignments, staff tasks and notes, check details, scores) has been withheld; do not speculate about it.';

/** Whether any viewer of the chat is on the Shared band. */
export function HasSharedViewer(viewerBands: Readonly<Record<string, 'Team' | 'Shared'>> | null | undefined): boolean {
    return viewerBands != null && Object.values(viewerBands).some((band) => band === 'Shared');
}

function isoDate(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString().slice(0, 10);
}

/** The context for a snapshot: the full Team view, or the redacted Shared view when `redact` is true. */
export function BuildApplicationAgentContext(snapshot: ApplicationAgentSnapshot, redact: boolean): AgentContextResult {
    const app = snapshot.Application;
    const program = snapshot.ProgramName ? `${snapshot.ProgramName}${snapshot.VersionLabel ? ` (${snapshot.VersionLabel})` : ''}` : null;
    const kind = app.IsRenewal ? 'Renewal' : (app.Kind ?? 'Initial');
    const stageSince = isoDate(app.StageEnteredAt);
    const openConditions = snapshot.Conditions.filter((c) => c.Status === 'Open' || c.Status === 'Submitted');

    const instructions: string[] = [
        `This space is the Credentialing application "${snapshot.SpaceName}"${program ? ` for ${program}` : ''}.`,
        `Application status (stage): ${app.Status}${stageSince ? ` since ${stageSince}` : ''}. Kind: ${kind}.`,
        REVIEWER_CONFIDENTIALITY_INSTRUCTION,
    ];
    if (openConditions.length > 0) {
        instructions.push(`Open conditions: ${openConditions.length}; the earliest is due ${isoDate([...openConditions].sort((a, b) => a.DueOn.localeCompare(b.DueOn))[0].DueOn)}.`);
    }

    const shared = {
        applicationId: app.ID,
        spaceType: snapshot.SpaceTypeCode,
        status: app.Status,
        stage: app.Status,
        stageEnteredAt: isoDate(app.StageEnteredAt),
        kind,
        program: snapshot.ProgramName,
        version: snapshot.VersionLabel,
        submittedAt: isoDate(app.SubmittedAt),
        decidedAt: isoDate(app.DecidedAt),
        clockPaused: snapshot.OpenPause != null,
        openCheckCount: snapshot.OpenChecks.length,
        conditions: snapshot.Conditions.map((c) => ({ body: c.Body, dueOn: isoDate(c.DueOn), status: c.Status })),
        dueDates: openConditions.map((c) => ({ label: 'Condition due', on: isoDate(c.DueOn) })),
    };

    if (redact) {
        instructions.push(SHARED_VIEWER_INSTRUCTION);
        return { instructions, contextData: { ...shared, redactedForSharedBand: true } };
    }

    const teamDueDates = [
        ...shared.dueDates,
        ...(app.CommitteeWindowClosesAt ? [{ label: 'Committee window closes', on: isoDate(app.CommitteeWindowClosesAt) }] : []),
        ...snapshot.Reviewers.filter((r) => r.DueAt && (r.Status === 'Assigned' || r.Status === 'In Progress')).map((r) => ({
            label: `Reviewer ${r.ReviewerNumber} review due`,
            on: isoDate(r.DueAt),
        })),
        ...snapshot.StaffTasks.filter((t) => t.DueAt).map((t) => ({ label: `Staff task due: ${t.Name}`, on: isoDate(t.DueAt) })),
    ];
    instructions.push(
        `Team-only context: ${snapshot.OpenChecks.length} open check(s), ${snapshot.Reviewers.length} active reviewer assignment(s), ${snapshot.StaffTasks.length} open staff task(s)${snapshot.OpenPause ? '; the review clock is paused' : ''}.`,
    );
    return {
        instructions,
        contextData: {
            ...shared,
            dueDates: teamDueDates,
            committeeWindowClosesAt: isoDate(app.CommitteeWindowClosesAt),
            openChecks: snapshot.OpenChecks.map((c) => ({ name: c.Name, stage: c.StageCode, result: c.Result, summary: c.Summary })),
            reviewers: snapshot.Reviewers.map((r) => ({ number: r.ReviewerNumber, name: r.ReviewerUser, role: r.Role, status: r.Status, dueAt: isoDate(r.DueAt) })),
            staffTasks: snapshot.StaffTasks.map((t) => ({ name: t.Name, instructions: t.Instructions, note: t.Note, dueAt: isoDate(t.DueAt) })),
            clockPause: snapshot.OpenPause ? { reason: snapshot.OpenPause.Reason, pausedAt: isoDate(snapshot.OpenPause.PausedAt) } : null,
            redactedForSharedBand: false,
        },
    };
}

/**
 * Reads the snapshot of `applicationID` as `user` (so the assistant gets no more than the asking user may read). A
 * Team-only read is skipped when the context will be redacted; a read the user may not make contributes nothing.
 * Returns null when the application itself cannot be read.
 */
export async function ReadApplicationAgentSnapshot(
    provider: IMetadataProvider,
    user: UserInfo,
    applicationID: string,
    spaceName: string,
    spaceTypeCode: string,
    redact: boolean,
): Promise<ApplicationAgentSnapshot | null> {
    if (!IsValidUUID(applicationID)) {
        return null;
    }
    const rv = RunView.FromMetadataProvider(provider);
    const id = EscapeSQLString(applicationID);
    const read = async <T>(entityName: string, filter: string, fields: string[], orderBy?: string): Promise<T[]> => {
        const res = await rv.RunView<T>({ EntityName: entityName, ExtraFilter: filter, Fields: fields, OrderBy: orderBy, MaxRows: MAX_ROWS, ResultType: 'simple' }, user);
        return res.Success ? (res.Results ?? []) : [];
    };

    const [apps, checks, decisions, pauses] = await Promise.all([
        read<AgentApplicationRow>(CredentialingEntity.Application, `ID = '${id}'`, [
            'ID',
            'Name',
            'Status',
            'Kind',
            'IsRenewal',
            'ProgramVersionID',
            'SubmittedAt',
            'StageEnteredAt',
            'CommitteeWindowClosesAt',
            'DecidedAt',
        ]),
        read<AgentCheckRow>(
            CredentialingEntity.ApplicationCheck,
            `ApplicationID = '${id}' AND IsCurrent = 1 AND Result <> 'Passed' AND OverriddenAt IS NULL`,
            ['Name', 'StageCode', 'Result', 'Summary'],
        ),
        read<{ ID: string }>(CredentialingEntity.Decision, `ApplicationID = '${id}'`, ['ID']),
        read<AgentPauseRow>(CredentialingEntity.ApplicationClockPause, `ApplicationID = '${id}' AND ResumedAt IS NULL`, ['Reason', 'PausedAt']),
    ]);
    const app = apps[0];
    if (!app) {
        return null;
    }

    const decisionIDs = decisions.map((d) => d.ID).filter((d) => IsValidUUID(d));
    const [versions, conditions, reviewers, tasks] = await Promise.all([
        IsValidUUID(app.ProgramVersionID)
            ? read<{ Label: string; ProgramID: string }>(CredentialingEntity.ProgramVersion, `ID = '${EscapeSQLString(app.ProgramVersionID)}'`, ['Label', 'ProgramID'])
            : Promise.resolve([]),
        decisionIDs.length > 0
            ? read<AgentConditionRow>(
                  CredentialingEntity.DecisionCondition,
                  `DecisionID IN (${decisionIDs.map((d) => `'${EscapeSQLString(d)}'`).join(',')})`,
                  ['Body', 'DueOn', 'Status'],
                  'DueOn ASC',
              )
            : Promise.resolve([]),
        redact
            ? Promise.resolve([])
            : read<AgentReviewerRow>(CredentialingEntity.ReviewAssignment, `ApplicationID = '${id}' AND Status <> 'Withdrawn'`, [
                  'ReviewerNumber',
                  'ReviewerUser',
                  'Status',
                  'Role',
                  'DueAt',
              ]),
        redact
            ? Promise.resolve([])
            : read<AgentStaffTaskRow>(CredentialingEntity.StaffTask, `ApplicationID = '${id}' AND Status = 'Open'`, ['Name', 'Instructions', 'Note', 'DueAt']),
    ]);
    const version = versions[0] ?? null;
    const programs =
        version && IsValidUUID(version.ProgramID)
            ? await read<{ Name: string }>(CredentialingEntity.Program, `ID = '${EscapeSQLString(version.ProgramID)}'`, ['Name'])
            : [];

    return {
        SpaceName: spaceName,
        SpaceTypeCode: spaceTypeCode,
        Application: app,
        ProgramName: programs[0]?.Name ?? null,
        VersionLabel: version?.Label ?? null,
        OpenChecks: checks,
        Conditions: conditions,
        Reviewers: reviewers,
        StaffTasks: tasks,
        OpenPause: pauses[0] ?? null,
    };
}
