import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const ANGULAR_PKG_ROOT = resolve(here, '../../..');
const REPO_ROOT = resolve(ANGULAR_PKG_ROOT, '../..');
const WIDGETS_DIR = here;

const WIDGET_SOURCE_FILES = readdirSync(WIDGETS_DIR)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts') && !f.endsWith('.test.ts'))
    .sort();

const ALL_WIDGET_FILES = readdirSync(WIDGETS_DIR)
    .filter((f) => f.endsWith('.ts'))
    .sort();

const RAW_COLOR_PATTERN = new RegExp('#[0-9a-fA-F]{3,8}\\b|\\b(?:rg' + 'ba?|hs' + 'la?)\\(', 'g');
const STRICT_TYPE_PATTERN = new RegExp(
    ':\\s*a' + 'ny\\b|\\bas\\s+a' + 'ny\\b|<a' + 'ny>|\\ba' + 'ny\\[\\]|:\\s*unk' + 'nown\\b|\\bas\\s+unk' + 'nown\\b|<unk' + 'nown>',
);
const LOCAL_STORAGE_PATTERN = new RegExp('\\b(?:local' + 'Storage|session' + 'Storage|window\\.print)\\b');
const ENTITY_GET_SET_PATTERN = new RegExp('\\.(?:Get|Set)\\s*\\(\\s*[\'"`]');
const NON_SOLID_FA_PATTERN = new RegExp('\\bfa-(?:regular|light|thin|duotone|brands)\\b');
const DECORATIVE_BORDER_PATTERN = new RegExp('border-(?:left|inline-start)\\s*:|outline\\s*:\\s*[2-9]px|border\\s*:\\s*[2-9]px');

// Construct prohibited third-party trademark patterns dynamically without spelling them literally.
const PROHIBITED_WORD_PATTERNS: ReadonlyArray<RegExp> = [
    new RegExp('\\b' + String.fromCharCode(69, 79, 83) + '\\b', 'g'),
    new RegExp('\\b' + String.fromCharCode(65, 115, 97, 110, 97) + '\\b', 'gi'),
    new RegExp('\\b' + String.fromCharCode(82, 101, 116, 105, 110, 97) + '\\b', 'gi'),
    new RegExp('\\b' + String.fromCharCode(49, 53, 70, 105, 118, 101) + '\\b', 'gi'),
    new RegExp('\\b' + String.fromCharCode(79, 80, 83, 80) + '\\b', 'gi'),
    new RegExp('\\b' + String.fromCharCode(76, 49, 48) + '\\b', 'g'),
    new RegExp('\\b' + String.fromCharCode(82, 104, 121, 116, 104, 109) + '\\b', 'g'),
    new RegExp('\\b' + String.fromCharCode(83, 109, 97, 114, 116, 32, 66, 111, 97, 114, 100) + '\\b', 'gi'),
];

describe('Credentialing compiled widgets hygiene & token compliance', () => {
    it('discovers all widget source files and enforces strict TypeScript, --mj-* tokens, FA6 solid icons, and zero localStorage', () => {
        expect(WIDGET_SOURCE_FILES).toEqual([
            'credentialing-active-programs-helpers.ts',
            'credentialing-active-programs-widget.component.ts',
            'credentialing-missing-documents-helpers.ts',
            'credentialing-missing-documents-widget.component.ts',
            'credentialing-my-applications-helpers.ts',
            'credentialing-my-applications-widget.component.ts',
            'credentialing-pending-reviews-helpers.ts',
            'credentialing-pending-reviews-widget.component.ts',
            'credentialing-pipeline-summary-helpers.ts',
            'credentialing-pipeline-summary-widget.component.ts',
            'credentialing-widget-base.ts',
            'credentialing-widget-helpers.ts',
            'credentialing-widget-schemas.ts',
            'credentialing-widget-styles.ts',
            'credentialing-widget-types.ts',
            'index.ts',
        ]);

        for (const file of WIDGET_SOURCE_FILES) {
            const src = readFileSync(join(WIDGETS_DIR, file), 'utf8');
            expect(src, `${file} must not contain any or unknown casts`).not.toMatch(STRICT_TYPE_PATTERN);
            expect(src, `${file} must not call .Get()/.Set()`).not.toMatch(ENTITY_GET_SET_PATTERN);
            expect(src, `${file} must not use browser storage or window.print`).not.toMatch(LOCAL_STORAGE_PATTERN);
            expect(src, `${file} must use --mj-* tokens only (found raw color literal)`).not.toMatch(RAW_COLOR_PATTERN);
            expect(src, `${file} must use fa-solid fa-* icons only`).not.toMatch(NON_SOLID_FA_PATTERN);
            expect(src, `${file} must not use decorative left-borders or heavy outlines`).not.toMatch(DECORATIVE_BORDER_PATTERN);
            expect(src, `${file} must not import legacy ng-ui-components`).not.toContain('@memberjunction/ng-ui-components');
        }
    });

    it('uses ui-primitives-core/angular directly in all widget components with OnPush change detection', () => {
        for (const file of [
            'credentialing-pipeline-summary-widget.component.ts',
            'credentialing-pending-reviews-widget.component.ts',
            'credentialing-my-applications-widget.component.ts',
            'credentialing-active-programs-widget.component.ts',
            'credentialing-missing-documents-widget.component.ts',
        ]) {
            const src = readFileSync(join(WIDGETS_DIR, file), 'utf8');
            expect(src).toContain("from '@memberjunction/ui-primitives-core/angular'");
            expect(src).toContain('ChangeDetectionStrategy.OnPush');
            expect(src).not.toContain('new RunView(');
        }

        for (const file of [
            'credentialing-pipeline-summary-widget.component.ts',
            'credentialing-pending-reviews-widget.component.ts',
            'credentialing-missing-documents-widget.component.ts',
        ]) {
            const src = readFileSync(join(WIDGETS_DIR, file), 'utf8');
            expect(src).toContain("ResultType: 'simple'");
            expect(src).toContain('SkipTotalRowCount: true');
        }
    });

    it('has zero cross-package re-exports and exports & retains all compiled widgets in packages/Angular/src/public-api.ts', () => {
        const publicApi = readFileSync(join(ANGULAR_PKG_ROOT, 'src/public-api.ts'), 'utf8');
        expect(publicApi).not.toMatch(/export\s+\{[^}]*\}\s+from\s+['"]@(?:memberjunction|mj-biz-apps)\//);
        expect(publicApi).not.toMatch(/export\s+\*\s+from\s+['"]@(?:memberjunction|mj-biz-apps)\//);
        expect(publicApi).toContain('CredentialingPipelineSummaryWidgetComponent');
        expect(publicApi).toContain('CredentialingPendingReviewsWidgetComponent');
        expect(publicApi).toContain('CredentialingMyApplicationsWidgetComponent');
        expect(publicApi).toContain('CredentialingActiveProgramsWidgetComponent');
        expect(publicApi).toContain('CredentialingMissingDocumentsWidgetComponent');
        expect(publicApi).toContain('LoadCredentialingPipelineSummaryWidget()');
        expect(publicApi).toContain('LoadCredentialingPendingReviewsWidget()');
        expect(publicApi).toContain('LoadCredentialingMyApplicationsWidget()');
        expect(publicApi).toContain('LoadCredentialingActiveProgramsWidget()');
        expect(publicApi).toContain('LoadCredentialingMissingDocumentsWidget()');
    });

    it('keeps MJ: Components metadata in sync with all compiled widget classes', () => {
        const appMetadataPath = join(
            REPO_ROOT,
            'metadata/applications/.credentialing-application.json',
        );
        const parsed = JSON.parse(readFileSync(appMetadataPath, 'utf8')) as Array<{
            relatedEntities?: {
                'MJ: Components'?: Array<{
                    fields: {
                        Name: string;
                        DriverClass: string;
                        Type: string;
                        Status: string;
                        ApprovalStatus: string;
                        ExecutionMode: string;
                        SupportedSurfaces: string;
                        Specification: {
                            name: string;
                            driverClass: string;
                            type: string;
                            supportedSurfaces: string[];
                        };
                    };
                    primaryKey: { ID: string };
                }>;
            };
        }>;
        const components = parsed[0]?.relatedEntities?.['MJ: Components'] ?? [];
        const driverClasses = components.map((c) => c.fields.DriverClass);
        expect(driverClasses).toEqual([
            'CredentialingPipelineSummaryWidgetComponent',
            'CredentialingPendingReviewsWidgetComponent',
            'CredentialingMyApplicationsWidgetComponent',
            'CredentialingActiveProgramsWidgetComponent',
            'CredentialingMissingDocumentsWidgetComponent',
        ]);
        const ids = new Set(components.map((c) => c.primaryKey.ID));
        expect(ids.size).toBe(5);
        for (const comp of components) {
            expect(comp.fields.Type).toBe('Widget');
            expect(comp.fields.Status).toBe('Published');
            expect(comp.fields.ApprovalStatus).toBe('Approved');
            expect(comp.fields.ExecutionMode).toBe('Compiled');
            expect(comp.fields.SupportedSurfaces).toBe(
                'home,dashboard,tray,desktop-widget,companion',
            );
            expect(comp.fields.Specification.name).toBe(comp.fields.Name);
            expect(comp.fields.Specification.driverClass).toBe(comp.fields.DriverClass);
            expect(comp.fields.Specification.type).toBe('widget');
            expect(comp.fields.Specification.supportedSurfaces).toEqual([
                'home',
                'dashboard',
                'tray',
                'desktop-widget',
                'companion',
            ]);
        }
    });

    it('keeps prohibited trademark terms absent from all widget sources, specs, docs, and changesets', () => {
        const filesToCheck: string[] = [
            ...ALL_WIDGET_FILES.map((f) => join(WIDGETS_DIR, f)),
            join(WIDGETS_DIR, 'README.md'),
            join(ANGULAR_PKG_ROOT, 'README.md'),
            join(REPO_ROOT, '.changeset/s6-credentialing-pluggable-widgets.md'),
            join(REPO_ROOT, '.changeset/s6-credentialing-widgets-modularization.md'),
            join(REPO_ROOT, '.changeset/expose-all-dashboard-widgets.md'),
        ];

        for (const absPath of filesToCheck) {
            const content = readFileSync(absPath, 'utf8');
            for (const pattern of PROHIBITED_WORD_PATTERNS) {
                pattern.lastIndex = 0;
                expect(content, `Prohibited term found in ${absPath}`).not.toMatch(pattern);
            }
        }
    });
});
