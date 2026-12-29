import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import type { ComplianceAnalysis, ComplianceIssue, IssueSeverity, ProductCategory } from './shared/types.ts';
import {
  buildComplianceDirective,
  cacheAnalysisArtworkPanel,
  cacheResubmissionArtwork,
  deleteAnalysis,
  findRegulationBySection,
  getAllAnalysisArtworks,
  getAllResubmissionArtworks,
  getAnalysisArtwork,
  getAnalysisById,
  getCachedIngredient,
  getRelevantRegulationsContext,
  getResubmissionArtwork,
  getUsageSnapshot,
  getValidRegulationSections,
  listAllFullAnalyses,
  listAnalyses,
  listRegulations,
  matchRegulationForIssue,
  recordApiUsage,
  saveAnalysis,
  saveAnalysisArtworks,
  saveResubmissionCheck,
  setCachedIngredient,
  setUsageLimits,
  updateAnalysisRecord,
  type AnalysisPatchPayload,
} from './server/db.ts';
import {
  getCloudSyncStatus,
  initCloudSync,
  isCloudSyncReady,
  syncDeleteAnalysis,
  syncDownloadArtwork,
  syncDownloadResubmissionArtwork,
  syncPullAllFromFirestore,
  syncPushAnalysis,
  syncUploadArtworks,
  syncUploadResubmissionArtwork,
} from './server/cloudSync.ts';
import {
  analyzeProductLabel,
  compareResubmissionArtwork,
  explainIngredient,
} from './server/gemini.ts';
import { isCloudSqlConfigured } from './src/db/index.ts';
import {
  deleteCloudSqlAnalysis,
  getAllCloudSqlArtworks,
  getCloudSqlAnalysisById,
  getCloudSqlArtwork,
  getCloudSqlResubmissionArtwork,
  getCloudSqlUsageSnapshot,
  listCloudSqlAnalyses,
  listCloudSqlFullAnalyses,
  recordCloudSqlApiUsage,
  saveCloudSqlArtworks,
  saveCloudSqlResubmission,
  setCloudSqlUsageLimits,
  updateCloudSqlAnalysis,
  upsertCloudSqlAnalysis,
} from './src/db/store.ts';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';

function recordUsageAcrossStores(params: {
  model: string;
  endpoint: 'label_audit' | 'ingredient_lookup';
  promptTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  status?: 'ok' | 'rate_limited' | 'error';
}): void {
  recordApiUsage(params);
  if (isCloudSqlConfigured()) {
    void recordCloudSqlApiUsage(params);
  }
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

const ALLOWED_CATEGORIES = new Set<ProductCategory>([
  'Cosmetics',
  'Household Products',
]);

const ALLOWED_SEVERITIES = new Set<IssueSeverity>(['Critical', 'Major', 'Minor']);

function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  return false;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : 'Unexpected server error';
  const errStatus =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: number }).status)
      : typeof err === 'object' && err !== null && 'statusCode' in err
      ? Number((err as { statusCode?: number }).statusCode)
      : 500;

  if (errStatus === 429 || raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Rate limit reached. Please wait a moment before retrying, or check your API key tier in Settings > Secrets.',
    };
  }
  if (errStatus === 403 || errStatus === 401 || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message:
        'API key authorization failed. Please verify your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  return {
    status: errStatus >= 400 && errStatus < 600 ? errStatus : 500,
    message: raw,
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB strict limit per file
    files: 4, // Up to 4 packaging panels (front, back, side, outer carton)
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Upload PNG, JPG, WEBP images, or a PDF document.'));
    }
  },
});

const analyzeUpload = upload.fields([
  { name: 'files', maxCount: 4 },
  { name: 'file', maxCount: 1 },
]);

async function reconcileCloudAndLocal(): Promise<{ pulled: number; pushed: number }> {
  if (!isCloudSyncReady()) return { pulled: 0, pushed: 0 };
  const cloudRecords = await syncPullAllFromFirestore();
  const localRecords = listAllFullAnalyses();

  const localById = new Map(localRecords.map((r) => [r.id, r]));
  const cloudById = new Map(cloudRecords.map((r) => [r.id, r]));

  let pulled = 0;
  for (const cloud of cloudRecords) {
    const local = localById.get(cloud.id);
    const cloudTime = Date.parse(cloud.updated_at || cloud.created_at || '') || 0;
    const localTime = local ? Date.parse(local.updated_at || local.created_at || '') || 0 : -1;
    if (!local || cloudTime > localTime) {
      saveAnalysis(cloud);
      pulled++;
    }
  }

  let pushed = 0;
  for (const local of localRecords) {
    const cloud = cloudById.get(local.id);
    const localTime = Date.parse(local.updated_at || local.created_at || '') || 0;
    const cloudTime = cloud ? Date.parse(cloud.updated_at || cloud.created_at || '') || 0 : -1;
    if (!cloud || localTime > cloudTime) {
      await syncPushAnalysis(local);
      pushed++;
    }
  }

  return { pulled, pushed };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Initialize optional Google Cloud Firestore + Cloud Storage sync (graceful local fallback if unconfigured)
  initCloudSync();
  if (isCloudSyncReady()) {
    reconcileCloudAndLocal()
      .then(({ pulled, pushed }) => {
        if (pulled > 0 || pushed > 0) {
          console.log(`[CloudSync] Startup sync complete (pulled=${pulled}, pushed=${pushed})`);
        }
      })
      .catch((err) => {
        console.error('[CloudSync] Startup sync failed:', err instanceof Error ? err.message : err);
      });
  }

  // Serve static assets (e.g., /static/nafdac-logo.png)
  app.use('/static', express.static(path.resolve(process.cwd(), 'static')));

  // --- API ROUTES ---

  // 0. Google Cloud Sync status & manual two-way sync
  app.get('/api/cloud/status', (_req: Request, res: Response) => {
    res.json(getCloudSyncStatus());
  });

  app.post('/api/cloud/sync', async (_req: Request, res: Response) => {
    if (!isCloudSyncReady()) {
      res.status(200).json({
        status: getCloudSyncStatus(),
        analyses: listAnalyses(),
        pulled: 0,
        pushed: 0,
      });
      return;
    }
    try {
      const { pulled, pushed } = await reconcileCloudAndLocal();
      res.json({
        status: getCloudSyncStatus(),
        analyses: listAnalyses(),
        pulled,
        pushed,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Cloud sync failed.';
      res.status(500).json({ error: message, status: getCloudSyncStatus() });
    }
  });

  // 0b. Push locally cached dossiers + label artworks into the signed-in user's Cloud SQL archive
  app.post('/api/cloudsql/sync-local', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      if (!isCloudSqlConfigured()) {
        res.json({ synced: 0, artworksSynced: 0, analyses: listAnalyses() });
        return;
      }

      const uid = req.user!.uid;
      const email = req.user!.email || '';
      const displayName = typeof req.user!.name === 'string' ? req.user!.name : null;

      const localRecords = listAllFullAnalyses();
      const cloudExisting = await listCloudSqlFullAnalyses(uid);
      const cloudById = new Map(cloudExisting.map((r) => [r.id, r]));

      let synced = 0;
      let artworksSynced = 0;

      for (const localRec of localRecords) {
        try {
          const cloudRec = cloudById.get(localRec.id);
          const localTime = Date.parse(localRec.updated_at || localRec.created_at || '') || 0;
          const cloudTime = cloudRec
            ? Date.parse(cloudRec.updated_at || cloudRec.created_at || '') || 0
            : -1;

          if (!cloudRec || localTime > cloudTime) {
            await upsertCloudSqlAnalysis(uid, email, displayName, localRec);
            synced += 1;
          }

          // Sync any locally cached multi-panel label artworks if Cloud SQL doesn't have them yet
          if (!cloudRec || !cloudRec.artwork_count) {
            const localArtworks = getAllAnalysisArtworks(localRec.id);
            if (localArtworks.length > 0) {
              await saveCloudSqlArtworks(
                uid,
                localRec.id,
                localArtworks.map((a, idx) => ({
                  fileName: localRec.file_name || `panel-${idx + 1}`,
                  mimeType: a.mimeType,
                  data: a.data,
                }))
              );
              artworksSynced += localArtworks.length;
            }
          }

          // Sync any locally cached resubmission artwork panels
          if (localRec.latest_resubmission) {
            const existingCloudResub = await getCloudSqlResubmissionArtwork(uid, localRec.id, 0);
            if (!existingCloudResub) {
              const localResubs = getAllResubmissionArtworks(localRec.id);
              if (localResubs.length > 0) {
                await saveCloudSqlResubmission(
                  uid,
                  localRec.id,
                  localRec.latest_resubmission,
                  localResubs
                );
                artworksSynced += localResubs.length;
              }
            }
          }
        } catch (err) {
          console.error(`Skipping local record ${localRec.id} during Cloud SQL sync:`, err);
        }
      }

      const cloudSummaries = await listCloudSqlAnalyses(uid);
      res.json({ synced, artworksSynced, analyses: cloudSummaries });
    } catch (error: unknown) {
      console.error('Cloud SQL local sync failed:', error);
      const message = error instanceof Error ? error.message : 'Cloud sync failed.';
      res.status(500).json({ error: message });
    }
  });

  // 1. Analyze uploaded product label (supports 1 to 4 packaging panels)
  app.post('/api/analyze', optionalAuth, analyzeUpload, async (req: AuthRequest, res: Response) => {
    try {
      const fileMap = (req.files || {}) as Record<string, Express.Multer.File[]>;
      const uploadedFiles: Express.Multer.File[] = [
        ...(fileMap.files || []),
        ...(fileMap.file || []),
      ].slice(0, 4);

      if (uploadedFiles.length === 0) {
        res.status(400).json({ error: 'Please select at least one label image or PDF file to analyze.' });
        return;
      }

      for (const f of uploadedFiles) {
        if (!validateMagicBytes(f.buffer, f.mimetype)) {
          res.status(400).json({
            error: `The uploaded file "${path.basename(f.originalname)}" does not match its declared format. Please upload valid PNG, JPG, WEBP, or PDF files.`,
          });
          return;
        }
      }

      const requestedCategory = String(req.body?.category || 'Cosmetics') as ProductCategory;
      const category: ProductCategory = ALLOWED_CATEGORIES.has(requestedCategory)
        ? requestedCategory
        : 'Cosmetics';

      const regulationsContext = getRelevantRegulationsContext(category);
      const validSections = getValidRegulationSections();
      const validSectionSet = new Set(validSections);

      const aiResult = await analyzeProductLabel({
        files: uploadedFiles.map((f) => ({
          buffer: f.buffer,
          mimeType: f.mimetype,
          fileName: path.basename(f.originalname).slice(0, 140),
        })),
        category,
        regulationsContext,
        validSections,
        onUsage: (report) => {
          recordUsageAcrossStores({
            model: report.model,
            endpoint: 'label_audit',
            promptTokens: report.promptTokens,
            outputTokens: report.outputTokens,
            totalTokens: report.totalTokens,
            status: report.status,
          });
        },
      });

      const issues: ComplianceIssue[] = (aiResult.issues || [])
        .filter((i) => i && typeof i.description === 'string' && i.description.trim().length > 0)
        .map((i) => {
          const cleanDesc = i.description.trim();
          const aiCited = typeof i.regulation_cited === 'string' ? i.regulation_cited.trim() : '';
          const cited = validSectionSet.has(aiCited)
            ? aiCited
            : matchRegulationForIssue(cleanDesc, category);
          // Normalize any accidental inline regulation number to match our verified citation
          const syncedDesc = cleanDesc.replace(/Regulation\s+\d+(?:\(\w+\))?/gi, cited);
          const severity: IssueSeverity = ALLOWED_SEVERITIES.has(i.severity) ? i.severity : 'Major';

          let box2d: [number, number, number, number] | undefined;
          if (Array.isArray(i.box_2d) && i.box_2d.length === 4) {
            const nums = i.box_2d.map((v) => Math.max(0, Math.min(1000, Math.round(Number(v)))));
            if (nums.every((n) => Number.isFinite(n)) && nums[2] > nums[0] + 4 && nums[3] > nums[1] + 4) {
              box2d = [nums[0], nums[1], nums[2], nums[3]];
            }
          }
          const panelIndex =
            typeof i.panel_index === 'number' &&
            Number.isInteger(i.panel_index) &&
            i.panel_index >= 0 &&
            i.panel_index < uploadedFiles.length
              ? i.panel_index
              : 0;

          return {
            id: crypto.randomUUID(),
            description: syncedDesc,
            regulation_cited: cited,
            severity,
            ...(box2d ? { box_2d: box2d, panel_index: panelIndex } : {}),
          };
        });

      const finalStatus = issues.length === 0 ? 'Compliant' : 'Non-Compliant';
      const productName = aiResult.product_name?.trim() || 'Unidentified Product';
      const directive = buildComplianceDirective(productName, category, issues);
      const now = new Date().toISOString();
      const primaryFile = uploadedFiles[0];
      const displayFileName =
        uploadedFiles.length === 1
          ? path.basename(primaryFile.originalname).slice(0, 140)
          : `${path.basename(primaryFile.originalname).slice(0, 96)} (+${uploadedFiles.length - 1} more)`;

      const analysis: ComplianceAnalysis = {
        id: crypto.randomUUID(),
        product_name: productName,
        brand_name: aiResult.brand_name?.trim() || '',
        product_category: category,
        manufacturer_address_detected: aiResult.manufacturer_address_detected?.trim() || 'Not stated',
        compliance_status: finalStatus,
        analysis_reasoning: aiResult.analysis_reasoning?.trim() || '',
        issues,
        suggested_corrections: (aiResult.suggested_corrections || [])
          .map((c) => String(c).trim())
          .filter(Boolean),
        ingredients_list: (aiResult.ingredients_list || [])
          .map((ing) => String(ing).trim())
          .filter(Boolean),
        key_ingredient_uses: (aiResult.key_ingredient_uses || [])
          .filter((item) => item && item.ingredient && item.uses)
          .map((item) => ({
            ingredient: String(item.ingredient).trim(),
            uses: String(item.uses).trim(),
          })),
        compliance_directive: directive,
        file_name: displayFileName,
        file_mime: primaryFile.mimetype,
        has_artwork: true,
        artwork_count: uploadedFiles.length,
        artwork_mimes: uploadedFiles.map((f) => f.mimetype),
        checked_corrections: [],
        officer_notes: '',
        created_at: now,
        updated_at: now,
      };

      const artworkItems = uploadedFiles.map((f) => ({
        fileName: path.basename(f.originalname).slice(0, 140),
        mimeType: f.mimetype,
        data: f.buffer,
      }));

      // Strict multi-user isolation: when signed in with Cloud SQL active, store strictly in Cloud SQL
      if (isCloudSqlConfigured() && req.user?.uid) {
        try {
          await upsertCloudSqlAnalysis(
            req.user.uid,
            req.user.email || '',
            typeof req.user.name === 'string' ? req.user.name : null,
            analysis
          );
          await saveCloudSqlArtworks(req.user.uid, analysis.id, artworkItems);
        } catch (cloudErr) {
          console.error('Cloud SQL write failed on /api/analyze, falling back to local cache:', cloudErr);
          saveAnalysis(analysis);
          saveAnalysisArtworks(analysis.id, artworkItems);
        }
      } else {
        saveAnalysis(analysis);
        saveAnalysisArtworks(analysis.id, artworkItems);
      }

      // Write-through to legacy Google Cloud Firestore + Cloud Storage if configured
      if (isCloudSyncReady()) {
        Promise.all([
          syncPushAnalysis(analysis),
          syncUploadArtworks(analysis.id, artworkItems),
        ]).catch(() => {});
      }

      res.status(200).json(analysis);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Ingredient lookup (cached in SQLite + Gemini)
  app.post('/api/ingredient-info', async (req: Request, res: Response) => {
    try {
      const rawIngredient = req.body?.ingredient;
      if (typeof rawIngredient !== 'string' || !rawIngredient.trim()) {
        res.status(400).json({ error: 'Ingredient name is required.' });
        return;
      }

      const ingredient = rawIngredient.trim().slice(0, 120);
      const cached = getCachedIngredient(ingredient);
      if (cached) {
        res.json({ ingredient, description: cached, cached: true });
        return;
      }

      const description = await explainIngredient(ingredient, (report) => {
        recordUsageAcrossStores({
          model: report.model,
          endpoint: 'ingredient_lookup',
          promptTokens: report.promptTokens,
          outputTokens: report.outputTokens,
          totalTokens: report.totalTokens,
          status: report.status,
        });
      });
      setCachedIngredient(ingredient, description);
      res.json({ ingredient, description, cached: false });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Regulations library & specific section lookup
  app.get('/api/regulations', (req: Request, res: Response) => {
    const search = typeof req.query.q === 'string' ? req.query.q : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const records = listRegulations(search, category);
    res.json({ regulations: records });
  });

  app.get('/api/regulations/:section', (req: Request, res: Response) => {
    const section = String(req.params.section || '').trim();
    if (!section) {
      res.status(400).json({ error: 'Section number is required.' });
      return;
    }
    const record = findRegulationBySection(section);
    if (!record) {
      res.status(404).json({ error: `Regulation "${section}" was not found in the database.` });
      return;
    }
    res.json({ regulation: record });
  });

  // 3b. Real-Time API Usage & Daily Quota Calculator (Cloud SQL persisted when enabled)
  app.get('/api/usage', async (_req: Request, res: Response) => {
    if (isCloudSqlConfigured()) {
      try {
        const snapshot = await getCloudSqlUsageSnapshot();
        res.json(snapshot);
        return;
      } catch (err) {
        console.error('Cloud SQL getUsageSnapshot failed, using local fallback:', err);
      }
    }
    res.json(getUsageSnapshot());
  });

  app.patch('/api/usage/limits', async (req: Request, res: Response) => {
    const rawDaily = req.body?.daily_limit;
    const rawRpm = req.body?.rpm_limit;
    const updates: { dailyLimit?: number; rpmLimit?: number } = {};

    if (rawDaily !== undefined) {
      const parsed = Number(rawDaily);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100000) {
        res.status(400).json({ error: 'Daily request limit must be a whole number between 1 and 100,000.' });
        return;
      }
      updates.dailyLimit = parsed;
    }

    if (rawRpm !== undefined) {
      const parsed = Number(rawRpm);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 2000) {
        res.status(400).json({ error: 'Requests-per-minute limit must be a whole number between 1 and 2,000.' });
        return;
      }
      updates.rpmLimit = parsed;
    }

    if (updates.dailyLimit === undefined && updates.rpmLimit === undefined) {
      res.status(400).json({ error: 'Provide a daily_limit or rpm_limit value to update.' });
      return;
    }

    setUsageLimits(updates);
    if (isCloudSqlConfigured()) {
      try {
        await setCloudSqlUsageLimits(updates);
        res.json(await getCloudSqlUsageSnapshot());
        return;
      } catch (err) {
        console.error('Cloud SQL setUsageLimits failed, using local fallback:', err);
      }
    }
    res.json(getUsageSnapshot());
  });

  // 4. Persistent Analysis History CRUD + Backup Export/Import
  app.get('/api/analyses', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      // Strict multi-user isolation: signed-in users see ONLY their own Cloud SQL records
      if (isCloudSqlConfigured() && req.user?.uid) {
        const cloudList = await listCloudSqlAnalyses(req.user.uid);
        res.json({ analyses: cloudList });
        return;
      }
      res.json({ analyses: listAnalyses() });
    } catch (error: unknown) {
      console.error('Failed to list analyses:', error);
      res.status(500).json({ error: 'Failed to load vetting archive.' });
    }
  });

  app.get('/api/analyses/export', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const records =
        isCloudSqlConfigured() && req.user?.uid
          ? await listCloudSqlFullAnalyses(req.user.uid)
          : listAllFullAnalyses();
      res.json({
        exported_at: new Date().toISOString(),
        version: 1,
        analyses: records,
      });
    } catch (error: unknown) {
      console.error('Failed to export analyses:', error);
      res.json({
        exported_at: new Date().toISOString(),
        version: 1,
        analyses: listAllFullAnalyses(),
      });
    }
  });

  app.post('/api/analyses/import', optionalAuth, async (req: AuthRequest, res: Response) => {
    const rawList = Array.isArray(req.body?.analyses)
      ? req.body.analyses
      : Array.isArray(req.body)
      ? req.body
      : null;
    if (!rawList || rawList.length === 0) {
      res.status(400).json({ error: 'Provide a non-empty analyses array to import.' });
      return;
    }

    let importedCount = 0;
    for (const item of rawList.slice(0, 100)) {
      if (!item || typeof item.product_name !== 'string' || !item.product_name.trim()) continue;
      const id =
        typeof item.id === 'string' && item.id.trim().length >= 8
          ? item.id.trim().slice(0, 80)
          : crypto.randomUUID();
      const category: ProductCategory = ALLOWED_CATEGORIES.has(item.product_category)
        ? item.product_category
        : 'Cosmetics';
      const issues: ComplianceIssue[] = Array.isArray(item.issues)
        ? item.issues
            .filter((x: unknown): x is ComplianceIssue => Boolean(x && typeof (x as ComplianceIssue).description === 'string'))
            .map((x: ComplianceIssue) => ({
              id: typeof x.id === 'string' && x.id.trim() ? x.id.trim() : crypto.randomUUID(),
              description: x.description.trim().slice(0, 1000),
              regulation_cited:
                typeof x.regulation_cited === 'string' && x.regulation_cited.trim()
                  ? x.regulation_cited.trim().slice(0, 80)
                  : 'Regulation 3(6)',
              severity: ALLOWED_SEVERITIES.has(x.severity) ? x.severity : 'Major',
              ...(Array.isArray(x.box_2d) && x.box_2d.length === 4
                ? { box_2d: x.box_2d as [number, number, number, number] }
                : {}),
              ...(typeof x.panel_index === 'number' ? { panel_index: x.panel_index } : {}),
            }))
        : [];
      const productName = item.product_name.trim().slice(0, 200);
      const now = new Date().toISOString();
      const record: ComplianceAnalysis = {
        id,
        product_name: productName,
        brand_name: typeof item.brand_name === 'string' ? item.brand_name.trim().slice(0, 160) : '',
        product_category: category,
        manufacturer_address_detected:
          typeof item.manufacturer_address_detected === 'string'
            ? item.manufacturer_address_detected.trim().slice(0, 400)
            : 'Not stated',
        compliance_status: issues.length === 0 ? 'Compliant' : 'Non-Compliant',
        analysis_reasoning:
          typeof item.analysis_reasoning === 'string' ? item.analysis_reasoning.trim().slice(0, 4000) : '',
        issues,
        suggested_corrections: Array.isArray(item.suggested_corrections)
          ? item.suggested_corrections.filter((c: unknown): c is string => typeof c === 'string').map((c: string) => c.trim().slice(0, 500))
          : [],
        ingredients_list: Array.isArray(item.ingredients_list)
          ? item.ingredients_list.filter((c: unknown): c is string => typeof c === 'string').map((c: string) => c.trim().slice(0, 120))
          : [],
        key_ingredient_uses: Array.isArray(item.key_ingredient_uses)
          ? item.key_ingredient_uses
              .filter((k: unknown): k is { ingredient: string; uses: string } => Boolean(k && typeof (k as { ingredient?: unknown }).ingredient === 'string' && typeof (k as { uses?: unknown }).uses === 'string'))
              .map((k: { ingredient: string; uses: string }) => ({
                ingredient: k.ingredient.trim().slice(0, 120),
                uses: k.uses.trim().slice(0, 400),
              }))
          : [],
        compliance_directive: buildComplianceDirective(productName, category, issues),
        file_name: typeof item.file_name === 'string' ? item.file_name.trim().slice(0, 140) : '',
        file_mime: typeof item.file_mime === 'string' ? item.file_mime.trim().slice(0, 80) : 'image/png',
        has_artwork: false,
        checked_corrections: Array.isArray(item.checked_corrections)
          ? item.checked_corrections.filter((n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0)
          : [],
        officer_notes: typeof item.officer_notes === 'string' ? item.officer_notes.slice(0, 4000) : '',
        created_at: typeof item.created_at === 'string' && item.created_at ? item.created_at : now,
        updated_at: typeof item.updated_at === 'string' && item.updated_at ? item.updated_at : now,
      };
      saveAnalysis(record);
      if (isCloudSqlConfigured() && req.user?.uid) {
        try {
          await upsertCloudSqlAnalysis(
            req.user.uid,
            req.user.email || '',
            typeof req.user.name === 'string' ? req.user.name : null,
            record
          );
        } catch (err) {
          console.error(`Cloud SQL import upsert failed for ${record.id}:`, err);
        }
      }
      if (isCloudSyncReady()) {
        syncPushAnalysis(record).catch(() => {});
      }
      importedCount++;
    }

    const updatedList =
      isCloudSqlConfigured() && req.user?.uid
        ? await listCloudSqlAnalyses(req.user.uid).catch(() => listAnalyses())
        : listAnalyses();
    res.json({ imported: importedCount, analyses: updatedList });
  });

  app.get('/api/analyses/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const useStrictCloudSql = isCloudSqlConfigured() && Boolean(req.user?.uid);
    let record: ComplianceAnalysis | null = null;

    if (useStrictCloudSql) {
      try {
        record = await getCloudSqlAnalysisById(req.user!.uid, id);
      } catch (err) {
        console.error('Cloud SQL getAnalysis failed:', err);
        res.status(500).json({ error: 'Failed to load analysis record.' });
        return;
      }
    } else {
      record = getAnalysisById(id) ?? null;
    }

    if (!record) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
    }

    if (!useStrictCloudSql) {
      const cloudStatus = getCloudSyncStatus();
      if (!record.has_artwork && cloudStatus.connected && cloudStatus.bucket_name && record.file_name) {
        record.has_artwork = true;
        record.artwork_count = record.artwork_count || 1;
        record.artwork_mimes = record.artwork_mimes?.length ? record.artwork_mimes : [record.file_mime || 'image/png'];
      }
      if (
        record.latest_resubmission &&
        !record.latest_resubmission.has_revised_artwork &&
        cloudStatus.connected &&
        cloudStatus.bucket_name
      ) {
        record.latest_resubmission = { ...record.latest_resubmission, has_revised_artwork: true };
      }
    }
    res.json(record);
  });

  const serveArtworkPanel = async (req: AuthRequest, res: Response, panelIndex: number) => {
    const id = String(req.params.id || '').trim();
    if (!id || id.length > 100 || !Number.isInteger(panelIndex) || panelIndex < 0 || panelIndex > 3) {
      res.status(400).json({ error: 'Invalid artwork request.' });
      return;
    }

    const useStrictCloudSql = isCloudSqlConfigured() && Boolean(req.user?.uid);
    let artwork: { mime_type: string; data: Buffer } | null = null;

    if (useStrictCloudSql) {
      try {
        artwork = await getCloudSqlArtwork(req.user!.uid, id, panelIndex);
      } catch (err) {
        console.error('Cloud SQL getArtwork failed:', err);
        res.status(500).json({ error: 'Failed to load label artwork.' });
        return;
      }
    } else {
      artwork = getAnalysisArtwork(id, panelIndex) ?? null;

      if (!artwork && isCloudSyncReady()) {
        const fromCloud = await syncDownloadArtwork(id, panelIndex);
        if (fromCloud && ALLOWED_MIME_TYPES.has(fromCloud.mime_type)) {
          cacheAnalysisArtworkPanel(id, panelIndex, fromCloud.mime_type, fromCloud.data);
          artwork = fromCloud;
        }
      }
    }

    if (!artwork || !ALLOWED_MIME_TYPES.has(artwork.mime_type)) {
      res.status(404).json({ error: 'Stored label artwork not found.' });
      return;
    }

    res.setHeader('Content-Type', artwork.mime_type);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      artwork.mime_type === 'application/pdf'
        ? "default-src 'none'; object-src 'self'; frame-ancestors 'self'"
        : "default-src 'none'; sandbox"
    );
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(artwork.data);
  };

  app.get('/api/analyses/:id/artwork', optionalAuth, (req: AuthRequest, res: Response) => {
    void serveArtworkPanel(req, res, 0);
  });

  app.get('/api/analyses/:id/artworks/:index', optionalAuth, (req: AuthRequest, res: Response) => {
    const idx = Number(req.params.index);
    void serveArtworkPanel(req, res, idx);
  });

  // 4b. Side-by-Side Re-Submission Artwork Verification
  app.post('/api/analyses/:id/resubmission', optionalAuth, analyzeUpload, async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      const useStrictCloudSql = isCloudSqlConfigured() && Boolean(req.user?.uid);
      let existing: ComplianceAnalysis | null = null;
      if (useStrictCloudSql) {
        try {
          existing = await getCloudSqlAnalysisById(req.user!.uid, id);
        } catch (err) {
          console.error('Cloud SQL getAnalysis for resubmission failed:', err);
        }
      } else {
        existing = getAnalysisById(id) ?? null;
      }
      if (!existing) {
        res.status(404).json({ error: 'Original vetting record not found.' });
        return;
      }

      const fileMap = (req.files || {}) as Record<string, Express.Multer.File[]>;
      const revisedFiles: Express.Multer.File[] = [
        ...(fileMap.files || []),
        ...(fileMap.file || []),
      ].slice(0, 4);

      if (revisedFiles.length === 0) {
        res.status(400).json({ error: 'Upload at least one revised label artwork file to verify.' });
        return;
      }

      for (const f of revisedFiles) {
        if (!validateMagicBytes(f.buffer, f.mimetype)) {
          res.status(400).json({
            error: `File "${path.basename(f.originalname)}" does not match its declared format.`,
          });
          return;
        }
      }

      let originalFiles: Array<{ buffer: Buffer; mimeType: string }> = [];
      if (useStrictCloudSql) {
        try {
          const cloudArtworks = await getAllCloudSqlArtworks(req.user!.uid, id);
          originalFiles = cloudArtworks.map((a) => ({
            buffer: a.data,
            mimeType: a.mimeType,
          }));
        } catch (err) {
          console.error('Cloud SQL getAllArtworks failed:', err);
        }
      } else {
        originalFiles = getAllAnalysisArtworks(id).map((a) => ({
          buffer: a.data,
          mimeType: a.mimeType,
        }));
      }

      const validSections = getValidRegulationSections();
      const validSectionSet = new Set(validSections);
      const regulationsContext = getRelevantRegulationsContext(existing.product_category);

      const diff = await compareResubmissionArtwork({
        productName: existing.product_name,
        category: existing.product_category,
        originalIssues: existing.issues,
        originalCorrections: existing.suggested_corrections,
        originalFiles,
        revisedFiles: revisedFiles.map((f) => ({
          buffer: f.buffer,
          mimeType: f.mimetype,
          fileName: path.basename(f.originalname).slice(0, 140),
        })),
        regulationsContext,
        validSections,
        onUsage: (report) => {
          recordUsageAcrossStores({
            model: report.model,
            endpoint: 'label_audit',
            promptTokens: report.promptTokens,
            outputTokens: report.outputTokens,
            totalTokens: report.totalTokens,
            status: report.status,
          });
        },
      });

      const primaryRevised = revisedFiles[0];
      const revisedItems = revisedFiles.map((f) => ({
        fileName: path.basename(f.originalname).slice(0, 140),
        mimeType: f.mimetype,
        data: f.buffer,
      }));
      const sanitizedResult = {
        checked_at: new Date().toISOString(),
        revised_file_name:
          revisedFiles.length === 1
            ? path.basename(primaryRevised.originalname).slice(0, 140)
            : `${path.basename(primaryRevised.originalname).slice(0, 96)} (+${revisedFiles.length - 1} more)`,
        overall_verdict: diff.overall_verdict,
        summary: diff.summary?.trim() || '',
        item_verdicts: Array.isArray(diff.item_verdicts) ? diff.item_verdicts : [],
        new_issues: (diff.new_issues || [])
          .filter((ni) => ni && typeof ni.description === 'string' && ni.description.trim())
          .map((ni) => ({
            description: ni.description.trim(),
            regulation_cited: validSectionSet.has(ni.regulation_cited)
              ? ni.regulation_cited
              : matchRegulationForIssue(ni.description, existing!.product_category),
            severity: ALLOWED_SEVERITIES.has(ni.severity) ? ni.severity : 'Major',
          })),
        resolved_correction_indices: (diff.resolved_correction_indices || []).filter(
          (n) => Number.isInteger(n) && n >= 0 && n < existing!.suggested_corrections.length
        ),
        has_revised_artwork: true,
        revised_artwork_count: revisedItems.length,
        revised_artwork_mimes: revisedItems.map((item) => item.mimeType),
      };

      let finalUpdated: ComplianceAnalysis | null = null;
      if (useStrictCloudSql) {
        try {
          finalUpdated = await saveCloudSqlResubmission(req.user!.uid, id, sanitizedResult, revisedItems);
        } catch (err) {
          console.error('Cloud SQL saveResubmission failed:', err);
        }
      } else {
        finalUpdated = saveResubmissionCheck(id, sanitizedResult, revisedItems) ?? null;
      }

      if (finalUpdated && isCloudSyncReady()) {
        Promise.all([
          syncPushAnalysis(finalUpdated),
          syncUploadResubmissionArtwork(id, revisedItems[0]),
        ]).catch(() => {});
      }

      res.status(200).json(finalUpdated);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  const serveResubmissionPanel = async (req: AuthRequest, res: Response, panelIndex: number) => {
    const id = String(req.params.id || '').trim();
    if (!id || id.length > 100 || !Number.isInteger(panelIndex) || panelIndex < 0 || panelIndex > 3) {
      res.status(400).json({ error: 'Invalid revised artwork request.' });
      return;
    }

    const useStrictCloudSql = isCloudSqlConfigured() && Boolean(req.user?.uid);
    let artwork: { mime_type: string; data: Buffer } | null = null;

    if (useStrictCloudSql) {
      try {
        artwork = await getCloudSqlResubmissionArtwork(req.user!.uid, id, panelIndex);
      } catch (err) {
        console.error('Cloud SQL getResubmissionArtwork failed:', err);
        res.status(500).json({ error: 'Failed to load revised artwork.' });
        return;
      }
    } else {
      artwork = getResubmissionArtwork(id, panelIndex) ?? null;

      if (!artwork && panelIndex === 0 && isCloudSyncReady()) {
        const fromCloud = await syncDownloadResubmissionArtwork(id);
        if (fromCloud && ALLOWED_MIME_TYPES.has(fromCloud.mime_type)) {
          cacheResubmissionArtwork(id, fromCloud.mime_type, fromCloud.data);
          artwork = fromCloud;
        }
      }
    }
    if (!artwork || !ALLOWED_MIME_TYPES.has(artwork.mime_type)) {
      res.status(404).json({ error: 'Stored revised artwork not found.' });
      return;
    }
    res.setHeader('Content-Type', artwork.mime_type);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(artwork.data);
  };

  app.get('/api/analyses/:id/resubmission-artwork', optionalAuth, (req: AuthRequest, res: Response) => {
    void serveResubmissionPanel(req, res, 0);
  });

  app.get(
    '/api/analyses/:id/resubmission-artworks/:index',
    optionalAuth,
    (req: AuthRequest, res: Response) => {
      const idx = Number(req.params.index);
      void serveResubmissionPanel(req, res, idx);
    }
  );

  app.patch('/api/analyses/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const patch: AnalysisPatchPayload = {};
    let hasAnyField = false;

    if (req.body?.issues !== undefined) {
      const rawIssues = req.body.issues;
      if (!Array.isArray(rawIssues)) {
        res.status(400).json({ error: 'Expected an array of issues.' });
        return;
      }

      const sanitizedIssues: ComplianceIssue[] = [];
      for (const item of rawIssues) {
        if (!item || typeof item.description !== 'string' || !item.description.trim()) {
          res.status(400).json({ error: 'Each issue must include a non-empty description.' });
          return;
        }
        const severity: IssueSeverity = ALLOWED_SEVERITIES.has(item.severity) ? item.severity : 'Major';
        sanitizedIssues.push({
          id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
          description: item.description.trim().slice(0, 1000),
          regulation_cited:
            typeof item.regulation_cited === 'string' && item.regulation_cited.trim()
              ? item.regulation_cited.trim().slice(0, 80)
              : 'Regulation 3(6)',
          severity,
          ...(Array.isArray(item.box_2d) && item.box_2d.length === 4
            ? { box_2d: item.box_2d as [number, number, number, number] }
            : {}),
          ...(typeof item.panel_index === 'number' ? { panel_index: item.panel_index } : {}),
        });
      }
      patch.issues = sanitizedIssues;
      hasAnyField = true;
    }

    if (req.body?.suggested_corrections !== undefined) {
      if (!Array.isArray(req.body.suggested_corrections)) {
        res.status(400).json({ error: 'Expected an array of suggested corrections.' });
        return;
      }
      patch.suggested_corrections = req.body.suggested_corrections
        .filter((c: unknown): c is string => typeof c === 'string' && c.trim().length > 0)
        .map((c: string) => c.trim().slice(0, 500));
      hasAnyField = true;
    }

    if (req.body?.product_name !== undefined) {
      if (typeof req.body.product_name !== 'string' || !req.body.product_name.trim()) {
        res.status(400).json({ error: 'Product name must be a non-empty string.' });
        return;
      }
      patch.product_name = req.body.product_name.trim().slice(0, 200);
      hasAnyField = true;
    }

    if (req.body?.brand_name !== undefined) {
      if (typeof req.body.brand_name !== 'string') {
        res.status(400).json({ error: 'Brand name must be a string.' });
        return;
      }
      patch.brand_name = req.body.brand_name.trim().slice(0, 160);
      hasAnyField = true;
    }

    if (req.body?.manufacturer_address_detected !== undefined) {
      if (typeof req.body.manufacturer_address_detected !== 'string') {
        res.status(400).json({ error: 'Manufacturer address must be a string.' });
        return;
      }
      patch.manufacturer_address_detected = req.body.manufacturer_address_detected.trim().slice(0, 400);
      hasAnyField = true;
    }

    if (req.body?.checked_corrections !== undefined) {
      if (!Array.isArray(req.body.checked_corrections)) {
        res.status(400).json({ error: 'Expected an array of checked correction indices.' });
        return;
      }
      const cleanChecked = (req.body.checked_corrections as unknown[]).filter(
        (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 200
      );
      patch.checked_corrections = Array.from(new Set<number>(cleanChecked)).sort((a, b) => a - b);
      hasAnyField = true;
    }

    if (req.body?.officer_notes !== undefined) {
      if (typeof req.body.officer_notes !== 'string') {
        res.status(400).json({ error: 'Officer notes must be a string.' });
        return;
      }
      patch.officer_notes = req.body.officer_notes.slice(0, 4000);
      hasAnyField = true;
    }

    if (!hasAnyField) {
      res.status(400).json({ error: 'No valid update fields were provided.' });
      return;
    }

    const useStrictCloudSql = isCloudSqlConfigured() && Boolean(req.user?.uid);
    let updated: ComplianceAnalysis | null = null;
    if (useStrictCloudSql) {
      try {
        updated = await updateCloudSqlAnalysis(req.user!.uid, id, patch);
      } catch (err) {
        console.error('Cloud SQL patch failed:', err);
        res.status(500).json({ error: 'Failed to update analysis record.' });
        return;
      }
    } else {
      updated = updateAnalysisRecord(id, patch) ?? null;
    }
    if (!updated) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
    }
    if (isCloudSyncReady()) {
      syncPushAnalysis(updated).catch(() => {});
    }
    res.json(updated);
  });

  app.post('/api/analyses/bulk-delete', optionalAuth, async (req: AuthRequest, res: Response) => {
    const rawIds = req.body?.ids;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      res.status(400).json({ error: 'Provide at least one dossier ID to delete.' });
      return;
    }
    const ids = Array.from(
      new Set(
        rawIds
          .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x: string) => x.trim().slice(0, 100))
      )
    ).slice(0, 50);

    const useStrictCloudSql = isCloudSqlConfigured() && Boolean(req.user?.uid);
    const deletedIds: string[] = [];

    for (const id of ids) {
      let deleted = false;
      if (useStrictCloudSql) {
        try {
          deleted = await deleteCloudSqlAnalysis(req.user!.uid, id);
        } catch (err) {
          console.error(`Cloud SQL bulk delete failed for ${id}:`, err);
        }
      } else {
        deleted = deleteAnalysis(id);
      }
      if (deleted) {
        deletedIds.push(id);
        if (isCloudSyncReady()) {
          syncDeleteAnalysis(id).catch(() => {});
        }
      }
    }

    res.json({ deletedCount: deletedIds.length, deletedIds });
  });

  app.delete('/api/analyses/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    const id = String(req.params.id || '').trim();
    const useStrictCloudSql = isCloudSqlConfigured() && Boolean(req.user?.uid);
    let deleted = false;
    if (useStrictCloudSql) {
      try {
        deleted = await deleteCloudSqlAnalysis(req.user!.uid, id);
      } catch (err) {
        console.error('Cloud SQL delete failed:', err);
        res.status(500).json({ error: 'Failed to delete analysis record.' });
        return;
      }
    } else {
      deleted = deleteAnalysis(id);
    }
    if (!deleted) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
    }
    if (isCloudSyncReady()) {
      syncDeleteAnalysis(id).catch(() => {});
    }
    res.json({ deleted: true });
  });

  // Multer & API error handler
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/')) {
      if (err instanceof multer.MulterError) {
        const message =
          err.code === 'LIMIT_FILE_SIZE'
            ? 'File exceeds the 10 MB maximum upload limit.'
            : err.message;
        res.status(400).json({ error: message });
        return;
      }
      const message = err instanceof Error ? err.message : 'Unexpected server error';
      res.status(400).json({ error: message });
      return;
    }
    next(err);
  });

  // --- FRONTEND SERVING (Vite dev middleware or static dist) ---
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NAFDAC · CHP AI Vetting Assistant running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
