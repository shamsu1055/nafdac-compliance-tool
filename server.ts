import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import type { ComplianceAnalysis, ComplianceIssue, IssueSeverity, ProductCategory } from './shared/types.ts';
import {
  buildComplianceDirective,
  deleteAnalysis,
  findRegulationBySection,
  getAnalysisArtwork,
  getAnalysisById,
  getCachedIngredient,
  getRelevantRegulationsContext,
  getUsageSnapshot,
  listAnalyses,
  listRegulations,
  matchRegulationForIssue,
  recordApiUsage,
  saveAnalysis,
  saveAnalysisArtwork,
  setCachedIngredient,
  setUsageLimits,
  updateAnalysisRecord,
  type AnalysisPatchPayload,
} from './server/db.ts';
import { analyzeProductLabel, explainIngredient } from './server/gemini.ts';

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
  'Food & Beverages',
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
    fileSize: 10 * 1024 * 1024, // 10 MB strict limit
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Upload a PNG, JPG, WEBP image, or PDF document.'));
    }
  },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Serve static assets (e.g., /static/nafdac-logo.png)
  app.use('/static', express.static(path.resolve(process.cwd(), 'static')));

  // --- API ROUTES ---

  // 1. Analyze uploaded product label
  app.post('/api/analyze', upload.single('file'), async (req: Request, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a label image or PDF file to analyze.' });
        return;
      }

      if (!validateMagicBytes(file.buffer, file.mimetype)) {
        res.status(400).json({
          error: 'The uploaded file content does not match its declared file format. Please upload a valid PNG, JPG, WEBP, or PDF.',
        });
        return;
      }

      const requestedCategory = String(req.body?.category || 'Cosmetics') as ProductCategory;
      const category: ProductCategory = ALLOWED_CATEGORIES.has(requestedCategory)
        ? requestedCategory
        : 'Cosmetics';

      const regulationsContext = getRelevantRegulationsContext(category);
      const aiResult = await analyzeProductLabel({
        buffer: file.buffer,
        mimeType: file.mimetype,
        category,
        regulationsContext,
        onUsage: (report) => {
          recordApiUsage({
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
          const cited = matchRegulationForIssue(cleanDesc, category);
          // Normalize any accidental inline regulation number to match our verified DB citation
          const syncedDesc = cleanDesc.replace(/Regulation\s+\d+(?:\(\w+\))?/gi, cited);
          const severity: IssueSeverity = ALLOWED_SEVERITIES.has(i.severity) ? i.severity : 'Major';
          return {
            id: crypto.randomUUID(),
            description: syncedDesc,
            regulation_cited: cited,
            severity,
          };
        });

      const finalStatus = issues.length === 0 ? 'Compliant' : 'Non-Compliant';
      const productName = aiResult.product_name?.trim() || 'Unidentified Product';
      const directive = buildComplianceDirective(productName, category, issues);
      const now = new Date().toISOString();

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
        file_name: path.basename(file.originalname).slice(0, 140),
        file_mime: file.mimetype,
        has_artwork: true,
        created_at: now,
        updated_at: now,
      };

      saveAnalysis(analysis);
      saveAnalysisArtwork(analysis.id, file.mimetype, file.buffer);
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
        recordApiUsage({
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

  // 3b. Real-Time API Usage & Daily Quota Calculator
  app.get('/api/usage', (_req: Request, res: Response) => {
    res.json(getUsageSnapshot());
  });

  app.patch('/api/usage/limits', (req: Request, res: Response) => {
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
    res.json(getUsageSnapshot());
  });

  // 4. Persistent Analysis History CRUD
  app.get('/api/analyses', (_req: Request, res: Response) => {
    res.json({ analyses: listAnalyses() });
  });

  app.get('/api/analyses/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const record = getAnalysisById(id);
    if (!record) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
    }
    res.json(record);
  });

  app.get('/api/analyses/:id/artwork', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    if (!id || id.length > 100) {
      res.status(400).json({ error: 'Invalid analysis identifier.' });
      return;
    }

    const artwork = getAnalysisArtwork(id);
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
  });

  app.patch('/api/analyses/:id', (req: Request, res: Response) => {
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

    if (!hasAnyField) {
      res.status(400).json({ error: 'No valid update fields were provided.' });
      return;
    }

    const updated = updateAnalysisRecord(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/analyses/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const deleted = deleteAnalysis(id);
    if (!deleted) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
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
    console.log(`NAFDAC Compliance Pro running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
