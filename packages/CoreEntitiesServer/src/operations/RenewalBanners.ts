import { RunView, type IMetadataProvider, type RunViewParams } from '@memberjunction/core';
import { IsValidUUID } from '@memberjunction/global';
import { CredentialingEntity, RenewalRules, type ApplicationStatus } from '@mj-biz-apps/credentialing-core';
import { SystemUser } from '../guards/SystemUser.js';
import { ParseDateOrNull } from './PipelineSupport.js';

/** An application the caller may already read, as the banner needs it. */
export interface BannerApplication {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    CycleID: string | null;
    Status: ApplicationStatus;
    CreatedAt: Date | string | null;
}

interface CycleRow {
    ID: string;
    CredentialID: string;
}
interface CredentialRow {
    ID: string;
    VersionLabel: string;
    SubjectID: string;
    ProgramID: string;
}
interface VersionRow {
    ID: string;
    ProgramID: string;
    Label: string;
    AutoCarryForwardOnRenewal: boolean | number;
}
interface DecidedRow {
    ID: string;
    SubjectID: string;
    ProgramVersionID: string;
    __mj_CreatedAt: Date | string;
}

type BannerRow = CycleRow | CredentialRow | VersionRow | DecidedRow;

function ids(values: Iterable<string>): string {
    return [...new Set([...values].filter((v) => IsValidUUID(v)).map((v) => `'${v.toLowerCase()}'`))].join(', ') || 'NULL';
}

function same(a: string | null | undefined, b: string | null | undefined): boolean {
    return a != null && b != null && a.toLowerCase() === b.toLowerCase();
}

/**
 * The applicant's renewal banner (FR-13.3, `RenewalRules.Banner`) for each renewal among applications
 * the caller already read under their own row filters. The banner names the label of the application
 * the answers came from: the credential's current label while the renewal is open (the label of the
 * application that last issued or renewed it), and once the renewal is decided, the label of the
 * subject's previous decided application on the program. Cycles, credentials and versions are read as
 * the system user (applicants hold no permission on them), by the IDs of rows the caller could read.
 */
export class RenewalBanners {
    public static async For(applications: readonly BannerApplication[], provider: IMetadataProvider): Promise<Map<string, string>> {
        const renewals = applications.filter((a) => a.CycleID != null && IsValidUUID(a.CycleID));
        const banners = new Map<string, string>();
        if (renewals.length === 0) {
            return banners;
        }
        const cycles = RenewalBanners.view(CredentialingEntity.Cycle, provider);
        const versionsView = RenewalBanners.view(CredentialingEntity.ProgramVersion, provider);
        const cycleIDs = ids(renewals.map((a) => a.CycleID ?? ''));
        const subjectIDs = ids(renewals.map((a) => a.SubjectID));
        const [cycleRows, credentialRows, versionRows, decidedRows] = await RenewalBanners.read(
            [
                { EntityName: CredentialingEntity.Cycle, ExtraFilter: `ID IN (${cycleIDs})`, Fields: ['ID', 'CredentialID'] },
                { EntityName: CredentialingEntity.Credential, ExtraFilter: `ID IN (SELECT y.CredentialID FROM ${cycles} y WHERE y.ID IN (${cycleIDs}))`, Fields: ['ID', 'VersionLabel', 'SubjectID', 'ProgramID'] },
                {
                    EntityName: CredentialingEntity.ProgramVersion,
                    ExtraFilter: `ProgramID IN (SELECT v.ProgramID FROM ${versionsView} v WHERE v.ID IN (${ids(renewals.map((a) => a.ProgramVersionID))}))`,
                    Fields: ['ID', 'ProgramID', 'Label', 'AutoCarryForwardOnRenewal'],
                },
                { EntityName: CredentialingEntity.Application, ExtraFilter: `SubjectID IN (${subjectIDs}) AND Status = 'Decided' AND IsHistorical = 0`, Fields: ['ID', 'SubjectID', 'ProgramVersionID', '__mj_CreatedAt'] },
            ],
            provider,
        );
        const versions = versionRows as VersionRow[];
        for (const app of renewals) {
            const cycle = (cycleRows as CycleRow[]).find((c) => same(c.ID, app.CycleID));
            const credential = (credentialRows as CredentialRow[]).find((c) => same(c.ID, cycle?.CredentialID));
            const version = versions.find((v) => same(v.ID, app.ProgramVersionID));
            if (credential == null || version == null) {
                continue;
            }
            const label = app.Status === 'Decided' ? RenewalBanners.previousLabel(app, decidedRows as DecidedRow[], versions) ?? credential.VersionLabel : credential.VersionLabel;
            const carried = version.AutoCarryForwardOnRenewal === true || version.AutoCarryForwardOnRenewal === 1;
            banners.set(app.ID.toLowerCase(), RenewalRules.Banner(label, carried));
        }
        return banners;
    }

    /** The label of the subject's latest decided application on the renewal's program created before it. */
    private static previousLabel(app: BannerApplication, decided: readonly DecidedRow[], versions: readonly VersionRow[]): string | null {
        const programID = versions.find((v) => same(v.ID, app.ProgramVersionID))?.ProgramID;
        const createdAt = ParseDateOrNull(app.CreatedAt)?.getTime() ?? Number.POSITIVE_INFINITY;
        let best: { At: number; Label: string } | null = null;
        for (const row of decided) {
            const version = versions.find((v) => same(v.ID, row.ProgramVersionID));
            const at = ParseDateOrNull(row.__mj_CreatedAt)?.getTime() ?? 0;
            if (same(row.ID, app.ID) || !same(row.SubjectID, app.SubjectID) || version == null || !same(version.ProgramID, programID) || at >= createdAt) {
                continue;
            }
            if (best == null || at > best.At) {
                best = { At: at, Label: version.Label };
            }
        }
        return best?.Label ?? null;
    }

    private static async read(params: Pick<RunViewParams, 'EntityName' | 'ExtraFilter' | 'Fields'>[], provider: IMetadataProvider): Promise<BannerRow[][]> {
        const results = await RunView.FromMetadataProvider(provider).RunViews<BannerRow>(
            params.map((p) => ({ ...p, ResultType: 'simple', IgnoreMaxRows: true, SkipTotalRowCount: true })),
            SystemUser.Get('Wording the renewal banner'),
        );
        const failed = results.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Reading the renewal banner failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }
        return results.map((r) => r.Results ?? []);
    }

    private static view(entityName: string, provider: IMetadataProvider): string {
        const info = provider.EntityByName(entityName);
        if (info == null) {
            throw new Error(`The renewal banner needs the entity ${entityName}, and this server's metadata does not hold it.`);
        }
        return `[${info.SchemaName}].[${info.BaseView}]`;
    }
}
