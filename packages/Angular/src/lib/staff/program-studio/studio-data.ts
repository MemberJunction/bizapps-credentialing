/**
 * The reads Program Studio makes, and the row shapes its widgets display.
 *
 * Three calls in all: the program list (one view), then a program in two `RunViews` calls — first
 * the program, its versions and the user's accrediting organizations; then every version's sections,
 * standards and document requirements, the committees of the program's organization and the committee
 * types (a catalog the New committee form lists; it rides in the second call, so the page makes no
 * call of its own for it). After a committee is created the committees alone are read again
 * ({@link StudioData.Committees}), so unsaved settings are kept. It takes two
 * because the second read is filtered by IDs the first returns: MJAPI refuses a browser filter that
 * reads a row-level-security filtered view in a subquery (`Invalid ExtraFilter: entity … is
 * row-level-security filtered for you`), so the filters carry literal ID lists instead.
 *
 * Display rows are `simple` with only the fields shown; versions are entity objects because their
 * settings and status are edited and saved here. A section, standard or document requirement is
 * loaded as an entity object only when it is opened for editing.
 */
import { RunView, type IMetadataProvider, type RunViewParams, type RunViewResult } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingAccreditingOrganizationEntity,
    mjBizAppsCredentialingDocumentRequirementEntity,
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramOutcomeEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
    mjBizAppsCredentialingProgramVersionStageEntity,
    mjBizAppsCredentialingSectionEntity,
    mjBizAppsCredentialingStandardEntity,
} from '@mj-biz-apps/credentialing-entities';
import type { mjBizAppsCommitteesCommitteeEntity, mjBizAppsCommitteesTypeEntity } from '@mj-biz-apps/committees-entities';

/** The committees entity, owned by BizApps Committees. */
export const COMMITTEE_ENTITY = 'Committees: Committees';
/** The committee types entity (a catalog), owned by BizApps Committees. */
export const COMMITTEE_TYPE_ENTITY = 'Committees: Types';
/** The forms entity, owned by BizApps Forms. */
export const FORMS_ENTITY = 'MJ_BizApps_Forms: Forms';
/** The core rubrics entity, used to link an Assessment standard to an oral board rubric. */
export const RUBRIC_ENTITY = 'MJ: Rubrics';

export type ProgramListRow = Pick<
    mjBizAppsCredentialingProgramEntity,
    'ID' | 'Name' | 'ProgramType' | 'CredentialPrefix' | 'AccreditingOrganization' | 'Status'
>;
export type ProgramRow = Pick<
    mjBizAppsCredentialingProgramEntity,
    'ID' | 'Name' | 'Description' | 'ProgramType' | 'SubjectType' | 'SubjectNoun' | 'CredentialPrefix' | 'AccreditingOrganizationID' | 'AccreditingOrganization' | 'Status'
>;
export type SectionRow = Pick<mjBizAppsCredentialingSectionEntity, 'ID' | 'ProgramVersionID' | 'Number' | 'Name' | 'Description' | 'Sequence'>;
export type StandardRow = Pick<
    mjBizAppsCredentialingStandardEntity,
    'ID' | 'SectionID' | 'ProgramVersionID' | 'Code' | 'Statement' | 'ResponseType' | 'IntakeMode' | 'EvaluationMode' | 'IsInterpretive' | 'IsEligibility' | 'Sequence'
>;
export type RequirementRow = Pick<
    mjBizAppsCredentialingDocumentRequirementEntity,
    'ID' | 'ProgramVersionID' | 'Name' | 'Description' | 'IsRequired' | 'SensitivityPolicy' | 'Sequence'
>;
export type StageRow = Pick<mjBizAppsCredentialingProgramVersionStageEntity, 'ID' | 'ProgramVersionID' | 'StageCode' | 'WindowDays'>;
export type HookRow = Pick<
    mjBizAppsCredentialingProgramVersionHookEntity,
    | 'ID'
    | 'ProgramVersionID'
    | 'Name'
    | 'StageCode'
    | 'HookPoint'
    | 'TargetKind'
    | 'ActionID'
    | 'AgentID'
    | 'Action'
    | 'Agent'
    | 'IsBlocking'
    | 'TimeoutHours'
    | 'OnFailure'
    | 'Sequence'
>;
export type OutcomeRow = Pick<
    mjBizAppsCredentialingProgramOutcomeEntity,
    'ID' | 'Code' | 'Label' | 'Disposition' | 'Standing' | 'RequiresConditions' | 'Sequence' | 'IsActive'
>;
export type OrganizationRow = Pick<mjBizAppsCredentialingAccreditingOrganizationEntity, 'ID' | 'OrganizationID'>;
export type CommitteeRow = Pick<mjBizAppsCommitteesCommitteeEntity, 'ID' | 'Name' | 'Status'>;
export type CommitteeTypeRow = Pick<mjBizAppsCommitteesTypeEntity, 'ID' | 'Name'>;
export interface IntakeFormRow {
    ID: string;
    Name: string;
}
export interface RubricRow {
    ID: string;
    Name: string;
}

const PROGRAM_LIST_FIELDS: (keyof ProgramListRow)[] = ['ID', 'Name', 'ProgramType', 'CredentialPrefix', 'AccreditingOrganization', 'Status'];
const PROGRAM_FIELDS: (keyof ProgramRow)[] = [
    'ID', 'Name', 'Description', 'ProgramType', 'SubjectType', 'SubjectNoun', 'CredentialPrefix', 'AccreditingOrganizationID', 'AccreditingOrganization', 'Status',
];
const SECTION_FIELDS: (keyof SectionRow)[] = ['ID', 'ProgramVersionID', 'Number', 'Name', 'Description', 'Sequence'];
const STANDARD_FIELDS: (keyof StandardRow)[] = [
    'ID', 'SectionID', 'ProgramVersionID', 'Code', 'Statement', 'ResponseType', 'IntakeMode', 'EvaluationMode', 'IsInterpretive', 'IsEligibility', 'Sequence',
];
const REQUIREMENT_FIELDS: (keyof RequirementRow)[] = ['ID', 'ProgramVersionID', 'Name', 'Description', 'IsRequired', 'SensitivityPolicy', 'Sequence'];
const STAGE_FIELDS: (keyof StageRow)[] = ['ID', 'ProgramVersionID', 'StageCode', 'WindowDays'];
const HOOK_FIELDS: (keyof HookRow)[] = [
    'ID',
    'ProgramVersionID',
    'Name',
    'StageCode',
    'HookPoint',
    'TargetKind',
    'ActionID',
    'AgentID',
    'Action',
    'Agent',
    'IsBlocking',
    'TimeoutHours',
    'OnFailure',
    'Sequence',
];
const OUTCOME_FIELDS: (keyof OutcomeRow)[] = [
    'ID',
    'Code',
    'Label',
    'Disposition',
    'Standing',
    'RequiresConditions',
    'Sequence',
    'IsActive',
];
const ORGANIZATION_FIELDS: (keyof OrganizationRow)[] = ['ID', 'OrganizationID'];
const COMMITTEE_FIELDS: (keyof CommitteeRow)[] = ['ID', 'Name', 'Status'];
const COMMITTEE_TYPE_FIELDS: (keyof CommitteeTypeRow)[] = ['ID', 'Name'];
const INTAKE_FORM_FIELDS: (keyof IntakeFormRow)[] = ['ID', 'Name'];

/** Everything Program Studio shows for one program. */
export interface ProgramBundle {
    Program: ProgramRow;
    /** Newest first. */
    Versions: mjBizAppsCredentialingProgramVersionEntity[];
    Outcomes: OutcomeRow[];
    Sections: SectionRow[];
    Standards: StandardRow[];
    Requirements: RequirementRow[];
    Stages: StageRow[];
    Hooks: HookRow[];
    Committees: CommitteeRow[];
    /** The kinds of committee a new committee can be, by name. */
    CommitteeTypes: CommitteeTypeRow[];
    /** Published non-template forms readable by the signed-in staff user for intake linking. */
    IntakeForms: IntakeFormRow[];
    /** Active published rubrics readable by the signed-in staff user for oral board standards. */
    Rubrics: RubricRow[];
    /** The BizApps Common organization behind the program's accrediting organization; null when the user cannot read it. */
    CommonOrganizationID: string | null;
}

/** What a program load found: the program, or that it does not exist for this user. */
export type ProgramLoad = { Found: true; Bundle: ProgramBundle } | { Found: false };

/** A way to run views as the signed-in user. A `RunView` over `ProviderToUse` satisfies it. */
export interface StudioDataSource {
    RunViews<T>(params: RunViewParams[]): Promise<RunViewResult<T>[]>;
}

/** One row of any view the program load reads. */
type BundleRow = ProgramRow | OutcomeRow | OrganizationRow | mjBizAppsCredentialingProgramVersionEntity | SectionRow | StandardRow | RequirementRow | StageRow | HookRow | CommitteeRow | CommitteeTypeRow | IntakeFormRow | RubricRow;

export class StudioData {
    constructor(private readonly source: StudioDataSource) {}

    /** Reads through `provider` (a component's `ProviderToUse`). */
    public static ForProvider(provider: IMetadataProvider): StudioData {
        const runView = RunView.FromMetadataProvider(provider);
        return new StudioData({ RunViews: <T>(params: RunViewParams[]) => runView.RunViews<T>(params) });
    }

    /** The programs the user can read (the row filter limits them to the user's organizations), by name. */
    public async ProgramList(): Promise<ProgramListRow[]> {
        const [result] = await this.source.RunViews<ProgramListRow>([
            { EntityName: CredentialingEntity.Program, Fields: PROGRAM_LIST_FIELDS, OrderBy: 'Name', ResultType: 'simple' },
        ]);
        StudioData.throwIfFailed([result]);
        return result.Results;
    }

    /**
     * The program and everything under it, in two calls. A program the user cannot read is not found;
     * neither is an ID that is not a UUID, for which nothing is read at all.
     */
    public async LoadProgram(programID: string): Promise<ProgramLoad> {
        if (!IsValidUUID(programID)) {
            return { Found: false };
        }
        const first = await this.source.RunViews<BundleRow>(StudioData.ProgramParams(programID));
        StudioData.throwIfFailed(first);
        const [program, versions, organizations, outcomes] = first;
        if (program.Results.length === 0) {
            return { Found: false };
        }
        const programRow = program.Results[0] as ProgramRow;
        const versionRows = versions.Results as mjBizAppsCredentialingProgramVersionEntity[];
        const outcomeRows = outcomes.Results as OutcomeRow[];
        const organization = (organizations.Results as OrganizationRow[]).find((o) => UUIDsEqual(o.ID, programRow.AccreditingOrganizationID));
        const commonOrganizationID = organization?.OrganizationID ?? null;
        const second = await this.source.RunViews<BundleRow>(StudioData.TreeParams(versionRows.map((v) => v.ID), commonOrganizationID));
        StudioData.throwIfFailed(second);
        const [sections, standards, requirements, stages, hooks, committees, committeeTypes, intakeForms, rubrics] = second;
        return {
            Found: true,
            Bundle: {
                Program: programRow,
                Versions: versionRows,
                Outcomes: outcomeRows,
                Sections: sections.Results as SectionRow[],
                Standards: standards.Results as StandardRow[],
                Requirements: requirements.Results as RequirementRow[],
                Stages: stages.Results as StageRow[],
                Hooks: hooks.Results as HookRow[],
                Committees: committees.Results as CommitteeRow[],
                CommitteeTypes: committeeTypes.Results as CommitteeTypeRow[],
                IntakeForms: intakeForms.Results as IntakeFormRow[],
                Rubrics: (rubrics?.Results as RubricRow[] | undefined) ?? [],
                CommonOrganizationID: commonOrganizationID,
            },
        };
    }

    /** The committees owned by one Common organization, by name, in one call (none when it is unknown). */
    public async Committees(commonOrganizationID: string | null): Promise<CommitteeRow[]> {
        const [result] = await this.source.RunViews<CommitteeRow>([StudioData.CommitteeParams(commonOrganizationID)]);
        StudioData.throwIfFailed([result]);
        return result.Results;
    }

    /**
     * `committees` with `created` in it, by name: what the list holds once a committee was created,
     * for when it cannot be read again. A committee already listed is not added twice.
     */
    public static WithCommittee(committees: readonly CommitteeRow[], created: Pick<CommitteeRow, 'ID' | 'Name'>): CommitteeRow[] {
        const wanted = created.ID.toLowerCase();
        if (committees.some((c) => c.ID.toLowerCase() === wanted)) {
            return [...committees];
        }
        const added: CommitteeRow = { ID: created.ID, Name: created.Name, Status: 'Active' };
        return [...committees, added].sort((a, b) => a.Name.localeCompare(b.Name));
    }

    /** The first call: the program, its versions, and the accrediting organizations the user can read. */
    public static ProgramParams(programID: string): RunViewParams[] {
        const id = EscapeSQLString(programID);
        return [
            { EntityName: CredentialingEntity.Program, Fields: PROGRAM_FIELDS, ExtraFilter: `ID = '${id}'`, ResultType: 'simple' },
            { EntityName: CredentialingEntity.ProgramVersion, ExtraFilter: `ProgramID = '${id}'`, OrderBy: '__mj_CreatedAt DESC', ResultType: 'entity_object' },
            { EntityName: CredentialingEntity.AccreditingOrganization, Fields: ORGANIZATION_FIELDS, ResultType: 'simple' },
            { EntityName: CredentialingEntity.ProgramOutcome, Fields: OUTCOME_FIELDS, ExtraFilter: `ProgramID = '${id}'`, OrderBy: 'Sequence, Code', ResultType: 'simple' },
        ];
    }

    /** The committees owned by one Common organization, by name (none when it is unknown). */
    public static CommitteeParams(commonOrganizationID: string | null): RunViewParams {
        const committees = commonOrganizationID ? `OrganizationID = '${EscapeSQLString(commonOrganizationID)}'` : '1 = 0';
        return { EntityName: COMMITTEE_ENTITY, Fields: COMMITTEE_FIELDS, ExtraFilter: committees, OrderBy: 'Name', ResultType: 'simple' };
    }

    /**
     * The second call: the versions' sections, standards and requirements, the committees owned by
     * the program's Common organization (none when it is unknown), and the committee types.
     */
    public static TreeParams(versionIDs: readonly string[], commonOrganizationID: string | null): RunViewParams[] {
        const underVersions = StudioData.inList('ProgramVersionID', versionIDs);
        return [
            { EntityName: CredentialingEntity.Section, Fields: SECTION_FIELDS, ExtraFilter: underVersions, OrderBy: 'Sequence, Number', ResultType: 'simple' },
            { EntityName: CredentialingEntity.Standard, Fields: STANDARD_FIELDS, ExtraFilter: underVersions, OrderBy: 'Sequence, Code', ResultType: 'simple' },
            { EntityName: CredentialingEntity.DocumentRequirement, Fields: REQUIREMENT_FIELDS, ExtraFilter: underVersions, OrderBy: 'Sequence, Name', ResultType: 'simple' },
            { EntityName: CredentialingEntity.ProgramVersionStage, Fields: STAGE_FIELDS, ExtraFilter: underVersions, OrderBy: 'StageCode', ResultType: 'simple' },
            { EntityName: CredentialingEntity.ProgramVersionHook, Fields: HOOK_FIELDS, ExtraFilter: underVersions, OrderBy: 'Sequence, Name', ResultType: 'simple' },
            StudioData.CommitteeParams(commonOrganizationID),
            { EntityName: COMMITTEE_TYPE_ENTITY, Fields: COMMITTEE_TYPE_FIELDS, OrderBy: 'Name', ResultType: 'simple' },
            { EntityName: FORMS_ENTITY, Fields: INTAKE_FORM_FIELDS, ExtraFilter: "Status = 'Published' AND IsTemplate = 0", OrderBy: 'Name', ResultType: 'simple' },
            { EntityName: RUBRIC_ENTITY, Fields: ['ID', 'Name'], OrderBy: 'Name', ResultType: 'simple' },
        ];
    }

    /** `column IN ('a', 'b')`, or a filter matching nothing for an empty list. */
    private static inList(column: string, ids: readonly string[]): string {
        if (ids.length === 0) {
            return '1 = 0';
        }
        return `${column} IN (${ids.map((id) => `'${EscapeSQLString(id)}'`).join(', ')})`;
    }

    private static throwIfFailed<T>(results: RunViewResult<T>[]): void {
        const failed = results.find((r) => !r || !r.Success);
        if (failed) {
            throw new Error(failed.ErrorMessage || 'Program Studio could not load its data.');
        }
    }
}
