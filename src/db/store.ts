import { and, asc, desc, eq, gte, gt, sql } from 'drizzle-orm';
import type {
  AnalysisSummary,
  ComplianceAnalysis,
  ComplianceStatus,
  ProductCategory,
  ResubmissionCheckResult,
  UsageSnapshot,
} from '../../shared/types.ts';
import {
  buildComplianceDirective,
  getNextPacificMidnightIso,
  getPacificDateString,
  type AnalysisPatchPayload,
} from '../../server/db.ts';
import { db } from './index.ts';
import {
  analyses,
  analysisArtworks,
  apiUsageLog,
  appSettings,
  resubmissionArtworkItems,
  resubmissionArtworks,
  users,
} from './schema.ts';

export interface ArtworkInput {
  fileName: string;
  mimeType: string;
  data: Buffer;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email: email || `${uid}@firebase.local`,
        displayName: displayName ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email || `${uid}@firebase.local`,
          ...(displayName !== undefined ? { displayName } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

function rowToComplianceAnalysis(
  row: typeof analyses.$inferSelect,
  artworkMeta?: { count: number; mimes: string[] },
  revisedMeta?: { hasAny: boolean; count: number; mimes: string[] }
): ComplianceAnalysis {
  const artworkCount = artworkMeta ? artworkMeta.count : row.artworkCount;
  const artworkMimes =
    artworkMeta && artworkMeta.mimes.length > 0
      ? artworkMeta.mimes
      : Array.isArray(row.artworkMimesJson)
      ? row.artworkMimesJson
      : [];

  let latestResubmission = row.resubmissionJson ?? null;
  if (latestResubmission && revisedMeta !== undefined) {
    latestResubmission = {
      ...latestResubmission,
      has_revised_artwork: revisedMeta.hasAny,
      revised_artwork_count: revisedMeta.count,
      revised_artwork_mimes: revisedMeta.mimes,
    };
  }

  return {
    id: row.id,
    product_name: row.productName,
    brand_name: row.brandName,
    product_category: (row.productCategory || 'Cosmetics') as ProductCategory,
    manufacturer_address_detected: row.manufacturerAddressDetected || 'Not stated',
    compliance_status: (row.complianceStatus || 'Non-Compliant') as ComplianceStatus,
    analysis_reasoning: row.analysisReasoning || '',
    issues: Array.isArray(row.issuesJson) ? row.issuesJson : [],
    suggested_corrections: Array.isArray(row.suggestedCorrectionsJson)
      ? row.suggestedCorrectionsJson
      : [],
    ingredients_list: Array.isArray(row.ingredientsJson) ? row.ingredientsJson : [],
    key_ingredient_uses: Array.isArray(row.keyIngredientUsesJson)
      ? row.keyIngredientUsesJson
      : [],
    compliance_directive: Array.isArray(row.complianceDirectiveJson)
      ? row.complianceDirectiveJson
      : [],
    file_name: row.fileName || '',
    file_mime: row.fileMime || 'image/png',
    has_artwork: artworkCount > 0,
    artwork_count: artworkCount,
    artwork_mimes: artworkMimes,
    checked_corrections: Array.isArray(row.checkedCorrectionsJson)
      ? row.checkedCorrectionsJson
      : [],
    officer_notes: row.officerNotes || '',
    latest_resubmission: latestResubmission,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

export async function upsertCloudSqlAnalysis(
  uid: string,
  email: string,
  displayName: string | null | undefined,
  analysis: ComplianceAnalysis
): Promise<ComplianceAnalysis> {
  try {
    const user = await getOrCreateUser(uid, email, displayName);
    const artworkCount =
      typeof analysis.artwork_count === 'number'
        ? analysis.artwork_count
        : analysis.has_artwork
        ? 1
        : 0;
    const artworkMimes = Array.isArray(analysis.artwork_mimes)
      ? analysis.artwork_mimes
      : artworkCount > 0 && analysis.file_mime
      ? [analysis.file_mime]
      : [];

    // Check ownership if record already exists so one user can never overwrite another user's ID
    const existing = await db
      .select({ id: analyses.id, userId: analyses.userId })
      .from(analyses)
      .where(eq(analyses.id, analysis.id))
      .limit(1);

    if (existing.length > 0 && existing[0].userId !== user.id) {
      throw new Error('Unauthorized: Record belongs to a different user.');
    }

    const values = {
      id: analysis.id,
      userId: user.id,
      productName: analysis.product_name,
      brandName: analysis.brand_name || '',
      productCategory: analysis.product_category || 'Cosmetics',
      manufacturerAddressDetected: analysis.manufacturer_address_detected || 'Not stated',
      complianceStatus: analysis.compliance_status,
      analysisReasoning: analysis.analysis_reasoning || '',
      issuesJson: analysis.issues || [],
      suggestedCorrectionsJson: analysis.suggested_corrections || [],
      ingredientsJson: analysis.ingredients_list || [],
      keyIngredientUsesJson: analysis.key_ingredient_uses || [],
      complianceDirectiveJson: analysis.compliance_directive || [],
      fileName: analysis.file_name || '',
      fileMime: analysis.file_mime || 'image/png',
      artworkCount,
      artworkMimesJson: artworkMimes,
      checkedCorrectionsJson: analysis.checked_corrections || [],
      officerNotes: analysis.officer_notes || '',
      resubmissionJson: analysis.latest_resubmission ?? null,
      createdAt: analysis.created_at,
      updatedAt: analysis.updated_at,
    };

    const [saved] = await db
      .insert(analyses)
      .values(values)
      .onConflictDoUpdate({
        target: analyses.id,
        set: {
          productName: values.productName,
          brandName: values.brandName,
          productCategory: values.productCategory,
          manufacturerAddressDetected: values.manufacturerAddressDetected,
          complianceStatus: values.complianceStatus,
          analysisReasoning: values.analysisReasoning,
          issuesJson: values.issuesJson,
          suggestedCorrectionsJson: values.suggestedCorrectionsJson,
          ingredientsJson: values.ingredientsJson,
          keyIngredientUsesJson: values.keyIngredientUsesJson,
          complianceDirectiveJson: values.complianceDirectiveJson,
          fileName: values.fileName,
          fileMime: values.fileMime,
          checkedCorrectionsJson: values.checkedCorrectionsJson,
          officerNotes: values.officerNotes,
          resubmissionJson: values.resubmissionJson,
          updatedAt: values.updatedAt,
        },
      })
      .returning();

    return rowToComplianceAnalysis(saved);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Unauthorized:')) {
      throw error;
    }
    console.error('Database analysis upsert failed:', error);
    throw new Error('Failed to save compliance dossier to cloud database.', { cause: error });
  }
}

export async function saveCloudSqlArtworks(
  uid: string,
  analysisId: string,
  items: ArtworkInput[]
): Promise<void> {
  if (items.length === 0) return;
  try {
    const owned = await db
      .select({ id: analyses.id })
      .from(analyses)
      .innerJoin(users, eq(analyses.userId, users.id))
      .where(and(eq(analyses.id, analysisId), eq(users.uid, uid)))
      .limit(1);

    if (owned.length === 0) {
      throw new Error('Analysis record not found for current user.');
    }

    await db.transaction(async (tx) => {
      await tx.delete(analysisArtworks).where(eq(analysisArtworks.analysisId, analysisId));
      await tx.insert(analysisArtworks).values(
        items.slice(0, 4).map((item, idx) => ({
          analysisId,
          panelIndex: idx,
          fileName: item.fileName,
          mimeType: item.mimeType,
          data: item.data,
        }))
      );
      await tx
        .update(analyses)
        .set({
          artworkCount: Math.min(items.length, 4),
          artworkMimesJson: items.slice(0, 4).map((item) => item.mimeType),
        })
        .where(eq(analyses.id, analysisId));
    });
  } catch (error) {
    console.error('Database artwork save failed:', error);
    throw new Error('Failed to store label artwork in cloud database.', { cause: error });
  }
}

export async function listCloudSqlAnalyses(uid: string): Promise<AnalysisSummary[]> {
  try {
    const rows = await db
      .select({
        id: analyses.id,
        productName: analyses.productName,
        brandName: analyses.brandName,
        productCategory: analyses.productCategory,
        complianceStatus: analyses.complianceStatus,
        issuesJson: analyses.issuesJson,
        fileName: analyses.fileName,
        fileMime: analyses.fileMime,
        artworkCount: analyses.artworkCount,
        resubmissionJson: analyses.resubmissionJson,
        createdAt: analyses.createdAt,
        updatedAt: analyses.updatedAt,
      })
      .from(analyses)
      .innerJoin(users, eq(analyses.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(analyses.updatedAt));

    return rows.map((row) => {
      const issues = Array.isArray(row.issuesJson) ? row.issuesJson : [];
      const criticalCount = issues.filter((i) => i?.severity === 'Critical').length;
      return {
        id: row.id,
        product_name: row.productName,
        brand_name: row.brandName,
        product_category: (row.productCategory || 'Cosmetics') as ProductCategory,
        compliance_status: (row.complianceStatus || 'Non-Compliant') as ComplianceStatus,
        issues_count: issues.length,
        critical_count: criticalCount,
        has_resubmission: Boolean(row.resubmissionJson),
        has_artwork: (row.artworkCount ?? 0) > 0,
        file_mime: row.fileMime || 'image/png',
        file_name: row.fileName || '',
        created_at: row.createdAt,
        updated_at: row.updatedAt,
      };
    });
  } catch (error) {
    console.error('Database list analyses failed:', error);
    throw new Error('Failed to load vetting archive from cloud database.', { cause: error });
  }
}

export async function listCloudSqlFullAnalyses(uid: string): Promise<ComplianceAnalysis[]> {
  try {
    const rows = await db
      .select({ analysis: analyses })
      .from(analyses)
      .innerJoin(users, eq(analyses.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(analyses.updatedAt));

    return rows.map(({ analysis }) => rowToComplianceAnalysis(analysis));
  } catch (error) {
    console.error('Database full list analyses failed:', error);
    throw new Error('Failed to export vetting archive from cloud database.', { cause: error });
  }
}

export async function getCloudSqlAnalysisById(
  uid: string,
  id: string
): Promise<ComplianceAnalysis | null> {
  try {
    const rows = await db
      .select({ analysis: analyses })
      .from(analyses)
      .innerJoin(users, eq(analyses.userId, users.id))
      .where(and(eq(analyses.id, id), eq(users.uid, uid)))
      .limit(1);

    if (rows.length === 0) return null;

    const artworkRows = await db
      .select({
        panelIndex: analysisArtworks.panelIndex,
        mimeType: analysisArtworks.mimeType,
      })
      .from(analysisArtworks)
      .where(eq(analysisArtworks.analysisId, id))
      .orderBy(asc(analysisArtworks.panelIndex));

    const resubItemRows = await db
      .select({
        panelIndex: resubmissionArtworkItems.panelIndex,
        mimeType: resubmissionArtworkItems.mimeType,
      })
      .from(resubmissionArtworkItems)
      .where(eq(resubmissionArtworkItems.analysisId, id))
      .orderBy(asc(resubmissionArtworkItems.panelIndex));

    let revisedCount = resubItemRows.length;
    let revisedMimes = resubItemRows.map((r) => r.mimeType);

    if (revisedCount === 0) {
      const legacyResub = await db
        .select({ mimeType: resubmissionArtworks.mimeType })
        .from(resubmissionArtworks)
        .where(eq(resubmissionArtworks.analysisId, id))
        .limit(1);
      if (legacyResub.length > 0) {
        revisedCount = 1;
        revisedMimes = [legacyResub[0].mimeType];
      }
    }

    return rowToComplianceAnalysis(
      rows[0].analysis,
      {
        count: artworkRows.length,
        mimes: artworkRows.map((a) => a.mimeType),
      },
      {
        hasAny: revisedCount > 0,
        count: revisedCount,
        mimes: revisedMimes,
      }
    );
  } catch (error) {
    console.error('Database get analysis failed:', error);
    throw new Error('Failed to load compliance dossier from cloud database.', { cause: error });
  }
}

export async function getCloudSqlArtwork(
  uid: string,
  analysisId: string,
  panelIndex = 0
): Promise<{ mime_type: string; data: Buffer } | null> {
  try {
    const rows = await db
      .select({
        mimeType: analysisArtworks.mimeType,
        data: analysisArtworks.data,
      })
      .from(analysisArtworks)
      .innerJoin(analyses, eq(analysisArtworks.analysisId, analyses.id))
      .innerJoin(users, eq(analyses.userId, users.id))
      .where(
        and(
          eq(analysisArtworks.analysisId, analysisId),
          eq(analysisArtworks.panelIndex, panelIndex),
          eq(users.uid, uid)
        )
      )
      .limit(1);

    if (rows.length === 0) return null;
    return {
      mime_type: rows[0].mimeType,
      data: Buffer.isBuffer(rows[0].data) ? rows[0].data : Buffer.from(rows[0].data),
    };
  } catch (error) {
    console.error('Database get artwork failed:', error);
    throw new Error('Failed to load label artwork from cloud database.', { cause: error });
  }
}

export async function getAllCloudSqlArtworks(
  uid: string,
  analysisId: string
): Promise<Array<{ panelIndex: number; mimeType: string; data: Buffer }>> {
  try {
    const rows = await db
      .select({
        panelIndex: analysisArtworks.panelIndex,
        mimeType: analysisArtworks.mimeType,
        data: analysisArtworks.data,
      })
      .from(analysisArtworks)
      .innerJoin(analyses, eq(analysisArtworks.analysisId, analyses.id))
      .innerJoin(users, eq(analyses.userId, users.id))
      .where(and(eq(analysisArtworks.analysisId, analysisId), eq(users.uid, uid)))
      .orderBy(asc(analysisArtworks.panelIndex));

    return rows.map((row) => ({
      panelIndex: row.panelIndex,
      mimeType: row.mimeType,
      data: Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data),
    }));
  } catch (error) {
    console.error('Database get all artworks failed:', error);
    throw new Error('Failed to load label artwork panels from cloud database.', { cause: error });
  }
}

export async function saveCloudSqlResubmission(
  uid: string,
  analysisId: string,
  result: ResubmissionCheckResult,
  revisedArtworks?: ArtworkInput | ArtworkInput[]
): Promise<ComplianceAnalysis | null> {
  try {
    const existing = await getCloudSqlAnalysisById(uid, analysisId);
    if (!existing) return null;

    const mergedChecked = Array.from(
      new Set<number>([
        ...(existing.checked_corrections || []),
        ...(result.resolved_correction_indices || []),
      ])
    ).sort((a, b) => a - b);

    const items = Array.isArray(revisedArtworks)
      ? revisedArtworks.slice(0, 4)
      : revisedArtworks
      ? [revisedArtworks]
      : [];

    const now = new Date().toISOString();
    const enrichedResult: ResubmissionCheckResult = {
      ...result,
      has_revised_artwork: items.length > 0 || Boolean(result.has_revised_artwork),
      revised_artwork_count: items.length > 0 ? items.length : result.revised_artwork_count,
      revised_artwork_mimes:
        items.length > 0 ? items.map((i) => i.mimeType) : result.revised_artwork_mimes,
    };

    await db.transaction(async (tx) => {
      if (items.length > 0) {
        await tx
          .delete(resubmissionArtworkItems)
          .where(eq(resubmissionArtworkItems.analysisId, analysisId));

        await tx.insert(resubmissionArtworkItems).values(
          items.map((item, idx) => ({
            analysisId,
            panelIndex: idx,
            fileName: item.fileName,
            mimeType: item.mimeType,
            data: item.data,
          }))
        );

        const primary = items[0];
        await tx
          .insert(resubmissionArtworks)
          .values({
            analysisId,
            fileName: primary.fileName,
            mimeType: primary.mimeType,
            data: primary.data,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: resubmissionArtworks.analysisId,
            set: {
              fileName: primary.fileName,
              mimeType: primary.mimeType,
              data: primary.data,
              updatedAt: new Date(),
            },
          });
      }

      await tx
        .update(analyses)
        .set({
          resubmissionJson: enrichedResult,
          checkedCorrectionsJson: mergedChecked,
          updatedAt: now,
        })
        .where(eq(analyses.id, analysisId));
    });

    return getCloudSqlAnalysisById(uid, analysisId);
  } catch (error) {
    console.error('Database save resubmission failed:', error);
    throw new Error('Failed to save resubmission verification to cloud database.', {
      cause: error,
    });
  }
}

export async function getCloudSqlResubmissionArtwork(
  uid: string,
  analysisId: string,
  panelIndex = 0
): Promise<{ mime_type: string; data: Buffer } | null> {
  try {
    const itemRows = await db
      .select({
        mimeType: resubmissionArtworkItems.mimeType,
        data: resubmissionArtworkItems.data,
      })
      .from(resubmissionArtworkItems)
      .innerJoin(analyses, eq(resubmissionArtworkItems.analysisId, analyses.id))
      .innerJoin(users, eq(analyses.userId, users.id))
      .where(
        and(
          eq(resubmissionArtworkItems.analysisId, analysisId),
          eq(resubmissionArtworkItems.panelIndex, panelIndex),
          eq(users.uid, uid)
        )
      )
      .limit(1);

    if (itemRows.length > 0) {
      return {
        mime_type: itemRows[0].mimeType,
        data: Buffer.isBuffer(itemRows[0].data) ? itemRows[0].data : Buffer.from(itemRows[0].data),
      };
    }

    if (panelIndex === 0) {
      const rows = await db
        .select({
          mimeType: resubmissionArtworks.mimeType,
          data: resubmissionArtworks.data,
        })
        .from(resubmissionArtworks)
        .innerJoin(analyses, eq(resubmissionArtworks.analysisId, analyses.id))
        .innerJoin(users, eq(analyses.userId, users.id))
        .where(and(eq(resubmissionArtworks.analysisId, analysisId), eq(users.uid, uid)))
        .limit(1);

      if (rows.length > 0) {
        return {
          mime_type: rows[0].mimeType,
          data: Buffer.isBuffer(rows[0].data) ? rows[0].data : Buffer.from(rows[0].data),
        };
      }
    }

    return null;
  } catch (error) {
    console.error('Database get resubmission artwork failed:', error);
    throw new Error('Failed to load revised artwork from cloud database.', { cause: error });
  }
}

export async function updateCloudSqlAnalysis(
  uid: string,
  id: string,
  patch: AnalysisPatchPayload
): Promise<ComplianceAnalysis | null> {
  try {
    const existing = await getCloudSqlAnalysisById(uid, id);
    if (!existing) return null;

    const nextProductName = patch.product_name ?? existing.product_name;
    const nextBrandName = patch.brand_name ?? existing.brand_name;
    const nextAddress =
      patch.manufacturer_address_detected ?? existing.manufacturer_address_detected;
    const nextIssues = patch.issues ?? existing.issues;
    const nextCorrections = patch.suggested_corrections ?? existing.suggested_corrections;
    const nextChecked = patch.checked_corrections ?? existing.checked_corrections ?? [];
    const nextOfficerNotes = patch.officer_notes ?? existing.officer_notes ?? '';

    const status: ComplianceStatus = nextIssues.length === 0 ? 'Compliant' : 'Non-Compliant';
    const directive = buildComplianceDirective(
      nextProductName,
      existing.product_category,
      nextIssues
    );
    const now = new Date().toISOString();

    await db
      .update(analyses)
      .set({
        productName: nextProductName,
        brandName: nextBrandName,
        manufacturerAddressDetected: nextAddress,
        complianceStatus: status,
        issuesJson: nextIssues,
        suggestedCorrectionsJson: nextCorrections,
        complianceDirectiveJson: directive,
        checkedCorrectionsJson: nextChecked,
        officerNotes: nextOfficerNotes,
        updatedAt: now,
      })
      .where(eq(analyses.id, id));

    return getCloudSqlAnalysisById(uid, id);
  } catch (error) {
    console.error('Database update analysis failed:', error);
    throw new Error('Failed to update compliance dossier in cloud database.', { cause: error });
  }
}

export async function deleteCloudSqlAnalysis(uid: string, id: string): Promise<boolean> {
  try {
    const owned = await db
      .select({ id: analyses.id })
      .from(analyses)
      .innerJoin(users, eq(analyses.userId, users.id))
      .where(and(eq(analyses.id, id), eq(users.uid, uid)))
      .limit(1);

    if (owned.length === 0) return false;

    await db.delete(analyses).where(eq(analyses.id, id));
    return true;
  } catch (error) {
    console.error('Database delete analysis failed:', error);
    throw new Error('Failed to delete compliance dossier from cloud database.', { cause: error });
  }
}

/* --- Persistent Cloud SQL API Quota & Usage Tracking --- */
const PRIMARY_AUDIT_MODEL = 'gemini-4-hydrogen';
const DEFAULT_DAILY_LIMIT = 250;
const DEFAULT_RPM_LIMIT = 10;

export async function recordCloudSqlApiUsage(params: {
  model: string;
  endpoint: 'label_audit' | 'ingredient_lookup';
  promptTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  status?: 'ok' | 'rate_limited' | 'error';
}): Promise<void> {
  try {
    const now = new Date();
    const pacificDate = getPacificDateString(now);
    const promptTokens = Math.max(0, Math.round(params.promptTokens ?? 0));
    const outputTokens = Math.max(0, Math.round(params.outputTokens ?? 0));
    const totalTokens = Math.max(promptTokens + outputTokens, Math.round(params.totalTokens ?? 0));

    await db.insert(apiUsageLog).values({
      model: params.model,
      endpoint: params.endpoint,
      pacificDate,
      promptTokens,
      outputTokens,
      totalTokens,
      status: params.status ?? 'ok',
      createdAt: now.toISOString(),
    });
  } catch (error) {
    console.error('Cloud SQL recordApiUsage failed:', error);
  }
}

export async function getCloudSqlUsageLimits(): Promise<{ dailyLimit: number; rpmLimit: number }> {
  try {
    const rows = await db
      .select({ key: appSettings.key, value: appSettings.value })
      .from(appSettings);

    const map = new Map(rows.map((r) => [r.key, r.value]));
    const dailyParsed = map.has('usage_daily_limit')
      ? Number(map.get('usage_daily_limit'))
      : DEFAULT_DAILY_LIMIT;
    const rpmParsed = map.has('usage_rpm_limit')
      ? Number(map.get('usage_rpm_limit'))
      : DEFAULT_RPM_LIMIT;

    return {
      dailyLimit:
        Number.isFinite(dailyParsed) && dailyParsed >= 1
          ? Math.round(dailyParsed)
          : DEFAULT_DAILY_LIMIT,
      rpmLimit:
        Number.isFinite(rpmParsed) && rpmParsed >= 1 ? Math.round(rpmParsed) : DEFAULT_RPM_LIMIT,
    };
  } catch (error) {
    console.error('Cloud SQL getUsageLimits failed:', error);
    return { dailyLimit: DEFAULT_DAILY_LIMIT, rpmLimit: DEFAULT_RPM_LIMIT };
  }
}

export async function setCloudSqlUsageLimits(params: {
  dailyLimit?: number;
  rpmLimit?: number;
}): Promise<{ dailyLimit: number; rpmLimit: number }> {
  if (typeof params.dailyLimit === 'number' && Number.isFinite(params.dailyLimit)) {
    const val = String(Math.round(params.dailyLimit));
    await db
      .insert(appSettings)
      .values({ key: 'usage_daily_limit', value: val, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: val, updatedAt: new Date() },
      });
  }
  if (typeof params.rpmLimit === 'number' && Number.isFinite(params.rpmLimit)) {
    const val = String(Math.round(params.rpmLimit));
    await db
      .insert(appSettings)
      .values({ key: 'usage_rpm_limit', value: val, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: val, updatedAt: new Date() },
      });
  }
  return getCloudSqlUsageLimits();
}

export async function getCloudSqlUsageSnapshot(): Promise<UsageSnapshot> {
  const now = new Date();
  const pacificDate = getPacificDateString(now);
  const oneMinuteAgoIso = new Date(now.getTime() - 60_000).toISOString();
  const { dailyLimit, rpmLimit } = await getCloudSqlUsageLimits();

  const [todayStats] = await db
    .select({
      requestsToday: sql<number>`count(*)::int`,
      tokensToday: sql<number>`coalesce(sum(${apiUsageLog.totalTokens}), 0)::int`,
      lastRequestAt: sql<string | null>`max(${apiUsageLog.createdAt})`,
    })
    .from(apiUsageLog)
    .where(and(eq(apiUsageLog.pacificDate, pacificDate), eq(apiUsageLog.model, PRIMARY_AUDIT_MODEL)));

  const [minuteStats] = await db
    .select({
      requestsLastMinute: sql<number>`count(*)::int`,
      tokensLastMinute: sql<number>`coalesce(sum(${apiUsageLog.totalTokens}), 0)::int`,
    })
    .from(apiUsageLog)
    .where(
      and(
        gte(apiUsageLog.createdAt, oneMinuteAgoIso),
        eq(apiUsageLog.model, PRIMARY_AUDIT_MODEL)
      )
    );

  const [avgTokenRow] = await db
    .select({
      avgTokens: sql<number | null>`avg(${apiUsageLog.totalTokens})::float`,
    })
    .from(apiUsageLog)
    .where(and(eq(apiUsageLog.model, PRIMARY_AUDIT_MODEL), gt(apiUsageLog.totalTokens, 0)));

  const [ingredientRow] = await db
    .select({
      count: sql<number>`count(*)::int`,
    })
    .from(apiUsageLog)
    .where(
      and(eq(apiUsageLog.pacificDate, pacificDate), eq(apiUsageLog.endpoint, 'ingredient_lookup'))
    );

  const requestsToday = Number(todayStats?.requestsToday ?? 0);

  return {
    model: PRIMARY_AUDIT_MODEL,
    pacific_date: pacificDate,
    daily_limit: dailyLimit,
    rpm_limit: rpmLimit,
    requests_today: requestsToday,
    remaining_today: Math.max(0, dailyLimit - requestsToday),
    requests_last_minute: Number(minuteStats?.requestsLastMinute ?? 0),
    tokens_today: Number(todayStats?.tokensToday ?? 0),
    tokens_last_minute: Number(minuteStats?.tokensLastMinute ?? 0),
    avg_tokens_per_scan: avgTokenRow?.avgTokens ? Math.round(Number(avgTokenRow.avgTokens)) : 0,
    ingredient_lookups_today: Number(ingredientRow?.count ?? 0),
    reset_at_iso: getNextPacificMidnightIso(now),
    last_request_at: todayStats?.lastRequestAt ?? null,
  };
}
