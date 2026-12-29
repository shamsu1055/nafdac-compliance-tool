import { and, asc, desc, eq } from 'drizzle-orm';
import type {
  AnalysisSummary,
  ComplianceAnalysis,
  ComplianceStatus,
  ProductCategory,
  ResubmissionCheckResult,
} from '../../shared/types.ts';
import { buildComplianceDirective, type AnalysisPatchPayload } from '../../server/db.ts';
import { db } from './index.ts';
import { analyses, analysisArtworks, resubmissionArtworks, users } from './schema.ts';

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
  hasRevisedArtwork?: boolean
): ComplianceAnalysis {
  const artworkCount = artworkMeta ? artworkMeta.count : row.artworkCount;
  const artworkMimes =
    artworkMeta && artworkMeta.mimes.length > 0
      ? artworkMeta.mimes
      : Array.isArray(row.artworkMimesJson)
      ? row.artworkMimesJson
      : [];

  let latestResubmission = row.resubmissionJson ?? null;
  if (latestResubmission && hasRevisedArtwork !== undefined) {
    latestResubmission = {
      ...latestResubmission,
      has_revised_artwork: hasRevisedArtwork,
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
        createdAt: analyses.createdAt,
        updatedAt: analyses.updatedAt,
      })
      .from(analyses)
      .innerJoin(users, eq(analyses.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(analyses.updatedAt));

    return rows.map((row) => ({
      id: row.id,
      product_name: row.productName,
      brand_name: row.brandName,
      product_category: (row.productCategory || 'Cosmetics') as ProductCategory,
      compliance_status: (row.complianceStatus || 'Non-Compliant') as ComplianceStatus,
      issues_count: Array.isArray(row.issuesJson) ? row.issuesJson.length : 0,
      file_name: row.fileName || '',
      created_at: row.createdAt,
      updated_at: row.updatedAt,
    }));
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

    const resubRow = await db
      .select({ analysisId: resubmissionArtworks.analysisId })
      .from(resubmissionArtworks)
      .where(eq(resubmissionArtworks.analysisId, id))
      .limit(1);

    return rowToComplianceAnalysis(
      rows[0].analysis,
      {
        count: artworkRows.length,
        mimes: artworkRows.map((a) => a.mimeType),
      },
      resubRow.length > 0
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
  revisedArtwork?: ArtworkInput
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

    const now = new Date().toISOString();
    const enrichedResult: ResubmissionCheckResult = {
      ...result,
      has_revised_artwork: Boolean(revisedArtwork || result.has_revised_artwork),
    };

    await db.transaction(async (tx) => {
      if (revisedArtwork) {
        await tx
          .insert(resubmissionArtworks)
          .values({
            analysisId,
            fileName: revisedArtwork.fileName,
            mimeType: revisedArtwork.mimeType,
            data: revisedArtwork.data,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: resubmissionArtworks.analysisId,
            set: {
              fileName: revisedArtwork.fileName,
              mimeType: revisedArtwork.mimeType,
              data: revisedArtwork.data,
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
  analysisId: string
): Promise<{ mime_type: string; data: Buffer } | null> {
  try {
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

    if (rows.length === 0) return null;
    return {
      mime_type: rows[0].mimeType,
      data: Buffer.isBuffer(rows[0].data) ? rows[0].data : Buffer.from(rows[0].data),
    };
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
