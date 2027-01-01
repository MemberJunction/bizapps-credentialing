import type { Application, Request, Response } from 'express';
import { LogError, RunView, type IMetadataProvider, type RunViewParams } from '@memberjunction/core';
import { EscapeSQLString, RegisterClass } from '@memberjunction/global';
import {
    BaseServerExtension,
    type ExtensionHealthResult,
    type ExtensionInitResult,
    type ServerExtensionConfig,
    type ServerExtensionInitContext,
    type ServerExtensionPhase,
} from '@memberjunction/server-extensions-core';
import {
    CredentialingEntity,
    CredentialRules,
    PUBLIC_VERIFICATION_NOT_FOUND_REASON,
    PublicVerificationRules,
    type CredentialStatus,
    type ProgramType,
    type PublicVerification,
    type Standing,
} from '@mj-biz-apps/credentialing-core';
import { CredentialingServices, SystemUser, type TextTemplateService } from '@mj-biz-apps/credentialing-core-entities-server';
import { TextTemplates } from '../documents/TextTemplates.js';

/** The `DriverClass` this extension registers under and publishes in `MJ_SERVER_EXTENSIONS`. */
export const VERIFICATION_EXTENSION_DRIVER_CLASS = 'CredentialingVerificationExtension';

/** Fallback sentence when an unexpected error prevents verification. */
export const PUBLIC_VERIFICATION_FAILED_REASON = 'This credential could not be verified right now. Try again in a moment.';

/** What the verification route answers before writing to Express. */
export interface VerificationReply {
    Status: number;
    Body: string;
    Headers: Record<string, string>;
}

/** Reads the FR-12.6 whitelist fields for a single credential by verification token. */
export interface VerificationDataReader {
    ReadByToken(provider: IMetadataProvider, token: string): Promise<PublicVerification | null>;
}

interface TokenCredentialRow {
    ID: string;
    SubjectID: string;
    ProgramID: string;
    CredentialNumber: string;
    VersionLabel: string;
    Status: CredentialStatus;
    Standing: Standing;
    IssuedOn: Date | string;
    ExpiresOn: Date | string;
}

interface TokenProgramRow {
    Name: string;
    ProgramType: ProgramType;
    AccreditingOrganization: string;
}

interface TokenSubjectRow {
    DisplayName: string;
}

interface TokenScopeRow {
    Label: string;
}

const BASE_SECURITY_HEADERS: Record<string, string> = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
};

const HTML_HEADERS: Record<string, string> = {
    ...BASE_SECURITY_HEADERS,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
};

const JSON_HEADERS: Record<string, string> = {
    ...BASE_SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
};

const VERIFICATION_HTML_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{{OrganizationName}} — Credential Verification</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f4f6f9;
      --surface: #ffffff;
      --ink: #111827;
      --muted: #4b5563;
      --border: #d1d5db;
      --brand: #1e3a5f;
      --brand-ink: #ffffff;
      --ok-bg: #ecfdf5;
      --ok-fg: #065f46;
      --ok-bd: #a7f3d0;
      --warn-bg: #fffbeb;
      --warn-fg: #92400e;
      --warn-bd: #fde68a;
      --bad-bg: #fef2f2;
      --bad-fg: #991b1b;
      --bad-bd: #fecaca;
      --neutral-bg: #f3f4f6;
      --neutral-fg: #374151;
      --neutral-bd: #d1d5db;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.5;
    }
    .org-banner {
      background: var(--brand);
      color: var(--brand-ink);
      padding: 1.5rem 1.25rem;
      border-bottom: 4px solid #0f243d;
    }
    .org-banner__inner {
      max-width: 44rem;
      margin: 0 auto;
    }
    .org-banner__eyebrow {
      margin: 0 0 0.25rem;
      font-size: 0.75rem;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      opacity: 0.85;
    }
    .org-banner__name {
      margin: 0;
      font-size: 1.5rem;
      font-weight: 700;
    }
    main {
      max-width: 44rem;
      margin: 2rem auto;
      padding: 0 1.25rem;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 0.75rem;
      padding: 1.75rem;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
    }
    .card-head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 1rem;
      padding-bottom: 1.25rem;
      border-bottom: 1px solid var(--border);
      margin-bottom: 1.25rem;
    }
    .card-title {
      margin: 0;
      font-size: 1.25rem;
      font-weight: 700;
    }
    .card-subtitle {
      margin: 0.25rem 0 0;
      color: var(--muted);
      font-size: 0.95rem;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.35rem 0.75rem;
      border-radius: 999px;
      font-size: 0.875rem;
      font-weight: 600;
      border: 1px solid var(--neutral-bd);
      background: var(--neutral-bg);
      color: var(--neutral-fg);
      white-space: nowrap;
    }
    .badge[data-tone="active"] { background: var(--ok-bg); color: var(--ok-fg); border-color: var(--ok-bd); }
    .badge[data-tone="suspended"] { background: var(--warn-bg); color: var(--warn-fg); border-color: var(--warn-bd); }
    .badge[data-tone="revoked"] { background: var(--bad-bg); color: var(--bad-fg); border-color: var(--bad-bd); }
    .badge[data-tone="expired"] { background: var(--neutral-bg); color: var(--neutral-fg); border-color: var(--neutral-bd); }
    .details {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
      gap: 1rem 1.5rem;
      margin: 0;
    }
    .details dt {
      font-size: 0.75rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      margin-bottom: 0.2rem;
    }
    .details dd {
      margin: 0;
      font-size: 1rem;
      font-weight: 500;
    }
    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .sites-section {
      margin-top: 1.5rem;
      padding-top: 1.25rem;
      border-top: 1px solid var(--border);
    }
    .sites-title {
      margin: 0 0 0.5rem;
      font-size: 0.75rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      font-weight: 600;
    }
    .sites-list {
      margin: 0;
      padding-left: 1.25rem;
      font-size: 0.95rem;
    }
    .footnote {
      margin-top: 1.25rem;
      font-size: 0.85rem;
      color: var(--muted);
      text-align: center;
    }
  </style>
</head>
<body>
  <header class="org-banner">
    <div class="org-banner__inner">
      <p class="org-banner__eyebrow">Official Credential Verification</p>
      <h1 class="org-banner__name">{{OrganizationName}}</h1>
    </div>
  </header>
  <main>
    <section class="card" aria-label="Credential verification details">
      <div class="card-head">
        <div>
          <h2 class="card-title">{{CertificateTitle}}</h2>
          <p class="card-subtitle">{{Program}}</p>
        </div>
        <span class="badge" data-tone="{{StatusTone}}" role="status">{{ValidityLabel}} · {{Status}}</span>
      </div>
      <dl class="details">
        <div><dt>Validity</dt><dd>{{ValidityLabel}}</dd></div>
        <div><dt>Status</dt><dd>{{Status}}</dd></div>
        <div><dt>Standing</dt><dd>{{Standing}}</dd></div>
        <div><dt>Credential Number</dt><dd class="mono">{{CredentialNumber}}</dd></div>
        <div><dt>Holder</dt><dd>{{SubjectName}}</dd></div>
        <div><dt>Program</dt><dd>{{Program}}</dd></div>
        <div><dt>Certificate Title</dt><dd>{{CertificateTitle}}</dd></div>
        <div><dt>Version</dt><dd>{{VersionLabel}}</dd></div>
        <div><dt>Issued</dt><dd>{{IssuedOn}}</dd></div>
        <div><dt>Expires</dt><dd>{{ExpiresOn}}</dd></div>
        <div><dt>Issuing Organization</dt><dd>{{OrganizationName}}</dd></div>
      </dl>
      {{CoveredSitesSection}}
    </section>
    <p class="footnote">Verified against {{OrganizationName}} credential records.</p>
  </main>
</body>
</html>`;

const ERROR_HTML_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Credential Verification</title>
  <style>
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: #f4f6f9;
      color: #111827;
      display: grid;
      place-items: center;
      min-height: 100vh;
      padding: 1.5rem;
    }
    main {
      max-width: 32rem;
      width: 100%;
      background: #ffffff;
      border: 1px solid #d1d5db;
      border-radius: 0.75rem;
      padding: 1.75rem;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
    }
    h1 { margin: 0 0 0.5rem; font-size: 1.25rem; }
    p { margin: 0; color: #4b5563; }
  </style>
</head>
<body>
  <main>
    <h1>Credential Verification</h1>
    <p role="alert">{{Message}}</p>
  </main>
</body>
</html>`;

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function statusTone(status: CredentialStatus): string {
    return status.toLowerCase();
}

/** Reads a single credential by `VerificationToken` as the system user, returning FR-12.6's whitelist only. */
export class DatabaseVerificationDataReader implements VerificationDataReader {
    public async ReadByToken(provider: IMetadataProvider, token: string): Promise<PublicVerification | null> {
        const system = SystemUser.Get('Verifying a credential by public verification token');
        const rv = RunView.FromMetadataProvider(provider);
        const credResult = await rv.RunView<TokenCredentialRow>(
            {
                EntityName: CredentialingEntity.Credential,
                ExtraFilter: `VerificationToken = '${EscapeSQLString(token)}'`,
                Fields: ['ID', 'SubjectID', 'ProgramID', 'CredentialNumber', 'VersionLabel', 'Status', 'Standing', 'IssuedOn', 'ExpiresOn'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            system,
        );
        if (!credResult.Success) {
            throw new Error(`Public verification credential read failed: ${credResult.ErrorMessage ?? 'unknown error'}`);
        }
        const credential = credResult.Results?.[0];
        if (credential == null) {
            return null;
        }
        const relatedParams: RunViewParams[] = [
            {
                EntityName: CredentialingEntity.Program,
                ExtraFilter: `ID = '${EscapeSQLString(credential.ProgramID)}'`,
                Fields: ['Name', 'ProgramType', 'AccreditingOrganization'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.Subject,
                ExtraFilter: `ID = '${EscapeSQLString(credential.SubjectID)}'`,
                Fields: ['DisplayName'],
                MaxRows: 1,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
            {
                EntityName: CredentialingEntity.CredentialScope,
                ExtraFilter: `CredentialID = '${EscapeSQLString(credential.ID)}' AND RemovedOn IS NULL`,
                Fields: ['Label'],
                OrderBy: 'Label ASC, __mj_CreatedAt ASC',
                IgnoreMaxRows: true,
                SkipTotalRowCount: true,
                ResultType: 'simple',
            },
        ];
        const related = await rv.RunViews<TokenProgramRow | TokenSubjectRow | TokenScopeRow>(relatedParams, system);
        const failed = related.find((r) => !r.Success);
        if (failed != null) {
            throw new Error(`Public verification metadata read failed: ${failed.ErrorMessage ?? 'unknown error'}`);
        }
        const program = related[0].Results?.[0] as TokenProgramRow | undefined;
        const subject = related[1].Results?.[0] as TokenSubjectRow | undefined;
        const scopeRows = (related[2].Results ?? []) as TokenScopeRow[];
        if (program == null || subject == null) {
            return null;
        }
        return PublicVerificationRules.Project({
            Status: credential.Status,
            Standing: credential.Standing ?? 'Full',
            CredentialNumber: credential.CredentialNumber,
            SubjectName: subject.DisplayName,
            ProgramName: program.Name,
            CertificateTitle: CredentialRules.CertificateTitle(program.ProgramType),
            IssuedOn: credential.IssuedOn,
            ExpiresOn: credential.ExpiresOn,
            VersionLabel: credential.VersionLabel,
            OrganizationName: program.AccreditingOrganization,
            CoveredSites: scopeRows.map((s) => s.Label),
        });
    }
}

/**
 * Public credential verification handler (FR-12.6), independent of Express.
 * Reads only by verification token as the system user and returns only FR-12.6's whitelisted fields.
 */
export class VerificationRoute {
    private readonly reader: VerificationDataReader;
    private readonly templates: TextTemplateService | null;

    public constructor(reader: VerificationDataReader = new DatabaseVerificationDataReader(), templates: TextTemplateService | null = null) {
        this.reader = reader;
        this.templates = templates;
    }

    /** Whether the HTTP request prefers JSON (`?format=json` or `Accept: application/json` without `text/html`). */
    public static WantsJson(acceptHeader: string | string[] | undefined, formatQuery: string | null): boolean {
        if (formatQuery === 'json') {
            return true;
        }
        if (formatQuery === 'html') {
            return false;
        }
        const accept = Array.isArray(acceptHeader) ? acceptHeader.join(',') : (acceptHeader ?? '');
        const lower = accept.toLowerCase();
        return lower.includes('application/json') && !lower.includes('text/html');
    }

    public async Verify(token: string | null | undefined, options?: { WantsJson?: boolean }): Promise<VerificationReply> {
        const wantsJson = options?.WantsJson === true;
        if (!PublicVerificationRules.IsValidTokenFormat(token)) {
            return this.notFoundReply(wantsJson);
        }
        const normalizedToken = token!.trim();
        let provider: IMetadataProvider | null = null;
        try {
            provider = await CredentialingServices.Providers.Create();
            const record = await this.reader.ReadByToken(provider, normalizedToken);
            if (record == null) {
                return this.notFoundReply(wantsJson);
            }
            if (wantsJson) {
                return {
                    Status: 200,
                    Body: JSON.stringify(record),
                    Headers: { ...JSON_HEADERS },
                };
            }
            const html = await this.renderVerificationHtml(record);
            return {
                Status: 200,
                Body: html,
                Headers: { ...HTML_HEADERS },
            };
        } catch (err: unknown) {
            LogError(`Credentialing verification route failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
            return this.errorReply(500, PUBLIC_VERIFICATION_FAILED_REASON, wantsJson);
        } finally {
            if (provider != null) {
                await CredentialingServices.Providers.Release(provider);
            }
        }
    }

    private async renderVerificationHtml(record: PublicVerification): Promise<string> {
        const templates = this.resolveTemplates();
        const coveredSitesSection =
            record.CoveredSites.length > 0
                ? `<div class="sites-section"><h3 class="sites-title">Covered Sites</h3><ul class="sites-list">${record.CoveredSites.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></div>`
                : '';
        return templates.Render(VERIFICATION_HTML_TEMPLATE, {
            OrganizationName: escapeHtml(record.OrganizationName),
            CertificateTitle: escapeHtml(record.CertificateTitle),
            Program: escapeHtml(record.Program),
            StatusTone: escapeHtml(statusTone(record.Status)),
            ValidityLabel: record.Valid ? 'Valid' : 'Not valid',
            Status: escapeHtml(record.Status),
            Standing: escapeHtml(record.Standing),
            CredentialNumber: escapeHtml(record.CredentialNumber),
            SubjectName: escapeHtml(record.SubjectName),
            VersionLabel: escapeHtml(record.VersionLabel),
            IssuedOn: escapeHtml(record.IssuedOn),
            ExpiresOn: escapeHtml(record.ExpiresOn),
            CoveredSitesSection: coveredSitesSection,
        });
    }

    private async notFoundReply(wantsJson: boolean): Promise<VerificationReply> {
        return this.errorReply(404, PUBLIC_VERIFICATION_NOT_FOUND_REASON, wantsJson);
    }

    private async errorReply(status: number, message: string, wantsJson: boolean): Promise<VerificationReply> {
        if (wantsJson) {
            return {
                Status: status,
                Body: JSON.stringify({ Message: message }),
                Headers: { ...JSON_HEADERS },
            };
        }
        const html = await this.resolveTemplates().Render(ERROR_HTML_TEMPLATE, {
            Message: escapeHtml(message),
        });
        return {
            Status: status,
            Body: html,
            Headers: { ...HTML_HEADERS },
        };
    }

    private resolveTemplates(): TextTemplateService {
        if (this.templates != null) {
            return this.templates;
        }
        try {
            return CredentialingServices.Templates;
        } catch {
            return new TextTemplates();
        }
    }
}

function queryValue(request: Request, name: string): string | null {
    const value: unknown = request.query[name];
    return typeof value === 'string' ? value : null;
}

function sendVerificationReply(response: Response, reply: VerificationReply): void {
    response.status(reply.Status);
    for (const [name, value] of Object.entries(reply.Headers)) {
        response.setHeader(name, value);
    }
    response.send(reply.Body);
}

/**
 * Mounts the pre-auth public verification route (`GET {RootPath}/:token`, default
 * `/credentialing/verify/:token`) ahead of MJAPI's authentication middleware (FR-12.6).
 * Rate limiting is enforced at the gateway in production per FR-12.7.
 */
@RegisterClass(BaseServerExtension, VERIFICATION_EXTENSION_DRIVER_CLASS)
export class VerificationRouteExtension extends BaseServerExtension {
    private routes: string[] = [];

    public override get DefaultPhase(): ServerExtensionPhase {
        return 'pre-auth';
    }

    public async Initialize(contextOrApp: ServerExtensionInitContext | Application, config?: ServerExtensionConfig): Promise<ExtensionInitResult> {
        try {
            const { App, Config } = VerificationRouteExtension.resolveInit(contextOrApp, config);
            const root = VerificationRouteExtension.normalizeRoot(Config.RootPath);
            const route = new VerificationRoute();
            App.get(root, (request: Request, response: Response) => {
                void VerificationRouteExtension.handle(route, undefined, request, response);
            });
            App.get(`${root}/:token`, (request: Request<{ token: string }>, response: Response) => {
                void VerificationRouteExtension.handle(route, request.params.token, request, response);
            });
            this.routes = [`GET ${root}/:token`];
            return {
                Success: true,
                Message: `Credentialing public verification route mounted pre-auth at ${root}/:token`,
                RegisteredRoutes: [...this.routes],
            };
        } catch (err: unknown) {
            return { Success: false, Message: err instanceof Error ? err.message : String(err) };
        }
    }

    public async Shutdown(): Promise<void> {}

    public async HealthCheck(): Promise<ExtensionHealthResult> {
        return {
            Healthy: true,
            Name: VERIFICATION_EXTENSION_DRIVER_CLASS,
            Details: { Routes: [...this.routes] },
        };
    }

    private static async handle(route: VerificationRoute, token: string | undefined, request: Request, response: Response): Promise<void> {
        const wantsJson = VerificationRoute.WantsJson(request.headers.accept, queryValue(request, 'format'));
        const reply = await route.Verify(token, { WantsJson: wantsJson });
        sendVerificationReply(response, reply);
    }

    private static normalizeRoot(rootPath: string | undefined): string {
        let trimmed = (rootPath ?? '').trim();
        while (trimmed.endsWith('/')) {
            trimmed = trimmed.slice(0, -1);
        }
        return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    }

    private static resolveInit(contextOrApp: ServerExtensionInitContext | Application, config?: ServerExtensionConfig): { App: Application; Config: ServerExtensionConfig } {
        if (typeof contextOrApp === 'function') {
            if (config == null) {
                throw new Error(`${VERIFICATION_EXTENSION_DRIVER_CLASS}.Initialize(app, config) requires a config`);
            }
            return { App: contextOrApp, Config: config };
        }
        return { App: contextOrApp.app, Config: contextOrApp.config };
    }
}
