import { CompositeKey, LogStatus, RunView, type BaseEntity, type IMetadataProvider, type RunViewParams, type UserInfo } from '@memberjunction/core';
import { IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import { CredentialingEntity, RENEWAL_EXPIRY_REASON, type VersionStatus } from '@mj-biz-apps/credentialing-core';
import type {
    mjBizAppsCredentialingCredentialEntity,
    mjBizAppsCredentialingCredentialStatusChangeEntity,
    mjBizAppsCredentialingCycleEntity,
} from '@mj-biz-apps/credentialing-entities';
import { AuthoringLock } from '../guards/AuthoringLock.js';
import { OperationWrite, type OperationWriteScope } from '../guards/OperationWrite.js';
import { SystemUser } from '../guards/SystemUser.js';
import { HookTriggers } from '../hooks/HookTriggers.js';
import { Notifications } from '../notify/Notifications.js';
import { ApplicationCreation } from '../operations/ApplicationCreation.js';
import { OperationSupport } from '../operations/OperationSupport.js';
import { ParseDateOrNull } from '../operations/PipelineSupport.js';
import { PrefillRunner } from '../prefill/PrefillRunner.js';
import { CredentialingServices } from '../services/CredentialingServices.js';
import type { RenewalCandidate, RenewalData, RenewalStep, RenewalUnit, RenewalUnitState, RenewalVersionState } from './RenewalSweep.js';

type CredentialEntity = mjBizAppsCredentialingCredentialEntity;
type CycleEntity = mjBizAppsCredentialingCycleEntity;

const PURPOSE = 'Running the renewal sweep';

/** A candidate row of the listing reads. */
interface CandidateRow {
    CredentialID: string;
    SubjectID: string;
}

/** A credential row read as a candidate. */
interface CredentialCandidateRow {
    ID: string;
    SubjectID: string;
}

/** An application ID. */
interface IDRow {
    ID: string;
}

/** A version of the credential's program, as the unit reads it. */
interface VersionRow {
    ID: string;
    Label: string;
    Status: VersionStatus;
    ActivatedAt: Date | string | null;
    AutoCarryForwardOnRenewal: boolean | number;
    ExpiryReminderLeadDays: string;
}

/** An application of the subject, newest first, for the notification context. */
interface ContextApplicationRow {
    ID: string;
    CycleID: string | null;
    IsHistorical: boolean | number;
}

/** The UTC date of `date` as `YYYY-MM-DD`, for comparing with DATE columns. */
function utcDateText(date: Date): string {
    return date.toISOString().slice(0, 10);
}

function bool(value: boolean | number): boolean {
    return value === true || value === 1;
}

/**
 * The renewal sweep against the database. Listings are read as the system user on an isolated provider
 * of their own; each unit is one `OperationWrite` transaction on its own isolated provider
 * (`CredentialingServices.InBackground`) holding the subject lock and then the credential lock, with
 * every row re-read under them and every write saved as the system user, its notifications queued in
 * the same transaction.
 */
export class DatabaseRenewalData implements RenewalData {
    public ListCandidates(step: RenewalStep, today: Date, only: readonly string[] | null): Promise<RenewalCandidate[]> {
        if (only != null && only.filter((id) => IsValidUUID(id)).length === 0) {
            return Promise.resolve([]);
        }
        return CredentialingServices.InBackground(async (provider) => {
            const credentials = DatabaseRenewalData.view(CredentialingEntity.Credential, provider);
            const applications = DatabaseRenewalData.view(CredentialingEntity.Application, provider);
            const day = utcDateText(today);
            const renewable = `CredentialID IN (SELECT c.ID FROM ${credentials} c WHERE c.Status IN ('Active', 'Expired'))`;
            const active = `CredentialID IN (SELECT c.ID FROM ${credentials} c WHERE c.Status = 'Active')`;
            switch (step) {
                case 'Open':
                    return DatabaseRenewalData.cycleCandidates(provider, `Status = 'Pending' AND WindowOpensOn <= '${day}' AND ${renewable}`, only);
                case 'Create':
                    return DatabaseRenewalData.cycleCandidates(
                        provider,
                        `Status = 'Open' AND ${renewable} AND ID NOT IN (SELECT a.CycleID FROM ${applications} a WHERE a.CycleID IS NOT NULL AND a.IsHistorical = 0)`,
                        only,
                    );
                case 'Remind':
                    return DatabaseRenewalData.cycleCandidates(provider, `Status <> 'Closed' AND ${active}`, only);
                case 'Expire': {
                    const rows = await DatabaseRenewalData.read<CredentialCandidateRow>(
                        provider,
                        CredentialingEntity.Credential,
                        `Status = 'Active' AND ExpiresOn < '${day}'${DatabaseRenewalData.onlyClause('ID', only)}`,
                        ['ID', 'SubjectID'],
                    );
                    return rows.map((r) => ({ CredentialID: r.ID, SubjectID: r.SubjectID }));
                }
            }
        });
    }

    public InUnit<T>(candidate: RenewalCandidate, work: (unit: RenewalUnit) => Promise<T>): Promise<T> {
        return CredentialingServices.InBackground((provider) =>
            OperationWrite.Run(provider, async (scope) => {
                const system = SystemUser.Get(PURPOSE);
                await AuthoringLock.ForSubject(candidate.SubjectID, provider, system);
                await AuthoringLock.ForCredential(candidate.CredentialID, provider, system);
                return work(new DatabaseRenewalUnit(candidate, scope, provider, system));
            }),
        );
    }

    public ListCarryForwardApplications(only: readonly string[] | null): Promise<string[]> {
        if (only != null && only.filter((id) => IsValidUUID(id)).length === 0) {
            return Promise.resolve([]);
        }
        return CredentialingServices.InBackground(async (provider) => {
            const cycles = DatabaseRenewalData.view(CredentialingEntity.Cycle, provider);
            const credentials = DatabaseRenewalData.view(CredentialingEntity.Credential, provider);
            const versions = DatabaseRenewalData.view(CredentialingEntity.ProgramVersion, provider);
            const onlyCredentials = only != null ? ` AND c.ID IN (${DatabaseRenewalData.idList(only)})` : '';
            const rows = await DatabaseRenewalData.read<IDRow>(
                provider,
                CredentialingEntity.Application,
                `Status = 'Draft' AND IsRenewal = 1 AND IsHistorical = 0` +
                    ` AND ProgramVersionID IN (SELECT v.ID FROM ${versions} v WHERE v.AutoCarryForwardOnRenewal = 1)` +
                    ` AND CycleID IN (SELECT y.ID FROM ${cycles} y INNER JOIN ${credentials} c ON c.ID = y.CredentialID WHERE y.Status = 'Open' AND c.Status IN ('Active', 'Expired')${onlyCredentials})`,
                ['ID'],
            );
            return rows.map((r) => r.ID);
        });
    }

    public async CarryForward(applicationID: string): Promise<number> {
        const system = SystemUser.Get(PURPOSE);
        const counts = await CredentialingServices.InBackground((provider) => PrefillRunner.RunForApplication(applicationID, provider, system));
        return counts.Prefilled;
    }

    private static async cycleCandidates(provider: IMetadataProvider, filter: string, only: readonly string[] | null): Promise<RenewalCandidate[]> {
        const rows = await DatabaseRenewalData.read<CandidateRow>(provider, CredentialingEntity.Cycle, `${filter}${DatabaseRenewalData.onlyClause('CredentialID', only)}`, ['CredentialID', 'SubjectID']);
        return rows.map((r) => ({ CredentialID: r.CredentialID, SubjectID: r.SubjectID }));
    }

    private static onlyClause(column: string, only: readonly string[] | null): string {
        return only != null ? ` AND ${column} IN (${DatabaseRenewalData.idList(only)})` : '';
    }

    private static idList(ids: readonly string[]): string {
        return ids.filter((id) => IsValidUUID(id)).map((id) => `'${id}'`).join(', ') || 'NULL';
    }

    /** Simple rows of `entityName`, read as the system user on `provider` (inside its transaction when one is open). */
    public static async read<T extends object>(provider: IMetadataProvider, entityName: string, filter: string, fields: string[], orderBy?: string): Promise<T[]> {
        const params: RunViewParams = { EntityName: entityName, ExtraFilter: filter, Fields: fields, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true };
        if (orderBy != null) {
            params.OrderBy = orderBy;
        }
        const result = await RunView.FromMetadataProvider(provider).RunView<T>(params, SystemUser.Get(PURPOSE));
        if (!result.Success) {
            throw new Error(`Reading ${entityName} failed: ${result.ErrorMessage ?? 'unknown error'}`);
        }
        return result.Results ?? [];
    }

    public static view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`The renewal sweep needs the entity ${entityName}, and this server's metadata does not hold it.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}

/** One credential's unit inside its transaction: fresh reads, then the writes the worker decides on. */
class DatabaseRenewalUnit implements RenewalUnit {
    private credential: CredentialEntity | null = null;
    private cycle: CycleEntity | null = null;

    public constructor(
        private readonly candidate: RenewalCandidate,
        private readonly scope: OperationWriteScope,
        private readonly provider: IMetadataProvider,
        private readonly system: UserInfo,
    ) {}

    public async Read(): Promise<RenewalUnitState> {
        const credential = await this.load<CredentialEntity>(CredentialingEntity.Credential, this.candidate.CredentialID);
        if (!UUIDsEqual(credential.SubjectID, this.candidate.SubjectID)) {
            throw new Error(`Credential ${credential.ID} does not belong to subject ${this.candidate.SubjectID}.`);
        }
        const rv = RunView.FromMetadataProvider(this.provider);
        const [cycleRes, versionRes] = await rv.RunViews<CycleEntity | VersionRow>(
            [
                { EntityName: CredentialingEntity.Cycle, ExtraFilter: `CredentialID = '${credential.ID}' AND Status <> 'Closed'`, ResultType: 'entity_object', MaxRows: 1, SkipTotalRowCount: true },
                {
                    EntityName: CredentialingEntity.ProgramVersion,
                    ExtraFilter: `ProgramID = '${credential.ProgramID}'`,
                    Fields: ['ID', 'Label', 'Status', 'ActivatedAt', 'AutoCarryForwardOnRenewal', 'ExpiryReminderLeadDays'],
                    ResultType: 'simple',
                    IgnoreMaxRows: true,
                    SkipTotalRowCount: true,
                },
            ],
            this.system,
        );
        if (!cycleRes.Success || !versionRes.Success) {
            throw new Error(`Reading the renewal state of credential ${credential.ID} failed: ${cycleRes.ErrorMessage ?? versionRes.ErrorMessage ?? 'unknown error'}`);
        }
        const cycle = (cycleRes.Results as CycleEntity[])[0] ?? null;
        const renewal = cycle != null
            ? await DatabaseRenewalData.read<IDRow>(this.provider, CredentialingEntity.Application, `CycleID = '${cycle.ID}' AND IsHistorical = 0`, ['ID'])
            : [];
        this.credential = credential;
        this.cycle = cycle;
        return {
            Credential: {
                ID: credential.ID,
                SubjectID: credential.SubjectID,
                ProgramID: credential.ProgramID,
                Status: credential.Status,
                IssuedOn: ParseDateOrNull(credential.IssuedOn) ?? new Date(0),
                ExpiresOn: ParseDateOrNull(credential.ExpiresOn) ?? new Date(0),
                VersionLabel: credential.VersionLabel,
            },
            Cycle: cycle != null
                ? {
                      ID: cycle.ID,
                      Status: cycle.Status,
                      WindowOpensOn: ParseDateOrNull(cycle.WindowOpensOn) ?? new Date(0),
                      WindowClosesOn: ParseDateOrNull(cycle.WindowClosesOn) ?? new Date(0),
                      LastReminderLeadDays: cycle.LastReminderLeadDays,
                  }
                : null,
            RenewalApplicationID: renewal[0]?.ID ?? null,
            Versions: (versionRes.Results as VersionRow[]).map((v) => ({
                ID: v.ID,
                Label: v.Label,
                Status: v.Status,
                ActivatedAt: ParseDateOrNull(v.ActivatedAt),
                AutoCarryForwardOnRenewal: bool(v.AutoCarryForwardOnRenewal),
                ExpiryReminderLeadDays: v.ExpiryReminderLeadDays,
            })),
        };
    }

    public async OpenCycle(at: Date): Promise<void> {
        const cycle = this.requireCycle();
        cycle.Status = 'Open';
        cycle.OpenedAt = at;
        await this.scope.Save(cycle);
        await HookTriggers.Enqueue(this.scope, {
            TriggerEntity: 'Cycles',
            RecordID: cycle.ID,
            Point: 'On Cycle Opened',
        });
        const applicationID = await this.contextApplicationID(cycle.ID);
        if (applicationID != null) {
            await Notifications.Queue(this.scope, { Kind: 'Cycle opened', ApplicationID: applicationID, ActorUserID: this.system.ID, CycleID: cycle.ID, CredentialID: cycle.CredentialID });
        }
    }

    public async CreateRenewal(version: RenewalVersionState, _at: Date): Promise<string> {
        const cycle = this.requireCycle();
        const credential = this.requireCredential();
        const application = await ApplicationCreation.CreateDraft({ SubjectID: credential.SubjectID, ProgramVersionID: version.ID, CycleID: cycle.ID }, this.provider, this.system, this.scope);
        await Notifications.Queue(this.scope, { Kind: 'Renewal created', ApplicationID: application.ID, ActorUserID: this.system.ID });
        return application.ID;
    }

    public async Expire(at: Date): Promise<void> {
        const credential = this.requireCredential();
        const from = credential.Status;
        credential.Status = 'Expired';
        await this.scope.Save(credential);
        this.scope.CacheParentSubject(CredentialingEntity.Credential, credential.ID, credential.SubjectID);
        const change = await OperationSupport.NewRecord<mjBizAppsCredentialingCredentialStatusChangeEntity>(this.provider, CredentialingEntity.CredentialStatusChange, this.system);
        change.CredentialID = credential.ID;
        change.SubjectID = credential.SubjectID;
        change.FromStatus = from;
        change.ToStatus = 'Expired';
        change.Reason = RENEWAL_EXPIRY_REASON;
        change.ChangedByUserID = null;
        change.ChangedAt = at;
        await this.scope.Save(change);
        const applicationID = await this.contextApplicationID(this.cycle?.ID ?? null);
        if (applicationID != null) {
            await Notifications.Queue(this.scope, {
                Kind: 'Credential status changed',
                ApplicationID: applicationID,
                ActorUserID: this.system.ID,
                StatusChangeID: change.ID,
                CredentialID: credential.ID,
                NewStatus: 'Expired',
            });
        }
    }

    public async RecordReminder(leadDays: number, _at: Date): Promise<void> {
        const cycle = this.requireCycle();
        const credential = this.requireCredential();
        cycle.LastReminderLeadDays = leadDays;
        await this.scope.Save(cycle);
        const applicationID = await this.contextApplicationID(cycle.ID);
        if (applicationID != null) {
            await Notifications.Queue(this.scope, {
                Kind: 'Credential expiring',
                ApplicationID: applicationID,
                ActorUserID: this.system.ID,
                CycleID: cycle.ID,
                CredentialID: credential.ID,
                LeadDays: leadDays,
                ExpiresOn: utcDateText(ParseDateOrNull(credential.ExpiresOn) ?? new Date(0)),
            });
        }
    }

    /**
     * The application a credential's notification is worded from (the outbox names every event by an
     * application): the cycle's live renewal, else the credential's issuing application, else the
     * subject's newest application on the program. An imported credential with none of these gets no
     * notification, and that is logged.
     */
    private async contextApplicationID(cycleID: string | null): Promise<string | null> {
        const credential = this.requireCredential();
        const versions = DatabaseRenewalData.view(CredentialingEntity.ProgramVersion, this.provider);
        const rows = await DatabaseRenewalData.read<ContextApplicationRow>(
            this.provider,
            CredentialingEntity.Application,
            `SubjectID = '${credential.SubjectID}' AND ProgramVersionID IN (SELECT v.ID FROM ${versions} v WHERE v.ProgramID = '${credential.ProgramID}')`,
            ['ID', 'CycleID', 'IsHistorical'],
            '__mj_CreatedAt DESC',
        );
        const same = (a: string | null, b: string | null): boolean => a != null && b != null && a.toLowerCase() === b.toLowerCase();
        const picked =
            rows.find((r) => cycleID != null && same(r.CycleID, cycleID) && !bool(r.IsHistorical)) ??
            rows.find((r) => same(r.ID, credential.IssuingApplicationID)) ??
            rows.find((r) => !bool(r.IsHistorical)) ??
            rows[0];
        if (picked == null) {
            LogStatus(`RenewalSweep: credential ${credential.ID} has no application to word its notification from; none was queued.`);
            return null;
        }
        return picked.ID;
    }

    private requireCredential(): CredentialEntity {
        if (this.credential == null) {
            throw new Error('The renewal unit wrote before reading its credential.');
        }
        return this.credential;
    }

    private requireCycle(): CycleEntity {
        if (this.cycle == null) {
            throw new Error('The renewal unit wrote a cycle the credential does not have.');
        }
        return this.cycle;
    }

    private async load<T extends BaseEntity>(entityName: string, id: string): Promise<T> {
        const entity = await this.provider.GetEntityObject<T>(entityName, this.system);
        if (!(await entity.InnerLoad(CompositeKey.FromID(id)))) {
            throw new Error(`${entityName} ${id} could not be loaded under the renewal locks.`);
        }
        return entity;
    }
}
