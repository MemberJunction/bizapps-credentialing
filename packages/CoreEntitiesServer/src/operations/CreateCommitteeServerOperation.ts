/**
 * Server body of `Credentialing.CreateCommittee`: a BizApps Committees committee owned by the
 * organization of one of the caller's programs, so a version of an organization that has no committee
 * yet can be given its deciding committee from Program Studio.
 *
 * Credentialing decides only which organization: the caller names a program, and the program and its
 * accrediting organization are read AS THE CALLER, through the caller's row filter, so a program of
 * another organization answers `Record not found.` exactly as a random ID. The committee itself is
 * created by BizApps Committees' own operation (`Committees.CreateCommittee`), called in-process as the
 * caller for that organization's Common organization: Committees decides whether the caller may act for
 * the organization (`CredentialingCommitteeAccess`, registered by this package, admits the
 * organization's staff), applies its rules (name required and unique within the organization, the type
 * must exist) and writes the row. Committees' refusals reach the caller as this operation's refusals
 * (`CommitteesCall`).
 *
 * One transaction, under the accrediting organization's authoring lock (taken before any other lock),
 * so the organization cannot be deleted while its committee is created; Committees' own call joins the
 * transaction and takes its organization lock inside it.
 */
import { BaseRemotableOperation, RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import { CreateCommitteeOperation as CommitteesCreateCommitteeOperation } from '@mj-biz-apps/committees-core';
import {
    CREDENTIALING_STAFF_ROLE,
    CreateCommitteeOperation,
    CredentialingEntity,
    CredentialingOperation,
    NOT_FOUND_REASON,
    type CreateCommitteeInput,
    type CreateCommitteeOutput,
} from '@mj-biz-apps/credentialing-core';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { ParentVersionLoader } from '../guards/ParentVersionLoader.js';
import { CommitteesCall } from './CommitteesCall.js';
import { CredentialingCommitteeCalls } from '../committee/CredentialingCommitteeCalls.js';
import { OperationSupport } from './OperationSupport.js';

/** The Common organization behind an accrediting organization. */
interface OwnerRow {
    OrganizationID: string;
}

@RegisterClass(BaseRemotableOperation, CredentialingOperation.CreateCommittee)
export class CreateCommitteeServerOperation extends CreateCommitteeOperation {
    protected override async Authorize(_input: CreateCommitteeInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(input: CreateCommitteeInput, provider: IMetadataProvider, user: UserInfo): Promise<CreateCommitteeOutput> {
        return OperationSupport.InTransaction(provider, async () => {
            const commonOrganizationID = await this.ownerOfProgram(input.ProgramID, provider, user);
            // A committee that decides credentialing applications is private: in BizApps Committees a
            // private committee is open only to Committees staff and its members.
            // Inside the mark, CredentialingCommitteeAccess admits this staff member for the organization.
            const result = await CredentialingCommitteeCalls.Run(user, () =>
                new CommitteesCreateCommitteeOperation().Execute(
                    { OrganizationID: commonOrganizationID, Name: input.Name, TypeID: input.CommitteeTypeID, IsPublic: false },
                    { provider, user },
                ),
            );
            const created = CommitteesCall.Output(result, 'Creating the committee');
            return { CommitteeID: created.CommitteeID, Name: created.Name };
        });
    }

    /**
     * The Common organization that will own the committee, found from the program AS THE CALLER, with
     * the accrediting organization's authoring lock held from here to the end of the transaction. A
     * program or organization the caller cannot read is refused as not found.
     *
     * The organization is read after its lock is taken, so an organization deleted at the same moment
     * (its delete holds the same lock) is either still there or already not found.
     */
    private async ownerOfProgram(programID: string, provider: IMetadataProvider, user: UserInfo): Promise<string> {
        const program = await ParentVersionLoader.LoadProgram(programID, user, provider);
        if (program == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        await AuthoringLock.ForOrganization(program.AccreditingOrganizationID, provider, user);
        const owners = await RunView.FromMetadataProvider(provider).RunView<OwnerRow>(
            {
                EntityName: CredentialingEntity.AccreditingOrganization,
                ExtraFilter: `ID = '${EscapeSQLString(program.AccreditingOrganizationID)}'`,
                Fields: ['OrganizationID'],
                ResultType: 'simple',
                MaxRows: 1,
            },
            user,
        );
        const owner = owners.Success ? owners.Results[0] : undefined;
        if (owner == null) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        return owner.OrganizationID;
    }
}
