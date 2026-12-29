import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type {
  AnalysisSummary,
  ComplianceAnalysis,
  ComplianceIssue,
  ComplianceStatus,
  IngredientUse,
  ProductCategory,
  RegulationRecord,
  ResubmissionCheckResult,
  UsageSnapshot,
} from '../shared/types.ts';
import { loadVerbatimCosmeticsRegulations } from './regulationsParser.ts';

const DB_PATH = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.resolve(process.cwd(), 'nafdac_regulations.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Initialize schema
db.exec(`
  CREATE TABLE IF NOT EXISTS db_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS regulations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    section_number TEXT UNIQUE NOT NULL,
    topic TEXT NOT NULL,
    product_type TEXT NOT NULL,
    rule_text TEXT NOT NULL,
    keywords TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS analyses (
    id TEXT PRIMARY KEY,
    product_name TEXT NOT NULL,
    brand_name TEXT NOT NULL DEFAULT '',
    product_category TEXT NOT NULL,
    manufacturer_address TEXT NOT NULL DEFAULT '',
    compliance_status TEXT NOT NULL,
    analysis_reasoning TEXT NOT NULL DEFAULT '',
    issues_json TEXT NOT NULL,
    suggested_corrections_json TEXT NOT NULL,
    ingredients_json TEXT NOT NULL,
    key_ingredient_uses_json TEXT NOT NULL,
    directive_json TEXT NOT NULL,
    file_name TEXT NOT NULL DEFAULT '',
    file_mime TEXT NOT NULL DEFAULT '',
    checked_corrections_json TEXT NOT NULL DEFAULT '[]',
    officer_notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ingredient_cache (
    ingredient_key TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS analysis_artworks (
    analysis_id TEXT PRIMARY KEY REFERENCES analyses(id) ON DELETE CASCADE,
    mime_type TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS analysis_artwork_items (
    analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
    panel_index INTEGER NOT NULL,
    file_name TEXT NOT NULL DEFAULT '',
    mime_type TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (analysis_id, panel_index)
  );

  CREATE TABLE IF NOT EXISTS analysis_resubmission_artworks (
    analysis_id TEXT PRIMARY KEY REFERENCES analyses(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL DEFAULT '',
    mime_type TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS analysis_resubmission_artwork_items (
    analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
    panel_index INTEGER NOT NULL,
    file_name TEXT NOT NULL DEFAULT '',
    mime_type TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (analysis_id, panel_index)
  );

  CREATE TABLE IF NOT EXISTS api_usage_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    model TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    pacific_date TEXT NOT NULL,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ok',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_api_usage_date_model ON api_usage_log (pacific_date, model);
  CREATE INDEX IF NOT EXISTS idx_api_usage_created ON api_usage_log (created_at);
`);

// Safe idempotent schema migrations for existing SQLite databases
const analysesColumns = new Set(
  db
    .prepare('PRAGMA table_info(analyses)')
    .all<{ name: string }>()
    .map((c) => c.name)
);
if (!analysesColumns.has('checked_corrections_json')) {
  db.exec("ALTER TABLE analyses ADD COLUMN checked_corrections_json TEXT NOT NULL DEFAULT '[]'");
}
if (!analysesColumns.has('officer_notes')) {
  db.exec("ALTER TABLE analyses ADD COLUMN officer_notes TEXT NOT NULL DEFAULT ''");
}
if (!analysesColumns.has('resubmission_json')) {
  db.exec("ALTER TABLE analyses ADD COLUMN resubmission_json TEXT NOT NULL DEFAULT ''");
}

// Synchronize regulations table strictly verbatim from the official Gazette text file
const { sourceHash, rawText: VERBATIM_GAZETTE_TEXT, entries: VERBATIM_ENTRIES } =
  loadVerbatimCosmeticsRegulations();

const currentHashRow = db
  .prepare("SELECT value FROM db_meta WHERE key = 'cosmetics_2021_hash'")
  .get<{ value: string }>();

if (!currentHashRow || currentHashRow.value !== sourceHash) {
  const syncTx = db.transaction(() => {
    db.prepare('DELETE FROM regulations').run();
    const insertStmt = db.prepare(`
      INSERT INTO regulations (section_number, topic, product_type, rule_text, keywords)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const entry of VERBATIM_ENTRIES) {
      insertStmt.run(
        entry.section_number,
        entry.topic,
        entry.product_type,
        entry.rule_text,
        entry.keywords
      );
    }
    db.prepare(`
      INSERT INTO db_meta (key, value)
      VALUES ('cosmetics_2021_hash', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(sourceHash);
  });
  syncTx();
}

const PRIORITY_MAP: Record<string, string[]> = {
  'Second Schedule': [
    'hair dye',
    'para-phenylenediamine',
    'coal tar',
    'pressurized metal',
    'pressurised metal',
    'container may explode',
    '50 degrees celsius',
    'aerosol',
    'foaming detergent bath',
    'bubble bath',
    'genital use',
  ],
  'First Schedule': ['principal display panel', 'information panel', 'inner and outer container'],
  'Regulation 12': ['registration number', 'nafdac reg', 'reg no', 'assigned number', 'nafdac number'],
  'Regulation 9(2)': ['pre-printed', 'preprinted'],
  'Regulation 9(1)': [
    'expiry date',
    'date marking',
    'best before',
    'exp date',
    'manufacturing date',
    'date of manufacture',
    'mfg date',
  ],
  'Regulation 8': ['batch number', 'lot number', 'batch no', 'lot no', 'batch code'],
  'Regulation 5(9)': ['hypersensitivity', 'allergen', 'allergic'],
  'Regulation 5(8)': ['pharmaceutically active', 'active drug ingredient'],
  'Regulation 5(1)': [
    'ingredients',
    'composition',
    'declaration of ingredients',
    'list of ingredients',
    'predominance',
    'inci',
  ],
  'Regulation 7(4)': ['10cm', 'small container'],
  'Regulation 7(1)': [
    'manufacturer name',
    'location address',
    'produced by',
    'packer',
    'country of origin',
    'manufacturer address',
    'distributor address',
    'factory address',
  ],
  'Regulation 7(3)': ['processing in another country', 'processed in another country'],
  'Regulation 6(1)': ['net content', 'metric system', 'average net', 'weight', 'volume', 'quantity', 'net weight'],
  'Regulation 10': ['storage conditions', 'storage condition', 'store in', 'keep in', 'storage instruction', 'temperature'],
  'Regulation 11(1)': ['trademark', 'wrong impression of the nature'],
  'Regulation 4(4)': ['coined', 'fanciful name'],
  'Regulation 4(1)': ['product name', 'product identity', 'nature of the cosmetic', 'statement of identity', 'common name'],
  'Regulation 13': ['directions for use', 'how to use', 'utilisation', 'reconstitution', 'usage instructions'],
  'Regulation 14(1)': ['warning', 'caution', 'safety', 'danger', 'adequate warning', 'precautions', 'flammable'],
  'Regulation 15(2)': ['unwrapped soap', 'soap not supplied in a container'],
  'Regulation 15(1)': ['soap'],
  'Regulation 16(2)': ['deface', 'alter', 'remove any statement'],
  'Regulation 3(12)': ['english', 'language', 'translated', 'translation'],
  'Regulation 3(11)': ['claims', 'substantiation', 'substantiated', 'proven', 'medicinal', 'therapeutic', 'cure'],
  'Regulation 3(4)': [
    'false',
    'misleading',
    'deceptive',
    'erroneous',
    'impression',
    'origin mismatch',
    'implied origin',
    'geographical',
  ],
  'Regulation 3(2)': ['font size', 'legibility', 'background', 'obscuring', 'clarity', 'readable', 'contrast'],
  'Regulation 3(1)': ['informative', 'accurate', 'distinct', 'spelling', 'misspelled', 'typo', 'contradictory'],
  'Regulation 2(2)': ['inner container', 'outer container', 'affixed', 'wrapper'],
};

const STOP_WORDS = new Set([
  'the',
  'is',
  'in',
  'and',
  'to',
  'a',
  'of',
  'for',
  'on',
  'with',
  'as',
  'by',
  'an',
  'this',
  'that',
  'product',
  'label',
  'missing',
  'not',
  'stated',
  'indicated',
  'required',
  'must',
  'be',
  'should',
  'are',
  'or',
]);

function tokenize(text: string): Set<string> {
  if (!text) return new Set();
  const matches = text.toLowerCase().match(/\b[a-z]{3,}\b/g) || [];
  return new Set(matches.filter((w) => !STOP_WORDS.has(w)));
}

export function getRelevantRegulationsContext(_category: ProductCategory): string {
  // Supply the complete, exact verbatim Cosmetics Products Labelling Regulations, 2021 text
  return VERBATIM_GAZETTE_TEXT;
}

export function getValidRegulationSections(): string[] {
  return db
    .prepare(
      "SELECT section_number FROM regulations WHERE section_number NOT IN ('Preamble & Enactment', 'Enactment') ORDER BY id ASC"
    )
    .all<{ section_number: string }>()
    .map((r) => r.section_number);
}

export function matchRegulationForIssue(issueDescription: string, _category: ProductCategory): string {
  const lower = issueDescription.toLowerCase();

  for (const [section, keywords] of Object.entries(PRIORITY_MAP)) {
    if (keywords.some((kw) => lower.includes(kw))) {
      return section;
    }
  }

  const regs = db
    .prepare(
      "SELECT section_number, topic, rule_text, keywords FROM regulations WHERE section_number NOT IN ('Preamble & Enactment', 'Enactment')"
    )
    .all<Pick<RegulationRecord, 'section_number' | 'topic' | 'rule_text' | 'keywords'>>();

  const issueTokens = tokenize(issueDescription);
  let bestSection = 'Regulation 3(6)';
  let bestScore = 0;

  for (const reg of regs) {
    const topicTokens = tokenize(reg.topic);
    const ruleTokens = tokenize(reg.rule_text);
    const keywordTokens = tokenize(reg.keywords);

    let topicOverlap = 0;
    let keywordOverlap = 0;
    let ruleOverlap = 0;

    for (const t of issueTokens) {
      if (topicTokens.has(t)) topicOverlap++;
      if (keywordTokens.has(t)) keywordOverlap++;
      if (ruleTokens.has(t)) ruleOverlap++;
    }

    let score = keywordOverlap * 4 + topicOverlap * 3 + ruleOverlap;

    for (const rawKw of reg.keywords.split(',')) {
      const kw = rawKw.trim().toLowerCase();
      if (kw && lower.includes(kw)) {
        score += 10;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestSection = reg.section_number;
    }
  }

  return bestScore > 2 ? bestSection : 'Regulation 3(6)';
}

export function listRegulations(search?: string, category?: string): RegulationRecord[] {
  const conditions: string[] = [];
  const params: string[] = [];

  if (category && category !== 'All') {
    conditions.push('product_type LIKE ?');
    params.push(`%${category}%`);
  }

  if (search && search.trim()) {
    const pattern = `%${search.trim()}%`;
    conditions.push('(section_number LIKE ? OR topic LIKE ? OR rule_text LIKE ? OR keywords LIKE ?)');
    params.push(pattern, pattern, pattern, pattern);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return db
    .prepare(
      `SELECT id, section_number, topic, product_type, rule_text, keywords FROM regulations ${whereClause} ORDER BY id ASC`
    )
    .all<RegulationRecord>(...params);
}

export function findRegulationBySection(sectionNumber: string): RegulationRecord | undefined {
  const trimmed = sectionNumber.trim();
  const lower = trimmed.toLowerCase();

  // Direct Schedule match
  if (lower.includes('first schedule') || lower === 'schedule 1') {
    return db
      .prepare('SELECT id, section_number, topic, product_type, rule_text, keywords FROM regulations WHERE section_number = ? LIMIT 1')
      .get<RegulationRecord>('First Schedule');
  }
  if (lower.includes('second schedule') || lower === 'schedule 2') {
    return db
      .prepare('SELECT id, section_number, topic, product_type, rule_text, keywords FROM regulations WHERE section_number = ? LIMIT 1')
      .get<RegulationRecord>('Second Schedule');
  }

  const clean = trimmed.replace(/^Regulation\s*/i, '').trim();
  const exactPattern = clean ? `Regulation ${clean}` : trimmed;

  // 1. Exact match (e.g., "Regulation 3(4)" or "Regulation 12")
  const exact = db
    .prepare(
      'SELECT id, section_number, topic, product_type, rule_text, keywords FROM regulations WHERE LOWER(section_number) = LOWER(?) OR LOWER(section_number) = LOWER(?) LIMIT 1'
    )
    .get<RegulationRecord>(trimmed, exactPattern);
  if (exact) return exact;

  // 1b. Nested sub-clause parent resolution (e.g. "Regulation 5(1)(a)" -> "Regulation 5(1)" -> "Regulation 5")
  let candidate = clean;
  while (/\([a-z0-9]+\)$/i.test(candidate)) {
    candidate = candidate.replace(/\([a-z0-9]+\)$/i, '').trim();
    if (!candidate) break;
    const parentExact = db
      .prepare(
        'SELECT id, section_number, topic, product_type, rule_text, keywords FROM regulations WHERE LOWER(section_number) = LOWER(?) LIMIT 1'
      )
      .get<RegulationRecord>(`Regulation ${candidate}`);
    if (parentExact) return parentExact;
  }

  // 2. Parent regulation match (e.g., "Regulation 3" -> aggregate all verbatim subregulations Regulation 3(1), 3(2), ...)
  const rootNum = candidate || clean;
  if (/^\d+$/.test(rootNum)) {
    const children = db
      .prepare(
        'SELECT id, section_number, topic, product_type, rule_text, keywords FROM regulations WHERE section_number LIKE ? ORDER BY id ASC'
      )
      .all<RegulationRecord>(`Regulation ${rootNum}(%)`);

    if (children.length > 0) {
      return {
        id: children[0].id,
        section_number: `Regulation ${rootNum}`,
        topic: children[0].topic,
        product_type: children[0].product_type,
        rule_text: children.map((c) => c.rule_text).join('\n'),
        keywords: children.map((c) => c.keywords).join(', '),
      };
    }
  }

  // 3. Fallback partial match
  const likePattern = clean ? `%${clean}%` : `%${trimmed}%`;
  return db
    .prepare(
      'SELECT id, section_number, topic, product_type, rule_text, keywords FROM regulations WHERE section_number LIKE ? ORDER BY id ASC LIMIT 1'
    )
    .get<RegulationRecord>(likePattern);
}

export function buildComplianceDirective(
  productName: string,
  category: ProductCategory,
  issues: ComplianceIssue[]
): string[] {
  const regTitle =
    category === 'Cosmetics'
      ? 'Cosmetics Products Labelling Regulations, 2021'
      : category === 'Household Products'
      ? 'NAFDAC Household & Chemical Product Labelling Regulations'
      : 'NAFDAC Pre-Packaged Food Labelling Regulations';

  if (issues.length === 0) {
    return [
      `The submitted label for ${productName} appears compliant with the ${regTitle}. No critical regulatory deficiencies were identified during this review.`,
    ];
  }

  const directive: string[] = [
    `Analysis of ${productName} reveals ${issues.length} non-compliance ${
      issues.length === 1 ? 'finding' : 'findings'
    } under the ${regTitle}. The following corrections are required prior to market approval:`,
  ];

  for (const issue of issues) {
    const reg = issue.regulation_cited.trim();
    const hasCitation = reg && issue.description.toLowerCase().includes(reg.toLowerCase());
    const line = hasCitation || !reg ? issue.description : `${issue.description} (${reg})`;
    directive.push(`- ${line}`);
  }

  return directive;
}

interface AnalysisRow {
  id: string;
  product_name: string;
  brand_name: string;
  product_category: ProductCategory;
  manufacturer_address: string;
  compliance_status: ComplianceStatus;
  analysis_reasoning: string;
  issues_json: string;
  suggested_corrections_json: string;
  ingredients_json: string;
  key_ingredient_uses_json: string;
  directive_json: string;
  file_name: string;
  file_mime: string;
  checked_corrections_json?: string;
  officer_notes?: string;
  resubmission_json?: string;
  has_artwork?: number;
  has_revised_artwork?: number;
  created_at: string;
  updated_at: string;
}

function hydrateAnalysis(
  row: AnalysisRow,
  artworkMimes: string[] = [],
  revisedMimes: string[] = []
): ComplianceAnalysis {
  let checkedCorrections: number[] = [];
  try {
    const parsed = JSON.parse(row.checked_corrections_json || '[]');
    if (Array.isArray(parsed)) {
      checkedCorrections = parsed.filter((n): n is number => Number.isInteger(n) && n >= 0);
    }
  } catch {
    checkedCorrections = [];
  }

  let latestResubmission: ResubmissionCheckResult | null = null;
  if (row.resubmission_json) {
    try {
      const parsed = JSON.parse(row.resubmission_json) as ResubmissionCheckResult;
      if (parsed && typeof parsed === 'object') {
        const revCount =
          revisedMimes.length > 0 ? revisedMimes.length : row.has_revised_artwork ? 1 : 0;
        latestResubmission = {
          ...parsed,
          has_revised_artwork: revCount > 0,
          revised_artwork_count: revCount,
          revised_artwork_mimes:
            revisedMimes.length > 0
              ? revisedMimes
              : revCount > 0
              ? parsed.revised_artwork_mimes || ['image/jpeg']
              : [],
        };
      }
    } catch {
      latestResubmission = null;
    }
  }

  const count = artworkMimes.length > 0 ? artworkMimes.length : row.has_artwork ? 1 : 0;
  return {
    id: row.id,
    product_name: row.product_name,
    brand_name: row.brand_name,
    product_category: row.product_category,
    manufacturer_address_detected: row.manufacturer_address,
    compliance_status: row.compliance_status,
    analysis_reasoning: row.analysis_reasoning,
    issues: JSON.parse(row.issues_json) as ComplianceIssue[],
    suggested_corrections: JSON.parse(row.suggested_corrections_json) as string[],
    ingredients_list: JSON.parse(row.ingredients_json) as string[],
    key_ingredient_uses: JSON.parse(row.key_ingredient_uses_json) as IngredientUse[],
    compliance_directive: JSON.parse(row.directive_json) as string[],
    file_name: row.file_name,
    file_mime: row.file_mime,
    has_artwork: count > 0,
    artwork_count: count,
    artwork_mimes: artworkMimes.length > 0 ? artworkMimes : count > 0 ? [row.file_mime || 'image/png'] : [],
    checked_corrections: checkedCorrections,
    officer_notes: row.officer_notes || '',
    latest_resubmission: latestResubmission,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function saveAnalysis(analysis: ComplianceAnalysis): void {
  const resubmissionJson = analysis.latest_resubmission
    ? JSON.stringify(analysis.latest_resubmission)
    : '';
  db.prepare(`
    INSERT INTO analyses (
      id, product_name, brand_name, product_category, manufacturer_address,
      compliance_status, analysis_reasoning, issues_json, suggested_corrections_json,
      ingredients_json, key_ingredient_uses_json, directive_json,
      file_name, file_mime, checked_corrections_json, officer_notes, resubmission_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      product_name = excluded.product_name,
      brand_name = excluded.brand_name,
      manufacturer_address = excluded.manufacturer_address,
      compliance_status = excluded.compliance_status,
      analysis_reasoning = excluded.analysis_reasoning,
      issues_json = excluded.issues_json,
      suggested_corrections_json = excluded.suggested_corrections_json,
      ingredients_json = excluded.ingredients_json,
      key_ingredient_uses_json = excluded.key_ingredient_uses_json,
      directive_json = excluded.directive_json,
      checked_corrections_json = excluded.checked_corrections_json,
      officer_notes = excluded.officer_notes,
      resubmission_json = CASE WHEN excluded.resubmission_json <> '' THEN excluded.resubmission_json ELSE analyses.resubmission_json END,
      updated_at = excluded.updated_at
  `).run(
    analysis.id,
    analysis.product_name,
    analysis.brand_name,
    analysis.product_category,
    analysis.manufacturer_address_detected,
    analysis.compliance_status,
    analysis.analysis_reasoning,
    JSON.stringify(analysis.issues),
    JSON.stringify(analysis.suggested_corrections),
    JSON.stringify(analysis.ingredients_list),
    JSON.stringify(analysis.key_ingredient_uses),
    JSON.stringify(analysis.compliance_directive),
    analysis.file_name,
    analysis.file_mime,
    JSON.stringify(analysis.checked_corrections || []),
    analysis.officer_notes || '',
    resubmissionJson,
    analysis.created_at,
    analysis.updated_at
  );
}

export function listAnalyses(): AnalysisSummary[] {
  const rows = db
    .prepare(`
      SELECT a.id, a.product_name, a.brand_name, a.product_category, a.compliance_status,
             a.issues_json, a.file_name, a.file_mime, a.resubmission_json, a.created_at, a.updated_at,
             (EXISTS(SELECT 1 FROM analysis_artwork_items ai WHERE ai.analysis_id = a.id)
               OR EXISTS(SELECT 1 FROM analysis_artworks aw WHERE aw.analysis_id = a.id)) AS has_artwork
      FROM analyses a
      ORDER BY a.updated_at DESC
      LIMIT 100
    `)
    .all<
      Pick<
        AnalysisRow,
        | 'id'
        | 'product_name'
        | 'brand_name'
        | 'product_category'
        | 'compliance_status'
        | 'issues_json'
        | 'file_name'
        | 'file_mime'
        | 'resubmission_json'
        | 'has_artwork'
        | 'created_at'
        | 'updated_at'
      >
    >();

  return rows.map((r) => {
    let issuesCount = 0;
    let criticalCount = 0;
    try {
      const parsed = JSON.parse(r.issues_json);
      if (Array.isArray(parsed)) {
        issuesCount = parsed.length;
        criticalCount = parsed.filter(
          (i) => i && typeof i === 'object' && (i as { severity?: string }).severity === 'Critical'
        ).length;
      }
    } catch {
      issuesCount = 0;
      criticalCount = 0;
    }
    return {
      id: r.id,
      product_name: r.product_name,
      brand_name: r.brand_name,
      product_category: r.product_category,
      compliance_status: r.compliance_status,
      issues_count: issuesCount,
      critical_count: criticalCount,
      has_resubmission: Boolean(r.resubmission_json && r.resubmission_json.trim().length > 2),
      has_artwork: Boolean(r.has_artwork),
      file_mime: r.file_mime || 'image/png',
      file_name: r.file_name,
      created_at: r.created_at,
      updated_at: r.updated_at,
    };
  });
}

export function saveAnalysisArtwork(analysisId: string, mimeType: string, data: Buffer): void {
  db.prepare(`
    INSERT INTO analysis_artworks (analysis_id, mime_type, data, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(analysis_id) DO UPDATE SET mime_type = excluded.mime_type, data = excluded.data, created_at = excluded.created_at
  `).run(analysisId, mimeType, data, new Date().toISOString());
}

export function cacheAnalysisArtworkPanel(
  analysisId: string,
  panelIndex: number,
  mimeType: string,
  data: Buffer
): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO analysis_artwork_items (analysis_id, panel_index, file_name, mime_type, data, created_at)
    VALUES (?, ?, '', ?, ?, ?)
    ON CONFLICT(analysis_id, panel_index) DO UPDATE SET
      mime_type = excluded.mime_type,
      data = excluded.data,
      created_at = excluded.created_at
  `).run(analysisId, panelIndex, mimeType, data, now);
  if (panelIndex === 0) {
    saveAnalysisArtwork(analysisId, mimeType, data);
  }
}

export function cacheResubmissionArtwork(
  analysisId: string,
  mimeType: string,
  data: Buffer
): void {
  db.prepare(`
    INSERT INTO analysis_resubmission_artworks (analysis_id, file_name, mime_type, data, created_at)
    VALUES (?, '', ?, ?, ?)
    ON CONFLICT(analysis_id) DO UPDATE SET
      mime_type = excluded.mime_type,
      data = excluded.data,
      created_at = excluded.created_at
  `).run(analysisId, mimeType, data, new Date().toISOString());
}

export function saveAnalysisArtworks(
  analysisId: string,
  items: Array<{ fileName: string; mimeType: string; data: Buffer }>
): void {
  if (items.length === 0) return;
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM analysis_artwork_items WHERE analysis_id = ?').run(analysisId);
    const stmt = db.prepare(`
      INSERT INTO analysis_artwork_items (analysis_id, panel_index, file_name, mime_type, data, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    items.forEach((item, index) => {
      stmt.run(analysisId, index, item.fileName, item.mimeType, item.data, now);
    });
    // Mirror panel 0 into legacy analysis_artworks table for backward compatibility
    saveAnalysisArtwork(analysisId, items[0].mimeType, items[0].data);
  });
  tx();
}

export function getAnalysisArtwork(
  analysisId: string,
  panelIndex = 0
): { mime_type: string; data: Buffer } | undefined {
  const item = db
    .prepare(
      'SELECT mime_type, data FROM analysis_artwork_items WHERE analysis_id = ? AND panel_index = ?'
    )
    .get<{ mime_type: string; data: Buffer }>(analysisId, panelIndex);
  if (item) return item;
  if (panelIndex === 0) {
    return db
      .prepare('SELECT mime_type, data FROM analysis_artworks WHERE analysis_id = ?')
      .get<{ mime_type: string; data: Buffer }>(analysisId);
  }
  return undefined;
}

export function getAllAnalysisArtworks(
  analysisId: string
): Array<{ fileName: string; mimeType: string; data: Buffer }> {
  const items = db
    .prepare(
      'SELECT file_name, mime_type, data FROM analysis_artwork_items WHERE analysis_id = ? ORDER BY panel_index ASC'
    )
    .all<{ file_name: string; mime_type: string; data: Buffer }>(analysisId);
  if (items.length > 0) {
    return items.map((r) => ({ fileName: r.file_name, mimeType: r.mime_type, data: r.data }));
  }
  const legacy = db
    .prepare('SELECT mime_type, data FROM analysis_artworks WHERE analysis_id = ?')
    .get<{ mime_type: string; data: Buffer }>(analysisId);
  if (legacy) {
    return [{ fileName: 'original-label', mimeType: legacy.mime_type, data: legacy.data }];
  }
  return [];
}

export function saveResubmissionCheck(
  analysisId: string,
  result: ResubmissionCheckResult,
  revisedFilesInput:
    | { fileName: string; mimeType: string; data: Buffer }
    | Array<{ fileName: string; mimeType: string; data: Buffer }>
): ComplianceAnalysis | undefined {
  const existing = getAnalysisById(analysisId);
  if (!existing) return undefined;

  const revisedFiles = Array.isArray(revisedFilesInput)
    ? revisedFilesInput.slice(0, 4)
    : [revisedFilesInput];
  const primaryFile = revisedFiles[0];

  const now = new Date().toISOString();
  const mergedChecked = Array.from(
    new Set<number>([
      ...(existing.checked_corrections || []),
      ...(result.resolved_correction_indices || []),
    ])
  ).sort((a, b) => a - b);

  const enrichedResult: ResubmissionCheckResult = {
    ...result,
    has_revised_artwork: revisedFiles.length > 0 || Boolean(result.has_revised_artwork),
    revised_artwork_count: revisedFiles.length,
    revised_artwork_mimes: revisedFiles.map((f) => f.mimeType),
  };

  const tx = db.transaction(() => {
    if (revisedFiles.length > 0 && primaryFile) {
      db.prepare('DELETE FROM analysis_resubmission_artwork_items WHERE analysis_id = ?').run(
        analysisId
      );
      const itemStmt = db.prepare(`
        INSERT INTO analysis_resubmission_artwork_items (analysis_id, panel_index, file_name, mime_type, data, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      revisedFiles.forEach((f, idx) => {
        itemStmt.run(analysisId, idx, f.fileName, f.mimeType, f.data, now);
      });

      db.prepare(`
        INSERT INTO analysis_resubmission_artworks (analysis_id, file_name, mime_type, data, created_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(analysis_id) DO UPDATE SET
          file_name = excluded.file_name,
          mime_type = excluded.mime_type,
          data = excluded.data,
          created_at = excluded.created_at
      `).run(analysisId, primaryFile.fileName, primaryFile.mimeType, primaryFile.data, now);
    }

    db.prepare(`
      UPDATE analyses
      SET resubmission_json = ?,
          checked_corrections_json = ?,
          updated_at = ?
      WHERE id = ?
    `).run(JSON.stringify(enrichedResult), JSON.stringify(mergedChecked), now, analysisId);
  });
  tx();

  return getAnalysisById(analysisId);
}

export function getResubmissionArtwork(
  analysisId: string,
  panelIndex = 0
): { mime_type: string; data: Buffer } | undefined {
  const item = db
    .prepare(
      'SELECT mime_type, data FROM analysis_resubmission_artwork_items WHERE analysis_id = ? AND panel_index = ?'
    )
    .get<{ mime_type: string; data: Buffer }>(analysisId, panelIndex);
  if (item) return item;
  if (panelIndex === 0) {
    return db
      .prepare('SELECT mime_type, data FROM analysis_resubmission_artworks WHERE analysis_id = ?')
      .get<{ mime_type: string; data: Buffer }>(analysisId);
  }
  return undefined;
}

export function getAllResubmissionArtworks(
  analysisId: string
): Array<{ fileName: string; mimeType: string; data: Buffer }> {
  const items = db
    .prepare(
      'SELECT file_name, mime_type, data FROM analysis_resubmission_artwork_items WHERE analysis_id = ? ORDER BY panel_index ASC'
    )
    .all<{ file_name: string; mime_type: string; data: Buffer }>(analysisId);
  if (items.length > 0) {
    return items.map((r) => ({ fileName: r.file_name, mimeType: r.mime_type, data: r.data }));
  }
  const legacy = db
    .prepare('SELECT file_name, mime_type, data FROM analysis_resubmission_artworks WHERE analysis_id = ?')
    .get<{ file_name: string; mime_type: string; data: Buffer }>(analysisId);
  if (legacy) {
    return [{ fileName: legacy.file_name || 'revised-label', mimeType: legacy.mime_type, data: legacy.data }];
  }
  return [];
}

export function getAnalysisById(id: string): ComplianceAnalysis | undefined {
  const row = db
    .prepare(`
      SELECT a.*,
        (EXISTS(SELECT 1 FROM analysis_artwork_items ai WHERE ai.analysis_id = a.id)
          OR EXISTS(SELECT 1 FROM analysis_artworks aw WHERE aw.analysis_id = a.id)) AS has_artwork,
        (EXISTS(SELECT 1 FROM analysis_resubmission_artwork_items rai WHERE rai.analysis_id = a.id)
          OR EXISTS(SELECT 1 FROM analysis_resubmission_artworks ra WHERE ra.analysis_id = a.id)) AS has_revised_artwork
      FROM analyses a
      WHERE a.id = ?
    `)
    .get<AnalysisRow>(id);
  if (!row) return undefined;

  const itemMimes = db
    .prepare('SELECT mime_type FROM analysis_artwork_items WHERE analysis_id = ? ORDER BY panel_index ASC')
    .all<{ mime_type: string }>(id)
    .map((r) => r.mime_type);

  const revisedItemMimes = db
    .prepare(
      'SELECT mime_type FROM analysis_resubmission_artwork_items WHERE analysis_id = ? ORDER BY panel_index ASC'
    )
    .all<{ mime_type: string }>(id)
    .map((r) => r.mime_type);

  return hydrateAnalysis(row, itemMimes, revisedItemMimes);
}

export interface AnalysisPatchPayload {
  issues?: ComplianceIssue[];
  suggested_corrections?: string[];
  product_name?: string;
  brand_name?: string;
  manufacturer_address_detected?: string;
  checked_corrections?: number[];
  officer_notes?: string;
}

export function updateAnalysisRecord(
  id: string,
  payload: AnalysisPatchPayload
): ComplianceAnalysis | undefined {
  const existing = getAnalysisById(id);
  if (!existing) return undefined;

  const nextIssues = payload.issues ?? existing.issues;
  const nextProductName = payload.product_name ?? existing.product_name;
  const nextBrandName = payload.brand_name ?? existing.brand_name;
  const nextAddress = payload.manufacturer_address_detected ?? existing.manufacturer_address_detected;
  const nextCorrections = payload.suggested_corrections ?? existing.suggested_corrections;
  const nextChecked = payload.checked_corrections ?? existing.checked_corrections ?? [];
  const nextNotes = payload.officer_notes ?? existing.officer_notes ?? '';
  const status: ComplianceStatus = nextIssues.length === 0 ? 'Compliant' : 'Non-Compliant';
  const directive = buildComplianceDirective(nextProductName, existing.product_category, nextIssues);
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE analyses
    SET product_name = ?,
        brand_name = ?,
        manufacturer_address = ?,
        compliance_status = ?,
        issues_json = ?,
        suggested_corrections_json = ?,
        directive_json = ?,
        checked_corrections_json = ?,
        officer_notes = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    nextProductName,
    nextBrandName,
    nextAddress,
    status,
    JSON.stringify(nextIssues),
    JSON.stringify(nextCorrections),
    JSON.stringify(directive),
    JSON.stringify(nextChecked),
    nextNotes,
    now,
    id
  );

  return getAnalysisById(id);
}

export function listAllFullAnalyses(): ComplianceAnalysis[] {
  const rows = db
    .prepare('SELECT id FROM analyses ORDER BY created_at DESC LIMIT 100')
    .all<{ id: string }>();
  return rows
    .map((r) => getAnalysisById(r.id))
    .filter((a): a is ComplianceAnalysis => Boolean(a));
}

export function deleteAnalysis(id: string): boolean {
  const result = db.prepare('DELETE FROM analyses WHERE id = ?').run(id);
  return result.changes > 0;
}

export function getCachedIngredient(ingredient: string): string | undefined {
  const key = ingredient.trim().toLowerCase();
  const row = db
    .prepare('SELECT description FROM ingredient_cache WHERE ingredient_key = ?')
    .get<{ description: string }>(key);
  return row?.description;
}

export function setCachedIngredient(ingredient: string, description: string): void {
  const key = ingredient.trim().toLowerCase();
  db.prepare(`
    INSERT INTO ingredient_cache (ingredient_key, description, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(ingredient_key) DO UPDATE SET description = excluded.description, updated_at = excluded.updated_at
  `).run(key, description, new Date().toISOString());
}

/* --- Real-Time API Usage & Daily Quota Tracking (Pacific Time Reset) --- */
const PRIMARY_AUDIT_MODEL = 'gemini-4-hydrogen';
const DEFAULT_DAILY_LIMIT = 250;
const DEFAULT_RPM_LIMIT = 10;

export function getPacificDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getNextPacificMidnightIso(now: Date = new Date()): string {
  const todayPt = getPacificDateString(now);
  const baseMs = Math.floor(now.getTime() / 60_000) * 60_000;
  let lo = baseMs;
  let hi = baseMs + 26 * 3600_000;
  while (hi - lo > 60_000) {
    const mid = Math.floor((lo + hi) / 2 / 60_000) * 60_000;
    if (getPacificDateString(new Date(mid)) === todayPt) {
      lo = mid + 60_000;
    } else {
      hi = mid;
    }
  }
  return new Date(hi).toISOString();
}

// One-time seed from today's existing analyses if api_usage_log has no entries yet
const usageCountRow = db
  .prepare('SELECT COUNT(*) AS count FROM api_usage_log')
  .get<{ count: number }>();

if (usageCountRow && usageCountRow.count === 0) {
  const todayPt = getPacificDateString(new Date());
  const existingAnalyses = db
    .prepare('SELECT created_at FROM analyses ORDER BY created_at ASC')
    .all<{ created_at: string }>();

  const seedStmt = db.prepare(`
    INSERT INTO api_usage_log (model, endpoint, pacific_date, prompt_tokens, output_tokens, total_tokens, status, created_at)
    VALUES (?, 'label_audit', ?, 0, 0, 0, 'ok', ?)
  `);

  for (const row of existingAnalyses) {
    const parsed = new Date(row.created_at);
    if (!Number.isNaN(parsed.getTime()) && getPacificDateString(parsed) === todayPt) {
      seedStmt.run(PRIMARY_AUDIT_MODEL, todayPt, row.created_at);
    }
  }
}

export function recordApiUsage(params: {
  model: string;
  endpoint: 'label_audit' | 'ingredient_lookup';
  promptTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  status?: 'ok' | 'rate_limited' | 'error';
}): void {
  const now = new Date();
  const pacificDate = getPacificDateString(now);
  const promptTokens = Math.max(0, Math.round(params.promptTokens ?? 0));
  const outputTokens = Math.max(0, Math.round(params.outputTokens ?? 0));
  const totalTokens = Math.max(promptTokens + outputTokens, Math.round(params.totalTokens ?? 0));

  db.prepare(`
    INSERT INTO api_usage_log (
      model, endpoint, pacific_date, prompt_tokens, output_tokens, total_tokens, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.model,
    params.endpoint,
    pacificDate,
    promptTokens,
    outputTokens,
    totalTokens,
    params.status ?? 'ok',
    now.toISOString()
  );
}

export function getUsageLimits(): { dailyLimit: number; rpmLimit: number } {
  const dailyRow = db
    .prepare("SELECT value FROM db_meta WHERE key = 'usage_daily_limit'")
    .get<{ value: string }>();
  const rpmRow = db
    .prepare("SELECT value FROM db_meta WHERE key = 'usage_rpm_limit'")
    .get<{ value: string }>();

  const dailyParsed = dailyRow ? Number(dailyRow.value) : DEFAULT_DAILY_LIMIT;
  const rpmParsed = rpmRow ? Number(rpmRow.value) : DEFAULT_RPM_LIMIT;

  return {
    dailyLimit:
      Number.isFinite(dailyParsed) && dailyParsed >= 1 ? Math.round(dailyParsed) : DEFAULT_DAILY_LIMIT,
    rpmLimit:
      Number.isFinite(rpmParsed) && rpmParsed >= 1 ? Math.round(rpmParsed) : DEFAULT_RPM_LIMIT,
  };
}

export function setUsageLimits(params: { dailyLimit?: number; rpmLimit?: number }): {
  dailyLimit: number;
  rpmLimit: number;
} {
  const upsert = db.prepare(`
    INSERT INTO db_meta (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);

  if (typeof params.dailyLimit === 'number' && Number.isFinite(params.dailyLimit)) {
    upsert.run('usage_daily_limit', String(Math.round(params.dailyLimit)));
  }
  if (typeof params.rpmLimit === 'number' && Number.isFinite(params.rpmLimit)) {
    upsert.run('usage_rpm_limit', String(Math.round(params.rpmLimit)));
  }

  return getUsageLimits();
}

export function getUsageSnapshot(): UsageSnapshot {
  const now = new Date();
  const pacificDate = getPacificDateString(now);
  const oneMinuteAgoIso = new Date(now.getTime() - 60_000).toISOString();
  const { dailyLimit, rpmLimit } = getUsageLimits();

  const todayStats = db
    .prepare(`
      SELECT
        COUNT(*) AS requests_today,
        COALESCE(SUM(total_tokens), 0) AS tokens_today,
        MAX(created_at) AS last_request_at
      FROM api_usage_log
      WHERE pacific_date = ? AND model = ?
    `)
    .get<{ requests_today: number; tokens_today: number; last_request_at: string | null }>(
      pacificDate,
      PRIMARY_AUDIT_MODEL
    );

  const minuteStats = db
    .prepare(`
      SELECT
        COUNT(*) AS requests_last_minute,
        COALESCE(SUM(total_tokens), 0) AS tokens_last_minute
      FROM api_usage_log
      WHERE created_at >= ? AND model = ?
    `)
    .get<{ requests_last_minute: number; tokens_last_minute: number }>(
      oneMinuteAgoIso,
      PRIMARY_AUDIT_MODEL
    );

  const avgTokenRow = db
    .prepare(`
      SELECT AVG(total_tokens) AS avg_tokens
      FROM api_usage_log
      WHERE model = ? AND total_tokens > 0
    `)
    .get<{ avg_tokens: number | null }>(PRIMARY_AUDIT_MODEL);

  const ingredientRow = db
    .prepare(`
      SELECT COUNT(*) AS count
      FROM api_usage_log
      WHERE pacific_date = ? AND endpoint = 'ingredient_lookup'
    `)
    .get<{ count: number }>(pacificDate);

  const requestsToday = todayStats?.requests_today ?? 0;

  return {
    model: PRIMARY_AUDIT_MODEL,
    pacific_date: pacificDate,
    daily_limit: dailyLimit,
    rpm_limit: rpmLimit,
    requests_today: requestsToday,
    remaining_today: Math.max(0, dailyLimit - requestsToday),
    requests_last_minute: minuteStats?.requests_last_minute ?? 0,
    tokens_today: todayStats?.tokens_today ?? 0,
    tokens_last_minute: minuteStats?.tokens_last_minute ?? 0,
    avg_tokens_per_scan: avgTokenRow?.avg_tokens ? Math.round(avgTokenRow.avg_tokens) : 0,
    ingredient_lookups_today: ingredientRow?.count ?? 0,
    reset_at_iso: getNextPacificMidnightIso(now),
    last_request_at: todayStats?.last_request_at ?? null,
  };
}

