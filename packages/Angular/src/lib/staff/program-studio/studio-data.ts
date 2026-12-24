/**
 * The reads Program Studio makes, and the row shapes its widgets display.
 *
 * The program list is one view. A program is two `RunViews` calls — first the program, its versions and
 * its outcomes; then every version's sections, standards and document requirements and the committee
 * types (a catalog the New committee form lists; it rides in the second call, so the page makes no
 * call of its own for it) — and, beside the second, one `Credentialing.GetCommittees` call for the
 * committees of the program's organization. No Credentialing role reads BizApps Committees' committees
 * in its own right, so they come from that operation. After a committee is created the committees alone
 * are read again ({@link StudioData.Committees}), so unsaved settings are kept. The views take two calls
 * because the second read is filtered by IDs the first returns: MJAPI refuses a browser filter that
 * reads a row-level-security filtered view in a subquery (`Invalid ExtraFilter: entity … is
 * row-level-security filtered for you`), so the filters carry literal ID lists instead.
 *
 * Display rows are `simple` with only the fields shown; versions are entity objects because their
 * settings and status are edited and saved here. A section, standard or document requirement is
 * loaded as an entity object only when it is opened for editing.
 */
import { RunView, type IMetadataProvider, type RunViewParams, type RunViewResult } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID } from '@memberjunction/global';
import { CredentialingEntity, GetCommitteesOperation, type OrganizationCommittee } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingDocumentRequirementEntity,
    mjBizAppsCredentialingProgramEntity,
    mjBizAppsCredentialingProgramOutcomeEntity,
    mjBizAppsCredentialingProgramVersionEntity,
    mjBizAppsCredentialingProgramVersionHookEntity,
    mjBizAppsCredentialingProgramVersionStageEntity,
    mjBizAppsCredentialingSectionEntity,
    mjBizAppsCredentialingStandardEntity,
} from '@mj-biz-apps/credentialing-entities';
import type { mjBizAppsCommitteesTypeEntity } from '@mj-biz-apps/committees-entities';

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
export type CommitteeRow = OrganizationCommittee;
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
}

/** What a program load found: the program, or that it does not exist for this user. */
export type ProgramLoad = { Found: true; Bundle: ProgramBundle } | { Found: false };

/** A way to read as the signed-in user: views, and the committees of an accrediting organization. */
export interface StudioDataSource {
    RunViews<T>(params: RunViewParams[]): Promise<RunViewResult<T>[]>;
    /** The committees of an accrediting organization the user is staff of, by name. Rejects when they cannot be read. */
    Committees(accreditingOrganizationID: string): Promise<CommitteeRow[]>;
}

/** One row of any view the program load reads. */
type BundleRow = ProgramRow | OutcomeRow | mjBizAppsCredentialingProgramVersionEntity | SectionRow | StandardRow | RequirementRow | StageRow | HookRow | CommitteeTypeRow | IntakeFormRow | RubricRow;

export class StudioData {
    constructor(private readonly source: StudioDataSource) {}

    /** Reads through `provider` (a component's `ProviderToUse`). */
    public static ForProvider(provider: IMetadataProvider): StudioData {
        const runView = RunView.FromMetadataProvider(provider);
        return new StudioData({
            RunViews: <T>(params: RunViewParams[]) => runView.RunViews<T>(params),
            Committees: (accreditingOrganizationID: string) => StudioData.committeesThrough(provider, accreditingOrganizationID),
        });
    }

    /** `Credentialing.GetCommittees` through `provider`; a refusal or a failure rejects with its message. */
    private static async committeesThrough(provider: IMetadataProvider, accreditingOrganizationID: string): Promise<CommitteeRow[]> {
        const result = await new GetCommitteesOperation().Execute({ AccreditingOrganizationID: accreditingOrganizationID }, { provider });
        if (!result.Success || result.Output == null) {
            throw new Error(result.ErrorMessage || 'Program Studio could not load the committees.');
        }
        return result.Output.Committees;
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
     * The program and everything under it: two view calls, and the committees of its organization beside the
     * second. A program the user cannot read is not found; neither is an ID that is not a UUID, for which
     * nothing is read at all.
     */
    public async LoadProgram(programID: string): Promise<ProgramLoad> {
        if (!IsValidUUID(programID)) {
            return { Found: false };
        }
        const first = await this.source.RunViews<BundleRow>(StudioData.ProgramParams(programID));
        StudioData.throwIfFailed(first);
        const [program, versions, outcomes] = first;
        if (program.Results.length === 0) {
            return { Found: false };
        }
        const programRow = program.Results[0] as ProgramRow;
        const versionRows = versions.Results as mjBizAppsCredentialingProgramVersionEntity[];
        const outcomeRows = outcomes.Results as OutcomeRow[];
        const [second, committees] = await Promise.all([
            this.source.RunViews<BundleRow>(StudioData.TreeParams(versionRows.map((v) => v.ID))),
            this.source.Committees(programRow.AccreditingOrganizationID),
        ]);
        StudioData.throwIfFailed(second);
        const [sections, standards, requirements, stages, hooks, committeeTypes, intakeForms, rubrics] = second;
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
                Committees: committees,
                CommitteeTypes: committeeTypes.Results as CommitteeTypeRow[],
                IntakeForms: intakeForms.Results as IntakeFormRow[],
                Rubrics: (rubrics?.Results as RubricRow[] | undefined) ?? [],
            },
        };
    }

    /** The committees of one accrediting organization, by name, in one call. */
    public async Committees(accreditingOrganizationID: string): Promise<CommitteeRow[]> {
        return this.source.Committees(accreditingOrganizationID);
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

    /** The first call: the program, its versions and its outcomes. */
    public static ProgramParams(programID: string): RunViewParams[] {
        const id = EscapeSQLString(programID);
        return [
            { EntityName: CredentialingEntity.Program, Fields: PROGRAM_FIELDS, ExtraFilter: `ID = '${id}'`, ResultType: 'simple' },
            { EntityName: CredentialingEntity.ProgramVersion, ExtraFilter: `ProgramID = '${id}'`, OrderBy: '__mj_CreatedAt DESC', ResultType: 'entity_object' },
            { EntityName: CredentialingEntity.ProgramOutcome, Fields: OUTCOME_FIELDS, ExtraFilter: `ProgramID = '${id}'`, OrderBy: 'Sequence, Code', ResultType: 'simple' },
        ];
    }

    /**
     * The second call: the versions' sections, standards and requirements, and the committee types.
     */
    public static TreeParams(versionIDs: readonly string[]): RunViewParams[] {
        const underVersions = StudioData.inList('ProgramVersionID', versionIDs);
        return [
            { EntityName: CredentialingEntity.Section, Fields: SECTION_FIELDS, ExtraFilter: underVersions, OrderBy: 'Sequence, Number', ResultType: 'simple' },
            { EntityName: CredentialingEntity.Standard, Fields: STANDARD_FIELDS, ExtraFilter: underVersions, OrderBy: 'Sequence, Code', ResultType: 'simple' },
            { EntityName: CredentialingEntity.DocumentRequirement, Fields: REQUIREMENT_FIELDS, ExtraFilter: underVersions, OrderBy: 'Sequence, Name', ResultType: 'simple' },
            { EntityName: CredentialingEntity.ProgramVersionStage, Fields: STAGE_FIELDS, ExtraFilter: underVersions, OrderBy: 'StageCode', ResultType: 'simple' },
            { EntityName: CredentialingEntity.ProgramVersionHook, Fields: HOOK_FIELDS, ExtraFilter: underVersions, OrderBy: 'Sequence, Name', ResultType: 'simple' },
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
