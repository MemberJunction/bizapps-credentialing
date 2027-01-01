import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

interface RootSyncConfig {
    directoryOrder: string[];
}

interface SkillSyncConfig {
    entity: string;
    pull?: {
        relatedEntities?: Record<string, { entity: string; foreignKey: string }>;
    };
}

interface PrimaryKey {
    ID: string;
}

interface AgentSkillRecord {
    fields: { AgentID: string; SkillID: string; Status: string };
    primaryKey: PrimaryKey;
    sync?: Record<string, string>;
}

interface SkillActionRecord {
    fields: { SkillID: string; ActionID: string; Role: string; ExposeToModel: boolean };
    primaryKey: PrimaryKey;
    sync?: Record<string, string>;
}

interface SkillRecord {
    fields: {
        Name: string;
        Description: string;
        Instructions: string;
        Status: string;
        ActivationMode: string;
        Category: string;
        IconClass: string;
        CreatedByUserID: string;
    };
    relatedEntities: {
        'MJ: AI Agent Skills': AgentSkillRecord[];
        'MJ: AI Skill Actions': SkillActionRecord[];
    };
    primaryKey: PrimaryKey;
    sync?: Record<string, string>;
}

const UUID_RE = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const METADATA_DIR = join(REPO_ROOT, 'metadata');
const SKILL_DIR = join(METADATA_DIR, 'chief-of-staff-skills');
const SKILL_FILE = join(SKILL_DIR, '.chief-of-staff-credentialing-skill.json');
const GENERATED_ENTITIES = join(REPO_ROOT, 'packages', 'Entities', 'src', 'generated', 'entities', '__mj_BizAppsCredentialing.ts');
const ENTITY_PREFIX = 'MJ_BizApps_Credentialing: ';
const ACTION_LOOKUP = '@lookup:MJ: Actions.Name=';

function readJson<T>(path: string): T {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function loadSkill(): SkillRecord {
    const records = readJson<SkillRecord[]>(SKILL_FILE);
    expect(records).toHaveLength(1);
    return records[0];
}

function loadTemplate(skill: SkillRecord): string {
    expect(skill.fields.Instructions.startsWith('@file:')).toBe(true);
    const path = join(SKILL_DIR, skill.fields.Instructions.slice('@file:'.length));
    expect(existsSync(path)).toBe(true);
    return readFileSync(path, 'utf8');
}

/** Every entity name registered in the generated Credentialing entity classes. */
function generatedEntityNames(): Set<string> {
    const source = readFileSync(GENERATED_ENTITIES, 'utf8');
    const names = new Set<string>();
    for (const match of source.matchAll(/@RegisterClass\(BaseEntity, '([^']+)'\)/g)) {
        names.add(match[1]);
    }
    return names;
}

/** Every `MJ_BizApps_Credentialing: <Name>` the template names (names are Title Case words). */
function templateEntityNames(markdown: string): Set<string> {
    const names = new Set<string>();
    for (const match of markdown.matchAll(/MJ_BizApps_Credentialing: ([A-Z][A-Za-z]*(?: [A-Z][A-Za-z]*)*)/g)) {
        names.add(`${ENTITY_PREFIX}${match[1]}`);
    }
    return names;
}

describe('Credentialing Chief of Staff skill — metadata', () => {
    it('registers chief-of-staff-skills in metadata/.mj-sync.json after RLS filters and entity permissions', () => {
        const order = readJson<RootSyncConfig>(join(METADATA_DIR, '.mj-sync.json')).directoryOrder;
        const at = order.indexOf('chief-of-staff-skills');
        expect(at).toBeGreaterThan(order.indexOf('row-level-security-filters'));
        expect(at).toBeGreaterThan(order.indexOf('entity-permissions'));
        expect(order.indexOf('entity-permissions')).toBeGreaterThanOrEqual(0);

        const sync = readJson<SkillSyncConfig>(join(SKILL_DIR, '.mj-sync.json'));
        expect(sync.entity).toBe('MJ: AI Skills');
        expect(sync.pull?.relatedEntities?.['MJ: AI Agent Skills']?.foreignKey).toBe('SkillID');
        expect(sync.pull?.relatedEntities?.['MJ: AI Skill Actions']?.foreignKey).toBe('SkillID');
    });

    it('parses as one active skill granted to Chief of Staff, with a UUID primary key on every record and no sync blocks', () => {
        const skill = loadSkill();
        expect(skill.fields.Name).toBe('Credentialing');
        expect(skill.fields.Status).toBe('Active');
        expect(skill.fields.ActivationMode).toBe('Auto');
        expect(skill.fields.CreatedByUserID).toBe('@lookup:MJ: Users.Name=System');
        expect(skill.sync).toBeUndefined();
        expect(skill.primaryKey.ID).toMatch(UUID_RE);

        const grants = skill.relatedEntities['MJ: AI Agent Skills'];
        expect(grants).toHaveLength(1);
        expect(grants[0].fields).toEqual({ AgentID: '@lookup:MJ: AI Agents.Name=Chief of Staff', SkillID: '@parent:ID', Status: 'Active' });

        const related: Array<AgentSkillRecord | SkillActionRecord> = [...grants, ...skill.relatedEntities['MJ: AI Skill Actions']];
        const ids = related.map((r) => r.primaryKey.ID.toUpperCase());
        for (const record of related) {
            expect(record.sync).toBeUndefined();
            expect(record.primaryKey.ID).toMatch(UUID_RE);
        }
        expect(new Set([...ids, skill.primaryKey.ID.toUpperCase()]).size).toBe(ids.length + 1);
    });

    it('binds only the read-only Get Records and Get Record actions as tools', () => {
        const actions = loadSkill().relatedEntities['MJ: AI Skill Actions'];
        const names = actions.map((a) => {
            expect(a.fields.ActionID.startsWith(ACTION_LOOKUP)).toBe(true);
            return a.fields.ActionID.slice(ACTION_LOOKUP.length);
        });
        expect(names.sort()).toEqual(['Get Record', 'Get Records']);
        for (const action of actions) {
            expect(action.fields.SkillID).toBe('@parent:ID');
            expect(action.fields.Role).toBe('Tool');
            expect(action.fields.ExposeToModel).toBe(true);
        }
    });
});

describe('Credentialing Chief of Staff skill — template', () => {
    it('names only entities that exist in the generated Credentialing entities, and covers the twelve core ones', () => {
        const markdown = loadTemplate(loadSkill());
        const generated = generatedEntityNames();
        expect(generated.size).toBeGreaterThan(50);

        const named = templateEntityNames(markdown);
        const missing = [...named].filter((n) => !generated.has(n));
        expect(missing).toEqual([]);

        for (const core of [
            'Applications',
            'Programs',
            'Cycles',
            'Standards',
            'Standard Responses',
            'Application Checks',
            'Decisions',
            'Decision Conditions',
            'Credentials',
            'Review Assignments',
            'Review Teams',
            'Staff Tasks',
        ]) {
            expect(named.has(`${ENTITY_PREFIX}${core}`), core).toBe(true);
        }
    });

    it('forbids SQL and mutation, and states the applicant/reviewer access rules', () => {
        const markdown = loadTemplate(loadSkill());
        expect(markdown).toMatch(/never execute raw SQL/i);
        expect(markdown).toMatch(/read-only/i);
        expect(markdown).toMatch(/never create, update, delete/i);
        expect(markdown).toContain('`Get Records`');
        expect(markdown).toContain('`Get Record`');
        expect(markdown).toMatch(/applicants see only their own subject's applications/i);
        expect(markdown).toMatch(/reviewers see only their assigned work/i);
        expect(markdown).toMatch(/never reveal a reviewer's identity to an applicant/i);
        // The only tools the template tells the model to call are the two bound read actions.
        expect(markdown).not.toMatch(/\b(Create|Update|Delete) Record\b/);
    });

    it('describes the five Chief of Staff workflows', () => {
        const markdown = loadTemplate(loadSkill());
        for (const workflow of [/stuck in review/i, /expire next quarter/i, /still owe/i, /reviewer workload/i, /decisions due/i]) {
            expect(markdown).toMatch(workflow);
        }
        expect(markdown).toContain('StageEnteredAt');
        expect(markdown).toContain('ExpiresOn');
    });
});
