import { LogError, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, MJGlobal } from '@memberjunction/global';
import {
    CredentialingEntity,
    NOT_FOUND_REASON,
    type VisitInterviewStatus,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingSiteVisitInterviewEntity } from '@mj-biz-apps/credentialing-entities';
import type { OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import {
    BaseVisitInterviewProvider,
    VISIT_INTERVIEW_PROVIDER_KEY,
    type VisitInterviewReading,
} from './BaseVisitInterviewProvider.js';

/** Minimal row returned when resolving a site visit interview to its parent application and standard. */
export interface VisitInterviewLookupRow {
    ID: string;
    ApplicationID: string;
    ReviewTeamID: string;
    StandardID: string;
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
    public static readonly TOPICS_CHECK_FAILED_REASON =
        'The interview questions could not be checked. Try again in a few minutes.';
    public static readonly ONLY_OPEN_CANCEL_REASON = 'Only an open interview can be cancelled.';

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
            OperationSupport.Refuse(VisitInterviews.TOPICS_CHECK_FAILED_REASON);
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
     * Reads live states once for the `Open` rows in `rows` and returns a reading per row keyed by
     * lower-case ID. Never calls the provider when no row is `Open`. Missing provider, thrown
     * `States` call (logged by interview ID and error class name only), or an ID missing from the
     * provider's answer all yield `{ State: 'Unknown', AnswersReference: null }`.
     */
    public static async Labels(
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
