import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Columns2,
  FileDiff,
  Loader2,
  MoveHorizontal,
  SlidersHorizontal,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type { ComplianceAnalysis } from '../../shared/types.ts';
import { optionalAuthFetch } from '../firebase.ts';
import { useAuthenticatedArtworkPanels } from '../utils/artworkBlob.ts';
import { optimizeLabelFile } from '../utils/imageCompress.ts';
import {
  extractClipboardMediaFiles,
  renderPdfFileToImages,
  usePdfPreviewImage,
} from '../utils/pdfRender.ts';

export interface DiffOriginalPanel {
  src: string;
  mimeType: string;
  label: string;
}

interface ResubmissionDiffModalProps {
  analysis: ComplianceAnalysis;
  originalArtworkUrl: string | null;
  originalPanels?: DiffOriginalPanel[];
  authKey?: string | null;
  onUpdatedAnalysis: (updated: ComplianceAnalysis) => void;
  onSelectRegulation: (section: string) => void;
  onClose: () => void;
}

const MAX_FILES = 4;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);

type CompareMode = 'side-by-side' | 'wipe';

export const ResubmissionDiffModal: React.FC<ResubmissionDiffModalProps> = ({
  analysis,
  originalArtworkUrl,
  originalPanels = [],
  authKey,
  onUpdatedAnalysis,
  onSelectRegulation,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wipeStageRef = useRef<HTMLDivElement | null>(null);

  const [revisedFiles, setRevisedFiles] = useState<File[]>([]);
  const [revisedPreviewUrls, setRevisedPreviewUrls] = useState<string[]>([]);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [compareMode, setCompareMode] = useState<CompareMode>('side-by-side');
  const [activeOrigIndex, setActiveOrigIndex] = useState(0);
  const [activeRevIndex, setActiveRevIndex] = useState(0);
  const [wipePercent, setWipePercent] = useState(50);
  const [isDraggingWipe, setIsDraggingWipe] = useState(false);

  const latest = analysis.latest_resubmission || null;

  // Build normalized list of original panels
  const normalizedOriginalPanels = useMemo<DiffOriginalPanel[]>(() => {
    if (originalPanels.length > 0) return originalPanels;
    if (originalArtworkUrl) {
      return [
        {
          src: originalArtworkUrl,
          mimeType: analysis.file_mime || 'image/png',
          label: 'Panel 1',
        },
      ];
    }
    return [];
  }, [originalPanels, originalArtworkUrl, analysis.file_mime]);

  // Build stored revised panel URLs (supports 1..4 stored panels)
  const rawStoredRevisedPanels = useMemo(() => {
    if (!latest?.has_revised_artwork) return [];
    const count = Math.max(1, Math.min(4, latest.revised_artwork_count || 1));
    const mimes = latest.revised_artwork_mimes || [];
    const bust = encodeURIComponent(latest.checked_at);
    return Array.from({ length: count }, (_, idx) => ({
      src:
        idx === 0
          ? `/api/analyses/${encodeURIComponent(analysis.id)}/resubmission-artwork?t=${bust}`
          : `/api/analyses/${encodeURIComponent(analysis.id)}/resubmission-artworks/${idx}?t=${bust}`,
      mimeType: mimes[idx] || 'image/jpeg',
      label: idx === 0 ? 'Revised 1' : `Revised ${idx + 1}`,
    }));
  }, [analysis.id, latest]);

  const resolvedStoredRevisedPanels = useAuthenticatedArtworkPanels(rawStoredRevisedPanels, authKey);

  // Active revised panels: newly staged local files take precedence over stored panels
  const activeRevisedPanels = useMemo(() => {
    if (revisedFiles.length > 0 && revisedPreviewUrls.length > 0) {
      return revisedFiles.map((f, idx) => ({
        src: revisedPreviewUrls[idx] || null,
        mimeType: f.type || 'image/jpeg',
        label: revisedFiles.length === 1 ? 'Revised artwork' : `Revised ${idx + 1}`,
      }));
    }
    return resolvedStoredRevisedPanels.map((p) => ({
      src: p.resolvedSrc,
      mimeType: p.mimeType,
      label: p.label,
    }));
  }, [revisedFiles, revisedPreviewUrls, resolvedStoredRevisedPanels]);

  useEffect(() => {
    if (activeOrigIndex >= normalizedOriginalPanels.length && normalizedOriginalPanels.length > 0) {
      setActiveOrigIndex(0);
    }
  }, [activeOrigIndex, normalizedOriginalPanels.length]);

  useEffect(() => {
    if (activeRevIndex >= activeRevisedPanels.length && activeRevisedPanels.length > 0) {
      setActiveRevIndex(0);
    }
  }, [activeRevIndex, activeRevisedPanels.length]);

  const currentOrig = normalizedOriginalPanels[activeOrigIndex] || normalizedOriginalPanels[0] || null;
  const currentRev = activeRevisedPanels[activeRevIndex] || activeRevisedPanels[0] || null;

  const { resolvedImageUrl: displayedOriginalUrl } = usePdfPreviewImage(
    currentOrig?.src || null,
    currentOrig?.mimeType || analysis.file_mime || 'image/png'
  );
  const { resolvedImageUrl: displayedRevisedUrl } = usePdfPreviewImage(
    currentRev?.src || null,
    currentRev?.mimeType || 'image/jpeg'
  );

  const canUseWipe = Boolean(displayedOriginalUrl && displayedRevisedUrl);
  const effectiveMode: CompareMode = compareMode === 'wipe' && canUseWipe ? 'wipe' : 'side-by-side';

  const handlePickFiles = async (list: FileList | File[] | null) => {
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
    let slots = MAX_FILES;
    const processed: File[] = [];
    for (const f of picked) {
      if (slots <= 0) break;
      if (f.type === 'application/pdf') {
        const pages = await renderPdfFileToImages(f, slots);
        for (const p of pages) {
          if (slots <= 0) break;
          processed.push(p);
          slots--;
        }
      } else {
        processed.push(await optimizeLabelFile(f));
        slots--;
      }
    }
    setRevisedFiles(processed);
    setActiveRevIndex(0);
  };

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isChecking) onClose();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isChecking) return;
      const pasted = extractClipboardMediaFiles(e);
      if (pasted.length === 0) return;
      e.preventDefault();
      void handlePickFiles(pasted);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, [isChecking, onClose]);

  useEffect(() => {
    if (revisedFiles.length === 0) {
      setRevisedPreviewUrls([]);
      return;
    }
    const urls = revisedFiles.map((f) => URL.createObjectURL(f));
    setRevisedPreviewUrls(urls);
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [revisedFiles]);

  const updateWipeFromClientX = (clientX: number) => {
    const el = wipeStageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setWipePercent(Math.max(4, Math.min(96, Math.round(pct * 10) / 10)));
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
      setActiveRevIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-submission check failed.');
    } finally {
      setIsChecking(false);
    }
  };

  const maxPanelCount = Math.max(normalizedOriginalPanels.length, activeRevisedPanels.length);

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
                Re-submission artwork diff
              </h2>
              <p className="type-sm text-[var(--ink-muted)] truncate">
                {analysis.product_name} · Comparing against {analysis.issues.length} original{' '}
                {analysis.issues.length === 1 ? 'finding' : 'findings'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* View Mode Toggle: Side-by-Side vs. Wipe Slider */}
            {canUseWipe && (
              <div
                className="inline-flex items-center rounded-full p-0.5 bg-[var(--surface-sheet)] border border-[var(--border-subtle)]"
                role="tablist"
                aria-label="Comparison view mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveMode === 'side-by-side'}
                  onClick={() => setCompareMode('side-by-side')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
                    effectiveMode === 'side-by-side'
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Side-by-side</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveMode === 'wipe'}
                  onClick={() => setCompareMode('wipe')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
                    effectiveMode === 'wipe'
                      ? 'bg-[var(--accent-primary)] text-white'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Wipe slider</span>
                </button>
              </div>
            )}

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
        </div>

        {/* Hidden file input (accessible in both side-by-side and wipe modes) */}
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3.5 rounded-xl bg-[var(--status-err-bg)] border border-[var(--status-err-border)] text-[var(--status-err-ink)] type-sm font-medium">
              {error}
            </div>
          )}

          {/* Synchronized Multi-Panel Selector Strip (when either Before or After has 2+ panels) */}
          {maxPanelCount > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[var(--surface-page)] border border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] font-semibold text-[var(--ink-muted)] mr-1">
                  Panel view:
                </span>
                {Array.from({ length: maxPanelCount }, (_, idx) => {
                  const label =
                    normalizedOriginalPanels[idx]?.label ||
                    activeRevisedPanels[idx]?.label ||
                    `Panel ${idx + 1}`;
                  const isActive = activeOrigIndex === idx || activeRevIndex === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (idx < normalizedOriginalPanels.length) setActiveOrigIndex(idx);
                        if (idx < activeRevisedPanels.length) setActiveRevIndex(idx);
                      }}
                      className={`px-3 py-1 rounded-full text-[12px] font-semibold border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[var(--accent-tint)] border-[var(--accent-primary)]/45 text-[var(--accent-ink)]'
                          : 'bg-[var(--surface-sheet)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <span className="text-[12px] text-[var(--ink-muted)] tabular-nums">
                {normalizedOriginalPanels.length} original · {activeRevisedPanels.length} revised
              </span>
            </div>
          )}

          {/* Visual Comparison Stage: Interactive Wipe Slider OR Side-by-Side */}
          {effectiveMode === 'wipe' && displayedOriginalUrl && displayedRevisedUrl ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--ink-secondary)]">
                  <span>Drag handle to compare Before &amp; After</span>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-muted)] text-[11px] tabular-nums">
                    {Math.round(wipePercent)}% split
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isChecking}
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-sheet)] hover:bg-[var(--surface-subtle)] text-[var(--accent-ink)] text-[12px] font-semibold transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Replace revised</span>
                </button>
              </div>

              <div
                ref={wipeStageRef}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setIsDraggingWipe(true);
                  updateWipeFromClientX(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (!isDraggingWipe) return;
                  updateWipeFromClientX(e.clientX);
                }}
                onPointerUp={(e) => {
                  if (isDraggingWipe) {
                    setIsDraggingWipe(false);
                    try {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                  }
                }}
                onPointerCancel={() => setIsDraggingWipe(false)}
                className="relative h-[340px] sm:h-[400px] w-full rounded-xl bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] overflow-hidden select-none touch-none cursor-ew-resize"
              >
                {/* AFTER layer (full underneath, visible on the right of the divider) */}
                <img
                  src={displayedRevisedUrl}
                  alt="Revised label artwork (After)"
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-contain p-3 pointer-events-none"
                />

                {/* BEFORE layer (clipped to left portion 0..wipePercent%) */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - wipePercent}% 0 0)` }}
                >
                  <img
                    src={displayedOriginalUrl}
                    alt="Original label artwork (Before)"
                    draggable={false}
                    className="w-full h-full object-contain p-3"
                  />
                </div>

                {/* Corner Labels */}
                <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[#0B1612]/80 text-white text-[11px] font-semibold tracking-wide pointer-events-none">
                  BEFORE · {currentOrig?.label || 'Original'}
                </span>
                <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-[#08482D]/90 text-[#F5F8EF] text-[11px] font-semibold tracking-wide pointer-events-none">
                  AFTER · {currentRev?.label || 'Revised'}
                </span>

                {/* Vertical Wipe Divider & Draggable Handle */}
                <div
                  className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.55)] pointer-events-none"
                  style={{ left: `${wipePercent}%` }}
                >
                  <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-[#08482D] text-white border-2 border-white shadow-lg flex items-center justify-center">
                    <MoveHorizontal className="w-4 h-4" />
                  </div>
                </div>
              </div>

              {/* Accessible keyboard/fine-tune slider */}
              <div className="flex items-center gap-3 px-1">
                <span className="text-[11.5px] font-semibold text-[var(--ink-muted)] shrink-0">
                  Original
                </span>
                <input
                  type="range"
                  min={4}
                  max={96}
                  step={1}
                  value={Math.round(wipePercent)}
                  onChange={(e) => setWipePercent(Number(e.target.value))}
                  aria-label="Before and After wipe position"
                  className="flex-1 accent-[var(--accent-primary)] cursor-pointer"
                />
                <span className="text-[11.5px] font-semibold text-[var(--accent-ink)] shrink-0">
                  Revised
                </span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Before */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-4 flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="type-sm font-semibold text-[var(--ink-secondary)]">
                    Original artwork (Before)
                    {normalizedOriginalPanels.length > 1 && currentOrig
                      ? ` · ${currentOrig.label}`
                      : ''}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--status-err-bg)] text-[var(--status-err-ink)] text-[12px] font-semibold">
                    {analysis.issues.length} findings
                  </span>
                </div>
                <div className="flex-1 min-h-[220px] rounded-lg bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] flex items-center justify-center p-3">
                  {displayedOriginalUrl ? (
                    <img
                      src={displayedOriginalUrl}
                      alt="Original submitted label"
                      className="max-h-64 object-contain rounded-md"
                    />
                  ) : (
                    <p className="type-sm text-[var(--ink-muted)] text-center px-4">
                      {analysis.file_name || 'Original label proof'}
                    </p>
                  )}
                </div>
                {normalizedOriginalPanels.length > 1 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {normalizedOriginalPanels.map((p, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveOrigIndex(idx)}
                        className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold border transition-colors cursor-pointer ${
                          idx === activeOrigIndex
                            ? 'bg-[var(--accent-tint)] border-[var(--accent-primary)]/45 text-[var(--accent-ink)]'
                            : 'bg-[var(--surface-sheet)] border-[var(--border-subtle)] text-[var(--ink-muted)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* After */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-4 flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="type-sm font-semibold text-[var(--ink-secondary)]">
                    Revised artwork (After)
                    {activeRevisedPanels.length > 1 && currentRev ? ` · ${currentRev.label}` : ''}
                  </span>
                  <button
                    type="button"
                    disabled={isChecking}
                    onClick={() => inputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-sheet)] hover:bg-[var(--surface-subtle)] text-[var(--accent-ink)] text-[12px] font-semibold transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{displayedRevisedUrl ? 'Choose new files' : 'Upload revised'}</span>
                  </button>
                </div>

                {displayedRevisedUrl ? (
                  <div className="flex-1 min-h-[220px] rounded-lg bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] flex flex-col items-center justify-center p-3">
                    <img
                      src={displayedRevisedUrl}
                      alt="Revised label artwork"
                      className="max-h-64 object-contain rounded-md"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    className="flex-1 min-h-[220px] rounded-lg border-[1.75px] border-dashed border-[var(--accent-primary)]/45 bg-[var(--surface-sheet)] hover:bg-[var(--accent-tint)]/35 flex flex-col items-center justify-center p-5 text-center transition-colors cursor-pointer"
                  >
                    <Upload className="w-6 h-6 text-[var(--accent-ink)] mb-2" />
                    <p className="type-body font-semibold text-[var(--ink-primary)]">
                      Drop, select, or Ctrl+V paste revised artwork
                    </p>
                    <p className="type-sm text-[var(--ink-muted)] mt-1">
                      Up to 4 panels (PNG, JPG, WEBP, or PDF)
                    </p>
                  </button>
                )}

                {activeRevisedPanels.length > 1 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {activeRevisedPanels.map((p, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveRevIndex(idx)}
                        className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold border transition-colors cursor-pointer ${
                          idx === activeRevIndex
                            ? 'bg-[var(--accent-tint)] border-[var(--accent-primary)]/45 text-[var(--accent-ink)]'
                            : 'bg-[var(--surface-sheet)] border-[var(--border-subtle)] text-[var(--ink-muted)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Action bar to run diff */}
          {revisedFiles.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[var(--accent-tint)]/55 border border-[var(--accent-primary)]/30">
              <p className="type-sm font-medium text-[var(--ink-primary)]">
                Ready to compare <strong>{revisedFiles[0].name}</strong>
                {revisedFiles.length > 1 ? ` (+${revisedFiles.length - 1} more panels)` : ''}{' '}
                against all {analysis.issues.length} original findings.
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
                        <p className="type-body text-[var(--ink-primary)] flex-1">
                          {ni.description}
                        </p>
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
