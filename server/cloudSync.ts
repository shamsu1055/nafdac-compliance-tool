import { cert, getApps, initializeApp, applicationDefault, type ServiceAccount } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';
import type { CloudSyncStatus, ComplianceAnalysis } from '../shared/types.ts';

const COLLECTION_NAME = process.env.FIRESTORE_COLLECTION?.trim() || 'nafdac_chp_analyses';

let firestoreDb: Firestore | null = null;
let storageClient: Storage | null = null;
let initialized = false;

const state: CloudSyncStatus = {
  enabled: false,
  connected: false,
  provider: 'local-only',
  project_id: null,
  bucket_name: null,
  last_synced_at: null,
  synced_count: 0,
  error: null,
};

function parseServiceAccount(raw: string): ServiceAccount | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as ServiceAccount;
  } catch {
    // Support base64-encoded service account JSON for single-line secret panels
    try {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
      return JSON.parse(decoded) as ServiceAccount;
    } catch {
      return null;
    }
  }
}

export function initCloudSync(): CloudSyncStatus {
  if (initialized) return getCloudSyncStatus();
  initialized = true;

  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '';
  const explicitProject = process.env.GOOGLE_CLOUD_PROJECT?.trim() || process.env.GCLOUD_PROJECT?.trim() || '';
  const explicitBucket = process.env.GCS_BUCKET_NAME?.trim() || process.env.FIREBASE_STORAGE_BUCKET?.trim() || '';
  const useAdc = process.env.ENABLE_GOOGLE_CLOUD_SYNC === 'true' || Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);

  if (!rawJson && !useAdc) {
    state.enabled = false;
    state.connected = false;
    state.provider = 'local-only';
    return getCloudSyncStatus();
  }

  state.enabled = true;
  state.provider = 'google-cloud-firestore';

  try {
    let projectId = explicitProject;
    if (getApps().length === 0) {
      if (rawJson) {
        const parsed = parseServiceAccount(rawJson);
        if (!parsed) {
          throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON (or base64 JSON).');
        }
        projectId = projectId || (parsed as { project_id?: string }).project_id || '';
        initializeApp({
          credential: cert(parsed),
          ...(projectId ? { projectId } : {}),
          ...(explicitBucket ? { storageBucket: explicitBucket } : {}),
        });
      } else {
        initializeApp({
          credential: applicationDefault(),
          ...(projectId ? { projectId } : {}),
          ...(explicitBucket ? { storageBucket: explicitBucket } : {}),
        });
      }
    }

    firestoreDb = getFirestore();
    firestoreDb.settings({ ignoreUndefinedProperties: true });

    if (explicitBucket) {
      storageClient = getStorage();
      state.bucket_name = explicitBucket;
    }

    state.project_id = projectId || null;
    state.connected = true;
    state.error = null;
    console.log(
      `[CloudSync] Google Cloud Firestore enabled (project=${state.project_id || 'default'}${
        state.bucket_name ? `, bucket=${state.bucket_name}` : ', storage=metadata-only'
      })`
    );
  } catch (err) {
    state.connected = false;
    state.error = err instanceof Error ? err.message : 'Failed to initialize Google Cloud sync.';
    console.error('[CloudSync] Init error:', state.error);
  }

  return getCloudSyncStatus();
}

export function getCloudSyncStatus(): CloudSyncStatus {
  return { ...state };
}

export function isCloudSyncReady(): boolean {
  if (!initialized) initCloudSync();
  return Boolean(state.enabled && state.connected && firestoreDb);
}

export async function syncPushAnalysis(analysis: ComplianceAnalysis): Promise<void> {
  if (!isCloudSyncReady() || !firestoreDb) return;
  try {
    await firestoreDb.collection(COLLECTION_NAME).doc(analysis.id).set(analysis, { merge: true });
    state.last_synced_at = new Date().toISOString();
    state.error = null;
  } catch (err) {
    state.error = err instanceof Error ? err.message : 'Firestore write failed.';
    console.error('[CloudSync] Push analysis failed:', state.error);
  }
}

export async function syncDeleteAnalysis(analysisId: string): Promise<void> {
  if (!isCloudSyncReady() || !firestoreDb) return;
  try {
    await firestoreDb.collection(COLLECTION_NAME).doc(analysisId).delete();
    if (storageClient && state.bucket_name) {
      const bucket = storageClient.bucket(state.bucket_name);
      await bucket.deleteFiles({ prefix: `nafdac-artworks/${analysisId}/` }).catch(() => {});
    }
    state.last_synced_at = new Date().toISOString();
    state.error = null;
  } catch (err) {
    state.error = err instanceof Error ? err.message : 'Firestore delete failed.';
    console.error('[CloudSync] Delete analysis failed:', state.error);
  }
}

export async function syncUploadArtworks(
  analysisId: string,
  items: Array<{ fileName: string; mimeType: string; data: Buffer }>
): Promise<void> {
  if (!isCloudSyncReady() || !storageClient || !state.bucket_name || items.length === 0) return;
  try {
    const bucket = storageClient.bucket(state.bucket_name);
    await Promise.all(
      items.map((item, index) =>
        bucket
          .file(`nafdac-artworks/${analysisId}/panel_${index}`)
          .save(item.data, {
            contentType: item.mimeType,
            resumable: false,
            metadata: {
              metadata: {
                fileName: item.fileName,
              },
            },
          })
      )
    );
  } catch (err) {
    console.error('[CloudSync] GCS artwork upload failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncUploadResubmissionArtwork(
  analysisId: string,
  item: { fileName: string; mimeType: string; data: Buffer }
): Promise<void> {
  if (!isCloudSyncReady() || !storageClient || !state.bucket_name) return;
  try {
    const bucket = storageClient.bucket(state.bucket_name);
    await bucket.file(`nafdac-artworks/${analysisId}/resubmission`).save(item.data, {
      contentType: item.mimeType,
      resumable: false,
      metadata: {
        metadata: {
          fileName: item.fileName,
        },
      },
    });
  } catch (err) {
    console.error('[CloudSync] GCS resubmission upload failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncDownloadArtwork(
  analysisId: string,
  panelIndex = 0
): Promise<{ mime_type: string; data: Buffer } | undefined> {
  if (!isCloudSyncReady() || !storageClient || !state.bucket_name) return undefined;
  try {
    const bucket = storageClient.bucket(state.bucket_name);
    const file = bucket.file(`nafdac-artworks/${analysisId}/panel_${panelIndex}`);
    const [exists] = await file.exists();
    if (!exists) return undefined;
    const [[meta], [data]] = await Promise.all([file.getMetadata(), file.download()]);
    return {
      mime_type: meta.contentType || 'image/png',
      data,
    };
  } catch {
    return undefined;
  }
}

export async function syncDownloadResubmissionArtwork(
  analysisId: string
): Promise<{ mime_type: string; data: Buffer } | undefined> {
  if (!isCloudSyncReady() || !storageClient || !state.bucket_name) return undefined;
  try {
    const bucket = storageClient.bucket(state.bucket_name);
    const file = bucket.file(`nafdac-artworks/${analysisId}/resubmission`);
    const [exists] = await file.exists();
    if (!exists) return undefined;
    const [[meta], [data]] = await Promise.all([file.getMetadata(), file.download()]);
    return {
      mime_type: meta.contentType || 'image/png',
      data,
    };
  } catch {
    return undefined;
  }
}

export async function syncPullAllFromFirestore(): Promise<ComplianceAnalysis[]> {
  if (!isCloudSyncReady() || !firestoreDb) return [];
  try {
    const snap = await firestoreDb
      .collection(COLLECTION_NAME)
      .orderBy('created_at', 'desc')
      .limit(100)
      .get();
    const records: ComplianceAnalysis[] = [];
    snap.forEach((doc) => {
      const data = doc.data() as ComplianceAnalysis;
      if (data && data.id && data.product_name) {
        records.push(data);
      }
    });
    state.synced_count = records.length;
    state.last_synced_at = new Date().toISOString();
    state.error = null;
    return records;
  } catch (err) {
    state.error = err instanceof Error ? err.message : 'Failed to pull records from Firestore.';
    console.error('[CloudSync] Pull failed:', state.error);
    return [];
  }
}
