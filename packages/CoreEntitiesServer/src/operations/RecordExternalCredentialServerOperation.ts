import { BaseRemotableOperation, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
    CREDENTIALING_STAFF_ROLE,
    CredentialingEntity,
    CredentialingOperation,
    CredentialRules,
    NOT_FOUND_REASON,
    RecordExternalCredentialOperation,
    type RecordExternalCredentialInput,
    type RecordExternalCredentialOutput,
    type SubjectType,
} from '@mj-biz-apps/credentialing-core';
import type { mjBizAppsCredentialingCredentialEntity } from '@mj-biz-apps/credentialing-entities';
import { CredentialNumbers } from '../decisions/CredentialNumbers.js';
import { ALREADY_CREDENTIALED_REASON } from '../decisions/SignAndIssue.js';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite } from '../guards/OperationWrite.js';
import { SubjectAccess } from '../guards/SubjectAccess.js';
import { RenewalCycles } from '../renewal/RenewalCycles.js';
import { InvitationSupport } from './InvitationSupport.js';
import { OperationSupport } from './OperationSupport.js';

interface ProgramRow {
    ID: string;
    AccreditingOrganizationID: string;
    CredentialPrefix: string;
    SubjectType: SubjectType;
}

interface ActiveVersionRow {
    ID: string;
    Label: string;
    RenewalLeadDays: number;
}

interface LiveCredentialRow {
    ID: string;
}

/**
 * Records an externally issued credential without an application (FR-12.3):
 * validates subject/program organization standing and matching `SubjectType`, enforces no
 * duplicate live credential, allocates the next number via {@link CredentialNumbers}, saves the
 * `Credential` (`IssuingApplicationID = null`, `IssuingSource = 'External Issuer'`) so
 * `CredentialEntityServer` mints its verification token, and opens a `Pending` cycle via
 * {@link RenewalCycles.CreatePending}.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RecordExternalCredential)
export class RecordExternalCredentialServerOperation extends RecordExternalCredentialOperation {
    protected override async Authorize(_input: RecordExternalCredentialInput, user: UserInfo): Promise<boolean> {
        return OperationSupport.HoldsRole(user, CREDENTIALING_STAFF_ROLE);
    }

    protected override async InternalExecute(
        input: RecordExternalCredentialInput,
        provider: IMetadataProvider,
        user: UserInfo,
    ): Promise<RecordExternalCredentialOutput> {
        if (!IsValidUUID(input.SubjectID) || !IsValidUUID(input.ProgramID)) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        // Standing before any business validation or lock: caller must be staff of the subject's
        // organization and see the program there; otherwise answer NOT_FOUND_REASON.
        const subject = await SubjectAccess.Subject(input.SubjectID, provider, user);
        await InvitationSupport.LoadStaffOrganization(subject.AccreditingOrganizationID, provider, user);
        const [initialPrograms] = await InvitationSupport.Read<ProgramRow>(
            [
                {
                    EntityName: CredentialingEntity.Program,
                    ExtraFilter: `ID = '${input.ProgramID}' AND AccreditingOrganizationID = '${subject.AccreditingOrganizationID}'`,
                    Fields: ['ID', 'AccreditingOrganizationID', 'CredentialPrefix', 'SubjectType'],
                    ResultType: 'simple',
                    MaxRows: 1,
                },
            ],
            provider,
            user,
            'Verify external credential program standing',
        );
        if (initialPrograms.length === 0) {
            OperationSupport.Refuse(NOT_FOUND_REASON);
        }
        const validated = CredentialRules.ValidateExternalCredential(input);
        if ('Reason' in validated) {
            return OperationSupport.Refuse(validated.Reason);
        }

        return OperationWrite.Run(provider, async (scope) => {
            await AuthoringLock.ForSubject(subject.ID, provider, user);
            const [programRows, versionRows, liveRows] = await InvitationSupport.Read<ProgramRow | ActiveVersionRow | LiveCredentialRow>(
                [
                    {
                        EntityName: CredentialingEntity.Program,
                        ExtraFilter: `ID = '${input.ProgramID}' AND AccreditingOrganizationID = '${subject.AccreditingOrganizationID}'`,
                        Fields: ['ID', 'AccreditingOrganizationID', 'CredentialPrefix', 'SubjectType'],
                        ResultType: 'simple',
                        MaxRows: 1,
                    },
                    {
                        EntityName: CredentialingEntity.ProgramVersion,
                        ExtraFilter: `ProgramID = '${input.ProgramID}' AND Status = 'Active'`,
                        Fields: ['ID', 'Label', 'RenewalLeadDays'],
                        ResultType: 'simple',
                        MaxRows: 1,
                    },
                    {
                        EntityName: CredentialingEntity.Credential,
                        ExtraFilter: `SubjectID = '${subject.ID}' AND ProgramID = '${input.ProgramID}' AND Status IN ('Active', 'Suspended')`,
                        Fields: ['ID'],
                        ResultType: 'simple',
                        MaxRows: 1,
                    },
                ],
                provider,
                user,
                'Load external credential context under subject lock',
            );
            const programs = programRows as ProgramRow[];
            const versions = versionRows as ActiveVersionRow[];
            const liveCredentials = liveRows as LiveCredentialRow[];
            const program = programs[0];
            if (program == null || !UUIDsEqual(program.AccreditingOrganizationID, subject.AccreditingOrganizationID)) {
                OperationSupport.Refuse(NOT_FOUND_REASON);
            }
            if (program.SubjectType !== subject.SubjectType) {
                OperationSupport.Refuse('The subject type does not match the selected program.');
            }
            const version = versions[0];
            if (version == null) {
                OperationSupport.Refuse('The selected program does not have an active version.');
            }
            if (liveCredentials.length > 0) {
                OperationSupport.Refuse(ALREADY_CREDENTIALED_REASON);
            }

            const allocated = await CredentialNumbers.Next(
                { ID: program.ID, CredentialPrefix: program.CredentialPrefix },
                version.Label,
                provider,
                user,
            );
            const credential = await OperationSupport.NewRecord<mjBizAppsCredentialingCredentialEntity>(
                provider,
                CredentialingEntity.Credential,
                user,
            );
            credential.SubjectID = subject.ID;
            credential.ProgramID = program.ID;
            credential.IssuingApplicationID = null;
            credential.CredentialNumber = allocated.Number;
            credential.SequenceNumber = allocated.Sequence;
            credential.VersionLabel = version.Label;
            credential.Status = 'Active';
            credential.Standing = 'Full';
            credential.IssuedOn = validated.IssuedOn;
            credential.ExpiresOn = validated.ExpiresOn;
            credential.IssuingSource = 'External Issuer';
            credential.ExternalIssuerName = validated.IssuerName;
            credential.ExternalReference = validated.Reference;
            // CredentialEntityServer.ensureVerificationToken() mints VerificationToken during Save().
            await scope.Save(credential);
            scope.CacheParentSubject(CredentialingEntity.Credential, credential.ID, credential.SubjectID);
            await RenewalCycles.CreatePending(scope, credential, version.RenewalLeadDays, provider, user);
            return {
                CredentialID: credential.ID,
                CredentialNumber: credential.CredentialNumber,
            };
        });
    }
}
