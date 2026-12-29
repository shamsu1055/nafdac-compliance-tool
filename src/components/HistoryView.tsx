import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Download,
  FileSearch,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import type { AnalysisSummary } from '../../shared/types.ts';

interface HistoryViewProps {
  analyses: AnalysisSummary[];
  loading: boolean;
  localBackupCount: number;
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
  onNewInspection: () => void;
  onExportBackup: () => void;
  onImportBackupFile: (file: File) => void;
  onRestoreLocalBackup: () => void;
}

type StatusFilter = 'All' | 'Non-Compliant' | 'Compliant';

export const HistoryView: React.FC<HistoryViewProps> = ({
  analyses,
  loading,
  localBackupCount,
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
  onNewInspection,
  onExportBackup,
  onImportBackupFile,
  onRestoreLocalBackup,
}) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return analyses.filter((item) => {
      if (statusFilter !== 'All' && item.compliance_status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.product_name.toLowerCase().includes(q) ||
        item.brand_name.toLowerCase().includes(q) ||
        item.file_name.toLowerCase().includes(q)
      );
    });
  }, [analyses, query, statusFilter]);

  return (
    <div className="space-y-8">
      <header className="relative overflow-hidden bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-8 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.18)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#DAE7C7]/45 to-transparent dark:from-emerald-900/25"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] type-sm font-medium mb-3">
              Saved Vetting Records
            </span>
            <h1 className="text-[var(--ink-primary)]">
              Vetting archive
            </h1>
            <p className="mt-2 type-body text-[var(--ink-muted)] max-w-[60ch]">
              Reopen saved label inspections, refine regulatory findings, or export official NAFDAC advisories.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products or files..."
                aria-label="Search saved analyses"
                className="w-60 sm:w-72 pl-10.5 pr-4 py-2 type-sm rounded-full border border-[var(--border-subtle)] bg-[var(--surface-page)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]"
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
                  className={`px-3.5 py-1.5 type-sm font-medium rounded-full transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                    statusFilter === status
                      ? 'bg-[var(--surface-sheet)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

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

            <div className="inline-flex items-center gap-2">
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
                ? `${cloudSyncedCount} ${cloudSyncedCount === 1 ? 'dossier' : 'dossiers'} & label artwork synced${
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
              {localBackupCount} saved {localBackupCount === 1 ? 'dossier' : 'dossiers'} available in this browser
            </p>
            <p className="type-sm text-[var(--ink-secondary)] mt-0.5">
              The cloud server restarted while idle. Restore your browser backup back to the archive in one click.
            </p>
          </div>
          <button
            type="button"
            onClick={onRestoreLocalBackup}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white type-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore {localBackupCount} {localBackupCount === 1 ? 'dossier' : 'dossiers'}</span>
          </button>
        </div>
      )}

      <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl overflow-hidden shadow-[0_14px_34px_-26px_rgba(8,72,45,0.16)]">
        {loading ? (
          <div className="divide-y divide-[var(--border-subtle)]">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="px-6 py-5 flex items-center justify-between animate-pulse">
                <div className="h-4 bg-[var(--surface-subtle)] rounded-full w-52" />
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
                : 'Adjust your search keyword or status filter to view other archived inspections.'}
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
                  <th className="py-3.5 px-6">Product</th>
                  <th className="py-3.5 px-4 text-right">Findings</th>
                  <th className="py-3.5 px-5">Assessment</th>
                  <th className="py-3.5 px-5 text-right">Date vetted</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] type-body">
                {filtered.map((item) => {
                  const isCompliant = item.compliance_status === 'Compliant';
                  const isConfirming = confirmDeleteId === item.id;
                  const dateLabel = new Date(item.updated_at || item.created_at).toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  });

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-[var(--surface-page)]/85 transition-colors duration-150"
                    >
                      <td className="py-4 px-6">
                        <button
                          type="button"
                          onClick={() => onOpenAnalysis(item.id)}
                          className="text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-xs"
                        >
                          <p className="font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-ink)] transition-colors duration-150">
                            {item.product_name}
                          </p>
                          {item.file_name && (
                            <p className="type-sm text-[var(--ink-muted)] truncate max-w-sm mt-0.5">
                              {item.file_name}
                            </p>
                          )}
                        </button>
                      </td>
                      <td className="py-4 px-4 text-right tabular-nums text-[var(--ink-primary)]">
                        {item.issues_count}
                      </td>
                      <td className="py-4 px-5 whitespace-nowrap">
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
                      <td className="py-4 px-5 text-right type-sm tabular-nums text-[var(--ink-muted)] whitespace-nowrap">
                        {dateLabel}
                      </td>
                      <td className="py-4 px-6 text-right whitespace-nowrap">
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
