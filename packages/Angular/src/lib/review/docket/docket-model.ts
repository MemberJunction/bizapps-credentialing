import {
    CommitteeWindowRules,
    type DocketRow,
    type MessageView,
    type ObjectionStatus,
} from '@mj-biz-apps/credentialing-core';

/** Badge tone mapped to an objection status. */
export type DocketTone = 'warning' | 'neutral';

/**
 * Formats a `NotesForCommittee` message body as a blockquote ready to insert into a conversation draft.
 */
export function FormatQuoteBody(note: MessageView): string {
    const lines = note.Body.split(/\r?\n/).map((line) => `> ${line}`);
    return `> ${note.AuthorLabel} wrote:\n${lines.join('\n')}\n\n`;
}

/**
 * Returns true when a committee member may raise an objection on this docket row at `now`.
 */
export function CanRaiseObjectionForRow(row: DocketRow, now: Date = new Date()): boolean {
    return CommitteeWindowRules.CanRaiseObjection({
        ApplicationStatus: row.Status,
        IsCommitteeMember: true,
        Now: now,
        ClosesAt: row.WindowClosesAt ? new Date(row.WindowClosesAt) : null,
        Note: 'placeholder',
    }).Allowed;
}

/**
 * Formats an ISO timestamp for the committee window close date in UTC.
 */
export function FormatWindowClosesAt(iso: string | null): string {
    if (!iso) {
        return 'No window date set';
    }
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
        return iso;
    }
    const yyyy = parsed.getUTCFullYear();
    const mm = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(parsed.getUTCDate()).padStart(2, '0');
    const hh = String(parsed.getUTCHours()).padStart(2, '0');
    const min = String(parsed.getUTCMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${min} UTC`;
}

/**
 * Maps an objection status to its badge tone.
 */
export function ObjectionStatusTone(status: ObjectionStatus): DocketTone {
    return status === 'Open' ? 'warning' : 'neutral';
}

/**
 * Returns the panel-vote badge label for a docket row when the version uses `Panel Vote` mode,
 * or `null` for `Passive Window` versions.
 */
export function PanelVoteBadgeLabel(row: DocketRow): string | null {
    if (row.DecisionMode !== 'Panel Vote') {
        return null;
    }
    if (row.PanelVoteStatus == null) {
        return 'Panel vote pending';
    }
    if (row.PanelVoteStatus === 'Open') {
        return 'Panel vote open';
    }
    return `Panel vote: ${row.PanelVoteStatus}`;
}
