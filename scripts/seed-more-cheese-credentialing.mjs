#!/usr/bin/env node
/**
 * Self-contained, idempotent More Cheese (International Cheese Federation) showcase seeder
 * for MemberJunction BizApps Credentialing.
 *
 * Seeds the ICF Accreditation Board, 3 flagship programs (Certified Master Cheesemaker,
 * Master Affineur & Cave Stewardship, International Sensory Judge), versioned standards,
 * document requirements, subjects, contacts, applications across Draft/Submitted/In Review/
 * Committee/Decided stages, standard responses, document attestations, evidence documents,
 * AI extractions, and response citations.
 *
 * 100% public-safe ICF data. Safe to run repeatedly (deterministic UUIDs + upsert).
 */
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');

function loadEnv() {
  for (const cand of [
    process.env.MJ_ENV_FILE,
    join(REPO_ROOT, '.env'),
    resolve(REPO_ROOT, '..', '.env'),
    resolve(REPO_ROOT, '..', 'MJ', '.env'),
  ].filter(Boolean)) {
    if (!existsSync(cand)) continue;
    for (const rawLine of readFileSync(cand, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 1) continue;
      const k = line.slice(0, eq).trim();
      let v = line.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!(k in process.env)) process.env[k] = v;
    }
    break;
  }
}

loadEnv();

const req = createRequire(import.meta.url);
function resolvePkg(name) {
  for (const base of [
    REPO_ROOT,
    resolve(REPO_ROOT, 'packages', 'Server'),
    resolve(REPO_ROOT, '..'),
    resolve(REPO_ROOT, '..', 'MJ'),
    resolve(REPO_ROOT, '..', 'MJ', 'packages', 'MJAPI'),
  ]) {
    try { return req.resolve(name, { paths: [base] }); } catch { /* next */ }
  }
  throw new Error(`Unable to resolve package '${name}'. Run inside a MemberJunction workspace.`);
}
const importPkg = (name) => import(pathToFileURL(resolvePkg(name)).href);

const makeUuid = (prefix, seq) => `${prefix}-1CF0-4000-8000-${String(seq).padStart(12, '0')}`;
const daysAgo = (d) => new Date(Date.now() - d * 86_400_000);
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

const IDS = {
  ORG_ICF_BOARD: makeUuid('70AA0001', 1),
  ACCRED_ORG: makeUuid('70AA0002', 1),
  COMM_TYPE: makeUuid('70AA0002', 90),
  COMMITTEE: makeUuid('70AA0002', 91),
  // Programs
  PROG_CMC: makeUuid('70AA0003', 1),
  PROG_MACS: makeUuid('70AA0003', 2),
  PROG_ISJ: makeUuid('70AA0003', 3),
  // Versions
  VER_CMC_2026: makeUuid('70AA0004', 1),
  VER_CMC_2027_DRAFT: makeUuid('70AA0004', 2),
  VER_MACS_2026: makeUuid('70AA0004', 3),
  VER_ISJ_2026: makeUuid('70AA0004', 4),
  // Sections
  SEC_CMC_1: makeUuid('70AA0005', 1),
  SEC_CMC_2: makeUuid('70AA0005', 2),
  SEC_MACS_1: makeUuid('70AA0005', 3),
  SEC_MACS_2: makeUuid('70AA0005', 4),
  SEC_ISJ_1: makeUuid('70AA0005', 5),
  SEC_CMC_2027_1: makeUuid('70AA0005', 6),
  SEC_CMC_2027_2: makeUuid('70AA0005', 7),
  // Subjects
  SUBJ_VALDISERE: makeUuid('70AA0008', 1),
  SUBJ_HOKKAIDO: makeUuid('70AA0008', 2),
  SUBJ_MARCO: makeUuid('70AA0008', 3),
  SUBJ_HARUTO: makeUuid('70AA0008', 4),
  SUBJ_SOMERSET: makeUuid('70AA0008', 5),
  // Applications
  APP_VALDISERE: makeUuid('70AA0009', 1),
  APP_HOKKAIDO: makeUuid('70AA0009', 2),
  APP_MARCO: makeUuid('70AA0009', 3),
  APP_HARUTO: makeUuid('70AA0009', 4),
  APP_SOMERSET: makeUuid('70AA0009', 5),
};

async function upsertById(provider, rv, user, entityName, id, fields) {
  const existing = await rv.RunView({ EntityName: entityName, ExtraFilter: `ID = '${id}'`, Fields: ['ID'], ResultType: 'simple' }, user);
  const entity = await provider.GetEntityObject(entityName, user);
  if (existing.Success && existing.Results.length > 0) {
    const { CompositeKey } = await importPkg('@memberjunction/core');
    await entity.InnerLoad(new CompositeKey([{ FieldName: 'ID', Value: id }]));
  } else {
    entity.NewRecord();
    entity.Set('ID', id);
  }
  for (const [k, v] of Object.entries(fields)) entity.Set(k, v);
  if (!(await entity.Save())) {
    throw new Error(`Failed saving ${entityName} (${id}): ${entity.LatestResult?.CompleteMessage ?? 'unknown error'}`);
  }
  return entity;
}

async function connect() {
  const sqlMod = await importPkg('mssql');
  const sql = sqlMod.default ?? sqlMod;
  const pool = await new sql.ConnectionPool({
    server: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 1433),
    database: process.env.DB_DATABASE,
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    options: { trustServerCertificate: true, encrypt: false },
    pool: { max: 10, min: 1 },
    requestTimeout: 60_000,
  }).connect();

  try { await importPkg('@mj-biz-apps/credentialing-entities'); } catch { /* optional */ }
  try { await importPkg('@mj-biz-apps/common-entities'); } catch { /* optional */ }
  try { await importPkg('@mj-biz-apps/committees-entities'); } catch { /* optional */ }

  const { setupSQLServerClient, SQLServerProviderConfigData, UserCache } = await importPkg('@memberjunction/sqlserver-dataprovider');
  const provider = await setupSQLServerClient(new SQLServerProviderConfigData(pool, process.env.MJ_CORE_SCHEMA ?? '__mj'));
  await UserCache.Instance.Refresh(provider);
  return { provider, pool, users: UserCache.Users, close: () => pool.close() };
}

async function main() {
  console.log(`\n=== Seeding More Cheese (ICF) Showcase for BizApps Credentialing (DB=${process.env.DB_DATABASE}) ===\n`);
  const rt = await connect();

  try {
    const { RunView } = await importPkg('@memberjunction/core');
    const provider = rt.provider;
    const rv = RunView.FromMetadataProvider(provider);
    const systemUser =
      rt.users.find((u) => u?.Name?.trim().toLowerCase() === 'system') ??
      rt.users.find((u) => u?.Type?.trim().toLowerCase() === 'owner') ??
      rt.users[0];
    const userByEmail = new Map(rt.users.filter((u) => u?.Email).map((u) => [u.Email.toLowerCase(), u]));
    const claire = userByEmail.get('claire.dubois@morecheese.org') ?? systemUser;
    const bianca = userByEmail.get('bianca.fonseca@morecheese.org') ?? claire;
    const mateo = userByEmail.get('mateo.vargas@morecheese.org') ?? claire;
    const marco = userByEmail.get('marco.bellini@morecheese.org') ?? claire;
    const haruto = userByEmail.get('haruto.yamamoto@morecheese.org') ?? claire;
    const astrid = userByEmail.get('astrid.lindqvist@morecheese.org') ?? claire;
    const upsert = (e, id, f) => upsertById(provider, rv, systemUser, e, id, f);

    // Resolve host Entities & FileStorageProvider
    const [entRes, fspRes] = await rv.RunViews([
      { EntityName: 'MJ: Entities', ExtraFilter: "Name IN ('MJ_BizApps_Common: Organizations','MJ_BizApps_Common: People')", Fields: ['ID', 'Name'], ResultType: 'simple' },
      { EntityName: 'MJ: File Storage Providers', Fields: ['ID', 'Name'], ResultType: 'simple' },
    ], systemUser);
    const entByName = new Map((entRes.Results ?? []).map((e) => [e.Name, e.ID]));
    const orgEntityId = entByName.get('MJ_BizApps_Common: Organizations') ?? null;
    const personEntityId = entByName.get('MJ_BizApps_Common: People') ?? null;
    const storageProviderId = fspRes.Results?.[0]?.ID ?? null;

    // Ensure presenter (Claire) holds Credentialing Staff & Committee roles for Program Studio & Pipeline
    const roleRes = await rv.RunView({
      EntityName: 'MJ: Roles',
      ExtraFilter: "Name IN ('Credentialing Admin','Credentialing Staff','Credentialing Committee','Credentialing Reviewer','Credentialing Applicant')",
      Fields: ['ID', 'Name'],
      ResultType: 'simple',
    }, systemUser);
    for (const role of roleRes.Results ?? []) {
      const urExisting = await rv.RunView({
        EntityName: 'MJ: User Roles',
        ExtraFilter: `UserID = '${claire.ID}' AND RoleID = '${role.ID}'`,
        Fields: ['ID'],
        ResultType: 'simple',
      }, systemUser);
      if (urExisting.Success && urExisting.Results.length === 0) {
        const ur = await provider.GetEntityObject('MJ: User Roles', systemUser);
        ur.NewRecord();
        ur.Set('UserID', claire.ID);
        ur.Set('RoleID', role.ID);
        await ur.Save();
      }
    }

    // 1. Common Organization + AccreditingOrganization + Staff Memberships
    await upsert('MJ_BizApps_Common: Organizations', IDS.ORG_ICF_BOARD, {
      Name: 'International Cheese Federation Accreditation Board',
      Status: 'Active',
    });
    await upsert('MJ_BizApps_Credentialing: Accrediting Organizations', IDS.ACCRED_ORG, {
      OrganizationID: IDS.ORG_ICF_BOARD,
      Name: 'International Cheese Federation Accreditation Board',
      Description: 'Global standards and credentialing authority certifying Master Cheesemakers, Master Affineur aging cellars, and International Sensory Judges across 34 dairy regions.',
      Status: 'Active',
    });
    await upsert('MJ_BizApps_Credentialing: Organization Memberships', makeUuid('70AA0002', 11), {
      AccreditingOrganizationID: IDS.ACCRED_ORG, UserID: claire.ID,
    });
    await upsert('MJ_BizApps_Credentialing: Organization Memberships', makeUuid('70AA0002', 12), {
      AccreditingOrganizationID: IDS.ACCRED_ORG, UserID: bianca.ID,
    });

    // Optional deciding Committee from BizApps Committees (if installed)
    let committeeId = null;
    try {
      const commRes = await rv.RunView({ EntityName: 'MJ_BizApps_Committees: Committees', Fields: ['ID', 'Name'], MaxRows: 1, ResultType: 'simple' }, systemUser);
      if (commRes.Success && commRes.Results.length > 0) {
        committeeId = commRes.Results[0].ID;
      }
    } catch {
      /* Committee link optional */
    }

    // 2. Seed 3 Flagship ICF Credentialing Programs
    await upsert('MJ_BizApps_Credentialing: Programs', IDS.PROG_CMC, {
      AccreditingOrganizationID: IDS.ACCRED_ORG,
      Name: 'Certified Master Cheesemaker (CMC)',
      Description: 'Premier individual certification recognizing mastery of raw-milk fermentation, starter-culture microbiology, rind ecology, and artisan dairy safety.',
      ProgramType: 'Certification',
      SubjectType: 'Person',
      SubjectNoun: 'cheesemaker',
      CredentialPrefix: 'ICF-CMC',
      HostEntityID: personEntityId,
      Status: 'Active',
    });
    await upsert('MJ_BizApps_Credentialing: Programs', IDS.PROG_MACS, {
      AccreditingOrganizationID: IDS.ACCRED_ORG,
      Name: 'Master Affineur & Cave Stewardship',
      Description: 'Facility accreditation for artisan aging cellars demonstrating continuous microclimate telemetry (88%-95% RH), traceability, and cold-chain export readiness.',
      ProgramType: 'Accreditation',
      SubjectType: 'Organization',
      SubjectNoun: 'creamery',
      CredentialPrefix: 'ICF-MACS',
      HostEntityID: orgEntityId,
      Status: 'Active',
    });
    await upsert('MJ_BizApps_Credentialing: Programs', IDS.PROG_ISJ, {
      AccreditingOrganizationID: IDS.ACCRED_ORG,
      Name: 'International Sensory Judge (ISJ)',
      Description: 'Official blind-tasting panel license qualifying sensory evaluators for the World Cheese Awards and regional PDO/AOP authenticity panels.',
      ProgramType: 'License',
      SubjectType: 'Person',
      SubjectNoun: 'judge',
      CredentialPrefix: 'ICF-ISJ',
      HostEntityID: personEntityId,
      Status: 'Active',
    });

    // 3. Seed Program Versions (Active 2026 editions + Draft 2027 edition for CMC)
    const versions = [
      { id: IDS.VER_CMC_2026, prog: IDS.PROG_CMC, label: '2026 Standards', status: 'Active', activated: daysAgo(120), cloned: null, reviewers: 2, screening: true, exec: true, gov: false, obs: true },
      { id: IDS.VER_CMC_2027_DRAFT, prog: IDS.PROG_CMC, label: '2027 Draft Revision', status: 'Draft', activated: null, cloned: IDS.VER_CMC_2026, reviewers: 2, screening: true, exec: true, gov: false, obs: true },
      { id: IDS.VER_MACS_2026, prog: IDS.PROG_MACS, label: '2026 Cave Edition', status: 'Active', activated: daysAgo(110), cloned: null, reviewers: 3, screening: true, exec: true, gov: true, obs: true },
      { id: IDS.VER_ISJ_2026, prog: IDS.PROG_ISJ, label: '2026 Tasting Panel', status: 'Active', activated: daysAgo(90), cloned: null, reviewers: 2, screening: false, exec: true, gov: false, obs: true },
    ];
    for (const v of versions) {
      await upsert('MJ_BizApps_Credentialing: Program Versions', v.id, {
        ProgramID: v.prog,
        Label: v.label,
        Status: v.status,
        ActivatedAt: v.activated,
        ClonedFromVersionID: v.cloned,
        CommitteeID: committeeId,
        PeerReviewerCount: v.reviewers,
        PassiveApprovalWindowDays: 14,
        RequiresScreening: v.screening,
        RequiresExecutiveApproval: v.exec,
        RequiresGoverningBodyAttestation: v.gov,
        MinimumAgreeRate: 0.9,
        MinimumObservations: 25,
        MinimumReviewers: 2,
        MinimumReplayFloor: 0.85,
        AgentObservationsVisibleToReviewers: v.obs,
        PromotionEnabled: true,
        AutoCarryForwardOnRenewal: true,
      });
    }

    // 4. Seed Sections & Standards
    const sections = [
      { id: IDS.SEC_CMC_1, ver: IDS.VER_CMC_2026, num: '1', name: 'Raw-Milk Microbiology & Fermentation', desc: 'Starter-culture integrity, pH curves, and pathogen control.', seq: 1 },
      { id: IDS.SEC_CMC_2, ver: IDS.VER_CMC_2026, num: '2', name: 'Apprenticeship & Continuing Education', desc: 'Verified make-room hours and peer mentorship CEUs.', seq: 2 },
      { id: IDS.SEC_MACS_1, ver: IDS.VER_MACS_2026, num: '1', name: 'Cave Microclimate & Humidity Governance', desc: 'Continuous temperature/RH telemetry and natural rind hygiene.', seq: 1 },
      { id: IDS.SEC_MACS_2, ver: IDS.VER_MACS_2026, num: '2', name: 'Traceability & Cold-Chain Export Controls', desc: 'Lot-level milk origin logs and 2C-6C freight verification.', seq: 2 },
      { id: IDS.SEC_ISJ_1, ver: IDS.VER_ISJ_2026, num: '1', name: 'Blind Sensory Calibration & Ethics', desc: 'Triangle defect detection accuracy and conflict disclosure.', seq: 1 },
      { id: IDS.SEC_CMC_2027_1, ver: IDS.VER_CMC_2027_DRAFT, num: '1', name: 'Raw-Milk Microbiology & Heritage Starter Cultures', desc: '2027 draft expansion adding metagenomic whey-starter lineage logs and seasonal pasture shifts.', seq: 1 },
      { id: IDS.SEC_CMC_2027_2, ver: IDS.VER_CMC_2027_DRAFT, num: '2', name: 'Apprenticeship, CEUs & Climate Resilience', desc: 'Updated 2027 continuing education hours and low-water whey recovery benchmarks.', seq: 2 },
    ];
    for (const s of sections) {
      await upsert('MJ_BizApps_Credentialing: Sections', s.id, {
        ProgramVersionID: s.ver, Number: s.num, Name: s.name, Description: s.desc, Sequence: s.seq,
      });
    }

    const standards = [
      // MACS 2026 (Creamery Accreditation)
      { id: makeUuid('70AA0006', 1), sec: IDS.SEC_MACS_1, ver: IDS.VER_MACS_2026, code: '1.1', stmt: 'Aging caves maintain documented relative humidity between 88% and 95% RH with automated 15-minute telemetry alerts.', guid: 'Provide trailing 90-day cave hygrometer summary and excursion response log.', rtype: 'Composite', intake: 'Prefill', evalM: 'AI Assisted', elig: true, hint: 'Annual Cave Telemetry Audit Report', seq: 1 },
      { id: makeUuid('70AA0006', 2), sec: IDS.SEC_MACS_1, ver: IDS.VER_MACS_2026, code: '1.2', stmt: 'Untreated spruce shelving and cave surfaces follow a written quarterly microbiological swab protocol with zero Listeria detections.', guid: 'Reference third-party ISO-17025 lab clearance certificates.', rtype: 'Evidence', intake: 'Locate', evalM: 'AI Assisted', elig: false, hint: 'ISO-17025 Environmental Swab Certificate', seq: 2 },
      { id: makeUuid('70AA0006', 3), sec: IDS.SEC_MACS_2, ver: IDS.VER_MACS_2026, code: '2.1', stmt: 'Every wheel lot is traceable from pasture milk collection through minimum 60-day raw-milk aging release.', guid: 'Describe batch numbering and recall drill timing.', rtype: 'Narrative', intake: 'Manual', evalM: 'Human Only', elig: true, hint: 'Lot Traceability SOP', seq: 3 },
      { id: makeUuid('70AA0006', 4), sec: IDS.SEC_MACS_2, ver: IDS.VER_MACS_2026, code: '2.2', stmt: 'Governing board affirms full compliance with ICF-STD-202 raw-milk export and cold-chain handling policy.', guid: 'Signed executive attestation or policy upload.', rtype: 'Attestation', intake: 'Manual', evalM: 'Human Only', elig: false, hint: 'Cold-Chain Export Governance Policy', seq: 4 },
      // CMC 2026 (Master Cheesemaker)
      { id: makeUuid('70AA0006', 5), sec: IDS.SEC_CMC_1, ver: IDS.VER_CMC_2026, code: '1.1', stmt: 'Candidate demonstrates 5+ years leading raw-milk vat fermentation across at least three distinct cheese families.', guid: 'Provide make-sheet logs spanning alpine cooked-curd, washed-rind, and natural-rind wheels.', rtype: 'Composite', intake: 'Prefill', evalM: 'AI Assisted', elig: true, hint: 'Master Cheesemaker Portfolio & Make Logs', seq: 1 },
      // CMC 2027 Draft Revision (Editable Authoring Showcase)
      { id: makeUuid('70AA0006', 8), sec: IDS.SEC_CMC_2027_1, ver: IDS.VER_CMC_2027_DRAFT, code: '1.1', stmt: 'Candidate documents indigenous whey-starter propagation curves and seasonal lactic acid bacteria stability across four consecutive quarters.', guid: 'Attach quarterly fermentation pH curves and culture bank preservation notes.', rtype: 'Composite', intake: 'Prefill', evalM: 'AI Assisted', elig: true, hint: 'Quarterly Starter Culture Lineage Log', seq: 1 },
      { id: makeUuid('70AA0006', 9), sec: IDS.SEC_CMC_2027_2, ver: IDS.VER_CMC_2027_DRAFT, code: '2.1', stmt: 'Candidate completes 24 accredited ICF continuing education credits per 3-year cycle, including at least 6 credits in sustainable whey valorization.', guid: 'Upload ICF workshop attendance certificates or peer-mentoring verification.', rtype: 'Evidence', intake: 'Locate', evalM: 'AI Assisted', elig: false, hint: 'ICF CEU Transcript & Mentorship Record', seq: 2 },
      { id: makeUuid('70AA0006', 6), sec: IDS.SEC_CMC_2, ver: IDS.VER_CMC_2026, code: '2.1', stmt: 'Candidate completed 24+ ICF continuing-education credits (CEUs) in dairy microbiology and food safety in the past 24 months.', guid: 'Upload CEU transcript or workshop certificates.', rtype: 'Evidence', intake: 'Locate', evalM: 'AI Assisted', elig: false, hint: 'ICF CEU Transcript', seq: 2 },
      // ISJ 2026 (Sensory Judge)
      { id: makeUuid('70AA0006', 7), sec: IDS.SEC_ISJ_1, ver: IDS.VER_ISJ_2026, code: '1.1', stmt: 'Judge achieves >= 90% concordance across 12 blind defect-identification reference wheels.', guid: 'Include annual ICF sensory calibration score sheet.', rtype: 'Evidence', intake: 'Locate', evalM: 'AI Assisted', elig: true, hint: 'Sensory Calibration Scorecard', seq: 1 },
    ];
    for (const st of standards) {
      await upsert('MJ_BizApps_Credentialing: Standards', st.id, {
        SectionID: st.sec, ProgramVersionID: st.ver, Code: st.code, Statement: st.stmt, Guidance: st.guid,
        ResponseType: st.rtype, IntakeMode: st.intake, EvaluationMode: st.evalM,
        IsInterpretive: st.evalM === 'Human Only', IsEligibility: st.elig, IsNewForVersion: false,
        EvidenceHint: st.hint, LineageKey: st.id, Sequence: st.seq,
      });
    }

    // 5. Document Requirements
    const docReqs = [
      { id: makeUuid('70AA0007', 1), ver: IDS.VER_MACS_2026, name: 'Annual Cave Telemetry Audit Report', desc: '90-day continuous hygrometer and temperature audit export from aging cellars.', req: true, pol: 'Normal', seq: 1 },
      { id: makeUuid('70AA0007', 2), ver: IDS.VER_MACS_2026, name: 'ISO-17025 Environmental Swab Certificate', desc: 'Independent dairy microbiology lab clearance for cave shelves and brining vats.', req: true, pol: 'Normal', seq: 2 },
      { id: makeUuid('70AA0007', 3), ver: IDS.VER_MACS_2026, name: 'Proprietary Starter-Culture Vault Protocol', desc: 'Confidential culture preservation log (restricted document — attestation permitted).', req: true, pol: 'Restricted Allowed', seq: 3 },
      { id: makeUuid('70AA0007', 4), ver: IDS.VER_CMC_2026, name: 'Master Cheesemaker Portfolio & Make Logs', desc: 'Signed vat sheets, acidification curves, and peer endorsements.', req: true, pol: 'Normal', seq: 1 },
      { id: makeUuid('70AA0007', 5), ver: IDS.VER_ISJ_2026, name: 'Sensory Calibration Scorecard', desc: 'Blind tasting concordance results certified by an ICF Chief Judge.', req: true, pol: 'Normal', seq: 1 },
    ];
    for (const dr of docReqs) {
      await upsert('MJ_BizApps_Credentialing: Document Requirements', dr.id, {
        ProgramVersionID: dr.ver, Name: dr.name, Description: dr.desc, IsRequired: dr.req, SensitivityPolicy: dr.pol, Sequence: dr.seq,
      });
    }
    console.log('  ✔ Seeded ICF Accreditation Board, 3 Programs (CMC, MACS, ISJ), 4 Versions, 5 Sections, 7 Standards & 5 Doc Requirements');

    // 6. Subjects & Subject Contacts (Claire -> Val d'Isere, Mateo -> Hokkaido for strict RLS isolation!)
    const subjects = [
      { id: IDS.SUBJ_VALDISERE, type: 'Organization', name: "Val d'Isère Alpine Creamery", email: 'cellars@valdisere-dairy.example', contact: claire },
      { id: IDS.SUBJ_HOKKAIDO, type: 'Organization', name: 'Hokkaido Alpine Dairy', email: 'quality@hokkaido-dairy.example', contact: mateo },
      { id: IDS.SUBJ_MARCO, type: 'Person', name: 'Marco Bellini', email: 'marco.bellini@morecheese.org', contact: marco },
      { id: IDS.SUBJ_HARUTO, type: 'Person', name: 'Haruto Yamamoto', email: 'haruto.yamamoto@morecheese.org', contact: haruto },
      { id: IDS.SUBJ_SOMERSET, type: 'Organization', name: 'Somerset Cheddar Guild', email: 'caves@somerset-cheddar.example', contact: astrid },
    ];
    let scSeq = 1;
    for (const s of subjects) {
      await upsert('MJ_BizApps_Credentialing: Subjects', s.id, {
        AccreditingOrganizationID: IDS.ACCRED_ORG, SubjectType: s.type, DisplayName: s.name, PrimaryEmail: s.email, Status: 'Active',
      });
      await upsert('MJ_BizApps_Credentialing: Subject Contacts', makeUuid('70AA0008', 50 + scSeq++), {
        SubjectID: s.id, UserID: s.contact.ID, ContactRole: 'Primary', InvitedByUserID: claire.ID, LastInvitedAt: daysAgo(20),
      });
    }

    // 7. Applications across lifecycle stages
    const apps = [
      { id: IDS.APP_VALDISERE, subj: IDS.SUBJ_VALDISERE, ver: IDS.VER_MACS_2026, status: 'Draft', subAt: null, subBy: null, officer: null },
      { id: IDS.APP_HOKKAIDO, subj: IDS.SUBJ_HOKKAIDO, ver: IDS.VER_MACS_2026, status: 'In Review', subAt: daysAgo(8), subBy: mateo.ID, officer: 'Kenji Takahashi' },
      { id: IDS.APP_MARCO, subj: IDS.SUBJ_MARCO, ver: IDS.VER_CMC_2026, status: 'In Review', subAt: daysAgo(6), subBy: marco.ID, officer: null },
      { id: IDS.APP_HARUTO, subj: IDS.SUBJ_HARUTO, ver: IDS.VER_ISJ_2026, status: 'Submitted', subAt: daysAgo(2), subBy: haruto.ID, officer: null },
      { id: IDS.APP_SOMERSET, subj: IDS.SUBJ_SOMERSET, ver: IDS.VER_MACS_2026, status: 'Committee', subAt: daysAgo(14), subBy: astrid.ID, officer: 'Eleanor Whitfield' },
    ];
    for (const a of apps) {
      const subj = subjects.find((s) => s.id === a.subj);
      await upsert('MJ_BizApps_Credentialing: Applications', a.id, {
        SubjectID: a.subj,
        ProgramVersionID: a.ver,
        Status: a.status,
        IsHistorical: false,
        SubmittedAt: a.subAt,
        SubmittedByUserID: a.subBy,
        SubjectSnapshot: a.subAt ? JSON.stringify({ displayName: subj.name, subjectType: subj.type, primaryEmail: subj.email }) : null,
        AttestationOfficerName: a.officer,
        AttestationOfficerRole: a.officer ? 'Managing Director' : null,
        AttestationApprovalDate: a.officer ? daysAgo(9) : null,
        AttestationStatement: a.officer ? 'Our governing board affirms full compliance with ICF-STD-202 raw-milk cave and cold-chain standards.' : null,
        AttestedByUserID: a.officer ? a.subBy : null,
        AttestedAt: a.officer ? a.subAt : null,
      });
    }

    // 8. Standard Responses (Confirmed, Prefilled, Located, Drafted)
    const responses = [
      // Val d'Isere (Claire's live Draft workspace!)
      { id: makeUuid('70AA000A', 1), app: IDS.APP_VALDISERE, std: makeUuid('70AA0006', 1), subj: IDS.SUBJ_VALDISERE, text: 'Sandstone Cave #1 and Cave #2 maintained 91.4% average RH (range 89.2%-93.8%) over trailing 90 days with 15-minute LoRaWAN telemetry alerts and zero unmitigated excursions.', assess: 'Met', status: 'Prefilled', author: 'Agent', confBy: null, confAt: null, srcType: 'Document Extraction', srcLbl: 'valdisere-cave-telemetry-q4-2026.pdf' },
      { id: makeUuid('70AA000A', 2), app: IDS.APP_VALDISERE, std: makeUuid('70AA0006', 2), subj: IDS.SUBJ_VALDISERE, text: 'Quarterly ISO-17025 environmental swab panels across 18 spruce aging racks returned 100% negative Listeria monocytogenes results (Cert #SAV-ISO-2026-411).', assess: 'Met', status: 'Confirmed', author: 'Human', confBy: claire.ID, confAt: daysAgo(3), srcType: 'Document Extraction', srcLbl: 'iso17025-swab-clearance-2026.pdf' },
      { id: makeUuid('70AA000A', 3), app: IDS.APP_VALDISERE, std: makeUuid('70AA0006', 3), subj: IDS.SUBJ_VALDISERE, text: 'Each raw-milk alpine morning/evening vat is assigned a QR-stamped lot code linking pasture herd, rennet batch, press date, and 60-day minimum aging release.', assess: 'Met', status: 'Drafted', author: 'Human', confBy: null, confAt: null, srcType: null, srcLbl: null },
      { id: makeUuid('70AA000A', 4), app: IDS.APP_VALDISERE, std: makeUuid('70AA0006', 4), subj: IDS.SUBJ_VALDISERE, text: 'Board resolution #2026-14 formally adopted ICF-STD-202 cold-chain telemetry checks for all EU and North American exports.', assess: 'Met', status: 'Confirmed', author: 'Human', confBy: claire.ID, confAt: daysAgo(2), srcType: null, srcLbl: null },
      // Hokkaido (Mateo's In Review application)
      { id: makeUuid('70AA000A', 5), app: IDS.APP_HOKKAIDO, std: makeUuid('70AA0006', 1), subj: IDS.SUBJ_HOKKAIDO, text: 'Subterranean cedar cellars logged 90.8% RH across Q3-Q4 2026 with automated dual-sensor failover.', assess: 'Met', status: 'Confirmed', author: 'Human', confBy: mateo.ID, confAt: daysAgo(9), srcType: null, srcLbl: null },
      // Marco Bellini (CMC In Review)
      { id: makeUuid('70AA000A', 6), app: IDS.APP_MARCO, std: makeUuid('70AA0006', 5), subj: IDS.SUBJ_MARCO, text: '14 years head cheesemaker across Parmigiano alpine cooked-curd, Taleggio washed-rind, and raw-milk mountain tommes (480+ documented vat logs).', assess: 'Met', status: 'Confirmed', author: 'Human', confBy: marco.ID, confAt: daysAgo(7), srcType: null, srcLbl: null },
      // Haruto Yamamoto (ISJ Submitted)
      { id: makeUuid('70AA000A', 7), app: IDS.APP_HARUTO, std: makeUuid('70AA0006', 7), subj: IDS.SUBJ_HARUTO, text: 'Achieved 95.8% concordance across 12 blind defect-identification wheels at the Tokyo ICF Calibration Panel.', assess: 'Met', status: 'Confirmed', author: 'Human', confBy: haruto.ID, confAt: daysAgo(2), srcType: null, srcLbl: null },
      // Somerset Cheddar Guild (Committee)
      { id: makeUuid('70AA000A', 8), app: IDS.APP_SOMERSET, std: makeUuid('70AA0006', 1), subj: IDS.SUBJ_SOMERSET, text: 'Historic limestone clothbound cheddar cellars maintained 89.6% RH with continuous calibrated hygrometers.', assess: 'Met', status: 'Confirmed', author: 'Human', confBy: astrid.ID, confAt: daysAgo(15), srcType: null, srcLbl: null },
    ];
    for (const r of responses) {
      await upsert('MJ_BizApps_Credentialing: Standard Responses', r.id, {
        ApplicationID: r.app, StandardID: r.std, SubjectID: r.subj, ResponseText: r.text,
        SelfAssessment: r.assess, Status: r.status, AuthorType: r.author,
        LastEditedByUserID: r.confBy ?? claire.ID, ConfirmedByUserID: r.confBy, ConfirmedAt: r.confAt,
        SourceType: r.srcType, SourceLabel: r.srcLbl, SourceRetrievedAt: r.srcType ? daysAgo(3) : null, IsStale: false,
      });
    }

    // 9. Document Attestation (Restricted Starter-Culture Protocol for Val d'Isere)
    await upsert('MJ_BizApps_Credentialing: Document Attestations', makeUuid('70AA000B', 1), {
      SubjectID: IDS.SUBJ_VALDISERE,
      DocumentRequirementID: makeUuid('70AA0007', 3),
      Statement: 'Val d\'Isère Alpine Creamery attests that its heirloom thermophilic starter-culture vault log is maintained under dual-custody cold storage and available for on-site ICF inspection.',
      AttestedByUserID: claire.ID,
      AttestedAt: daysAgo(4),
      IsSuperseded: false,
    });

    // 10. Evidence Documents + AI Extractions + Response Citations (if a FileStorageProvider exists)
    if (storageProviderId) {
      const sampleText1 = 'Val d\'Isere Alpine Creamery — Q4 2026 Cave Telemetry Audit Report. Sandstone Cave #1 and Cave #2 maintained 91.4% average relative humidity (89.2%-93.8% RH) across 8,640 15-minute sensor intervals with zero unmitigated temperature or humidity excursions.';
      const sampleText2 = 'Laboratoire Laitier de Savoie (ISO/IEC 17025) — Quarterly Environmental Swab Certificate #SAV-ISO-2026-411. All 18 untreated spruce aging racks and brining room drains tested negative for Listeria monocytogenes and Salmonella spp.';

      const file1Id = makeUuid('70AA000C', 1);
      const file2Id = makeUuid('70AA000C', 2);
      const doc1Id = makeUuid('70AA000D', 1);
      const doc2Id = makeUuid('70AA000D', 2);

      await upsert('MJ: Files', file1Id, {
        Name: 'valdisere-cave-telemetry-q4-2026.pdf',
        Description: 'ICF Q4 2026 cave microclimate telemetry audit report',
        ProviderID: storageProviderId,
        ContentType: 'application/pdf',
        ProviderKey: 'icf-showcase/valdisere-cave-telemetry-q4-2026.pdf',
        Status: 'Uploaded',
      });
      await upsert('MJ: Files', file2Id, {
        Name: 'iso17025-swab-clearance-2026.pdf',
        Description: 'ISO-17025 quarterly cave environmental swab certificate',
        ProviderID: storageProviderId,
        ContentType: 'application/pdf',
        ProviderKey: 'icf-showcase/iso17025-swab-clearance-2026.pdf',
        Status: 'Uploaded',
      });

      await upsert('MJ_BizApps_Credentialing: Evidence Documents', doc1Id, {
        SubjectID: IDS.SUBJ_VALDISERE, DocumentRequirementID: makeUuid('70AA0007', 1), FileID: file1Id,
        FileName: 'valdisere-cave-telemetry-q4-2026.pdf', ContentType: 'application/pdf', SizeBytes: 248120,
        ContentHash: sha256(sampleText1), ExtractedText: sampleText1, TextStatus: 'Extracted', PageCount: 14,
        ReadingStatus: 'Complete', Status: 'Current', UploadedByUserID: claire.ID, UploadedAt: daysAgo(5),
      });
      await upsert('MJ_BizApps_Credentialing: Evidence Documents', doc2Id, {
        SubjectID: IDS.SUBJ_VALDISERE, DocumentRequirementID: makeUuid('70AA0007', 2), FileID: file2Id,
        FileName: 'iso17025-swab-clearance-2026.pdf', ContentType: 'application/pdf', SizeBytes: 164900,
        ContentHash: sha256(sampleText2), ExtractedText: sampleText2, TextStatus: 'Extracted', PageCount: 4,
        ReadingStatus: 'Complete', Status: 'Current', UploadedByUserID: claire.ID, UploadedAt: daysAgo(4),
      });

      const excerpt1 = 'Sandstone Cave #1 and Cave #2 maintained 91.4% average relative humidity (89.2%-93.8% RH) across 8,640 15-minute sensor intervals';
      const idx1 = sampleText1.indexOf(excerpt1);
      await upsert('MJ_BizApps_Credentialing: Extractions', makeUuid('70AA000E', 1), {
        EvidenceDocumentID: doc1Id, StandardID: makeUuid('70AA0006', 1), SubjectID: IDS.SUBJ_VALDISERE,
        Value: '91.4% average RH (range 89.2%-93.8%) over trailing 90 days with 15-minute alerts and zero unmitigated excursions.',
        Excerpt: excerpt1, StartOffset: idx1, EndOffset: idx1 + excerpt1.length, PageReference: 'p. 3',
        HeadingPath: 'Executive Summary > Hygrometer Compliance', Confidence: 0.96,
        Reasoning: 'Direct 90-day quantitative telemetry matches ICF-STD-202 88%-95% RH band.', Status: 'Proposed', IsSuperseded: false,
      });

      const excerpt2 = 'All 18 untreated spruce aging racks and brining room drains tested negative for Listeria monocytogenes';
      const idx2 = sampleText2.indexOf(excerpt2);
      await upsert('MJ_BizApps_Credentialing: Extractions', makeUuid('70AA000E', 2), {
        EvidenceDocumentID: doc2Id, StandardID: makeUuid('70AA0006', 2), SubjectID: IDS.SUBJ_VALDISERE,
        Value: 'All 18 spruce aging racks negative for Listeria monocytogenes (ISO-17025 Cert #SAV-ISO-2026-411).',
        Excerpt: excerpt2, StartOffset: idx2, EndOffset: idx2 + excerpt2.length, PageReference: 'p. 1',
        HeadingPath: 'Microbiological Clearance Results', Confidence: 0.98,
        Reasoning: 'Accredited ISO-17025 lab report confirms zero detections across all racks.', Status: 'Accepted', IsSuperseded: false,
      });

      await upsert('MJ_BizApps_Credentialing: Response Citations', makeUuid('70AA000F', 1), {
        StandardResponseID: makeUuid('70AA000A', 1), EvidenceDocumentID: doc1Id, SubjectID: IDS.SUBJ_VALDISERE,
        SourceLabel: 'valdisere-cave-telemetry-q4-2026.pdf',
        Excerpt: excerpt1, StartOffset: idx1, EndOffset: idx1 + excerpt1.length, PageReference: 'p. 3',
      });
      await upsert('MJ_BizApps_Credentialing: Response Citations', makeUuid('70AA000F', 2), {
        StandardResponseID: makeUuid('70AA000A', 2), EvidenceDocumentID: doc2Id, SubjectID: IDS.SUBJ_VALDISERE,
        SourceLabel: 'iso17025-swab-clearance-2026.pdf',
        Excerpt: excerpt2, StartOffset: idx2, EndOffset: idx2 + excerpt2.length, PageReference: 'p. 1',
      });
    }

    console.log('  ✔ Seeded 5 Subjects, 5 Applications (Draft/Submitted/In Review/Committee), 8 Standard Responses, 1 Attestation, 2 Evidence Docs & 2 AI Extractions');
    console.log('\n=== More Cheese (ICF) BizApps Credentialing Showcase Seed COMPLETE ===\n');
  } finally {
    await new Promise((r) => setTimeout(r, 250));
    await rt.close();
  }
}

main().catch((err) => {
  console.error('[Seed] FATAL:', err);
  process.exit(1);
});
