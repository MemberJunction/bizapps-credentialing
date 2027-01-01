import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CredentialingEntity, DecisionRules, NOT_FOUND_REASON } from '@mj-biz-apps/credentialing-core';

const PROGRAM_ID = 'A0000000-0000-0000-0000-000000000001';
const OUTCOME_ID = 'B0000000-0000-0000-0000-000000000001';
const DECISION_ID = 'C0000000-0000-0000-0000-000000000001';
const SUBJECT_ID = 'D0000000-0000-0000-0000-000000000001';
const CONDITION_ID = 'E0000000-0000-0000-0000-000000000001';
const ORG_ID = 'F0000000-0000-0000-0000-000000000001';
const APP_ID = '10000000-0000-0000-0000-000000000001';
const TEAM_ID = '20000000-0000-0000-0000-000000000001';
const REPORT_ID = '30000000-0000-0000-0000-000000000001';
const CREDENTIAL_ID = '40000000-0000-0000-0000-000000000001';
const CALLER = { ID: 'user-staff', Email: 'staff@example.test' };
const SYSTEM = { ID: 'user-system', Email: 'system@example.test' };

const db = {
    programReadable: true,
    outcomeDecisions: [] as Array<{ ID: string }>,
    decisionStatus: 'Draft' as 'Draft' | 'With Executive' | 'Signed' | null,
    applicationHistorical: false,
    conditionRow: { ID: CONDITION_ID, DecisionID: DECISION_ID, SubjectID: SUBJECT_ID } as { ID: string; DecisionID: string; SubjectID: string } | null,
    subjectByParent: SUBJECT_ID as string | null,
};

interface ViewParams {
    EntityName: string;
    ExtraFilter?: string;
    Fields?: string[];
}

function viewResult(p: ViewParams): { Success: boolean; Results: object[]; ErrorMessage?: string } {
    switch (p.EntityName) {
        case CredentialingEntity.Program:
            return { Success: true, Results: db.programReadable ? [{ ID: PROGRAM_ID, AccreditingOrganizationID: ORG_ID, Status: 'Active' }] : [] };
        case CredentialingEntity.Decision:
            if (p.Fields?.includes('Status')) {
                return { Success: true, Results: db.decisionStatus != null ? [{ Status: db.decisionStatus }] : [] };
            }
            if (p.Fields?.includes('SubjectID')) {
                return { Success: true, Results: db.subjectByParent != null ? [{ SubjectID: db.subjectByParent }] : [] };
            }
            return { Success: true, Results: db.outcomeDecisions };
        case CredentialingEntity.DecisionCondition:
            if (p.Fields?.includes('DecisionID')) {
                return { Success: true, Results: db.conditionRow != null ? [db.conditionRow] : [] };
            }
            return { Success: true, Results: db.subjectByParent != null ? [{ SubjectID: db.subjectByParent }] : [] };
        case CredentialingEntity.Application:
            if (p.Fields?.includes('IsHistorical')) {
                return { Success: true, Results: [{ IsHistorical: db.applicationHistorical }] };
            }
            return { Success: true, Results: db.subjectByParent != null ? [{ SubjectID: db.subjectByParent }] : [] };
        case CredentialingEntity.TeamReport:
        case CredentialingEntity.Credential:
            return { Success: true, Results: db.subjectByParent != null ? [{ SubjectID: db.subjectByParent }] : [] };
        default:
            return { Success: false, Results: [], ErrorMessage: `unexpected entity ${p.EntityName}` };
    }
}

/** The provider base classes the `@memberjunction/core` mock exports; the SQL Server provider mock extends them. */
const fakeProviders = vi.hoisted(() => {
    class DatabaseProviderBase {
        TransactionDepth = 0;
    }
    class ProviderBase extends DatabaseProviderBase {}
    return { DatabaseProviderBase, ProviderBase };
});

vi.mock('@memberjunction/global', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/global')>();
    return {
        ...actual,
        RegisterClass: () => () => {},
    };
});

vi.mock('@memberjunction/core', () => {
    class ValidationResult {
        Success = true;
        Errors: Array<{ Message: string }> = [];
    }
    class ValidationErrorInfo {
        constructor(public Source: string, public Message: string, public Value: unknown) {}
    }
    class BaseEntityResult {
        Errors: Array<{ Message: string }> = [];
        constructor(public Success: boolean, public Message: string, public Type: string) {}
        get CompleteMessage(): string {
            return this.Message;
        }
    }
    class BaseRemotableOperation {}
    class RemoteOperationError extends Error {
        constructor(public ResultCode: string, message: string) {
            super(message);
        }
    }
    const runView = {
        async RunView(p: ViewParams) {
            return viewResult(p);
        },
        async RunViews(params: ViewParams[]) {
            return params.map((p) => viewResult(p));
        },
    };
    return {
        BaseEntity: class {},
        EntityInfo: class {},
        BaseEntityResult,
        BaseRemotableOperation,
        RemoteOperationError,
        DatabaseProviderBase: fakeProviders.DatabaseProviderBase,
        ProviderBase: fakeProviders.ProviderBase,
        LogError: vi.fn(),
        RunInEntityTransaction: async <T>(_provider: object, work: () => Promise<T>): Promise<T> => work(),
        RunView: { FromMetadataProvider: () => runView },
        ValidationResult,
        ValidationErrorInfo,
    };
});

vi.mock('@memberjunction/sqlserver-dataprovider', async () => {
    class SQLServerDataProvider extends fakeProviders.ProviderBase {}
    return { SQLServerDataProvider };
});

vi.mock('@memberjunction/generic-database-provider', () => ({
    UserCache: { Instance: { GetSystemUser: () => SYSTEM } },
}));

vi.mock('@mj-biz-apps/credentialing-entities', async () => {
    const sqlServer = await import('@memberjunction/sqlserver-dataprovider');
    const provider = new sqlServer.SQLServerDataProvider();
    class FakeEntity {
        ID = '';
        IsSaved = false;
        ActiveUser = CALLER;
        ProviderToUse = provider;
        LatestResult: { CompleteMessage: string } | null = null;
        EntityInfo = { Name: 'Fake' };
        private readonly dirty = new Map<string, { Dirty: boolean; OldValue: unknown }>();
        MarkDirty(name: string, oldValue: unknown): void {
            this.dirty.set(name, { Dirty: true, OldValue: oldValue });
        }
        ResetDirty(): void {
            this.dirty.clear();
        }
        GetFieldByName(name: string) {
            return this.dirty.get(name) ?? { Name: name, Dirty: false, OldValue: null };
        }
        RegisterResultHistoryEntry(result: { CompleteMessage: string }) {
            this.LatestResult = result;
        }
        async Save(): Promise<boolean> {
            return true;
        }
        async Delete(): Promise<boolean> {
            return true;
        }
    }
    class ProgramOutcomeBase extends FakeEntity {
        override ID = OUTCOME_ID;
        ProgramID = PROGRAM_ID;
        Code = 'accredited';
        Label = 'Accredited';
        Disposition: 'Approved' | 'Deferred' | 'Denied' = 'Approved';
        Standing: 'Full' | 'Conditional' | 'Probation' | null = 'Full';
        RequiresConditions = false;
        Sequence = 1;
        IsActive = true;
    }
    class DecisionScopeBase extends FakeEntity {
        DecisionID = DECISION_ID;
        SubjectID = SUBJECT_ID;
        OrganizationID = ORG_ID;
        Label = 'Main Campus';
    }
    class DecisionConditionBase extends FakeEntity {
        override ID = CONDITION_ID;
        DecisionID = DECISION_ID;
        SubjectID = SUBJECT_ID;
        Sequence = 1;
        Body = 'Submit staffing plan.';
        DueOn = new Date('2027-01-01T00:00:00Z');
        Status: 'Open' | 'Submitted' | 'Met' | 'Not Met' | 'Waived' = 'Open';
        MonitoringApplicationID: string | null = null;
        ResolvedByUserID: string | null = null;
        ResolvedAt: Date | null = null;
        ResolutionNote: string | null = null;
    }
    class DecisionConditionStandardBase extends FakeEntity {
        DecisionConditionID = CONDITION_ID;
        SubjectID = SUBJECT_ID;
        StandardLineageKey = 'STD-1.1';
    }
    class ReviewTeamBase extends FakeEntity {
        ApplicationID = APP_ID;
        SubjectID = SUBJECT_ID;
        Kind: 'Desk Review' | 'Site Visit' | 'Oral Board' = 'Site Visit';
        Name = 'Visit Team';
        Status: 'Active' | 'Complete' | 'Dissolved' = 'Active';
    }
    class SiteVisitBase extends FakeEntity {
        ApplicationID = APP_ID;
        SubjectID = SUBJECT_ID;
        ReviewTeamID = TEAM_ID;
    }
    class SiteVisitInterviewBase extends FakeEntity {
        ApplicationID = APP_ID;
        SubjectID = SUBJECT_ID;
        ReviewTeamID = TEAM_ID;
        StandardID = '60000000-0000-0000-0000-000000000001';
        PersonEmail = 'rosa.diaz@cedargrove.example';
    }
    class OralBoardSessionBase extends FakeEntity {
        ApplicationID = APP_ID;
        SubjectID = SUBJECT_ID;
        ReviewTeamID = TEAM_ID;
    }
    class TeamReportBase extends FakeEntity {
        ApplicationID = APP_ID;
        SubjectID = SUBJECT_ID;
        ReviewTeamID = TEAM_ID;
    }
    class TeamReportFindingBase extends FakeEntity {
        TeamReportID = REPORT_ID;
        SubjectID = SUBJECT_ID;
        ReviewObservationID = '50000000-0000-0000-0000-000000000001';
    }
    class ReportResponseBase extends FakeEntity {
        TeamReportID = REPORT_ID;
        ApplicationID = APP_ID;
        SubjectID = SUBJECT_ID;
        SubmittedByUserID = CALLER.ID;
    }
    class ApplicationStandardScopeBase extends FakeEntity {
        ApplicationID = APP_ID;
        SubjectID = SUBJECT_ID;
        StandardID = '60000000-0000-0000-0000-000000000001';
    }
    class CredentialScopeBase extends FakeEntity {
        CredentialID = CREDENTIAL_ID;
        SubjectID = SUBJECT_ID;
        OrganizationID = ORG_ID;
        Label = 'Main Campus';
    }
    return {
        mjBizAppsCredentialingDecisionEntity: class extends FakeEntity {},
        mjBizAppsCredentialingProgramOutcomeEntity: ProgramOutcomeBase,
        mjBizAppsCredentialingDecisionScopeEntity: DecisionScopeBase,
        mjBizAppsCredentialingDecisionConditionEntity: DecisionConditionBase,
        mjBizAppsCredentialingDecisionConditionStandardEntity: DecisionConditionStandardBase,
        mjBizAppsCredentialingReviewTeamEntity: ReviewTeamBase,
        mjBizAppsCredentialingSiteVisitEntity: SiteVisitBase,
        mjBizAppsCredentialingSiteVisitInterviewEntity: SiteVisitInterviewBase,
        mjBizAppsCredentialingOralBoardSessionEntity: OralBoardSessionBase,
        mjBizAppsCredentialingTeamReportEntity: TeamReportBase,
        mjBizAppsCredentialingTeamReportFindingEntity: TeamReportFindingBase,
        mjBizAppsCredentialingReportResponseEntity: ReportResponseBase,
        mjBizAppsCredentialingApplicationStandardScopeEntity: ApplicationStandardScopeBase,
        mjBizAppsCredentialingCredentialScopeEntity: CredentialScopeBase,
    };
});

/** A review team's first save creates its application's review panel through Collaboration; these tests never reach it. */
vi.mock('../collaboration/ReviewPanelSpace.js', () => ({
    ReviewPanelSpace: { Ensure: vi.fn(async () => { throw new Error('No review panel is created in these tests.'); }) },
}));

const { OperationWrite } = await import('../guards/OperationWrite.js');
const { OPERATION_ONLY_REASON } = await import('@mj-biz-apps/credentialing-core');
const { ProgramOutcomeEntityServer, PROGRAM_OUTCOME_USED_REASON } = await import('../ProgramOutcomeEntityServer.js');
const { DecisionScopeEntityServer } = await import('../DecisionScopeEntityServer.js');
const { DecisionConditionEntityServer } = await import('../DecisionConditionEntityServer.js');
const { DecisionConditionStandardEntityServer } = await import('../DecisionConditionStandardEntityServer.js');
const { ReviewTeamEntityServer } = await import('../ReviewTeamEntityServer.js');
const { SiteVisitEntityServer } = await import('../SiteVisitEntityServer.js');
const { SiteVisitInterviewEntityServer } = await import('../SiteVisitInterviewEntityServer.js');
const { OralBoardSessionEntityServer } = await import('../OralBoardSessionEntityServer.js');
const { IMPORTED_RECORD_REASON } = await import('../guards/AppendOnly.js');
const { TeamReportEntityServer } = await import('../TeamReportEntityServer.js');
const { TeamReportFindingEntityServer } = await import('../TeamReportFindingEntityServer.js');
const { ReportResponseEntityServer } = await import('../ReportResponseEntityServer.js');
const { ApplicationStandardScopeEntityServer } = await import('../ApplicationStandardScopeEntityServer.js');
const { CredentialScopeEntityServer } = await import('../CredentialScopeEntityServer.js');

const sqlServer = await import('@memberjunction/sqlserver-dataprovider');
const { EntityInfo } = await import('@memberjunction/core');
/** The entity servers' constructors take the entity's metadata; the fake entity classes above ignore it. */
const ENTITY_INFO = new EntityInfo();

/** What the fake entity classes in the `@mj-biz-apps/credentialing-entities` mock above add for these tests. */
interface FakeEntityControls {
    IsSaved: boolean;
    MarkDirty(name: string, oldValue: unknown): void;
}

function isFakeEntity(entity: object): entity is FakeEntityControls {
    // A fake holds IsSaved as a plain writable field; a real BaseEntity has only its read-only getter.
    return Object.getOwnPropertyDescriptor(entity, 'IsSaved')?.writable === true && 'MarkDirty' in entity && typeof entity.MarkDirty === 'function';
}

/** The fake's test controls on an entity server built over the mocked entity classes; throws for any other object. */
function fake(entity: object): FakeEntityControls {
    if (!isFakeEntity(entity)) {
        throw new Error('Expected an entity built over the fake entity classes of this test.');
    }
    return entity;
}

const provider = new sqlServer.SQLServerDataProvider();

describe('Accreditation entity server subclasses', () => {
    beforeEach(() => {
        db.programReadable = true;
        db.outcomeDecisions = [];
        db.decisionStatus = 'Draft';
        db.applicationHistorical = false;
        db.conditionRow = { ID: CONDITION_ID, DecisionID: DECISION_ID, SubjectID: SUBJECT_ID };
        db.subjectByParent = SUBJECT_ID;
    });

    describe('direct writes outside OperationWrite', () => {
        it('refuses direct Save and Delete on every new entity subclass', async () => {
            const instances = [
                new ProgramOutcomeEntityServer(ENTITY_INFO),
                new DecisionScopeEntityServer(ENTITY_INFO),
                new DecisionConditionEntityServer(ENTITY_INFO),
                new DecisionConditionStandardEntityServer(ENTITY_INFO),
                new ReviewTeamEntityServer(ENTITY_INFO),
                new SiteVisitEntityServer(ENTITY_INFO),
                new SiteVisitInterviewEntityServer(ENTITY_INFO),
                new OralBoardSessionEntityServer(ENTITY_INFO),
                new TeamReportEntityServer(ENTITY_INFO),
                new TeamReportFindingEntityServer(ENTITY_INFO),
                new ReportResponseEntityServer(ENTITY_INFO),
                new ApplicationStandardScopeEntityServer(ENTITY_INFO),
                new CredentialScopeEntityServer(ENTITY_INFO),
            ];
            for (const entity of instances) {
                expect(await entity.Save()).toBe(false);
                expect(entity.LatestResult?.CompleteMessage).toBe(OPERATION_ONLY_REASON);
                expect(await entity.Delete()).toBe(false);
                expect(entity.LatestResult?.CompleteMessage).toBe(OPERATION_ONLY_REASON);
            }
        });
    });

    describe('SiteVisitInterviewEntityServer', () => {
        it('saves a new interview inside an operation, taking its subject from the application', async () => {
            const interview = new SiteVisitInterviewEntityServer(ENTITY_INFO);
            interview.SubjectID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
            await expect(OperationWrite.Run(provider, (scope) => scope.Save(interview))).resolves.toBeUndefined();
            expect(interview.SubjectID).toBe(SUBJECT_ID);
        });

        it('keeps its application, subject, review team, standard and email once saved', async () => {
            const interview = new SiteVisitInterviewEntityServer(ENTITY_INFO);
            fake(interview).IsSaved = true;
            interview.ApplicationID = '70000000-0000-0000-0000-000000000001';
            interview.SubjectID = '70000000-0000-0000-0000-000000000002';
            interview.ReviewTeamID = '70000000-0000-0000-0000-000000000003';
            interview.StandardID = '70000000-0000-0000-0000-000000000004';
            interview.PersonEmail = 'changed@other.example';
            fake(interview).MarkDirty('ApplicationID', APP_ID);
            fake(interview).MarkDirty('SubjectID', SUBJECT_ID);
            fake(interview).MarkDirty('ReviewTeamID', TEAM_ID);
            fake(interview).MarkDirty('StandardID', '60000000-0000-0000-0000-000000000001');
            fake(interview).MarkDirty('PersonEmail', 'rosa.diaz@cedargrove.example');
            await expect(OperationWrite.Run(provider, (scope) => scope.Save(interview))).resolves.toBeUndefined();
            expect(interview.ApplicationID).toBe(APP_ID);
            expect(interview.SubjectID).toBe(SUBJECT_ID);
            expect(interview.ReviewTeamID).toBe(TEAM_ID);
            expect(interview.StandardID).toBe('60000000-0000-0000-0000-000000000001');
            expect(interview.PersonEmail).toBe('rosa.diaz@cedargrove.example');
        });

        it('refuses changing an interview of an imported application', async () => {
            db.applicationHistorical = true;
            const interview = new SiteVisitInterviewEntityServer(ENTITY_INFO);
            fake(interview).IsSaved = true;
            fake(interview).MarkDirty('Status', 'Open');
            await expect(OperationWrite.Run(provider, (scope) => scope.Save(interview))).rejects.toThrow(IMPORTED_RECORD_REASON);
        });
    });

    describe('OralBoardSessionEntityServer', () => {
        it('saves a new session inside an operation, taking its subject from the application', async () => {
            const session = new OralBoardSessionEntityServer(ENTITY_INFO);
            session.SubjectID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
            await expect(OperationWrite.Run(provider, (scope) => scope.Save(session))).resolves.toBeUndefined();
            expect(session.SubjectID).toBe(SUBJECT_ID);
        });

        it('keeps its application, subject and review team once saved', async () => {
            const session = new OralBoardSessionEntityServer(ENTITY_INFO);
            fake(session).IsSaved = true;
            session.ApplicationID = '70000000-0000-0000-0000-000000000001';
            session.SubjectID = '70000000-0000-0000-0000-000000000002';
            session.ReviewTeamID = '70000000-0000-0000-0000-000000000003';
            fake(session).MarkDirty('ApplicationID', APP_ID);
            fake(session).MarkDirty('SubjectID', SUBJECT_ID);
            fake(session).MarkDirty('ReviewTeamID', TEAM_ID);
            await expect(OperationWrite.Run(provider, (scope) => scope.Save(session))).resolves.toBeUndefined();
            expect(session.ApplicationID).toBe(APP_ID);
            expect(session.SubjectID).toBe(SUBJECT_ID);
            expect(session.ReviewTeamID).toBe(TEAM_ID);
        });

        it('refuses changing a session of an imported application', async () => {
            db.applicationHistorical = true;
            const session = new OralBoardSessionEntityServer(ENTITY_INFO);
            fake(session).IsSaved = true;
            fake(session).MarkDirty('Location', null);
            await expect(OperationWrite.Run(provider, (scope) => scope.Save(session))).rejects.toThrow(IMPORTED_RECORD_REASON);
        });
    });

    describe('ProgramOutcomeEntityServer', () => {
        it('refuses when the parent Program is unreadable', async () => {
            db.programReadable = false;
            const outcome = new ProgramOutcomeEntityServer(ENTITY_INFO);
            await expect(OperationWrite.Run(provider, (scope) => scope.Save(outcome))).rejects.toThrow(NOT_FOUND_REASON);
        });

        it('once used by a Decision, refuses changes to Code, Disposition, Standing, RequiresConditions and refuses delete', async () => {
            db.outcomeDecisions = [{ ID: DECISION_ID }];
            const cases: Array<{ field: string; mutate: (o: InstanceType<typeof ProgramOutcomeEntityServer>) => void; oldVal: unknown }> = [
                { field: 'Code', mutate: (o) => { o.Code = 'other'; }, oldVal: 'accredited' },
                { field: 'Disposition', mutate: (o) => { o.Disposition = 'Denied'; }, oldVal: 'Approved' },
                { field: 'Standing', mutate: (o) => { o.Standing = 'Probation'; }, oldVal: 'Full' },
                { field: 'RequiresConditions', mutate: (o) => { o.RequiresConditions = true; }, oldVal: false },
            ];

            for (const c of cases) {
                const outcome = new ProgramOutcomeEntityServer(ENTITY_INFO);
                fake(outcome).IsSaved = true;
                c.mutate(outcome);
                fake(outcome).MarkDirty(c.field, c.oldVal);
                await expect(OperationWrite.Run(provider, (scope) => scope.Save(outcome))).rejects.toThrow(PROGRAM_OUTCOME_USED_REASON);
            }

            const toDelete = new ProgramOutcomeEntityServer(ENTITY_INFO);
            fake(toDelete).IsSaved = true;
            await expect(OperationWrite.Run(provider, (scope) => scope.Delete(toDelete))).rejects.toThrow(PROGRAM_OUTCOME_USED_REASON);
        });

        it('once used by a Decision, allows changing Label, Sequence and IsActive', async () => {
            db.outcomeDecisions = [{ ID: DECISION_ID }];
            const outcome = new ProgramOutcomeEntityServer(ENTITY_INFO);
            fake(outcome).IsSaved = true;
            outcome.Label = 'Accredited (Updated)';
            outcome.Sequence = 2;
            outcome.IsActive = false;
            fake(outcome).MarkDirty('Label', 'Accredited');
            fake(outcome).MarkDirty('Sequence', 1);
            fake(outcome).MarkDirty('IsActive', true);
            await expect(OperationWrite.Run(provider, (scope) => scope.Save(outcome))).resolves.toBeUndefined();
        });

        it('allows changing definition fields and deleting when no Decision references it', async () => {
            db.outcomeDecisions = [];
            const outcome = new ProgramOutcomeEntityServer(ENTITY_INFO);
            fake(outcome).IsSaved = true;
            outcome.Code = 'renamed';
            fake(outcome).MarkDirty('Code', 'accredited');
            await expect(OperationWrite.Run(provider, (scope) => scope.Save(outcome))).resolves.toBeUndefined();
            await expect(OperationWrite.Run(provider, (scope) => scope.Delete(outcome))).resolves.toBeUndefined();
        });
    });

    describe('DecisionScopeEntityServer', () => {
        it('follows the decision content freeze on create, update and delete', async () => {
            for (const frozen of ['With Executive', 'Signed'] as const) {
                db.decisionStatus = frozen;
                const expected = DecisionRules.CanEdit({ Status: frozen });
                const expectedMsg = expected.Allowed === false ? expected.Reason : '';
                const row = new DecisionScopeEntityServer(ENTITY_INFO);
                await expect(OperationWrite.Run(provider, (scope) => scope.Save(row))).rejects.toThrow(expectedMsg);

                fake(row).IsSaved = true;
                row.Label = 'Changed';
                fake(row).MarkDirty('Label', 'Main Campus');
                await expect(OperationWrite.Run(provider, (scope) => scope.Save(row))).rejects.toThrow(expectedMsg);
                await expect(OperationWrite.Run(provider, (scope) => scope.Delete(row))).rejects.toThrow(expectedMsg);
            }
        });
    });

    describe('DecisionConditionEntityServer', () => {
        it('freezes create, delete and content fields when the decision leaves Draft', async () => {
            for (const frozen of ['With Executive', 'Signed'] as const) {
                db.decisionStatus = frozen;
                const expected = DecisionRules.CanEdit({ Status: frozen });
                const expectedMsg = expected.Allowed === false ? expected.Reason : '';

                const created = new DecisionConditionEntityServer(ENTITY_INFO);
                await expect(OperationWrite.Run(provider, (scope) => scope.Save(created))).rejects.toThrow(expectedMsg);

                for (const field of ['Body', 'DueOn', 'Sequence'] as const) {
                    const updated = new DecisionConditionEntityServer(ENTITY_INFO);
                    fake(updated).IsSaved = true;
                    fake(updated).MarkDirty(field, 'old');
                    await expect(OperationWrite.Run(provider, (scope) => scope.Save(updated))).rejects.toThrow(expectedMsg);
                }

                const deleted = new DecisionConditionEntityServer(ENTITY_INFO);
                fake(deleted).IsSaved = true;
                await expect(OperationWrite.Run(provider, (scope) => scope.Delete(deleted))).rejects.toThrow(expectedMsg);
            }
        });

        it('allows tracking-field updates after the decision is signed', async () => {
            db.decisionStatus = 'Signed';
            const updated = new DecisionConditionEntityServer(ENTITY_INFO);
            fake(updated).IsSaved = true;
            updated.Status = 'Met';
            updated.MonitoringApplicationID = APP_ID;
            updated.ResolvedByUserID = CALLER.ID;
            updated.ResolvedAt = new Date();
            updated.ResolutionNote = 'Verified.';
            fake(updated).MarkDirty('Status', 'Open');
            fake(updated).MarkDirty('MonitoringApplicationID', null);
            fake(updated).MarkDirty('ResolvedByUserID', null);
            fake(updated).MarkDirty('ResolvedAt', null);
            fake(updated).MarkDirty('ResolutionNote', null);
            await expect(OperationWrite.Run(provider, (scope) => scope.Save(updated))).resolves.toBeUndefined();
        });
    });

    describe('DecisionConditionStandardEntityServer', () => {
        it('follows the decision content freeze on create, update and delete', async () => {
            for (const frozen of ['With Executive', 'Signed'] as const) {
                db.decisionStatus = frozen;
                const expected = DecisionRules.CanEdit({ Status: frozen });
                const expectedMsg = expected.Allowed === false ? expected.Reason : '';

                const row = new DecisionConditionStandardEntityServer(ENTITY_INFO);
                await expect(OperationWrite.Run(provider, (scope) => scope.Save(row))).rejects.toThrow(expectedMsg);

                fake(row).IsSaved = true;
                await expect(OperationWrite.Run(provider, (scope) => scope.Save(row))).rejects.toThrow(expectedMsg);
                await expect(OperationWrite.Run(provider, (scope) => scope.Delete(row))).rejects.toThrow(expectedMsg);
            }
        });
    });
});
