import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Check, X } from 'lucide-react';
import type {
  AnalysisSummary,
  ComplianceAnalysis,
  ComplianceIssue,
  IssueSeverity,
  RegulationRecord,
  UsageSnapshot,
} from '../shared/types.ts';
import {
  auth,
  authFetch,
  FIREBASE_PROJECT_ID,
  getFirestoreUpgradeUrl,
  isQuotaExceededError,
  optionalAuthFetch,
  signInWithGoogle,
  signOutFromGoogle,
} from './firebase.ts';
import {
  deleteCloudAnalysis,
  ensureUserProfile,
  saveUserPreferences,
  subscribeCloudAnalyses,
  upsertCloudAnalysis,
} from './utils/firebaseSync.ts';
import { AdvisoryReportView } from './components/AdvisoryReportView.tsx';
import type { BatchQueueItem } from './components/BatchQueuePanel.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { InspectorView } from './components/InspectorView.tsx';
import {
  CloudSyncSetupModal,
  IngredientModal,
  IssueEditorModal,
  QuickGuideModal,
  RegulationModal,
} from './components/Modals.tsx';
import { CurvedStudioHero } from './components/CurvedStudioHero.tsx';
import { RegulationsLibraryView } from './components/RegulationsLibraryView.tsx';
import { ResultsView } from './components/ResultsView.tsx';
import { type AppView, TopHeader } from './components/TopHeader.tsx';

const LOCAL_ARCHIVE_KEY = 'nafdac_local_archive_v1';
const GAZETTE_BOOKMARKS_KEY = 'nafdac_gazette_bookmarks_v1';

function readLocalBookmarks(): string[] {
  try {
    const raw = localStorage.getItem(GAZETTE_BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function toSummary(a: ComplianceAnalysis): AnalysisSummary {
  return {
    id: a.id,
    product_name: a.product_name,
    brand_name: a.brand_name,
    product_category: a.product_category,
    compliance_status: a.compliance_status,
    issues_count: Array.isArray(a.issues) ? a.issues.length : 0,
    file_name: a.file_name,
    created_at: a.created_at,
    updated_at: a.updated_at,
  };
}

function readLocalArchive(): ComplianceAnalysis[] {
  try {
    const raw = localStorage.getItem(LOCAL_ARCHIVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ComplianceAnalysis[]) : [];
  } catch {
    return [];
  }
}

function mirrorAnalysisToLocal(record: ComplianceAnalysis): ComplianceAnalysis[] {
  const existing = readLocalArchive().filter((a) => a.id !== record.id);
  const next = [record, ...existing].slice(0, 25);
  try {
    localStorage.setItem(LOCAL_ARCHIVE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

function removeAnalysisFromLocal(id: string): ComplianceAnalysis[] {
  const next = readLocalArchive().filter((a) => a.id !== id);
  try {
    localStorage.setItem(LOCAL_ARCHIVE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('landing');
  const [isExitingHero, setIsExitingHero] = useState(false);
  const [morphOrigin, setMorphOrigin] = useState<'initial' | 'from-hero' | 'to-hero'>('initial');
  const heroExitTimerRef = useRef<number | null>(null);

  // Theme state synced with <html class="dark"> (Soft Mint Studio light default)
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  // Upload & analysis state (supports 1 to 4 packaging panels)
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [previewMimes, setPreviewMimes] = useState<string[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);

  // Multi-SKU Batch Vetting Queue state (persists while browsing reports)
  const [batchItems, setBatchItems] = useState<BatchQueueItem[]>([]);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchPaceNotice, setBatchPaceNotice] = useState<string | null>(null);
  const batchStopRef = useRef(false);

  // Active analysis & persistent SQLite data + local browser mirror
  const [activeAnalysis, setActiveAnalysis] = useState<ComplianceAnalysis | null>(null);
  const [historyList, setHistoryList] = useState<AnalysisSummary[]>([]);
  const [localBackupCount, setLocalBackupCount] = useState<number>(() =>
    typeof window !== 'undefined' ? readLocalArchive().length : 0
  );
  const [historyLoading, setHistoryLoading] = useState(true);
  const [regulations, setRegulations] = useState<RegulationRecord[]>([]);
  const [regulationsLoading, setRegulationsLoading] = useState(true);
  const [usageSnapshot, setUsageSnapshot] = useState<UsageSnapshot | null>(null);
  const [usageLoading, setUsageLoading] = useState(true);

  // Firebase Auth + Real-Time Firestore Cloud Sync state
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [cloudAnalysesMap, setCloudAnalysesMap] = useState<Record<string, ComplianceAnalysis>>({});
  const cloudAnalysesMapRef = useRef<Record<string, ComplianceAnalysis>>({});
  const [cloudLastSyncedAt, setCloudLastSyncedAt] = useState<string | null>(null);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [cloudIsQuotaError, setCloudIsQuotaError] = useState(false);
  const [syncedBookmarks, setSyncedBookmarks] = useState<string[] | undefined>(undefined);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [cloudSetupOpen, setCloudSetupOpen] = useState(false);
  const [isSavingEdits, setIsSavingEdits] = useState(false);

  useEffect(() => {
    cloudAnalysesMapRef.current = cloudAnalysesMap;
  }, [cloudAnalysesMap]);

  // Modals & toast feedback
  const [selectedRegulation, setSelectedRegulation] = useState<string | null>(null);
  const [gazetteFocusSection, setGazetteFocusSection] = useState<string | null>(null);
  const [selectedIngredient, setSelectedIngredient] = useState<string | null>(null);
  const [editingIssueModal, setEditingIssueModal] = useState<{
    open: boolean;
    issue: ComplianceIssue | null;
  }>({ open: false, issue: null });
  const [quickGuideOpen, setQuickGuideOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  // Clean up object URLs on file list change
  useEffect(() => {
    if (selectedFiles.length === 0) {
      setPreviewUrls([]);
      setPreviewMimes([]);
      return;
    }
    const urls = selectedFiles.map((f) => URL.createObjectURL(f));
    setPreviewUrls(urls);
    setPreviewMimes(selectedFiles.map((f) => f.type));
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [selectedFiles]);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await optionalAuthFetch('/api/analyses');
      if (res.ok) {
        const data = await res.json();
        setHistoryList(data.analyses || []);
      }
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const fetchRegulations = useCallback(async () => {
    try {
      const res = await fetch('/api/regulations');
      if (res.ok) {
        const data = await res.json();
        setRegulations(data.regulations || []);
      }
    } finally {
      setRegulationsLoading(false);
    }
  }, []);

  const fetchUsage = useCallback(async () => {
    try {
      const res = await fetch('/api/usage');
      if (res.ok) {
        const data = (await res.json()) as UsageSnapshot;
        setUsageSnapshot(data);
      }
    } finally {
      setUsageLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory();
    fetchRegulations();
    fetchUsage();
  }, [fetchHistory, fetchRegulations, fetchUsage]);

  const formatCloudError = useCallback((err: unknown): { message: string; quota: boolean } => {
    const quota = isQuotaExceededError(err);
    if (quota) {
      return {
        quota: true,
        message:
          'Daily Firestore free-tier quota exceeded. Quota resets at midnight Pacific time, or you can upgrade your Firebase plan.',
      };
    }
    const raw = err instanceof Error ? err.message : String(err);
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        return { quota: false, message: parsed.error };
      }
    } catch {
      // plain string
    }
    return { quota: false, message: raw || 'Firebase Cloud Sync encountered an error.' };
  }, []);

  // Auth Readiness Gate: subscribe to Firebase Auth and ensure parent /users/{uid} exists
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setProfileReady(false);
        setCloudAnalysesMap({});
        setCloudLastSyncedAt(null);
        setCloudSyncError(null);
        setCloudIsQuotaError(false);
        setSyncedBookmarks(undefined);
        return;
      }

      setProfileReady(false);
      setCloudSyncError(null);
      setCloudIsQuotaError(false);

      try {
        const localTheme: 'light' | 'dark' = document.documentElement.classList.contains('dark')
          ? 'dark'
          : 'light';
        const localMarks = readLocalBookmarks();
        const profile = await ensureUserProfile(user, {
          theme: localTheme,
          gazetteBookmarks: localMarks,
        });
        if (!active) return;

        if (Array.isArray(profile.gazetteBookmarks)) {
          const mergedMarks = Array.from(new Set([...profile.gazetteBookmarks, ...localMarks])).slice(0, 70);
          setSyncedBookmarks(mergedMarks);
          try {
            localStorage.setItem(GAZETTE_BOOKMARKS_KEY, JSON.stringify(mergedMarks));
          } catch {
            // ignore
          }
          if (mergedMarks.length > profile.gazetteBookmarks.length) {
            void saveUserPreferences(user.uid, { gazetteBookmarks: mergedMarks }).catch(() => {});
          }
        }

        if (profile.theme && profile.theme !== localTheme) {
          const nextDark = profile.theme === 'dark';
          setIsDark(nextDark);
          document.documentElement.classList.toggle('dark', nextDark);
          try {
            localStorage.setItem('nafdac_theme', profile.theme);
          } catch {
            // ignore
          }
        }

        setProfileReady(true);
      } catch (err) {
        if (!active) return;
        const formatted = formatCloudError(err);
        setCloudSyncError(formatted.message);
        setCloudIsQuotaError(formatted.quota);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [formatCloudError]);

  // Real-time Firestore listener (strictly gated on authReady && uid && profileReady)
  const firebaseUid = firebaseUser?.uid ?? null;
  useEffect(() => {
    if (!authReady || !firebaseUid || !profileReady) return;

    const unsubscribe = subscribeCloudAnalyses(
      firebaseUid,
      (records) => {
        const map: Record<string, ComplianceAnalysis> = {};
        for (const rec of records) {
          map[rec.id] = rec;
        }
        setCloudAnalysesMap(map);
        setCloudLastSyncedAt(new Date().toISOString());
        setCloudSyncError(null);
        setCloudIsQuotaError(false);

        // Live-refresh the currently open dossier if updated from another device
        setActiveAnalysis((curr) => {
          if (!curr) return curr;
          const incoming = map[curr.id];
          if (!incoming) return curr;
          if (incoming.updated_at && curr.updated_at && incoming.updated_at > curr.updated_at) {
            return {
              ...incoming,
              has_artwork: curr.has_artwork,
              artwork_count: curr.artwork_count ?? incoming.artwork_count,
              artwork_mimes: curr.artwork_mimes ?? incoming.artwork_mimes,
            };
          }
          return curr;
        });
      },
      (err) => {
        const formatted = formatCloudError(err);
        setCloudSyncError(formatted.message);
        setCloudIsQuotaError(formatted.quota);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUid, profileReady, formatCloudError]);

  // Cloud SQL PostgreSQL sync on sign-in/sign-out (syncs local dossiers + label artworks)
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUid) {
      void fetchHistory();
      return;
    }

    let cancelled = false;
    authFetch('/api/cloudsql/sync-local', { method: 'POST' })
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data?.analyses)) {
          setHistoryList(data.analyses as AnalysisSummary[]);
        }
      })
      .catch(() => {
        if (!cancelled) void fetchHistory();
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUid, fetchHistory]);

  // Unified Archive: merges local SQLite summaries with live Firestore cloud dossiers
  const mergedHistoryList = useMemo<AnalysisSummary[]>(() => {
    const byId = new Map<string, AnalysisSummary>();
    for (const item of historyList) {
      byId.set(item.id, item);
    }
    for (const cloudRec of Object.values(cloudAnalysesMap) as ComplianceAnalysis[]) {
      const cloudSummary = toSummary(cloudRec);
      const existing = byId.get(cloudRec.id);
      if (!existing || (cloudSummary.updated_at || '') >= (existing.updated_at || '')) {
        byId.set(cloudRec.id, cloudSummary);
      }
    }
    return Array.from(byId.values()).sort((a, b) =>
      (b.updated_at || b.created_at).localeCompare(a.updated_at || a.created_at)
    );
  }, [historyList, cloudAnalysesMap]);

  const pushToFirebaseIfSignedIn = useCallback(
    async (record: ComplianceAnalysis) => {
      if (!firebaseUid || !profileReady) return;
      try {
        const knownExists = Boolean(cloudAnalysesMapRef.current[record.id]);
        await upsertCloudAnalysis(firebaseUid, record, knownExists);
        setCloudLastSyncedAt(new Date().toISOString());
        setCloudSyncError(null);
        setCloudIsQuotaError(false);
      } catch (err) {
        const formatted = formatCloudError(err);
        setCloudSyncError(formatted.message);
        setCloudIsQuotaError(formatted.quota);
        if (formatted.quota) {
          showToast('Firestore daily quota exceeded — saved locally');
        }
      }
    },
    [firebaseUid, profileReady, formatCloudError, showToast]
  );

  const handleSignInGoogle = useCallback(async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    try {
      const user = await signInWithGoogle();
      showToast(`Signed in as ${user.email || user.displayName || 'Google Account'} · Cloud sync active`);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      showToast(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setIsSigningIn(false);
    }
  }, [isSigningIn, showToast]);

  const handleSignOutGoogle = useCallback(async () => {
    try {
      await signOutFromGoogle();
      setCloudSetupOpen(false);
      showToast('Signed out · Local archive remains available');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not sign out.');
    }
  }, [showToast]);

  const handleTriggerCloudSync = async () => {
    if (isSyncingCloud) return;
    if (!firebaseUid || !profileReady) {
      await handleSignInGoogle();
      return;
    }

    setIsSyncingCloud(true);
    try {
      // 0. Sync any local dossiers + raw label artworks into Cloud SQL PostgreSQL
      let artworksSynced = 0;
      try {
        const sqlRes = await authFetch('/api/cloudsql/sync-local', { method: 'POST' });
        if (sqlRes.ok) {
          const sqlData = await sqlRes.json();
          if (typeof sqlData?.artworksSynced === 'number') {
            artworksSynced = sqlData.artworksSynced;
          }
          if (Array.isArray(sqlData?.analyses)) {
            setHistoryList(sqlData.analyses as AnalysisSummary[]);
          }
        }
      } catch {
        // continue with Firestore sync
      }

      // 1. Export all full dossiers for the signed-in officer
      let localRecords: ComplianceAnalysis[] = [];
      try {
        const exportRes = await optionalAuthFetch('/api/analyses/export');
        if (exportRes.ok) {
          const exported = await exportRes.json();
          if (Array.isArray(exported?.analyses)) {
            localRecords = exported.analyses as ComplianceAnalysis[];
          }
        }
      } catch {
        localRecords = readLocalArchive();
      }

      const cloudMap = cloudAnalysesMapRef.current;
      const localMap = new Map<string, ComplianceAnalysis>(localRecords.map((r) => [r.id, r]));

      // 2. Push newer dossiers up to Firestore
      let pushed = 0;
      for (const localRec of localRecords) {
        const cloudRec = cloudMap[localRec.id];
        if (!cloudRec || (localRec.updated_at || '') > (cloudRec.updated_at || '')) {
          await upsertCloudAnalysis(firebaseUid, localRec, Boolean(cloudRec));
          pushed += 1;
        }
      }

      // 3. Pull cloud-only or newer cloud dossiers down into Cloud SQL & local cache
      const toImportLocally: ComplianceAnalysis[] = [];
      for (const cloudRec of Object.values(cloudMap) as ComplianceAnalysis[]) {
        const localRec = localMap.get(cloudRec.id);
        if (!localRec || (cloudRec.updated_at || '') > (localRec.updated_at || '')) {
          toImportLocally.push(cloudRec);
        }
      }

      let pulled = 0;
      if (toImportLocally.length > 0) {
        const importRes = await optionalAuthFetch('/api/analyses/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ analyses: toImportLocally }),
        });
        if (importRes.ok) {
          const data = await importRes.json();
          if (Array.isArray(data.analyses)) {
            setHistoryList(data.analyses as AnalysisSummary[]);
          }
          pulled = toImportLocally.length;
        }
      }

      setCloudLastSyncedAt(new Date().toISOString());
      setCloudSyncError(null);
      setCloudIsQuotaError(false);

      showToast(
        artworksSynced > 0
          ? `Cloud sync complete (${artworksSynced} label ${artworksSynced === 1 ? 'image' : 'images'} uploaded)`
          : pulled > 0 || pushed > 0
          ? `Cloud sync complete (${pulled} pulled, ${pushed} pushed)`
          : 'Cloud archive and label artwork are up to date'
      );
    } catch (err) {
      const formatted = formatCloudError(err);
      setCloudSyncError(formatted.message);
      setCloudIsQuotaError(formatted.quota);
      showToast(formatted.message);
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleBookmarksChange = useCallback(
    (nextBookmarks: string[]) => {
      setSyncedBookmarks(nextBookmarks);
      if (firebaseUid && profileReady) {
        void saveUserPreferences(firebaseUid, { gazetteBookmarks: nextBookmarks }).catch((err) => {
          const formatted = formatCloudError(err);
          setCloudSyncError(formatted.message);
          setCloudIsQuotaError(formatted.quota);
        });
      }
    },
    [firebaseUid, profileReady, formatCloudError]
  );

  // Keep rolling 60-second RPM pace fresh while viewing the landing page
  useEffect(() => {
    if (activeView !== 'inspector') return;
    fetchUsage();
    const interval = window.setInterval(() => {
      fetchUsage();
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [activeView, fetchUsage]);

  const handleUpdateUsageLimits = async (payload: {
    daily_limit: number;
    rpm_limit: number;
  }): Promise<boolean> => {
    try {
      const res = await fetch('/api/usage/limits', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not update quota limits.');
      }
      setUsageSnapshot(data as UsageSnapshot);
      showToast('Daily quota limits updated');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save quota limits.');
      return false;
    }
  };

  const handleToggleTheme = () => {
    const nextDark = !isDark;
    const root = document.documentElement;
    root.classList.add('theme-transitioning');
    setIsDark(nextDark);
    root.classList.toggle('dark', nextDark);
    window.setTimeout(() => {
      root.classList.remove('theme-transitioning');
    }, 260);
    try {
      localStorage.setItem('nafdac_theme', nextDark ? 'dark' : 'light');
    } catch {
      // ignore storage restrictions
    }
    if (firebaseUid && profileReady) {
      void saveUserPreferences(firebaseUid, { theme: nextDark ? 'dark' : 'light' }).catch(() => {});
    }
  };

  useEffect(() => {
    return () => {
      if (heroExitTimerRef.current !== null) {
        window.clearTimeout(heroExitTimerRef.current);
      }
    };
  }, []);

  const handleTransitionFromHero = useCallback(
    (targetView: Exclude<AppView, 'landing'>) => {
      if (isExitingHero) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        setMorphOrigin('initial');
        setActiveView(targetView);
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      setIsExitingHero(true);
      heroExitTimerRef.current = window.setTimeout(() => {
        heroExitTimerRef.current = null;
        setIsExitingHero(false);
        setMorphOrigin('from-hero');
        setActiveView(targetView);
        window.scrollTo({ top: 0, behavior: 'auto' });
      }, 340);
    },
    [isExitingHero]
  );

  const handleBrandClick = useCallback(() => {
    if (heroExitTimerRef.current !== null) {
      window.clearTimeout(heroExitTimerRef.current);
      heroExitTimerRef.current = null;
    }
    setIsExitingHero(false);
    setMorphOrigin('to-hero');
    setActiveView('landing');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleSelectView = useCallback((view: Exclude<AppView, 'landing'>) => {
    setMorphOrigin('initial');
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleStartNewInspection = () => {
    setSelectedFiles([]);
    setAnalyzeError(null);
    setActiveAnalysis(null);
    setMorphOrigin('initial');
    setActiveView('inspector');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSubmitAnalysis = async () => {
    if (selectedFiles.length === 0) return;
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;

    setIsAnalyzing(true);
    setAnalyzeError(null);

    try {
      const formData = new FormData();
      selectedFiles.forEach((file) => {
        formData.append('files', file);
      });
      formData.append('category', 'Cosmetics');

      const res = await optionalAuthFetch('/api/analyze', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Label compliance analysis failed.');
      }

      const saved = data as ComplianceAnalysis;
      setActiveAnalysis(saved);
      setLocalBackupCount(mirrorAnalysisToLocal(saved).length);
      void pushToFirebaseIfSignedIn(saved);
      setActiveView('results');
      window.scrollTo({ top: 0, behavior: 'auto' });
      fetchHistory();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        showToast('Label vetting cancelled');
        return;
      }
      setAnalyzeError(err instanceof Error ? err.message : 'Unable to complete label analysis.');
    } finally {
      if (analysisAbortRef.current === controller) {
        analysisAbortRef.current = null;
      }
      setIsAnalyzing(false);
      fetchUsage();
    }
  };

  const handleCancelAnalysis = () => {
    analysisAbortRef.current?.abort();
    analysisAbortRef.current = null;
    setIsAnalyzing(false);
  };

  const handleAddBatchFiles = (files: File[]) => {
    setBatchItems((prev) => {
      const remaining = Math.max(0, 10 - prev.length);
      const next = files.slice(0, remaining).map((file) => ({
        id: crypto.randomUUID ? crypto.randomUUID() : `batch-${Date.now()}-${Math.random()}`,
        file,
        status: 'queued' as const,
      }));
      return [...prev, ...next];
    });
  };

  const handleRemoveBatchItem = (id: string) => {
    setBatchItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearFinishedBatch = () => {
    setBatchItems((prev) => prev.filter((item) => item.status !== 'done'));
  };

  const handleStopBatch = () => {
    batchStopRef.current = true;
    setBatchPaceNotice('Stopping after current SKU...');
  };

  const handleStartBatch = async () => {
    const targets = batchItems.filter((i) => i.status === 'queued' || i.status === 'error');
    if (targets.length === 0 || isBatchRunning) return;

    batchStopRef.current = false;
    setIsBatchRunning(true);
    setBatchPaceNotice(null);

    const rpmLimit = Math.max(1, usageSnapshot?.rpm_limit ?? 10);
    const minIntervalMs = Math.max(1500, Math.ceil(60_000 / rpmLimit));

    for (let i = 0; i < targets.length; i++) {
      if (batchStopRef.current) break;
      const item = targets[i];
      const startedAt = Date.now();

      setBatchItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, status: 'analyzing', error: undefined } : x))
      );

      try {
        const formData = new FormData();
        formData.append('files', item.file);
        formData.append('category', 'Cosmetics');

        const res = await optionalAuthFetch('/api/analyze', {
          method: 'POST',
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Analysis failed.');
        }

        const saved = data as ComplianceAnalysis;
        setLocalBackupCount(mirrorAnalysisToLocal(saved).length);
        void pushToFirebaseIfSignedIn(saved);
        setBatchItems((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, status: 'done', analysis: saved } : x))
        );
        fetchHistory();
        fetchUsage();
      } catch (err) {
        setBatchItems((prev) =>
          prev.map((x) =>
            x.id === item.id
              ? {
                  ...x,
                  status: 'error',
                  error: err instanceof Error ? err.message : 'Unable to vet SKU.',
                }
              : x
          )
        );
      }

      // Smart automatic RPM pacing between SKUs
      if (i < targets.length - 1 && !batchStopRef.current) {
        const elapsed = Date.now() - startedAt;
        const waitMs = Math.max(0, minIntervalMs - elapsed);
        if (waitMs > 400) {
          setBatchPaceNotice(`Pacing next SKU for ${Math.ceil(waitMs / 1000)}s to stay within RPM limit...`);
          await new Promise((r) => setTimeout(r, waitMs));
          setBatchPaceNotice(null);
        }
      }
    }

    setIsBatchRunning(false);
    setBatchPaceNotice(null);
    showToast(batchStopRef.current ? 'Batch queue paused' : 'Batch vetting queue complete');
  };

  const handleOpenBatchReport = (analysis: ComplianceAnalysis) => {
    setSelectedFiles([]);
    setActiveAnalysis(analysis);
    setActiveView('results');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleOpenSavedAnalysis = async (id: string) => {
    const cloudFallback = cloudAnalysesMapRef.current[id];
    try {
      const res = await optionalAuthFetch(`/api/analyses/${encodeURIComponent(id)}`);
      if (!res.ok) {
        if (cloudFallback) {
          // Hydrate cloud-synced dossier into server store transparently so edits & exports work
          setSelectedFiles([]);
          setActiveAnalysis(cloudFallback);
          setLocalBackupCount(mirrorAnalysisToLocal(cloudFallback).length);
          setActiveView('results');
          window.scrollTo({ top: 0, behavior: 'auto' });
          void optionalAuthFetch('/api/analyses/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ analyses: [cloudFallback] }),
          }).then(() => fetchHistory()).catch(() => {});
          return;
        }
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not load saved analysis.');
      }

      const data = await res.json();
      setSelectedFiles([]);
      let loaded = data as ComplianceAnalysis;

      // Prefer newer cloud-synced edits while preserving local artwork presence
      if (cloudFallback && (cloudFallback.updated_at || '') > (loaded.updated_at || '')) {
        loaded = {
          ...cloudFallback,
          has_artwork: loaded.has_artwork,
          artwork_count: loaded.artwork_count ?? cloudFallback.artwork_count,
          artwork_mimes: loaded.artwork_mimes ?? cloudFallback.artwork_mimes,
        };
      }

      setActiveAnalysis(loaded);
      setLocalBackupCount(mirrorAnalysisToLocal(loaded).length);
      setActiveView('results');
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch (err) {
      if (cloudFallback) {
        setSelectedFiles([]);
        setActiveAnalysis(cloudFallback);
        setActiveView('results');
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }
      showToast(err instanceof Error ? err.message : 'Failed to open saved analysis.');
    }
  };

  const persistUpdatedIssues = async (nextIssues: ComplianceIssue[]) => {
    if (!activeAnalysis) return;
    setIsSavingEdits(true);
    try {
      const res = await optionalAuthFetch(`/api/analyses/${encodeURIComponent(activeAnalysis.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ issues: nextIssues }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save finding changes.');
      }
      const updated = data as ComplianceAnalysis;
      setActiveAnalysis(updated);
      setLocalBackupCount(mirrorAnalysisToLocal(updated).length);
      void pushToFirebaseIfSignedIn(updated);
      fetchHistory();
      showToast('Compliance findings updated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setIsSavingEdits(false);
    }
  };

  const handleUpdateMetadata = async (payload: {
    product_name: string;
    brand_name: string;
    manufacturer_address_detected: string;
  }): Promise<boolean> => {
    if (!activeAnalysis) return false;
    setIsSavingEdits(true);
    try {
      const res = await optionalAuthFetch(`/api/analyses/${encodeURIComponent(activeAnalysis.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save product details.');
      }
      const updated = data as ComplianceAnalysis;
      setActiveAnalysis(updated);
      setLocalBackupCount(mirrorAnalysisToLocal(updated).length);
      void pushToFirebaseIfSignedIn(updated);
      fetchHistory();
      showToast('Product details updated');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save product details.');
      return false;
    } finally {
      setIsSavingEdits(false);
    }
  };

  const handleUpdateCheckedCorrections = async (indices: number[]) => {
    if (!activeAnalysis) return;
    try {
      const res = await optionalAuthFetch(`/api/analyses/${encodeURIComponent(activeAnalysis.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checked_corrections: indices }),
      });
      if (res.ok) {
        const updated = (await res.json()) as ComplianceAnalysis;
        setActiveAnalysis(updated);
        setLocalBackupCount(mirrorAnalysisToLocal(updated).length);
        void pushToFirebaseIfSignedIn(updated);
      }
    } catch {
      // keep optimistic UI state
    }
  };

  const handleUpdateOfficerNotes = async (notes: string): Promise<boolean> => {
    if (!activeAnalysis) return false;
    setIsSavingEdits(true);
    try {
      const res = await optionalAuthFetch(`/api/analyses/${encodeURIComponent(activeAnalysis.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ officer_notes: notes }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save internal officer notes.');
      }
      const updated = data as ComplianceAnalysis;
      setActiveAnalysis(updated);
      setLocalBackupCount(mirrorAnalysisToLocal(updated).length);
      void pushToFirebaseIfSignedIn(updated);
      showToast('Internal officer notes saved');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save notes.');
      return false;
    } finally {
      setIsSavingEdits(false);
    }
  };

  const handleExportArchiveBackup = async () => {
    try {
      const res = await optionalAuthFetch('/api/analyses/export');
      if (!res.ok) throw new Error('Could not export archive backup.');
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `nafdac-vetting-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Archive backup downloaded');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Backup export failed.');
    }
  };

  const importAnalysesPayload = async (analyses: ComplianceAnalysis[]) => {
    const res = await optionalAuthFetch('/api/analyses/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ analyses }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not import backup records.');
    }
    setHistoryList(data.analyses || []);
    if (firebaseUid && profileReady) {
      for (const rec of analyses) {
        void pushToFirebaseIfSignedIn(rec);
      }
    }
    showToast(`Restored ${data.imported} vetting ${data.imported === 1 ? 'record' : 'records'}`);
  };

  const handleImportBackupFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed?.analyses) ? parsed.analyses : Array.isArray(parsed) ? parsed : [];
      if (list.length === 0) {
        throw new Error('Backup file contains no vetting records.');
      }
      await importAnalysesPayload(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid backup file.');
    }
  };

  const handleRestoreLocalBackup = async () => {
    try {
      const localRecords = readLocalArchive();
      if (localRecords.length === 0) {
        showToast('No browser backup records found.');
        return;
      }
      await importAnalysesPayload(localRecords);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Restore failed.');
    }
  };

  const handleSaveIssue = (payload: {
    description: string;
    regulation_cited: string;
    severity: IssueSeverity;
  }) => {
    if (!activeAnalysis) return;
    const target = editingIssueModal.issue;
    let nextIssues: ComplianceIssue[];

    if (target) {
      nextIssues = activeAnalysis.issues.map((item) =>
        item.id === target.id ? { ...item, ...payload } : item
      );
    } else {
      const newIssue: ComplianceIssue = {
        id: crypto.randomUUID ? crypto.randomUUID() : `issue-${Date.now()}`,
        ...payload,
      };
      nextIssues = [...activeAnalysis.issues, newIssue];
    }

    setEditingIssueModal({ open: false, issue: null });
    persistUpdatedIssues(nextIssues);
  };

  const handleDeleteIssue = (issueId: string) => {
    if (!activeAnalysis) return;
    const nextIssues = activeAnalysis.issues.filter((i) => i.id !== issueId);
    persistUpdatedIssues(nextIssues);
  };

  const handleDeleteSavedAnalysis = async (id: string) => {
    try {
      const existsOnServer = historyList.some((item) => item.id === id) || Boolean(firebaseUid);
      if (existsOnServer) {
        const res = await optionalAuthFetch(`/api/analyses/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (!res.ok && res.status !== 404) {
          throw new Error('Could not delete inspection record.');
        }
      }
      if (firebaseUid && profileReady && cloudAnalysesMapRef.current[id]) {
        await deleteCloudAnalysis(firebaseUid, id);
      }
      setHistoryList((prev) => prev.filter((item) => item.id !== id));
      setLocalBackupCount(removeAnalysisFromLocal(id).length);
      if (activeAnalysis?.id === id) {
        setActiveAnalysis(null);
      }
      showToast('Inspection deleted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const matchedIngredientUse =
    selectedIngredient && activeAnalysis
      ? activeAnalysis.key_ingredient_uses.find(
          (item) => item.ingredient.toLowerCase() === selectedIngredient.toLowerCase()
        )?.uses
      : undefined;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-page)] text-[var(--ink-primary)]">
      {activeView === 'landing' ? (
        <CurvedStudioHero
          historyCount={mergedHistoryList.length}
          isDark={isDark}
          isExiting={isExitingHero}
          isReturning={morphOrigin === 'to-hero'}
          firebaseUser={firebaseUser}
          authReady={authReady}
          isSigningIn={isSigningIn}
          onSelectView={handleTransitionFromHero}
          onStartVetting={() => handleTransitionFromHero('inspector')}
          onSelectRegulation={setSelectedRegulation}
          onOpenCloudSync={() => setCloudSetupOpen(true)}
          onSignInGoogle={handleSignInGoogle}
          onToggleTheme={handleToggleTheme}
        />
      ) : (
        <div
          className={`min-h-screen flex flex-col ${
            morphOrigin === 'from-hero' ? 'workbench-morph-enter' : ''
          }`}
        >
          <TopHeader
            activeView={activeView}
            hasActiveAnalysis={Boolean(activeAnalysis)}
            historyCount={mergedHistoryList.length}
            isDark={isDark}
            firebaseUser={firebaseUser}
            authReady={authReady}
            isSigningIn={isSigningIn}
            onBrandClick={handleBrandClick}
            onSelectView={handleSelectView}
            onStartNewInspection={handleStartNewInspection}
            onOpenAdvisory={() => {
              setMorphOrigin('initial');
              setActiveView('advisory');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            onOpenQuickGuide={() => setQuickGuideOpen(true)}
            onOpenCloudSync={() => setCloudSetupOpen(true)}
            onSignInGoogle={handleSignInGoogle}
            onToggleTheme={handleToggleTheme}
          />

          {/* Workspace Viewport */}
          <main
            id="vetting-workbench"
            className="flex-1 w-full max-w-[1200px] mx-auto px-5 sm:px-8 lg:px-10 py-8 sm:py-10"
          >
            <div key={activeView} className="view-fade-enter">
              {activeView === 'inspector' && (
                <InspectorView
                  selectedFiles={selectedFiles}
                  previewUrls={previewUrls}
                  isAnalyzing={isAnalyzing}
                  errorMessage={analyzeError}
                  recentAnalyses={mergedHistoryList}
                  usage={usageSnapshot}
                  usageLoading={usageLoading}
                  batchItems={batchItems}
                  isBatchRunning={isBatchRunning}
                  batchPaceNotice={batchPaceNotice}
                  onSelectFiles={setSelectedFiles}
                  onSubmitAnalysis={handleSubmitAnalysis}
                  onCancelAnalysis={handleCancelAnalysis}
                  onOpenAnalysis={handleOpenSavedAnalysis}
                  onViewAllHistory={() => handleSelectView('history')}
                  onSelectRegulation={setSelectedRegulation}
                  onClearError={() => setAnalyzeError(null)}
                  onRefreshUsage={fetchUsage}
                  onUpdateUsageLimits={handleUpdateUsageLimits}
                  onAddBatchFiles={handleAddBatchFiles}
                  onRemoveBatchItem={handleRemoveBatchItem}
                  onClearFinishedBatch={handleClearFinishedBatch}
                  onStartBatch={handleStartBatch}
                  onStopBatch={handleStopBatch}
                  onOpenBatchReport={handleOpenBatchReport}
                />
              )}

              {activeView === 'results' && activeAnalysis && (
                <ResultsView
                  analysis={activeAnalysis}
                  previewUrls={previewUrls}
                  previewMimes={previewMimes}
                  authKey={firebaseUid}
                  isSaving={isSavingEdits}
                  onSelectRegulation={setSelectedRegulation}
                  onSelectIngredient={setSelectedIngredient}
                  onAddIssue={() => setEditingIssueModal({ open: true, issue: null })}
                  onEditIssue={(issue) => setEditingIssueModal({ open: true, issue })}
                  onDeleteIssue={handleDeleteIssue}
                  onUpdateMetadata={handleUpdateMetadata}
                  onUpdateCheckedCorrections={handleUpdateCheckedCorrections}
                  onUpdateOfficerNotes={handleUpdateOfficerNotes}
                  onAnalysisUpdated={(updated) => {
                    setActiveAnalysis(updated);
                    setLocalBackupCount(mirrorAnalysisToLocal(updated).length);
                    void pushToFirebaseIfSignedIn(updated);
                    fetchHistory();
                    fetchUsage();
                  }}
                  onOpenAdvisory={() => {
                    setMorphOrigin('initial');
                    setActiveView('advisory');
                    window.scrollTo({ top: 0, behavior: 'auto' });
                  }}
                  onNotify={showToast}
                />
              )}

              {activeView === 'advisory' && activeAnalysis && (
                <AdvisoryReportView
                  analysis={activeAnalysis}
                  onBack={() => {
                    setMorphOrigin('initial');
                    setActiveView('results');
                    window.scrollTo({ top: 0, behavior: 'auto' });
                  }}
                />
              )}

              {activeView === 'history' && (
                <HistoryView
                  analyses={mergedHistoryList}
                  loading={historyLoading}
                  localBackupCount={localBackupCount}
                  firebaseUser={firebaseUser}
                  authReady={authReady}
                  isSigningIn={isSigningIn}
                  cloudSyncedCount={Object.keys(cloudAnalysesMap).length}
                  cloudLastSyncedAt={cloudLastSyncedAt}
                  cloudSyncError={cloudSyncError}
                  isSyncingCloud={isSyncingCloud}
                  onSignInGoogle={handleSignInGoogle}
                  onSyncCloud={handleTriggerCloudSync}
                  onOpenCloudSetup={() => setCloudSetupOpen(true)}
                  onOpenAnalysis={handleOpenSavedAnalysis}
                  onDeleteAnalysis={handleDeleteSavedAnalysis}
                  onNewInspection={handleStartNewInspection}
                  onExportBackup={handleExportArchiveBackup}
                  onImportBackupFile={handleImportBackupFile}
                  onRestoreLocalBackup={handleRestoreLocalBackup}
                />
              )}

              {activeView === 'regulations' && (
                <RegulationsLibraryView
                  regulations={regulations}
                  loading={regulationsLoading}
                  initialFocusSection={gazetteFocusSection}
                  syncedBookmarks={syncedBookmarks}
                  onBookmarksChange={handleBookmarksChange}
                  onClearInitialFocus={() => setGazetteFocusSection(null)}
                  onNotify={showToast}
                />
              )}
            </div>
          </main>

          {/* Institutional Attribution Footer */}
          <footer className="w-full border-t border-[var(--border-subtle)] mt-auto no-print bg-[var(--surface-sheet)]/60">
            <div className="w-full max-w-[1200px] mx-auto px-5 sm:px-8 lg:px-10 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 type-sm text-[var(--ink-muted)]">
              <span className="font-medium text-[var(--ink-secondary)]">
                NAFDAC · Cosmetics and Household Products Division
              </span>
              <span>Babagana, Shamsuddeen</span>
            </div>
          </footer>
        </div>
      )}

      {/* Modals */}
      {selectedRegulation && (
        <RegulationModal
          section={selectedRegulation}
          onClose={() => setSelectedRegulation(null)}
          onOpenInGazette={(section) => {
            setSelectedRegulation(null);
            setGazetteFocusSection(section);
            if (activeView === 'landing') {
              handleTransitionFromHero('regulations');
            } else {
              setMorphOrigin('initial');
              setActiveView('regulations');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }
          }}
        />
      )}

      {selectedIngredient && (
        <IngredientModal
          ingredient={selectedIngredient}
          prefilledUse={matchedIngredientUse}
          onClose={() => setSelectedIngredient(null)}
        />
      )}

      {editingIssueModal.open && (
        <IssueEditorModal
          initialIssue={editingIssueModal.issue}
          regulations={regulations}
          onSave={handleSaveIssue}
          onClose={() => setEditingIssueModal({ open: false, issue: null })}
        />
      )}

      {quickGuideOpen && <QuickGuideModal onClose={() => setQuickGuideOpen(false)} />}

      {cloudSetupOpen && (
        <CloudSyncSetupModal
          user={firebaseUser}
          authReady={authReady}
          isSigningIn={isSigningIn}
          isSyncing={isSyncingCloud}
          syncedCount={Object.keys(cloudAnalysesMap).length}
          bookmarksCount={syncedBookmarks?.length ?? readLocalBookmarks().length}
          lastSyncedAt={cloudLastSyncedAt}
          syncError={cloudSyncError}
          projectId={FIREBASE_PROJECT_ID}
          upgradeUrl={getFirestoreUpgradeUrl()}
          isQuotaError={cloudIsQuotaError}
          onSignIn={handleSignInGoogle}
          onSignOut={handleSignOutGoogle}
          onSyncNow={handleTriggerCloudSync}
          onClose={() => setCloudSetupOpen(false)}
        />
      )}

      {/* Subtle Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 no-print flex items-center gap-2.5 px-4.5 py-2.5 rounded-full bg-[var(--accent-primary)] text-white type-sm font-medium shadow-xl toast-slide-in"
        >
          <Check className="w-4 h-4 text-[#DAE7C7] shrink-0" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss notification"
            className="opacity-75 hover:opacity-100 transition-opacity duration-150 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
