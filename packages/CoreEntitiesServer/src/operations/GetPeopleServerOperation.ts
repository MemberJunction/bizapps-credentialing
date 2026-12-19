/**
 * Server body of `Credentialing.GetPeople`: returns an accrediting organization's active reviewers
 * (with open assignment counts), its committees with active members, and its signatories.
 */
import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    GetPeopleOperation,
    NOT_FOUND_REASON,
    type CommitteePeople,
    type GetPeopleInput,
    type GetPeopleOutput,
    type Person,
    type SignatoryPerson,
} from '@mj-biz-apps/credentialing-core';
import { PersonUserLink } from '../guards/PersonUserLink.js';
import { SystemUser } from '../guards/SystemUser.js';
import { InvitationSupport, USERS_ENTITY } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

const COMMITTEES_ENTITY = 'Committees: Committees';
const TERMS_ENTITY = 'Committees: Terms';
const MEMBERSHIPS_ENTITY = 'Committees: Memberships';

interface ReviewerRow {
    UserID: string;
}

interface AssignmentRow {
    ReviewerUserID: string;
}

interface SignatoryRow {
    UserID: string;
    Title: string;
    IsActive: boolean;
}

interface CommitteeRow {
    ID: string;
    Name: string;
}

/** A term is a child space of its committee, so `ParentID` is the committee. */
interface TermRow {
    ID: string;
    ParentID: string;
}

interface MembershipRow {
    PersonID: string;
    TermID: string;
}

interface UserProfileRow {
    ID: string;
    Name: string | null;
    FirstName: string | null;
    LastName: string | null;
    Email: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.GetPeople)
export class GetPeopleServerOperation extends GetPeopleOperation {
    protected override async Authorize(_input: GetPeopleInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: GetPeopleInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<GetPeopleOutput> {
        if (input.AccreditingOrganizationID == null || !IsValidUUID(input.AccreditingOrganizationID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const org = await InvitationSupport.LoadStaffOrganization(input.AccreditingOrganizationID, provider, user);
        const subjectsView = this.view(CredentialingEntity.Subject, provider);

        const [reviewerRows, assignmentRows, signatoryRows, committeeRows] = await Promise.all([
            this.readAsUser<ReviewerRow>(
                CredentialingEntity.OrganizationReviewer,
                `AccreditingOrganizationID = '${org.ID}' AND IsActive = 1`,
                ['UserID'],
                provider,
                user,
            ),
            this.readAsUser<AssignmentRow>(
                CredentialingEntity.ReviewAssignment,
                `Status IN ('Assigned', 'In Progress') AND SubjectID IN (SELECT s.ID FROM ${subjectsView} s WHERE s.AccreditingOrganizationID = '${org.ID}')`,
                ['ReviewerUserID'],
                provider,
                user,
            ),
            this.readAsUser<SignatoryRow>(
                CredentialingEntity.OrganizationSignatory,
                `AccreditingOrganizationID = '${org.ID}'`,
                ['UserID', 'Title', 'IsActive'],
                provider,
                user,
            ),
            this.readAsUser<CommitteeRow>(
                COMMITTEES_ENTITY,
                `OrganizationID = '${org.OrganizationID}'`,
                ['ID', 'Name'],
                provider,
                user,
                'Name ASC',
            ),
        ]);

        const system = SystemUser.Get('Loading people of an accrediting organization');
        const committeeMemberships = await this.loadCommitteeMemberships(committeeRows, provider, system);

        const allUserIDs = new Set<string>();
        for (const r of reviewerRows) allUserIDs.add(r.UserID.toLowerCase());
        for (const s of signatoryRows) allUserIDs.add(s.UserID.toLowerCase());
        for (const userID of committeeMemberships.UserByPerson.values()) allUserIDs.add(userID.toLowerCase());

        const usersByID = await this.loadUsersByID([...allUserIDs], provider, system);
        const openCounts = new Map<string, number>();
        for (const a of assignmentRows) {
            const key = a.ReviewerUserID.toLowerCase();
            openCounts.set(key, (openCounts.get(key) ?? 0) + 1);
        }

        const reviewers: Person[] = reviewerRows
            .map((r): Person | null => {
                const profile = usersByID.get(r.UserID.toLowerCase());
                if (profile == null) return null;
                return {
                    UserID: profile.ID,
                    Name: InvitationSupport.FormatPersonName(profile),
                    Email: profile.Email,
                    OpenAssignments: openCounts.get(profile.ID.toLowerCase()) ?? 0,
                };
            })
            .filter((p): p is Person => p != null)
            .sort((a, b) => a.Name.localeCompare(b.Name));

        const committees: CommitteePeople[] = committeeRows.map((c) => {
            const seenUsers = new Set<string>();
            const members: Person[] = [];
            for (const personID of committeeMemberships.PeopleByCommittee.get(c.ID.toLowerCase()) ?? []) {
                const userID = committeeMemberships.UserByPerson.get(personID.toLowerCase());
                if (userID == null || seenUsers.has(userID.toLowerCase())) continue;
                const profile = usersByID.get(userID.toLowerCase());
                if (profile == null) continue;
                seenUsers.add(userID.toLowerCase());
                members.push({
                    UserID: profile.ID,
                    Name: InvitationSupport.FormatPersonName(profile),
                    Email: profile.Email,
                });
            }
            members.sort((a, b) => a.Name.localeCompare(b.Name));
            return { CommitteeID: c.ID, Name: c.Name, Members: members };
        });

        const signatories: SignatoryPerson[] = signatoryRows
            .map((s) => {
                const profile = usersByID.get(s.UserID.toLowerCase());
                if (profile == null) return null;
                return {
                    UserID: profile.ID,
                    Name: InvitationSupport.FormatPersonName(profile),
                    Email: profile.Email,
                    Title: s.Title,
                    IsActive: s.IsActive,
                };
            })
            .filter((p): p is SignatoryPerson => p != null)
            .sort((a, b) => a.Name.localeCompare(b.Name));

        return { Reviewers: reviewers, Committees: committees, Signatories: signatories };
    }

    private async loadCommitteeMemberships(
        committees: readonly CommitteeRow[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<{ PeopleByCommittee: Map<string, string[]>; UserByPerson: Map<string, string> }> {
        const peopleByCommittee = new Map<string, string[]>();
        if (committees.length === 0) {
            return { PeopleByCommittee: peopleByCommittee, UserByPerson: new Map() };
        }
        const committeeFilter = committees.map((c) => `'${c.ID}'`).join(', ');
        const [terms] = await InvitationSupport.Read<TermRow>(
            [
                {
                    EntityName: TERMS_ENTITY,
                    ExtraFilter: `ParentID IN (${committeeFilter}) AND Status = 'Active'`,
                    Fields: ['ID', 'ParentID'],
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                },
            ],
            provider,
            system,
            'active committee terms',
        );
        if (terms.length === 0) {
            return { PeopleByCommittee: peopleByCommittee, UserByPerson: new Map() };
        }
        const committeeByTerm = new Map(terms.map((t) => [t.ID.toLowerCase(), t.ParentID.toLowerCase()]));
        const termFilter = terms.map((t) => `'${t.ID}'`).join(', ');
        const [memberships] = await InvitationSupport.Read<MembershipRow>(
            [
                {
                    EntityName: MEMBERSHIPS_ENTITY,
                    ExtraFilter: `TermID IN (${termFilter}) AND Status = 'Active' AND (EndDate IS NULL OR EndDate >= CAST(GETUTCDATE() AS DATE))`,
                    Fields: ['PersonID', 'TermID'],
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                },
            ],
            provider,
            system,
            'active committee memberships',
        );
        const personIDs: string[] = [];
        for (const m of memberships) {
            const committeeID = committeeByTerm.get(m.TermID.toLowerCase());
            if (committeeID == null) continue;
            const list = peopleByCommittee.get(committeeID) ?? [];
            list.push(m.PersonID);
            peopleByCommittee.set(committeeID, list);
            personIDs.push(m.PersonID);
        }
        const userByPerson = await PersonUserLink.UserIDsForPeople(personIDs, provider, system);
        return { PeopleByCommittee: peopleByCommittee, UserByPerson: userByPerson };
    }

    private async loadUsersByID(
        userIDs: readonly string[],
        provider: IMetadataProvider,
        system: UserInfo,
    ): Promise<Map<string, UserProfileRow>> {
        const result = new Map<string, UserProfileRow>();
        if (userIDs.length === 0) {
            return result;
        }
        const quoted = userIDs.map((id) => `'${id}'`).join(', ');
        const [rows] = await InvitationSupport.Read<UserProfileRow>(
            [
                {
                    EntityName: USERS_ENTITY,
                    ExtraFilter: `ID IN (${quoted})`,
                    Fields: ['ID', 'Name', 'FirstName', 'LastName', 'Email'],
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                },
            ],
            provider,
            system,
            'people user profiles',
        );
        for (const row of rows) {
            result.set(row.ID.toLowerCase(), row);
        }
        return result;
    }

    private async readAsUser<T>(
        entityName: string,
        filter: string,
        fields: string[],
        provider: IMetadataProvider,
        user: UserInfo,
        orderBy?: string,
    ): Promise<T[]> {
        const [rows] = await InvitationSupport.Read<T>(
            [
                {
                    EntityName: entityName,
                    ExtraFilter: filter,
                    Fields: fields,
                    OrderBy: orderBy,
                    IgnoreMaxRows: true,
                    ResultType: 'simple',
                },
            ],
            provider,
            user,
            entityName,
        );
        return rows;
    }

    private view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`Entity '${entityName}' is not registered.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
