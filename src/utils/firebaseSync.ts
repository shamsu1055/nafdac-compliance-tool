import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  ComplianceAnalysis,
  ComplianceIssue,
  ComplianceStatus,
  IngredientUse,
  IssueSeverity,
  ProductCategory,
  ResubmissionCheckResult,
} from '../../shared/types.ts';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';

// Blueprint-synchronized validation constants (must match firebase-blueprint.json & firestore.rules)
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const MAX_ID_LEN = 128;
const MAX_DISPLAY_NAME = 120;
const MAX_EMAIL = 254;
const MAX_PHOTO_URL = 512;
const MAX_BOOKMARKS = 70;

const MAX_PRODUCT_NAME = 240;
const MAX_BRAND_NAME = 200;
const MAX_ADDRESS = 600;
const MAX_REASONING = 8000;
const MAX_FILE_NAME = 260;
const MAX_FILE_MIME = 100;
const MAX_OFFICER_NOTES = 8000;
const MAX_ISO_LEN = 40;
const MAX_ISSUES = 60;
const MAX_CORRECTIONS = 60;
const MAX_INGREDIENTS = 150;
const MAX_INGREDIENT_USES = 60;
const MAX_DIRECTIVES = 60;
const MAX_ARTWORK_COUNT = 10;

const VALID_CATEGORIES: ReadonlySet<ProductCategory> = new Set([
  'Cosmetics',
  'Household Products',
  'Food & Beverages',
]);
const VALID_STATUSES: ReadonlySet<ComplianceStatus> = new Set(['Compliant', 'Non-Compliant']);
const VALID_SEVERITIES: ReadonlySet<IssueSeverity> = new Set(['Critical', 'Major', 'Minor']);

export interface SyncedUserProfile {
  ownerId: string;
  displayName: string;
  email: string;
  photoURL?: string;
  theme?: 'light' | 'dark';
  gazetteBookmarks?: string[];
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = (raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, MAX_ID_LEN);
  if (cleaned && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `rec-${Date.now()}`;
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback.slice(0, maxLen);
  return val.slice(0, maxLen);
}

function sanitizeStringArray(arr: unknown, maxItems: number, maxItemLen = 600): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((item): item is string => typeof item === 'string')
    .slice(0, maxItems)
    .map((s) => s.slice(0, maxItemLen));
}

function sanitizeIntArray(arr: unknown, maxItems: number): number[] {
  if (!Array.isArray(arr)) return [];
  const nums: number[] = [];
  for (const item of arr) {
    if (typeof item === 'number' && Number.isFinite(item)) {
      nums.push(Math.trunc(item));
      if (nums.length >= maxItems) break;
    }
  }
  return nums;
}

function sanitizeIssues(arr: unknown): ComplianceIssue[] {
  if (!Array.isArray(arr)) return [];
  const out: ComplianceIssue[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const severity: IssueSeverity = VALID_SEVERITIES.has(raw.severity as IssueSeverity)
      ? (raw.severity as IssueSeverity)
      : 'Major';
    const clean: ComplianceIssue = {
      id: sanitizeFirestoreId(typeof raw.id === 'string' ? raw.id : `issue-${out.length + 1}`),
      description: clampString(raw.description, 1500),
      regulation_cited: clampString(raw.regulation_cited, 160, 'Regulation 3(1)'),
      severity,
    };
    if (
      Array.isArray(raw.box_2d) &&
      raw.box_2d.length === 4 &&
      raw.box_2d.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
      clean.box_2d = [
        Math.round(raw.box_2d[0] as number),
        Math.round(raw.box_2d[1] as number),
        Math.round(raw.box_2d[2] as number),
        Math.round(raw.box_2d[3] as number),
      ];
    }
    if (typeof raw.panel_index === 'number' && Number.isFinite(raw.panel_index)) {
      clean.panel_index = Math.max(0, Math.min(9, Math.trunc(raw.panel_index)));
    }
    out.push(clean);
    if (out.length >= MAX_ISSUES) break;
  }
  return out;
}

function sanitizeIngredientUses(arr: unknown): IngredientUse[] {
  if (!Array.isArray(arr)) return [];
  const out: IngredientUse[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    out.push({
      ingredient: clampString(raw.ingredient, 160),
      uses: clampString(raw.uses, 600),
    });
    if (out.length >= MAX_INGREDIENT_USES) break;
  }
  return out;
}

function sanitizeResubmission(raw: unknown): ResubmissionCheckResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const overallVerdict =
    r.overall_verdict === 'Ready for Approval'
      ? 'Ready for Approval'
      : 'Requires Further Revision';

  const itemVerdicts = Array.isArray(r.item_verdicts)
    ? r.item_verdicts
        .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
        .slice(0, 60)
        .map((v, idx) => {
          const verdictStatus: 'Resolved' | 'Partially Resolved' | 'Unresolved' =
            v.status === 'Resolved'
              ? 'Resolved'
              : v.status === 'Partially Resolved'
              ? 'Partially Resolved'
              : 'Unresolved';
          return {
            original_index:
              typeof v.original_index === 'number' && Number.isFinite(v.original_index)
                ? Math.trunc(v.original_index)
                : idx,
            original_issue: clampString(v.original_issue, 600),
            status: verdictStatus,
            evidence: clampString(v.evidence, 800),
          };
        })
    : [];

  const newIssues = Array.isArray(r.new_issues)
    ? r.new_issues
        .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
        .slice(0, 30)
        .map((v) => ({
          description: clampString(v.description, 800),
          regulation_cited: clampString(v.regulation_cited, 160),
          severity: VALID_SEVERITIES.has(v.severity as IssueSeverity)
            ? (v.severity as IssueSeverity)
            : ('Major' as IssueSeverity),
        }))
    : [];

  return {
    checked_at: clampString(r.checked_at, MAX_ISO_LEN, new Date().toISOString()),
    revised_file_name: clampString(r.revised_file_name, MAX_FILE_NAME, 'revised-label'),
    overall_verdict: overallVerdict,
    summary: clampString(r.summary, 4000),
    item_verdicts: itemVerdicts,
    new_issues: newIssues,
    resolved_correction_indices: sanitizeIntArray(r.resolved_correction_indices, 60),
    has_revised_artwork: Boolean(r.has_revised_artwork),
  };
}

function buildAnalysisDocBody(uid: string, analysis: ComplianceAnalysis) {
  const id = sanitizeFirestoreId(analysis.id);
  const nowIso = new Date().toISOString();
  const productName = clampString(analysis.product_name, MAX_PRODUCT_NAME).trim() || 'Untitled Product';
  const category: ProductCategory = VALID_CATEGORIES.has(analysis.product_category)
    ? analysis.product_category
    : 'Cosmetics';
  const status: ComplianceStatus = VALID_STATUSES.has(analysis.compliance_status)
    ? analysis.compliance_status
    : 'Non-Compliant';

  const artworkCount =
    typeof analysis.artwork_count === 'number' && Number.isFinite(analysis.artwork_count)
      ? Math.max(0, Math.min(MAX_ARTWORK_COUNT, Math.trunc(analysis.artwork_count)))
      : 0;

  return {
    id,
    ownerId: uid,
    product_name: productName,
    brand_name: clampString(analysis.brand_name, MAX_BRAND_NAME),
    product_category: category,
    manufacturer_address_detected: clampString(analysis.manufacturer_address_detected, MAX_ADDRESS),
    compliance_status: status,
    analysis_reasoning: clampString(analysis.analysis_reasoning, MAX_REASONING),
    issues: sanitizeIssues(analysis.issues),
    suggested_corrections: sanitizeStringArray(analysis.suggested_corrections, MAX_CORRECTIONS, 800),
    ingredients_list: sanitizeStringArray(analysis.ingredients_list, MAX_INGREDIENTS, 160),
    key_ingredient_uses: sanitizeIngredientUses(analysis.key_ingredient_uses),
    compliance_directive: sanitizeStringArray(analysis.compliance_directive, MAX_DIRECTIVES, 800),
    file_name: clampString(analysis.file_name, MAX_FILE_NAME),
    file_mime: clampString(analysis.file_mime, MAX_FILE_MIME),
    artwork_count: artworkCount,
    artwork_mimes: sanitizeStringArray(analysis.artwork_mimes, MAX_ARTWORK_COUNT, MAX_FILE_MIME),
    checked_corrections: sanitizeIntArray(analysis.checked_corrections, MAX_CORRECTIONS),
    officer_notes: clampString(analysis.officer_notes, MAX_OFFICER_NOTES),
    latest_resubmission: sanitizeResubmission(analysis.latest_resubmission),
    created_at: clampString(analysis.created_at, MAX_ISO_LEN, nowIso),
    updated_at: clampString(analysis.updated_at, MAX_ISO_LEN, nowIso),
  };
}

/**
 * Ensures the parent /users/{uid} profile document exists (required by Master Gate)
 * and returns any previously synced studio preferences.
 */
export async function ensureUserProfile(
  user: User,
  localDefaults: { theme: 'light' | 'dark'; gazetteBookmarks: string[] }
): Promise<SyncedUserProfile> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const displayName = clampString(user.displayName || '', MAX_DISPLAY_NAME);
  const email = clampString(user.email || 'user@example.com', MAX_EMAIL);
  const photoURL = clampString(user.photoURL || '', MAX_PHOTO_URL);

  if (!snap.exists()) {
    const createPayload = {
      ownerId: uid,
      displayName,
      email,
      ...(photoURL ? { photoURL } : {}),
      theme: localDefaults.theme,
      gazetteBookmarks: sanitizeStringArray(localDefaults.gazetteBookmarks, MAX_BOOKMARKS, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(ref, createPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
    return {
      ownerId: uid,
      displayName,
      email,
      ...(photoURL ? { photoURL } : {}),
      theme: localDefaults.theme,
      gazetteBookmarks: createPayload.gazetteBookmarks,
    };
  }

  const data = snap.data() as Record<string, unknown>;
  const existingName = typeof data.displayName === 'string' ? data.displayName : '';
  const existingEmail = typeof data.email === 'string' ? data.email : '';
  const existingPhoto = typeof data.photoURL === 'string' ? data.photoURL : '';

  // Only perform profile metadata update when Google account metadata actually changed (quota-efficient)
  if (existingName !== displayName || existingEmail !== email || (photoURL && existingPhoto !== photoURL)) {
    const patch: Record<string, unknown> = {
      displayName,
      email,
      updatedAt: serverTimestamp(),
    };
    if (photoURL) {
      patch.photoURL = photoURL;
    }
    try {
      await updateDoc(ref, patch);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }

  return {
    ownerId: uid,
    displayName,
    email,
    photoURL: photoURL || existingPhoto || undefined,
    theme: data.theme === 'dark' || data.theme === 'light' ? data.theme : undefined,
    gazetteBookmarks: Array.isArray(data.gazetteBookmarks)
      ? sanitizeStringArray(data.gazetteBookmarks, MAX_BOOKMARKS, 80)
      : undefined,
  };
}

export async function saveUserPreferences(
  uid: string,
  patch: { theme?: 'light' | 'dark'; gazetteBookmarks?: string[] }
): Promise<void> {
  const userPath = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const updateBody: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.theme === 'light' || patch.theme === 'dark') {
    updateBody.theme = patch.theme;
  }
  if (patch.gazetteBookmarks !== undefined) {
    updateBody.gazetteBookmarks = sanitizeStringArray(patch.gazetteBookmarks, MAX_BOOKMARKS, 80);
  }
  try {
    await updateDoc(ref, updateBody);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function upsertCloudAnalysis(
  uid: string,
  analysis: ComplianceAnalysis,
  knownExists?: boolean
): Promise<void> {
  const body = buildAnalysisDocBody(uid, analysis);
  const docPath = `users/${uid}/analyses/${body.id}`;
  const ref = doc(db, 'users', uid, 'analyses', body.id);

  let exists = knownExists;
  if (exists === undefined) {
    try {
      const snap = await getDoc(ref);
      exists = snap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, docPath);
    }
  }

  if (!exists) {
    try {
      await setDoc(ref, {
        ...body,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
    return;
  }

  // Immutable fields (id, ownerId, created_at, createdAt) are omitted on update
  const {
    id: _id,
    ownerId: _ownerId,
    created_at: _createdAtStr,
    ...mutableFields
  } = body;

  try {
    await updateDoc(ref, {
      ...mutableFields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteCloudAnalysis(uid: string, analysisId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(analysisId);
  const docPath = `users/${uid}/analyses/${safeId}`;
  const ref = doc(db, 'users', uid, 'analyses', safeId);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeCloudAnalyses(
  uid: string,
  onAnalyses: (records: ComplianceAnalysis[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const colPath = `users/${uid}/analyses`;
  // Single-field equality filter (no cross-field orderBy) works natively with automatic indexes
  const q = query(
    collection(db, 'users', uid, 'analyses'),
    where('ownerId', '==', uid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ComplianceAnalysis[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        if (!d || typeof d.product_name !== 'string') return;
        list.push({
          id: typeof d.id === 'string' ? d.id : docSnap.id,
          product_name: d.product_name,
          brand_name: typeof d.brand_name === 'string' ? d.brand_name : '',
          product_category: VALID_CATEGORIES.has(d.product_category as ProductCategory)
            ? (d.product_category as ProductCategory)
            : 'Cosmetics',
          manufacturer_address_detected:
            typeof d.manufacturer_address_detected === 'string' ? d.manufacturer_address_detected : '',
          compliance_status: VALID_STATUSES.has(d.compliance_status as ComplianceStatus)
            ? (d.compliance_status as ComplianceStatus)
            : 'Non-Compliant',
          analysis_reasoning: typeof d.analysis_reasoning === 'string' ? d.analysis_reasoning : '',
          issues: sanitizeIssues(d.issues),
          suggested_corrections: sanitizeStringArray(d.suggested_corrections, MAX_CORRECTIONS, 800),
          ingredients_list: sanitizeStringArray(d.ingredients_list, MAX_INGREDIENTS, 160),
          key_ingredient_uses: sanitizeIngredientUses(d.key_ingredient_uses),
          compliance_directive: sanitizeStringArray(d.compliance_directive, MAX_DIRECTIVES, 800),
          file_name: typeof d.file_name === 'string' ? d.file_name : '',
          file_mime: typeof d.file_mime === 'string' ? d.file_mime : '',
          has_artwork: false,
          artwork_count: typeof d.artwork_count === 'number' ? d.artwork_count : 0,
          artwork_mimes: sanitizeStringArray(d.artwork_mimes, MAX_ARTWORK_COUNT, MAX_FILE_MIME),
          checked_corrections: sanitizeIntArray(d.checked_corrections, MAX_CORRECTIONS),
          officer_notes: typeof d.officer_notes === 'string' ? d.officer_notes : '',
          latest_resubmission: sanitizeResubmission(d.latest_resubmission),
          created_at: typeof d.created_at === 'string' ? d.created_at : new Date().toISOString(),
          updated_at: typeof d.updated_at === 'string' ? d.updated_at : new Date().toISOString(),
        });
      });
      list.sort((a, b) => (b.updated_at || b.created_at).localeCompare(a.updated_at || a.created_at));
      onAnalyses(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, colPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
