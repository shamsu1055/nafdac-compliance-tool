import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileDiff,
  Loader2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type { ComplianceAnalysis } from '../../shared/types.ts';
import { optionalAuthFetch } from '../firebase.ts';
import { useAuthenticatedAssetUrl } from '../utils/artworkBlob.ts';
import { optimizeLabelFile } from '../utils/imageCompress.ts';

interface ResubmissionDiffModalProps {
  analysis: ComplianceAnalysis;
  originalArtworkUrl: string | null;
  onUpdatedAnalysis: (updated: ComplianceAnalysis) => void;
  onSelectRegulation: (section: string) => void;
  onClose: () => void;
}

const MAX_FILES = 4;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);

export const ResubmissionDiffModal: React.FC<ResubmissionDiffModalProps> = ({
  analysis,
  originalArtworkUrl,
  onUpdatedAnalysis,
  onSelectRegulation,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [revisedFiles, setRevisedFiles] = useState<File[]>([]);
  const [revisedPreviewUrl, setRevisedPreviewUrl] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const latest = analysis.latest_resubmission || null;
  const storedRevisedUrl = latest?.has_revised_artwork
    ? `/api/analyses/${encodeURIComponent(analysis.id)}/resubmission-artwork?t=${encodeURIComponent(latest.checked_at)}`
    : null;
  const { resolvedUrl: resolvedStoredRevisedUrl } = useAuthenticatedAssetUrl(storedRevisedUrl);
  const displayedRevisedUrl = revisedPreviewUrl || resolvedStoredRevisedUrl;

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isChecking) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [isChecking, onClose]);

  useEffect(() => {
    if (revisedFiles.length === 0) {
      setRevisedPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(revisedFiles[0]);
    setRevisedPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [revisedFiles]);

  const handlePickFiles = async (list: FileList | null) => {
    setError(null);
    if (!list || list.length === 0) return;
    const picked = Array.from(list).slice(0, MAX_FILES);
    for (const f of picked) {
      if (!ACCEPTED_TYPES.has(f.type)) {
        setError('Unsupported format. Upload PNG, JPG, WEBP images, or a PDF.');
        return;
      }
      if (f.size > MAX_FILE_SIZE) {
        setError(`"${f.name}" exceeds the 10 MB limit.`);
        return;
      }
    }
    const optimized = await Promise.all(picked.map((f) => optimizeLabelFile(f)));
    setRevisedFiles(optimized);
  };

  const handleVerify = async () => {
    if (revisedFiles.length === 0) return;
    setIsChecking(true);
    setError(null);
    try {
      const formData = new FormData();
      revisedFiles.forEach((f) => formData.append('files', f));
      const res = await optionalAuthFetch(
        `/api/analyses/${encodeURIComponent(analysis.id)}/resubmission`,
        {
          method: 'POST',
          body: formData,
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not verify revised artwork.');
      }
      onUpdatedAnalysis(data as ComplianceAnalysis);
      setRevisedFiles([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-submission check failed.');
    } finally {
      setIsChecking(false);
    }
  };

  const modal = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Verify revised label artwork"
    >
      <div
        className="fixed inset-0 bg-[#050C09]/78 backdrop-blur-xs modal-backdrop-in"
        onClick={() => !isChecking && onClose()}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-5xl max-h-[90vh] flex flex-col bg-[var(--surface-sheet)] border border-[var(--border-strong)] rounded-2xl shadow-2xl overflow-hidden modal-panel-in">
        {/* Header */}
        <div className="px-6 py-4.5 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)]/75 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
              <FileDiff className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display-tight font-bold text-[var(--ink-primary)] truncate">
                Side-by-side re-submission diff
              </h2>
              <p className="type-sm text-[var(--ink-muted)] truncate">
                {analysis.product_name} · Comparing against {analysis.issues.length} original{' '}
                {analysis.issues.length === 1 ? 'finding' : 'findings'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isChecking}
            onClick={onClose}
            aria-label="Close re-submission diff"
            className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] disabled:opacity-40 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3.5 rounded-xl bg-[var(--status-err-bg)] border border-[var(--status-err-border)] text-[var(--status-err-ink)] type-sm font-medium">
              {error}
            </div>
          )}

          {/* Side-by-Side Before vs. After Visual Stage */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Before */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-4 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="type-sm font-semibold text-[var(--ink-secondary)]">
                  Original artwork (Before)
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--status-err-bg)] text-[var(--status-err-ink)] text-[12px] font-semibold">
                  {analysis.issues.length} findings
                </span>
              </div>
              <div className="flex-1 min-h-[210px] rounded-lg bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] flex items-center justify-center p-3">
                {originalArtworkUrl && analysis.file_mime !== 'application/pdf' ? (
                  <img
                    src={originalArtworkUrl}
                    alt="Original submitted label"
                    className="max-h-60 object-contain rounded-md"
                  />
                ) : (
                  <p className="type-sm text-[var(--ink-muted)] text-center px-4">
                    {analysis.file_name || 'Original label proof'}
                  </p>
                )}
              </div>
            </div>

            {/* After */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-4 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="type-sm font-semibold text-[var(--ink-secondary)]">
                  Revised artwork (After)
                </span>
                <button
                  type="button"
                  disabled={isChecking}
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-sheet)] hover:bg-[var(--surface-subtle)] text-[var(--accent-ink)] text-[12px] font-semibold transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{displayedRevisedUrl ? 'Choose new file' : 'Upload revised'}</span>
                </button>
              </div>

              <input
                ref={inputRef}
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.webp,.pdf"
                onChange={(e) => {
                  void handlePickFiles(e.target.files);
                  if (inputRef.current) inputRef.current.value = '';
                }}
                className="hidden"
              />

              {displayedRevisedUrl ? (
                <div className="flex-1 min-h-[210px] rounded-lg bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] flex flex-col items-center justify-center p-3">
                  <img
                    src={displayedRevisedUrl}
                    alt="Revised label artwork"
                    className="max-h-60 object-contain rounded-md"
                  />
                  {revisedFiles.length > 1 && (
                    <p className="mt-2 text-[12px] font-medium text-[var(--accent-ink)]">
                      +{revisedFiles.length - 1} additional revised panel(s) staged
                    </p>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex-1 min-h-[210px] rounded-lg border-[1.75px] border-dashed border-[var(--accent-primary)]/45 bg-[var(--surface-sheet)] hover:bg-[var(--accent-tint)]/35 flex flex-col items-center justify-center p-5 text-center transition-colors cursor-pointer"
                >
                  <Upload className="w-6 h-6 text-[var(--accent-ink)] mb-2" />
                  <p className="type-body font-semibold text-[var(--ink-primary)]">
                    Drop or select revised label artwork
                  </p>
                  <p className="type-sm text-[var(--ink-muted)] mt-1">
                    Up to 4 panels (PNG, JPG, WEBP, or PDF)
                  </p>
                </button>
              )}
            </div>
          </div>

          {/* Action bar to run diff */}
          {revisedFiles.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[var(--accent-tint)]/55 border border-[var(--accent-primary)]/30">
              <p className="type-sm font-medium text-[var(--ink-primary)]">
                Ready to compare <strong>{revisedFiles[0].name}</strong>
                {revisedFiles.length > 1 ? ` (+${revisedFiles.length - 1} more)` : ''} against all{' '}
                {analysis.issues.length} original findings.
              </p>
              <button
                type="button"
                disabled={isChecking}
                onClick={handleVerify}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white type-sm font-semibold transition-colors cursor-pointer"
              >
                {isChecking ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Comparing artwork...</span>
                  </>
                ) : (
                  <>
                    <span>Verify corrections</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}

          {/* Structured Verification Result */}
          {latest && (
            <div className="space-y-5 pt-2 border-t border-[var(--border-subtle)]">
              <div
                className={`p-5 rounded-xl border flex flex-wrap items-start justify-between gap-4 ${
                  latest.overall_verdict === 'Ready for Approval'
                    ? 'bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok-ink)]'
                    : 'bg-[var(--status-warn-bg)] border-[var(--status-warn-border)] text-[var(--status-warn-ink)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-display-tight type-heading font-bold">
                    {latest.overall_verdict === 'Ready for Approval' ? (
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 shrink-0" />
                    )}
                    <span>{latest.overall_verdict}</span>
                  </div>
                  <p className="mt-1.5 type-body text-[var(--ink-primary)]">{latest.summary}</p>
                </div>
                <span className="type-sm opacity-80 tabular-nums shrink-0">
                  Checked {new Date(latest.checked_at).toLocaleString()}
                </span>
              </div>

              {/* Original Findings Checklist */}
              <div>
                <h3 className="font-display-tight font-bold text-[var(--ink-primary)] mb-3">
                  Original findings verification
                </h3>
                <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] overflow-hidden">
                  {latest.item_verdicts.map((item, i) => {
                    const isResolved = item.status === 'Resolved';
                    const isPartial = item.status === 'Partially Resolved';
                    return (
                      <div key={i} className="p-4 flex items-start gap-3.5">
                        <span className="mt-0.5 shrink-0">
                          {isResolved ? (
                            <CheckCircle2 className="w-5 h-5 text-[var(--status-ok-ink)]" />
                          ) : isPartial ? (
                            <AlertTriangle className="w-5 h-5 text-[var(--status-warn-ink)]" />
                          ) : (
                            <XCircle className="w-5 h-5 text-[var(--status-err-ink)]" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[12px] font-semibold ${
                                isResolved
                                  ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok-ink)]'
                                  : isPartial
                                  ? 'bg-[var(--status-warn-bg)] text-[var(--status-warn-ink)]'
                                  : 'bg-[var(--status-err-bg)] text-[var(--status-err-ink)]'
                              }`}
                            >
                              {item.status}
                            </span>
                            <p className="type-body font-medium text-[var(--ink-primary)]">
                              {item.original_issue}
                            </p>
                          </div>
                          <p className="mt-1 type-sm text-[var(--ink-secondary)]">
                            {item.evidence}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Newly Introduced Issues */}
              {latest.new_issues.length > 0 && (
                <div>
                  <h3 className="font-display-tight font-bold text-[var(--status-err-ink)] mb-3">
                    New issues spotted in revised artwork ({latest.new_issues.length})
                  </h3>
                  <div className="space-y-2.5">
                    {latest.new_issues.map((ni, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-xl bg-[var(--status-err-bg)]/60 border border-[var(--status-err-border)] flex flex-wrap items-start justify-between gap-3"
                      >
                        <p className="type-body text-[var(--ink-primary)] flex-1">{ni.description}</p>
                        <button
                          type="button"
                          onClick={() => onSelectRegulation(ni.regulation_cited)}
                          className="type-sm font-semibold text-[var(--accent-ink)] hover:underline underline-offset-4 shrink-0 cursor-pointer"
                        >
                          {ni.severity} · {ni.regulation_cited}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
