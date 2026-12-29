import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Download,
  FileSearch,
  FileText,
  GitCompareArrows,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type { AnalysisSummary, ProductCategory } from '../../shared/types.ts';
import { useAuthenticatedAssetUrl } from '../utils/artworkBlob.ts';

interface HistoryViewProps {
  analyses: AnalysisSummary[];
  loading: boolean;
  localBackupCount: number;
  authKey?: string | null;
  firebaseUser: {
    uid: string;
    displayName: string | null;
    email: string | null;
    photoURL: string | null;
  } | null;
  authReady: boolean;
  isSigningIn: boolean;
  cloudSyncedCount: number;
  cloudLastSyncedAt: string | null;
  cloudSyncError: string | null;
  isSyncingCloud: boolean;
  onSignInGoogle: () => void;
  onSyncCloud: () => void;
  onOpenCloudSetup: () => void;
  onOpenAnalysis: (id: string) => void;
  onDeleteAnalysis: (id: string) => void;
  onBulkDelete?: (ids: string[]) => Promise<void>;
  onBulkExport?: (ids: string[]) => Promise<void>;
  onNewInspection: () => void;
  onExportBackup: () => void;
  onImportBackupFile: (file: File) => void;
  onRestoreLocalBackup: () => void;
}

type StatusFilter = 'All' | 'Non-Compliant' | 'Compliant';
type CategoryFilter = 'All' | ProductCategory;
type SortField = 'date' | 'product' | 'findings' | 'status';
type SortDir = 'asc' | 'desc';

const ArchiveThumbnail: React.FC<{
  item: AnalysisSummary;
  authKey?: string | null;
}> = ({ item, authKey }) => {
  const isPdf = item.file_mime === 'application/pdf';
  const artworkUrl =
    !isPdf && item.has_artwork !== false
      ? `/api/analyses/${encodeURIComponent(item.id)}/artwork`
      : null;
  const { resolvedUrl, loading, failed } = useAuthenticatedAssetUrl(artworkUrl, authKey);

  if (isPdf) {
    return (
      <div className="w-11 h-11 rounded-lg bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--accent-ink)]">
        <FileText className="w-4 h-4" />
      </div>
    );
  }

  if (resolvedUrl && !failed) {
    return (
      <div className="w-11 h-11 rounded-lg bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] overflow-hidden shrink-0">
        <img
          src={resolvedUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`w-11 h-11 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--ink-muted)] ${
        loading ? 'animate-pulse' : ''
      }`}
    >
      <ImageIcon className="w-4 h-4 opacity-70" />
    </div>
  );
};

export const HistoryView: React.FC<HistoryViewProps> = ({
  analyses,
  loading,
  localBackupCount,
  authKey,
  firebaseUser,
  authReady,
  isSigningIn,
  cloudSyncedCount,
  cloudLastSyncedAt,
  cloudSyncError,
  isSyncingCloud,
  onSignInGoogle,
  onSyncCloud,
  onOpenCloudSetup,
  onOpenAnalysis,
  onDeleteAnalysis,
  onBulkDelete,
  onBulkExport,
  onNewInspection,
  onExportBackup,
  onImportBackupFile,
  onRestoreLocalBackup,
}) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [criticalOnly, setCriticalOnly] = useState(false);
  const [resubmissionOnly, setResubmissionOnly] = useState(false);
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [isBulkBusy, setIsBulkBusy] = useState(false);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const hasAnyHousehold = useMemo(
    () => analyses.some((a) => a.product_category === 'Household Products'),
    [analyses]
  );
  const hasAnyCritical = useMemo(
    () => analyses.some((a) => (a.critical_count ?? 0) > 0),
    [analyses]
  );
  const hasAnyResubmission = useMemo(
    () => analyses.some((a) => Boolean(a.has_resubmission)),
    [analyses]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = analyses.filter((item) => {
      if (statusFilter !== 'All' && item.compliance_status !== statusFilter) {
        return false;
      }
      if (categoryFilter !== 'All' && item.product_category !== categoryFilter) {
        return false;
      }
      if (criticalOnly && (item.critical_count ?? 0) === 0) {
        return false;
      }
      if (resubmissionOnly && !item.has_resubmission) {
        return false;
      }
      if (!q) return true;
      return (
        item.product_name.toLowerCase().includes(q) ||
        item.brand_name.toLowerCase().includes(q) ||
        item.file_name.toLowerCase().includes(q) ||
        item.product_category.toLowerCase().includes(q)
      );
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortField === 'product') {
        return a.product_name.localeCompare(b.product_name) * dir;
      }
      if (sortField === 'findings') {
        return (a.issues_count - b.issues_count) * dir;
      }
      if (sortField === 'status') {
        return a.compliance_status.localeCompare(b.compliance_status) * dir;
      }
      const dateA = a.updated_at || a.created_at || '';
      const dateB = b.updated_at || b.created_at || '';
      return dateA.localeCompare(dateB) * dir;
    });
  }, [
    analyses,
    query,
    statusFilter,
    categoryFilter,
    criticalOnly,
    resubmissionOnly,
    sortField,
    sortDir,
  ]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'product' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 opacity-45" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
    );
  };

  const visibleIds = useMemo(() => filtered.map((item) => item.id), [filtered]);
  const selectedVisibleCount = useMemo(
    () => visibleIds.filter((id) => selectedIds.has(id)).length,
    [visibleIds, selectedIds]
  );
  const allVisibleSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;

  const toggleSelectOne = (id: string) => {
    setConfirmBulkDelete(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setConfirmBulkDelete(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const activeSelectedIds = useMemo(
    () => Array.from(selectedIds).filter((id) => analyses.some((a) => a.id === id)),
    [selectedIds, analyses]
  );

  const handleConfirmBulkDelete = async () => {
    if (!onBulkDelete || activeSelectedIds.length === 0 || isBulkBusy) return;
    setIsBulkBusy(true);
    try {
      await onBulkDelete(activeSelectedIds);
      setSelectedIds(new Set());
      setConfirmBulkDelete(false);
    } finally {
      setIsBulkBusy(false);
    }
  };

  const handleRunBulkExport = async () => {
    if (!onBulkExport || activeSelectedIds.length === 0 || isBulkBusy) return;
    setIsBulkBusy(true);
    try {
      await onBulkExport(activeSelectedIds);
    } finally {
      setIsBulkBusy(false);
    }
  };

  const hasActiveFilters =
    statusFilter !== 'All' ||
    categoryFilter !== 'All' ||
    criticalOnly ||
    resubmissionOnly ||
    query.trim().length > 0;

  return (
    <div className="space-y-7">
      <header className="relative overflow-hidden bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-8 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.18)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#DAE7C7]/45 to-transparent dark:from-emerald-900/25"
        />
        <div className="relative z-10 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
            <div>
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] type-sm font-medium mb-3">
                Saved Vetting Records
              </span>
              <h1 className="text-[var(--ink-primary)]">
                Vetting archive
              </h1>
              <p className="mt-2 type-body text-[var(--ink-muted)] max-w-[60ch]">
                Reopen saved label inspections, compare resubmissions, refine regulatory findings, or export official NAFDAC advisories.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportBackupFile(file);
                  if (importInputRef.current) importInputRef.current.value = '';
                }}
                className="hidden"
              />

              {analyses.length > 0 && (
                <button
                  type="button"
                  onClick={onExportBackup}
                  title="Download a JSON backup of all saved vetting records"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-page)] hover:bg-[var(--surface-subtle)] type-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export backup</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                title="Restore vetting records from a JSON backup file"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-page)] hover:bg-[var(--surface-subtle)] type-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import</span>
              </button>
            </div>
          </div>

          {/* Search & Rich Filter Bar */}
          <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[210px] max-w-xs">
              <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products, brands, files..."
                aria-label="Search saved analyses"
                className="w-full pl-10 pr-4 py-2 type-sm rounded-full border border-[var(--border-subtle)] bg-[var(--surface-page)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]"
              />
            </div>

            <div
              className="inline-flex p-1 rounded-full bg-[var(--surface-subtle)] border border-[var(--border-subtle)]"
              role="group"
              aria-label="Filter by compliance status"
            >
              {(['All', 'Non-Compliant', 'Compliant'] as StatusFilter[]).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-3 py-1 type-sm font-medium rounded-full transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                    statusFilter === status
                      ? 'bg-[var(--surface-sheet)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            {hasAnyHousehold && (
              <div
                className="inline-flex p-1 rounded-full bg-[var(--surface-subtle)] border border-[var(--border-subtle)]"
                role="group"
                aria-label="Filter by product category"
              >
                {(['All', 'Cosmetics', 'Household Products'] as CategoryFilter[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1 type-sm font-medium rounded-full transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                      categoryFilter === cat
                        ? 'bg-[var(--surface-sheet)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {cat === 'All' ? 'All types' : cat === 'Household Products' ? 'Household' : cat}
                  </button>
                ))}
              </div>
            )}

            {hasAnyCritical && (
              <button
                type="button"
                aria-pressed={criticalOnly}
                onClick={() => setCriticalOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border type-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  criticalOnly
                    ? 'bg-[var(--status-err-bg)] border-[var(--status-err-border)] text-[var(--status-err-ink)] font-semibold'
                    : 'bg-[var(--surface-page)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Critical only</span>
              </button>
            )}

            {hasAnyResubmission && (
              <button
                type="button"
                aria-pressed={resubmissionOnly}
                onClick={() => setResubmissionOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border type-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  resubmissionOnly
                    ? 'bg-[var(--accent-tint)] border-[var(--accent-primary)]/40 text-[var(--accent-ink)] font-semibold'
                    : 'bg-[var(--surface-page)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
                <span>Has re-submission</span>
              </button>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('All');
                  setCategoryFilter('All');
                  setCriticalOnly(false);
                  setResubmissionOnly(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 type-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Firebase Cloud Sync Status Strip */}
      <div className="px-5 py-3.5 rounded-2xl bg-[var(--surface-sheet)] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {cloudSyncError ? (
            <span className="w-8 h-8 rounded-full bg-[var(--status-err-bg)] text-[var(--status-err-ink)] flex items-center justify-center shrink-0">
              <CloudOff className="w-4 h-4" />
            </span>
          ) : firebaseUser ? (
            <span className="w-8 h-8 rounded-full bg-[var(--status-ok-bg)] text-[var(--status-ok-ink)] flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4" />
            </span>
          ) : (
            <span className="w-8 h-8 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4" />
            </span>
          )}
          <div className="min-w-0">
            <p className="type-sm font-semibold text-[var(--ink-primary)] truncate">
              {cloudSyncError
                ? 'Cloud sync needs attention'
                : firebaseUser
                ? `Google Cloud Sync active · ${firebaseUser.email || firebaseUser.displayName || 'Google Account'}`
                : 'Sign in with Google for automatic cloud sync'}
            </p>
            <p className="text-[12px] text-[var(--ink-muted)] truncate">
              {cloudSyncError
                ? cloudSyncError
                : firebaseUser
                ? `${cloudSyncedCount} ${cloudSyncedCount === 1 ? 'dossier' : 'dossiers'} & label artwork synced privately to your account${
                    cloudLastSyncedAt
                      ? ` · Updated ${new Date(cloudLastSyncedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : ''
                  }`
                : 'Sync your vetting archive, uploaded label artwork, officer notes, and Gazette bookmarks privately across devices.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {firebaseUser ? (
            <>
              <button
                type="button"
                onClick={onSyncCloud}
                disabled={isSyncingCloud}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white type-sm font-semibold transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                <span>{isSyncingCloud ? 'Syncing...' : 'Sync now'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenCloudSetup}
                className="px-3 py-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-page)] hover:bg-[var(--surface-subtle)] type-sm font-medium text-[var(--ink-secondary)] transition-colors cursor-pointer"
              >
                Account
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={!authReady || isSigningIn}
                onClick={onSignInGoogle}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white type-sm font-semibold transition-colors cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenCloudSetup}
                className="px-3 py-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-page)] hover:bg-[var(--surface-subtle)] type-sm font-medium text-[var(--ink-secondary)] transition-colors cursor-pointer"
              >
                Details
              </button>
            </>
          )}
        </div>
      </div>

      {!loading && analyses.length === 0 && localBackupCount > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-[var(--accent-tint)]/65 border border-[var(--accent-primary)]/30 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="type-body font-semibold text-[var(--ink-primary)]">
              {firebaseUser
                ? `${localBackupCount} local browser ${localBackupCount === 1 ? 'dossier' : 'dossiers'} available to import`
                : `${localBackupCount} saved ${localBackupCount === 1 ? 'dossier' : 'dossiers'} available in this browser`}
            </p>
            <p className="type-sm text-[var(--ink-secondary)] mt-0.5">
              {firebaseUser
                ? 'Import your cached browser dossiers into your signed-in Google Cloud archive in one click.'
                : 'Restore your browser backup to this session archive, or sign in with Google for automatic cloud sync.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onRestoreLocalBackup}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white type-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              {firebaseUser ? 'Import' : 'Restore'} {localBackupCount}{' '}
              {localBackupCount === 1 ? 'dossier' : 'dossiers'}
            </span>
          </button>
        </div>
      )}

      {/* Multi-Select Bulk Action Bar */}
      {activeSelectedIds.length > 0 && (
        <div
          role="region"
          aria-label="Bulk dossier actions"
          className="px-5 py-3 rounded-2xl bg-[var(--accent-tint)]/80 border border-[var(--accent-primary)]/35 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <span className="type-sm font-semibold text-[var(--accent-ink)] tabular-nums">
              {activeSelectedIds.length}{' '}
              {activeSelectedIds.length === 1 ? 'dossier' : 'dossiers'} selected
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedIds(new Set());
                setConfirmBulkDelete(false);
              }}
              className="type-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline underline-offset-4 cursor-pointer"
            >
              Clear selection
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onBulkExport && (
              <button
                type="button"
                disabled={isBulkBusy}
                onClick={() => void handleRunBulkExport()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--surface-sheet)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50 text-[var(--ink-primary)] type-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export selected JSON</span>
              </button>
            )}

            {onBulkDelete &&
              (confirmBulkDelete ? (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isBulkBusy}
                    onClick={() => void handleConfirmBulkDelete()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--status-err-ink)] text-white type-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {isBulkBusy
                        ? 'Deleting...'
                        : `Confirm delete (${activeSelectedIds.length})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={isBulkBusy}
                    onClick={() => setConfirmBulkDelete(false)}
                    className="px-3 py-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-sheet)] text-[var(--ink-secondary)] type-sm font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isBulkBusy}
                  onClick={() => setConfirmBulkDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--status-err-bg)] border border-[var(--status-err-border)] text-[var(--status-err-ink)] hover:brightness-95 type-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete selected</span>
                </button>
              ))}
          </div>
        </div>
      )}

      <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl overflow-hidden shadow-[0_14px_34px_-26px_rgba(8,72,45,0.16)]">
        {loading ? (
          <div className="divide-y divide-[var(--border-subtle)]">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="px-6 py-5 flex items-center justify-between animate-pulse">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-lg bg-[var(--surface-subtle)]" />
                  <div className="h-4 bg-[var(--surface-subtle)] rounded-full w-52" />
                </div>
                <div className="h-4 bg-[var(--surface-subtle)] rounded-full w-28" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <span className="w-12 h-12 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] inline-flex items-center justify-center mb-4">
              <Clock className="w-5 h-5" />
            </span>
            <h2 className="font-display-tight font-bold text-[var(--ink-primary)]">
              {analyses.length === 0 ? 'No saved vetting reports yet' : 'No matching reports'}
            </h2>
            <p className="mt-2 type-body text-[var(--ink-muted)] max-w-[54ch] mx-auto">
              {analyses.length === 0
                ? 'Every product label you inspect is archived here so you can refine findings or print official advisories.'
                : 'Adjust your search keyword or active filters to view other archived inspections.'}
            </p>
            {analyses.length === 0 && (
              <div className="mt-6 inline-flex items-center justify-center rounded-full border-[1.6px] border-dashed border-[var(--accent-primary)]/70 p-[5px]">
                <button
                  type="button"
                  onClick={onNewInspection}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white type-body font-semibold transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-sheet)]"
                >
                  <FileSearch className="w-4 h-4" />
                  <span>Vet first label</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] type-sm font-semibold text-[var(--ink-muted)] bg-[var(--surface-subtle)]/70">
                  <th className="py-3.5 pl-5 pr-2 w-10">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      aria-label="Select all visible dossiers"
                      className="w-4 h-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                    />
                  </th>
                  <th className="py-3.5 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('product')}
                      className="inline-flex items-center gap-1.5 hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      <span>Product</span>
                      {renderSortIcon('product')}
                    </button>
                  </th>
                  <th className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('findings')}
                      className="inline-flex items-center gap-1.5 hover:text-[var(--ink-primary)] cursor-pointer ml-auto"
                    >
                      <span>Findings</span>
                      {renderSortIcon('findings')}
                    </button>
                  </th>
                  <th className="py-3.5 px-5">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1.5 hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      <span>Assessment</span>
                      {renderSortIcon('status')}
                    </button>
                  </th>
                  <th className="py-3.5 px-5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('date')}
                      className="inline-flex items-center gap-1.5 hover:text-[var(--ink-primary)] cursor-pointer ml-auto"
                    >
                      <span>Date vetted</span>
                      {renderSortIcon('date')}
                    </button>
                  </th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] type-body">
                {filtered.map((item) => {
                  const isCompliant = item.compliance_status === 'Compliant';
                  const isConfirming = confirmDeleteId === item.id;
                  const isSelected = selectedIds.has(item.id);
                  const criticalCount = item.critical_count ?? 0;
                  const dateLabel = new Date(item.updated_at || item.created_at).toLocaleDateString(
                    undefined,
                    {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    }
                  );

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors duration-150 ${
                        isSelected
                          ? 'bg-[var(--accent-tint)]/35'
                          : 'hover:bg-[var(--surface-page)]/85'
                      }`}
                    >
                      <td className="py-3.5 pl-5 pr-2 align-middle">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOne(item.id)}
                          aria-label={`Select ${item.product_name}`}
                          className="w-4 h-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                        />
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenAnalysis(item.id)}
                          className="flex items-center gap-3.5 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-lg"
                        >
                          <ArchiveThumbnail item={item} authKey={authKey} />
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-ink)] transition-colors duration-150 truncate max-w-xs sm:max-w-sm">
                              {item.product_name}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[12px] text-[var(--ink-muted)]">
                              {item.product_category === 'Household Products' && (
                                <span className="font-medium text-[var(--ink-secondary)]">
                                  Household
                                </span>
                              )}
                              {item.file_name && (
                                <span className="truncate max-w-[200px]">{item.file_name}</span>
                              )}
                              {criticalCount > 0 && (
                                <span className="inline-flex items-center gap-0.5 font-semibold text-[var(--status-err-ink)]">
                                  · {criticalCount} critical
                                </span>
                              )}
                              {item.has_resubmission && (
                                <span className="inline-flex items-center gap-0.5 font-semibold text-[var(--accent-ink)]">
                                  · Re-submitted
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums text-[var(--ink-primary)]">
                        {item.issues_count}
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full type-sm font-semibold ${
                            isCompliant
                              ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok-ink)]'
                              : 'bg-[var(--status-err-bg)] text-[var(--status-err-ink)]'
                          }`}
                        >
                          {isCompliant ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{item.compliance_status}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right type-sm tabular-nums text-[var(--ink-muted)] whitespace-nowrap">
                        {dateLabel}
                      </td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-2 type-sm">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteAnalysis(item.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-3.5 py-1 rounded-full bg-[var(--status-err-ink)] text-white font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--status-err-ink)]"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-3.5 py-1 rounded-full border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => onOpenAnalysis(item.id)}
                              className="px-3.5 py-1 rounded-full bg-[var(--accent-tint)]/75 hover:bg-[var(--accent-tint)] type-sm font-semibold text-[var(--accent-ink)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              aria-label={`Delete ${item.product_name}`}
                              className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--status-err-ink)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
