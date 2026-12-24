import { LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, MJGlobal, UUIDsEqual } from '@memberjunction/global';
import {
    CredentialingEntity,
    NOT_FOUND_REASON,
    VISIT_INTERVIEW_TOPICS_UNAVAILABLE_REASON,
    type VisitInterviewStatus,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitInterviewEntity } from '@mj-biz-apps/credentialing-entities';
import { IMPORTED_RECORD_REASON } from '../guards/AppendOnly.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { ReviewAccess, type ReviewApplicationAccess, type Standing } from '../guards/ReviewAccess.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import {
    BaseVisitInterviewProvider,
    VISIT_INTERVIEW_PROVIDER_KEY,
    type VisitInterviewReading,
    type VisitInterviewResult,
} from './BaseVisitInterviewProvider.js';

/** Minimal row returned when resolving a site visit interview to its parent application and standard. */
export interface VisitInterviewLookupRow {
    ID: string;
    ApplicationID: string;
    ReviewTeamID: string;
    StandardID: string;
}

/** Caller standing and team scope granted for reading or marking staff interviews read. */
export interface VisitInterviewReadAccess {
    Access: ReviewApplicationAccess;
    Audience: 'Staff' | 'Reviewer';
    /** Null for Staff (all Site Visit teams of the application); the reviewer's Site Visit team ID for Reviewer. */
    ReviewTeamID: string | null;
}

/** Minimal section row for ordering standards consistently with the application screens. */
export interface VisitInterviewSectionOrderRow {
    ID: string;
    Number: string;
    Sequence: number;
}

/** Minimal standard row for ordering standards consistently with the application screens. */
export interface VisitInterviewStandardOrderRow {
    ID: string;
    SectionID: string;
    Code: string;
    IsEligibility: boolean | number;
    Sequence: number;
}

/** Test seam for {@link VisitInterviews}. */
export interface VisitInterviewSeams {
    /** Overrides the ClassFactory lookup (`null` simulates none registered). */
    OverrideProvider?: BaseVisitInterviewProvider | null;
}

/** Returns only the error's class name (never its message text, which might carry names, emails or links). */
export function ErrorClassName(err: unknown): string {
    if (err instanceof Error) {
        return err.constructor?.name || err.name || 'Error';
    }
    return typeof err;
}

/** Narrows an untrusted runtime value to a plain object record without type casts. */
export function IsUntrustedRecord(value: unknown): value is Record<string, unknown> {
    return value != null && typeof value === 'object';
}

/** Parses an untrusted ISO due-date input into a `Date`; non-strings and blanks yield an invalid `Date`. */
export function ParseDueAt(value: unknown): Date {
    if (typeof value !== 'string') {
        return new Date(Number.NaN);
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? new Date(trimmed) : new Date(Number.NaN);
}

/**
 * Server helpers for staff interviews on a site visit: provider lookup, cancellation inside a
 * locked transaction, post-commit link revocation, and live state readings.
 */
export class VisitInterviews {
    public static readonly Seams: VisitInterviewSeams = {};

    public static readonly PROVIDER_UNAVAILABLE_REASON = 'Staff interviews are not available here.';
    public static readonly NO_TOPIC_QUESTIONS_REASON = 'This standard has no staff interview questions set up.';
    public static readonly ONLY_OPEN_CANCEL_REASON = 'Only an open interview can be cancelled.';
    public static readonly RESULTS_UNAVAILABLE_REASON =
        'The interviews could not be read. Try again in a few minutes.';

    /** Resolves `applicationID` for a staff member of its organization, refusing everyone else and imported records. */
    public static async RequireStaff(
        applicationID: string,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ReviewApplicationAccess> {
        const access = await ReviewAccess.Application(applicationID, provider, user);
        ReviewAccess.Require(access, 'Staff');
        if (access.Application.IsHistorical) {
            OperationSupport.Refuse(IMPORTED_RECORD_REASON);
        }
        return access;
    }

    /** Locks the application of `initial` inside the caller's transaction and checks staff access again. */
    public static async LockForStaff(
        initial: ReviewApplicationAccess,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<ReviewApplicationAccess> {
        await AuthoringLock.ForSubject(initial.Subject.ID, provider, user);
        await AuthoringLock.ForApplication(initial.Application.ID, provider, user);
        return VisitInterviews.RequireStaff(initial.Application.ID, provider, user);
    }

    /**
     * Authorizes reading or marking staff interviews on `applicationID` before any interview rows
     * are returned:
     * - `Staff` standing (wins over `Reviewer` when a user holds both): every Site Visit team of
     *   the application;
     * - `Reviewer` standing: only `Assignment.ReviewTeamID`, only when that team is a `Site Visit`
     *   team of the application (active, complete, or dissolved) and `ConflictAttestedAt` is set;
     * - everyone else (or a reviewer whose team differs from `targetReviewTeamID`): `NOT_FOUND_REASON`.
     */
    public static async RequireReadAccess(
        applicationID: string,
        provider: IMetadataProvider,
        user: UserInfo,
        targetReviewTeamID?: string | null,
    ): Promise<VisitInterviewReadAccess> {
        const access = await ReviewAccess.Application(applicationID, provider, user);
        if (access.Standings.some((s) => s.Audience === 'Staff')) {
            return { Access: access, Audience: 'Staff', ReviewTeamID: null };
        }
        const reviewer = access.Standings.find(
            (s): s is Extract<Standing, { Audience: 'Reviewer' }> => s.Audience === 'Reviewer',
        );
        if (reviewer == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const reviewTeamID = reviewer.Assignment.ReviewTeamID;
        if (
            ParseDateOrNull(reviewer.Assignment.ConflictAttestedAt) == null ||
            reviewTeamID == null ||
            !IsValidUUID(reviewTeamID)
        ) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        if (targetReviewTeamID != null && !UUIDsEqual(reviewTeamID, targetReviewTeamID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const system = SystemUser.Get('Checking site visit team for staff interview access');
        const teamRes = await RunView.FromMetadataProvider(provider).RunView<{ ID: string; Kind: string }>(
            {
                EntityName: CredentialingEntity.ReviewTeam,
                ExtraFilter: `ID = '${EscapeSQLString(reviewTeamID)}' AND ApplicationID = '${EscapeSQLString(access.Application.ID)}'`,
                Fields: ['ID', 'Kind'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                BypassCache: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!teamRes.Success) {
            throw new Error(`Loading review team failed: ${teamRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [team] = teamRes.Results ?? [];
        if (team == null || team.Kind !== 'Site Visit') {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return { Access: access, Audience: 'Reviewer', ReviewTeamID: team.ID };
    }

    /**
     * Checks inside the caller's lock whether an attested visiting-team reviewer may post a new
     * review note on `standardID` outside their assigned sections: `standardID` belongs to
     * `versionID`, the reviewer has attested, their team is a `Site Visit` team of `applicationID`,
     * and that team has at least one non-cancelled staff interview on `standardID`.
     */
    public static async ReviewerMayNoteStandard(
        applicationID: string,
        versionID: string,
        standardID: string,
        standing: Extract<Standing, { Audience: 'Reviewer' }>,
        provider: IMetadataProvider,
    ): Promise<{ ID: string } | null> {
        if (!IsValidUUID(standardID)) {
            return null;
        }
        const reviewTeamID = standing.Assignment.ReviewTeamID;
        if (
            ParseDateOrNull(standing.Assignment.ConflictAttestedAt) == null ||
            reviewTeamID == null ||
            !IsValidUUID(reviewTeamID)
        ) {
            return null;
        }
        const system = SystemUser.Get('Checking visiting-team interview scope for review note');
        const [stdRes, teamRes, ivRes] = await RunView.FromMetadataProvider(provider).RunViews<unknown>(
            [
                {
                    EntityName: CredentialingEntity.Standard,
                    ExtraFilter: `ID = '${EscapeSQLString(standardID)}' AND ProgramVersionID = '${EscapeSQLString(versionID)}'`,
                    Fields: ['ID'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.ReviewTeam,
                    ExtraFilter: `ID = '${EscapeSQLString(reviewTeamID)}' AND ApplicationID = '${EscapeSQLString(applicationID)}' AND Kind = 'Site Visit'`,
                    Fields: ['ID'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
                {
                    EntityName: CredentialingEntity.SiteVisitInterview,
                    ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}' AND ReviewTeamID = '${EscapeSQLString(reviewTeamID)}' AND StandardID = '${EscapeSQLString(standardID)}' AND Status <> 'Cancelled'`,
                    Fields: ['ID'],
                    MaxRows: 1,
                    SkipTotalRowCount: true,
                    BypassCache: true,
                    ResultType: 'simple',
                },
            ],
            system,
        );
        if (!stdRes?.Success || !teamRes?.Success || !ivRes?.Success) {
            const msg = stdRes?.ErrorMessage || teamRes?.ErrorMessage || ivRes?.ErrorMessage || 'unknown error';
            throw new Error(`Checking visiting-team interview scope failed: ${msg}`);
        }
        const [std] = (stdRes.Results ?? []) as Array<{ ID: string }>;
        const [team] = (teamRes.Results ?? []) as Array<{ ID: string }>;
        const [iv] = (ivRes.Results ?? []) as Array<{ ID: string }>;
        return std != null && team != null && iv != null ? { ID: std.ID } : null;
    }

    /**
     * Orders standards using the same section and standard ordering as the application detail and
     * workspace screens (eligibility sections first, section sequence/number, eligibility standards
     * first, standard sequence/code).
     */
    public static OrderStandards<T extends VisitInterviewStandardOrderRow>(
        sections: readonly VisitInterviewSectionOrderRow[],
        standards: readonly T[],
    ): T[] {
        const standardsBySection = new Map<string, T[]>();
        const knownSections = new Set(sections.map((sec) => sec.ID.toLowerCase()));
        const orphans: T[] = [];
        for (const st of standards) {
            const secKey = st.SectionID.toLowerCase();
            if (!knownSections.has(secKey)) {
                orphans.push(st);
                continue;
            }
            const list = standardsBySection.get(secKey) ?? [];
            list.push(st);
            standardsBySection.set(secKey, list);
        }
        const compareStandards = (a: T, b: T): number => {
            if (Boolean(a.IsEligibility) !== Boolean(b.IsEligibility)) {
                return a.IsEligibility ? -1 : 1;
            }
            return a.Sequence - b.Sequence || a.Code.localeCompare(b.Code);
        };
        const orderedSections = sections.map((sec) => {
            const secStds = [...(standardsBySection.get(sec.ID.toLowerCase()) ?? [])].sort(compareStandards);
            return {
                Standards: secStds,
                HasEligibility: secStds.some((st) => Boolean(st.IsEligibility)),
                Sequence: sec.Sequence,
                Number: sec.Number,
            };
        });
        orderedSections.sort((a, b) => {
            if (a.HasEligibility !== b.HasEligibility) {
                return a.HasEligibility ? -1 : 1;
            }
            return a.Sequence - b.Sequence || a.Number.localeCompare(b.Number);
        });
        orphans.sort(compareStandards);
        return [...orderedSections.flatMap((entry) => entry.Standards), ...orphans];
    }

    /** Maps each lower-case standard ID to its 0-based display order index. */
    public static StandardOrderMap(
        sections: readonly VisitInterviewSectionOrderRow[],
        standards: readonly VisitInterviewStandardOrderRow[],
    ): Map<string, number> {
        const ordered = VisitInterviews.OrderStandards(sections, standards);
        return new Map(ordered.map((st, index) => [st.ID.toLowerCase(), index]));
    }

    /** Compares two interview views by standard display order, standard code, person name, then ID. */
    public static CompareViews(
        a: { StandardID: string; StandardCode: string; PersonName: string; SiteVisitInterviewID: string },
        b: { StandardID: string; StandardCode: string; PersonName: string; SiteVisitInterviewID: string },
        standardOrder: ReadonlyMap<string, number>,
    ): number {
        const orderA = standardOrder.get(a.StandardID.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
        const orderB = standardOrder.get(b.StandardID.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
        if (orderA !== orderB) {
            return orderA - orderB;
        }
        return (
            a.StandardCode.localeCompare(b.StandardCode) ||
            a.PersonName.localeCompare(b.PersonName) ||
            a.SiteVisitInterviewID.localeCompare(b.SiteVisitInterviewID)
        );
    }

    /** Looks up the registered {@link BaseVisitInterviewProvider}, or `null` when none is registered. */
    public static GetProvider(): BaseVisitInterviewProvider | null {
        if (VisitInterviews.Seams.OverrideProvider !== undefined) {
            return VisitInterviews.Seams.OverrideProvider;
        }
        const factory = MJGlobal.Instance.ClassFactory;
        return factory.GetRegistration(BaseVisitInterviewProvider, VISIT_INTERVIEW_PROVIDER_KEY) == null
            ? null
            : factory.CreateInstance<BaseVisitInterviewProvider>(
                  BaseVisitInterviewProvider,
                  VISIT_INTERVIEW_PROVIDER_KEY,
              );
    }

    /**
     * Resolves `interviewID` as `user`, refusing with `NOT_FOUND_REASON` when malformed or unreadable.
     */
    public static async LookupInterview(
        interviewID: unknown,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<VisitInterviewLookupRow> {
        if (typeof interviewID !== 'string' || !IsValidUUID(interviewID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const lookupRes = await RunView.FromMetadataProvider(provider).RunView<VisitInterviewLookupRow>(
            {
                EntityName: CredentialingEntity.SiteVisitInterview,
                ExtraFilter: `ID = '${EscapeSQLString(interviewID)}'`,
                Fields: ['ID', 'ApplicationID', 'ReviewTeamID', 'StandardID'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            user,
        );
        if (!lookupRes.Success) {
            throw new Error(`Loading site visit interview failed: ${lookupRes.ErrorMessage ?? 'unknown error'}`);
        }
        const [lookup] = lookupRes.Results ?? [];
        if (lookup == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return lookup;
    }

    /**
     * Verifies before a transaction that the provider is registered and offers staff interview
     * questions for `standardID` on `programVersionID`.
     */
    public static async RequireTopicStandard(
        programVersionID: string,
        standardID: string,
        provider: IMetadataProvider,
    ): Promise<void> {
        const visitProvider = VisitInterviews.GetProvider();
        if (visitProvider == null) {
            OperationSupport.Refuse(VisitInterviews.PROVIDER_UNAVAILABLE_REASON);
        }
        let topicIDs: string[];
        try {
            topicIDs = await visitProvider.TopicStandardIDs(programVersionID, provider);
        } catch (err: unknown) {
            LogError(
                `Checking visit interview topics for program version ${programVersionID} failed (${ErrorClassName(err)}).`,
            );
            OperationSupport.Refuse(VISIT_INTERVIEW_TOPICS_UNAVAILABLE_REASON);
        }
        const wanted = standardID.toLowerCase();
        if (!Array.isArray(topicIDs) || !topicIDs.some((id) => typeof id === 'string' && id.toLowerCase() === wanted)) {
            OperationSupport.Refuse(VisitInterviews.NO_TOPIC_QUESTIONS_REASON);
        }
    }

    /**
     * Cancels every `Open` staff interview matching `filter` inside the caller's locked transaction
     * as the system user (an applicant withdrawing has no grant on these rows). Returns how many
     * were cancelled. Throws when reading the rows fails.
     */
    public static async CancelOpen(
        scope: OperationWriteScope,
        filter: { ApplicationID: string } | { ReviewTeamID: string },
    ): Promise<number> {
        const column = 'ApplicationID' in filter ? 'ApplicationID' : 'ReviewTeamID';
        const rawID = 'ApplicationID' in filter ? filter.ApplicationID : filter.ReviewTeamID;
        const system = SystemUser.Get('Cancelling open staff interviews');
        const res = await RunView.FromMetadataProvider(scope.Provider).RunView<mjBizAppsCredentialingSiteVisitInterviewEntity>(
            {
                EntityName: CredentialingEntity.SiteVisitInterview,
                ExtraFilter: `${column} = '${EscapeSQLString(rawID)}' AND Status = 'Open'`,
                BypassCache: true,
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'entity_object',
            },
            system,
        );
        if (!res.Success) {
            throw new Error(`Loading open site visit interviews failed: ${res.ErrorMessage ?? 'unknown error'}`);
        }
        const rows = res.Results ?? [];
        for (const row of rows) {
            row.Status = 'Cancelled';
            await scope.Save(row);
        }
        return rows.length;
    }

    /**
     * Asks the registered provider once to turn off links for the given cancelled interview IDs.
     * Never throws; logs only IDs and error class names. Returns `true` without calling the
     * provider when `interviewIDs` is empty.
     */
    public static async TurnOffForIDs(
        interviewIDs: readonly string[],
        provider: IMetadataProvider,
    ): Promise<boolean> {
        if (interviewIDs.length === 0) {
            return true;
        }
        const visitProvider = VisitInterviews.GetProvider();
        if (visitProvider == null) {
            LogError(`No visit interview provider registered to turn off links for interviews [${interviewIDs.join(', ')}].`);
            return false;
        }
        try {
            await visitProvider.TurnOffCancelled(interviewIDs, provider);
            return true;
        } catch (err: unknown) {
            LogError(
                `Turning off links for cancelled interviews [${interviewIDs.join(', ')}] failed (${ErrorClassName(err)}).`,
            );
            return false;
        }
    }

    /**
     * Reads every `Cancelled` interview of `applicationID` after commit and asks the provider once
     * to turn off their links. Never throws: logs with application or interview IDs only and
     * returns `false` on error or when cancelled interviews exist without a provider.
     */
    public static async TurnOffLinks(applicationID: string, provider: IMetadataProvider): Promise<boolean> {
        let ids: string[];
        try {
            const system = SystemUser.Get('Reading cancelled staff interviews to turn off links');
            const res = await RunView.FromMetadataProvider(provider).RunView<{ ID: string }>(
                {
                    EntityName: CredentialingEntity.SiteVisitInterview,
                    ExtraFilter: `ApplicationID = '${EscapeSQLString(applicationID)}' AND Status = 'Cancelled'`,
                    Fields: ['ID'],
                    BypassCache: true,
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                    ResultType: 'simple',
                },
                system,
            );
            if (!res.Success) {
                LogError(`Reading cancelled visit interviews for application ${applicationID} failed (RunViewFailure).`);
                return false;
            }
            ids = (res.Results ?? []).map((r) => r.ID);
        } catch (err: unknown) {
            LogError(
                `Reading cancelled visit interviews for application ${applicationID} failed (${ErrorClassName(err)}).`,
            );
            return false;
        }
        return VisitInterviews.TurnOffForIDs(ids, provider);
    }

    /**
     * Reads the newest finished answers once for the rows that are not `Cancelled`. `Unavailable` counts
     * the `Read` rows whose answers exist but have no provider to read them from. Throws
     * `RESULTS_UNAVAILABLE_REASON` when the provider fails (logged by interview ID and error class name only).
     */
    public static async FinishedResults(
        rows: readonly { ID: string; Status: VisitInterviewStatus }[],
        provider: IMetadataProvider,
    ): Promise<{ Finished: VisitInterviewResult[]; Unavailable: number }> {
        const ids = rows.filter((r) => r.Status !== 'Cancelled').map((r) => r.ID);
        if (ids.length === 0) {
            return { Finished: [], Unavailable: 0 };
        }
        const visitProvider = VisitInterviews.GetProvider();
        if (visitProvider == null) {
            const unavailable = rows.filter((r) => r.Status === 'Read').length;
            if (unavailable > 0) {
                LogError(`No visit interview provider registered to read answers for interviews [${ids.join(', ')}].`);
            }
            return { Finished: [], Unavailable: unavailable };
        }
        let results: VisitInterviewResult[];
        try {
            results = await visitProvider.Results(ids, provider);
        } catch (err: unknown) {
            LogError(`Reading visit interview results for [${ids.join(', ')}] failed (${ErrorClassName(err)}).`);
            throw new Error(VisitInterviews.RESULTS_UNAVAILABLE_REASON);
        }
        const finished = (Array.isArray(results) ? results : []).filter(
            (r) => r != null && typeof r.SiteVisitInterviewID === 'string',
        );
        return { Finished: finished, Unavailable: 0 };
    }

    /**
     * Reads live states once for the `Open` rows in `rows` and returns a reading per row keyed by
     * lower-case ID. Never calls the provider when no row is `Open`. Missing provider, thrown
     * `States` call (logged by interview ID and error class name only), or an ID missing from the
     * provider's answer all yield `{ State: 'Unknown', AnswersReference: null }`.
     */
    public static async Readings(
        rows: readonly { ID: string; Status: VisitInterviewStatus }[],
        provider: IMetadataProvider,
    ): Promise<Map<string, VisitInterviewReading>> {
        const readings = new Map<string, VisitInterviewReading>();
        const openIDs: string[] = [];
        const seenOpen = new Set<string>();
        for (const row of rows) {
            const key = row.ID.toLowerCase();
            readings.set(key, { State: 'Unknown', AnswersReference: null });
            if (row.Status === 'Open' && !seenOpen.has(key)) {
                seenOpen.add(key);
                openIDs.push(row.ID);
            }
        }
        if (openIDs.length === 0) {
            return readings;
        }
        const visitProvider = VisitInterviews.GetProvider();
        if (visitProvider == null) {
            return readings;
        }
        try {
            const states = await visitProvider.States(openIDs, provider);
            if (states != null) {
                const byLower = new Map<string, VisitInterviewReading>();
                for (const [id, reading] of states) {
                    byLower.set(id.toLowerCase(), reading);
                }
                for (const id of openIDs) {
                    const key = id.toLowerCase();
                    const reading = byLower.get(key);
                    if (reading != null) {
                        readings.set(key, reading);
                    }
                }
            }
        } catch (err: unknown) {
            LogError(
                `Reading visit interview states for [${openIDs.join(', ')}] failed (${ErrorClassName(err)}).`,
            );
        }
        return readings;
    }
}
