import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import { CredentialingOperation } from './OperationKeys.js';

/** Input payload for staff recording a manual or external assessment result on an Assessment standard. */
export interface RecordAssessmentResultInput {
    ApplicationID: string;
    StandardID: string;
    Passed: boolean;
    Score: number | null;
    Source: string;
    ExternalReference: string | null;
    Reason: string;
}

/** Output payload for `Credentialing.RecordAssessmentResult`. */
export interface RecordAssessmentResultOutput {
    AssessmentResultID: string;
    RecordedAt: string;
}

/**
 * Staff operation recording a current `AssessmentResult` on an Assessment standard of an
 * application that is not historical and has not left `In Review`. Requires a reason.
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.RecordAssessmentResult)
export class RecordAssessmentResultOperation extends BaseRemotableOperation<
    RecordAssessmentResultInput,
    RecordAssessmentResultOutput
> {
    public readonly OperationKey: string = CredentialingOperation.RecordAssessmentResult;
}
