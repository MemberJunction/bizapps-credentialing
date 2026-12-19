import type { IMetadataProvider, UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { type ComparableAnswer, ComparableRedaction, CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import { IsoStringOrNull } from './PipelineSupport.js';
import { QuoteSql, RunSimpleViews } from './WorkspaceSupport.js';

const MAX_COMPARABLE_ANSWERS = 3;
const PEOPLE_ENTITY = 'MJ_BizApps_Common: People';
const ORGANIZATIONS_ENTITY = 'MJ_BizApps_Common: Organizations';

interface SubjectRow {
    ID: string;
    DisplayName: string;
    PrimaryEmail: string | null;
    PartyEntityID: string;
    PartyRecordID: string;
}

interface LineageStandardRow {
    ID: string;
}

interface LiveApplicationRow {
    ID: string;
    SubjectID: string;
}

interface ComparableResponseRow {
    ID: string;
    ApplicationID: string;
    SubjectID: string;
    ResponseText: string | null;
    ConfirmedAt: Date | string | null;
    __mj_UpdatedAt: Date | string;
}

interface PersonRow {
    ID: string;
    FirstName: string | null;
    LastName: string | null;
    Email: string | null;
}

interface OrgRow {
    ID: string;
    Name: string | null;
}

interface ContactUserRow {
    SubjectID: string;
    User: string | null;
}

/**
 * Returns up to three most recent anonymized confirmed answers to the same `Standard.LineageKey`
 * from other subjects on live applications within the same accrediting organization.
 */
/** Whose comparable answers to load: the subject under review, its organization, and the standard's lineage. */
export interface ComparableAnswersScope {
    OrganizationID: string;
    SubjectID: string;
    LineageKey: string;
}

/**
 * Up to three confirmed answers to the same lineage from other subjects of the same organization, live
 * applications only, most recent first, each passed through `ComparableRedaction` (FR-9.7, Decision 8).
 * Never an answer of the subject under review, never from another organization or a historical
 * application. Read as `system`; shared by `Credentialing.GetComparableAnswers` and the AI review's
 * context packet (FR-8.5, "anonymized comparable answers").
 */
export async function LoadComparableAnswers(provider: IMetadataProvider, system: UserInfo, scope: ComparableAnswersScope): Promise<ComparableAnswer[]> {
    const orgIDSql = QuoteSql(scope.OrganizationID);
    const selfSubjectIDSql = QuoteSql(scope.SubjectID);
    const lineageSql = QuoteSql(scope.LineageKey);

    // Batch 1: Other subjects in this accrediting organization + standards sharing this LineageKey.
    const [rawSubjects, rawLineageStandards] = (await RunSimpleViews(
        provider,
        system,
        [
            {
                EntityName: CredentialingEntity.Subject,
                ExtraFilter: `AccreditingOrganizationID = '${orgIDSql}' AND ID <> '${selfSubjectIDSql}'`,
                Fields: ['ID', 'DisplayName', 'PrimaryEmail', 'PartyEntityID', 'PartyRecordID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Standard,
                ExtraFilter: `LineageKey = '${lineageSql}'`,
                Fields: ['ID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ],
        'GetComparableAnswers.Batch1',
    )) as [SubjectRow[], LineageStandardRow[]];

    if (rawSubjects.length === 0 || rawLineageStandards.length === 0) {
        return [];
    }

    const subjectByID = new Map<string, SubjectRow>();
    for (const s of rawSubjects) {
        subjectByID.set(s.ID.toLowerCase(), s);
    }

    const subjectInClause = rawSubjects.map((s) => `'${QuoteSql(s.ID)}'`).join(', ');
    const stdInClause = rawLineageStandards.map((s) => `'${QuoteSql(s.ID)}'`).join(', ');

    // Batch 2: Live non-in-progress, non-withdrawn applications of those subjects + candidate confirmed responses.
    const [rawApps, rawResponses] = (await RunSimpleViews(
        provider,
        system,
        [
            {
                EntityName: CredentialingEntity.Application,
                ExtraFilter: `SubjectID IN (${subjectInClause}) AND IsHistorical = 0 AND Status NOT IN ('In Progress', 'Withdrawn')`,
                Fields: ['ID', 'SubjectID'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.StandardResponse,
                ExtraFilter: `SubjectID IN (${subjectInClause}) AND StandardID IN (${stdInClause}) AND Status = 'Confirmed' AND ResponseText IS NOT NULL`,
                OrderBy: 'ConfirmedAt DESC, __mj_UpdatedAt DESC',
                Fields: ['ID', 'ApplicationID', 'SubjectID', 'ResponseText', 'ConfirmedAt', '__mj_UpdatedAt'],
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ],
        'GetComparableAnswers.Batch2',
    )) as [LiveApplicationRow[], ComparableResponseRow[]];

    const liveAppIDs = new Set(rawApps.map((a) => a.ID.toLowerCase()));
    const topResponses: ComparableResponseRow[] = [];
    for (const resp of rawResponses) {
        if (!liveAppIDs.has(resp.ApplicationID.toLowerCase())) {
            continue;
        }
        if ((resp.ResponseText ?? '').trim().length === 0) {
            continue;
        }
        topResponses.push(resp);
        if (topResponses.length >= MAX_COMPARABLE_ANSWERS) {
            break;
        }
    }

    if (topResponses.length === 0) {
        return [];
    }

    const sourceSubjectIDs = Array.from(new Set(topResponses.map((r) => r.SubjectID.toLowerCase())));
    const sourceSubjects = sourceSubjectIDs
        .map((id) => subjectByID.get(id))
        .filter((s): s is SubjectRow => s != null);

    const peopleEntityID = provider.EntityByName(PEOPLE_ENTITY)?.ID ?? null;
    const orgsEntityID = provider.EntityByName(ORGANIZATIONS_ENTITY)?.ID ?? null;

    const personRecordIDs = sourceSubjects
        .filter((s) => peopleEntityID != null && UUIDsEqual(s.PartyEntityID, peopleEntityID))
        .map((s) => `'${QuoteSql(s.PartyRecordID)}'`);
    const orgRecordIDs = sourceSubjects
        .filter((s) => orgsEntityID != null && UUIDsEqual(s.PartyEntityID, orgsEntityID))
        .map((s) => `'${QuoteSql(s.PartyRecordID)}'`);
    const sourceSubIn = sourceSubjects.map((s) => `'${QuoteSql(s.ID)}'`).join(', ');

    // Batch 3: Party names & contact identities for deterministic redaction.
    const batch3Params = [
        {
            EntityName: CredentialingEntity.SubjectContact,
            ExtraFilter: `SubjectID IN (${sourceSubIn})`,
            Fields: ['SubjectID', 'User'],
            IgnoreMaxRows: true,
            SkipTotalRowCount: true,
            ResultType: 'simple' as const,
        },
        ...(personRecordIDs.length > 0
            ? [
                  {
                      EntityName: PEOPLE_ENTITY,
                      ExtraFilter: `ID IN (${personRecordIDs.join(', ')})`,
                      Fields: ['ID', 'FirstName', 'LastName', 'Email'],
                      IgnoreMaxRows: true,
                      SkipTotalRowCount: true,
                      ResultType: 'simple' as const,
                  },
              ]
            : []),
        ...(orgRecordIDs.length > 0
            ? [
                  {
                      EntityName: ORGANIZATIONS_ENTITY,
                      ExtraFilter: `ID IN (${orgRecordIDs.join(', ')})`,
                      Fields: ['ID', 'Name'],
                      IgnoreMaxRows: true,
                      SkipTotalRowCount: true,
                      ResultType: 'simple' as const,
                  },
              ]
            : []),
    ];

    const batch3 = await RunSimpleViews(provider, system, batch3Params, 'GetComparableAnswers.Batch3');
    let idx = 0;
    const contactRows = batch3[idx++] as ContactUserRow[];
    const personRows = (personRecordIDs.length > 0 ? batch3[idx++] : []) as PersonRow[];
    const orgRows = (orgRecordIDs.length > 0 ? batch3[idx++] : []) as OrgRow[];

    const personByID = new Map(personRows.map((p) => [p.ID.toLowerCase(), p]));
    const orgByID = new Map(orgRows.map((o) => [o.ID.toLowerCase(), o]));
    const contactsBySubjectID = new Map<string, ContactUserRow[]>();
    for (const c of contactRows) {
        const key = c.SubjectID.toLowerCase();
        let list = contactsBySubjectID.get(key);
        if (!list) {
            list = [];
            contactsBySubjectID.set(key, list);
        }
        list.push(c);
    }

    const answers: ComparableAnswer[] = topResponses.map((resp) => {
        const subject = subjectByID.get(resp.SubjectID.toLowerCase());
        const partyNames: (string | null | undefined)[] = [];
        const additionalEmails: (string | null | undefined)[] = [subject?.PrimaryEmail];

        if (subject) {
            const person = personByID.get(subject.PartyRecordID.toLowerCase());
            if (person) {
                const full = [person.FirstName, person.LastName].filter(Boolean).join(' ').trim();
                if (full) {
                    partyNames.push(full);
                }
                partyNames.push(person.FirstName, person.LastName);
                additionalEmails.push(person.Email);
            }
            const org = orgByID.get(subject.PartyRecordID.toLowerCase());
            if (org) {
                partyNames.push(org.Name);
            }
            for (const contact of contactsBySubjectID.get(subject.ID.toLowerCase()) ?? []) {
                partyNames.push(contact.User);
            }
        }

        const redacted = ComparableRedaction.Redact(resp.ResponseText ?? '', {
            SubjectDisplayName: subject?.DisplayName ?? '',
            PartyNames: partyNames,
            AdditionalEmails: additionalEmails,
        });
        return {
            Text: redacted,
            ConfirmedOn:
                IsoStringOrNull(resp.ConfirmedAt) ??
                IsoStringOrNull(resp.__mj_UpdatedAt) ??
                new Date(0).toISOString(),
        };
    });

    return answers;
}
