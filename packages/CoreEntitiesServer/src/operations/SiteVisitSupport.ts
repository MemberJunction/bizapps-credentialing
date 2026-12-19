import { createHash } from 'node:crypto';
import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID } from '@memberjunction/global';
import { CredentialingEntity, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from './OperationSupport.js';

/** Minimal row returned when resolving a site visit to its parent application. */
export interface SiteVisitLookupRow {
    ID: string;
    ApplicationID: string;
    ReviewTeamID: string;
}

interface TeamReviewerRow {
    ReviewerUserID: string;
}

/**
 * Shared server helpers for site-visit operations: resolving a visit's parent application, reading
 * non-withdrawn team member user IDs for notifications, and computing a deterministic change key.
 */
export class SiteVisitSupport {
    /**
     * Resolves `siteVisitID` to its parent `ApplicationID` and `ReviewTeamID` as `user`, refusing
     * with `NOT_FOUND_REASON` when invalid or unreadable.
     */
    public static async LookupSiteVisit(
        siteVisitID: string | null | undefined,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<SiteVisitLookupRow> {
        if (siteVisitID == null || !IsValidUUID(siteVisitID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const lookupRes = await RunView.FromMetadataProvider(provider).RunView<SiteVisitLookupRow>(
            {
                EntityName: CredentialingEntity.SiteVisit,
                ExtraFilter: `ID = '${EscapeSQLString(siteVisitID)}'`,
                Fields: ['ID', 'ApplicationID', 'ReviewTeamID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!lookupRes.Success) {
            throw new Error(`Loading site visit failed: ${lookupRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [lookup] = lookupRes.Results ?? [];
        if (lookup == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return lookup;
    }

    /**
     * Loads the deduplicated user IDs of non-withdrawn reviewers assigned to `reviewTeamID` on
     * `applicationID`.
     */
    public static async LoadTeamMemberUserIDs(
        applicationID: string,
        reviewTeamID: string,
        provider: IMetadataProvider,
    ): Promise<string[]> {
        const system = SystemUser.Get('Loading site visit team members for notification');
        const res = await RunView.FromMetadataProvider(provider).RunView<TeamReviewerRow>(
            {
                EntityName: CredentialingEntity.ReviewAssignment,
                ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}' AND ReviewTeamID = '${EscapeSQLString(reviewTeamID)}' AND Status <> 'Withdrawn'`,
                Fields: ['ReviewerUserID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Loading site visit team members failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const seen = new Set<string>();
        const ids: string[] = [];
        for (const row of res.Results ?? []) {
            const key = row.ReviewerUserID.trim().toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                ids.push(row.ReviewerUserID);
            }
        }
        return ids;
    }

    /**
     * Computes a deterministic short digest for the site-visit fields so repeat identical saves do
     * not emit new notification keys while distinct updates each notify once.
     */
    public static ComputeChangeKey(fields: {
        StartsAt: Date;
        EndsAt: Date;
        Format: string;
        Location: string | null;
        Agenda: string | null;
        Status: string;
    }): string {
        const canonical = JSON.stringify([
            fields.StartsAt.toISOString(),
            fields.EndsAt.toISOString(),
            fields.Format,
            fields.Location ?? '',
            fields.Agenda ?? '',
            fields.Status,
        ]);
        return createHash('sha256').update(canonical).digest('hex').slice(0, 12);
    }
}
