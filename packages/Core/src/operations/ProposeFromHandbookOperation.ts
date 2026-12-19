import { BaseRemotableOperation } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { IntakeMode } from '../rules/ResponseRules.js';
import type { ResponseType } from '../rules/StandardAuthoringRules.js';
import { CredentialingOperation } from './OperationKeys.js';

/** Input of `Credentialing.ProposeFromHandbook`. */
export interface ProposeFromHandbookInput {
    ProgramVersionID: string;
    FileName: string;
    Base64: string;
}

/** One standard proposed from an uploaded handbook. */
export interface ProposedStandard {
    Code: string;
    Statement: string;
    Guidance: string | null;
    ResponseType: ResponseType;
    IntakeMode: IntakeMode;
    EvidenceHint: string | null;
    AlreadyExists: boolean;
}

/** One section proposed from an uploaded handbook. */
export interface ProposedSection {
    Number: string;
    Name: string;
    Standards: ProposedStandard[];
}

/** Output of `Credentialing.ProposeFromHandbook`. */
export interface ProposeFromHandbookOutput {
    Sections: ProposedSection[];
    NotUsed: string[];
}

/**
 * Extracts text from a staff-uploaded handbook and proposes sections and standards without
 * writing anything to the program version (FRD FR-2.8).
 *
 * Contract only; server body lives in `@mj-biz-apps/credentialing-core-entities-server`.
 */
@RegisterClass(BaseRemotableOperation, CredentialingOperation.ProposeFromHandbook)
export class ProposeFromHandbookOperation extends BaseRemotableOperation<ProposeFromHandbookInput, ProposeFromHandbookOutput> {
    public readonly OperationKey: string = CredentialingOperation.ProposeFromHandbook;
}
