import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  FileText,
  Loader2,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import type {
  AnalysisSummary,
  ComplianceAnalysis,
  ProductCategory,
  UsageSnapshot,
} from '../../shared/types.ts';
import { optimizeLabelFile } from '../utils/imageCompress.ts';
import { extractClipboardMediaFiles, renderPdfFileToImages } from '../utils/pdfRender.ts';
import { BatchQueuePanel, type BatchQueueItem } from './BatchQueuePanel.tsx';
import { RegulationLinkedText } from './RegulationLinkedText.tsx';
import { UsageRateCard } from './UsageRateCard.tsx';

export const PANEL_ROLE_OPTIONS = [
  'Front / PDP',
  'Back / Info',
  'Side panel',
  'Outer carton',
  'Leaflet / Insert',
] as const;

export function defaultRoleForIndex(idx: number): string {
  return PANEL_ROLE_OPTIONS[idx] || `Panel ${idx + 1}`;
}

interface InspectorViewProps {
  selectedFiles: File[];
  previewUrls: string[];
  panelRoles: string[];
  productCategory: ProductCategory;
  isAnalyzing: boolean;
  errorMessage: string | null;
  recentAnalyses: AnalysisSummary[];
  usage: UsageSnapshot | null;
  usageLoading: boolean;
  batchItems: BatchQueueItem[];
  isBatchRunning: boolean;
  batchPaceNotice: string | null;
  onSelectFiles: (files: File[], roles?: string[]) => void;
  onChangePanelRoles: (roles: string[]) => void;
  onChangeCategory: (category: ProductCategory) => void;
  onSubmitAnalysis: () => void;
  onCancelAnalysis: () => void;
  onOpenAnalysis: (id: string) => void;
  onViewAllHistory: () => void;
  onSelectRegulation: (section: string) => void;
  onClearError: () => void;
  onRefreshUsage: () => void;
  onUpdateUsageLimits: (payload: { daily_limit: number; rpm_limit: number }) => Promise<boolean>;
  onAddBatchFiles: (files: File[]) => void;
  onRemoveBatchItem: (id: string) => void;
  onClearFinishedBatch: () => void;
  onStartBatch: () => void;
  onStopBatch: () => void;
  onOpenBatchReport: (analysis: ComplianceAnalysis) => void;
  onNotify?: (message: string) => void;
}

const MAX_FILES = 4;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);

function getAnalysisSteps(category: ProductCategory): string[] {
  if (category === 'Household Products') {
    return [
      'Reading packaging panels and extracting text declarations',
      'Cross-referencing brand origin against manufacturer location',
      'Auditing hazard symbols, child-safety cautions, and first-aid warnings',
      'Mapping findings to NAFDAC Household & Chemical Labelling Protocol',
    ];
  }
  return [
    'Reading product artwork and extracting text declarations',
    'Cross-referencing brand origin against manufacturer location',
    'Screening INCI ingredients, prohibited substances, and claims',
    'Mapping findings to Cosmetics Products Labelling Regulations, 2021',
  ];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds}s elapsed`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s elapsed`;
}

export const InspectorView: React.FC<InspectorViewProps> = ({
  selectedFiles,
  previewUrls,
  panelRoles,
  productCategory,
  isAnalyzing,
  errorMessage,
  recentAnalyses,
  usage,
  usageLoading,
  batchItems,
  isBatchRunning,
  batchPaceNotice,
  onSelectFiles,
  onChangePanelRoles,
  onChangeCategory,
  onSubmitAnalysis,
  onCancelAnalysis,
  onOpenAnalysis,
  onViewAllHistory,
  onSelectRegulation,
  onClearError,
  onRefreshUsage,
  onUpdateUsageLimits,
  onAddBatchFiles,
  onRemoveBatchItem,
  onClearFinishedBatch,
  onStartBatch,
  onStopBatch,
  onOpenBatchReport,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadMode, setUploadMode] = useState<'single' | 'batch'>(() =>
    batchItems.length > 0 || isBatchRunning ? 'batch' : 'single'
  );
  const [isDragging, setIsDragging] = useState(false);
  const [processingLabel, setProcessingLabel] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  const selectedFile = selectedFiles[0] || null;
  const previewUrl = previewUrls[0] || null;
  const isOptimizing = Boolean(processingLabel);
  const analysisSteps = getAnalysisSteps(productCategory);

  useEffect(() => {
    if (!isAnalyzing) {
      setElapsedMs(0);
      return;
    }
    const startedAt = Date.now();
    const tickTimer = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 200);
    return () => {
      window.clearInterval(tickTimer);
    };
  }, [isAnalyzing]);

  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  // Smooth asymptotic progress curve (4% -> 94%) that never stalls awkwardly on long scans
  const progressPct = isAnalyzing
    ? Math.min(94, Math.max(4, Math.round(94 * (1 - Math.exp(-elapsedMs / 8500)))))
    : 0;
  const activeStepIndex =
    progressPct < 24 ? 0 : progressPct < 52 ? 1 : progressPct < 76 ? 2 : 3;

  const validateAndAdd = useCallback(
    async (incomingList: FileList | File[] | null, replaceAll = false) => {
      setLocalError(null);
      onClearError();
      if (!incomingList || incomingList.length === 0) return;

      const incoming = Array.from(incomingList);
      const baseFiles = replaceAll ? [] : [...selectedFiles];
      const baseRoles = replaceAll
        ? []
        : selectedFiles.map((_, idx) => panelRoles[idx] || defaultRoleForIndex(idx));
      let remainingSlots = MAX_FILES - baseFiles.length;
      if (remainingSlots <= 0) {
        setLocalError(`Maximum of ${MAX_FILES} label panels per inspection reached.`);
        return;
      }

      const validToProcess: File[] = [];
      for (const file of incoming.slice(0, remainingSlots)) {
        if (!ACCEPTED_TYPES.has(file.type)) {
          setLocalError('Unsupported format. Choose PNG, JPG, WEBP images, or a PDF document.');
          return;
        }
        if (file.size > MAX_FILE_SIZE) {
          setLocalError(`"${file.name}" exceeds the 10 MB limit. Upload a smaller image or PDF.`);
          return;
        }
        validToProcess.push(file);
      }

      const hasPdf = validToProcess.some((f) => f.type === 'application/pdf');
      setProcessingLabel(
        hasPdf
          ? 'Rendering PDF pages for visual inspection & pinpoints...'
          : 'Optimizing label artwork for crisp OCR...'
      );
      try {
        const expanded: File[] = [];
        for (const file of validToProcess) {
          if (remainingSlots <= 0) break;
          if (file.type === 'application/pdf') {
            const renderedPages = await renderPdfFileToImages(file, remainingSlots);
            for (const pageImg of renderedPages) {
              if (remainingSlots <= 0) break;
              expanded.push(pageImg);
              remainingSlots--;
            }
          } else {
            const opt = await optimizeLabelFile(file);
            expanded.push(opt);
            remainingSlots--;
          }
        }
        const nextFiles = [...baseFiles, ...expanded];
        const nextRoles = [
          ...baseRoles,
          ...expanded.map((_, i) => defaultRoleForIndex(baseRoles.length + i)),
        ];
        onSelectFiles(nextFiles, nextRoles);
      } finally {
        setProcessingLabel(null);
      }
    },
    [onClearError, onSelectFiles, panelRoles, selectedFiles]
  );

  // Global Ctrl+V / Cmd+V clipboard paste support on the Inspector stage
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isAnalyzing) return;
      const pastedFiles = extractClipboardMediaFiles(e);
      if (pastedFiles.length === 0) return;
      e.preventDefault();

      if (uploadMode === 'batch') {
        if (isBatchRunning) return;
        void (async () => {
          const ready: File[] = [];
          for (const f of pastedFiles) {
            if (f.size > MAX_FILE_SIZE) continue;
            if (f.type === 'application/pdf') {
              const pages = await renderPdfFileToImages(f, 1);
              ready.push(...pages);
            } else {
              ready.push(await optimizeLabelFile(f));
            }
          }
          if (ready.length > 0) {
            onAddBatchFiles(ready);
            onNotify?.(
              `Pasted ${ready.length} ${ready.length === 1 ? 'label' : 'labels'} into batch queue`
            );
          }
        })();
      } else {
        void validateAndAdd(pastedFiles, false).then(() => {
          onNotify?.(
            `Pasted ${pastedFiles.length} ${pastedFiles.length === 1 ? 'panel' : 'panels'} from clipboard`
          );
        });
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isAnalyzing, isBatchRunning, onAddBatchFiles, onNotify, uploadMode, validateAndAdd]);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isAnalyzing) return;
    void validateAndAdd(e.dataTransfer.files, false);
  };

  const handleRemoveAt = (e: React.MouseEvent, idx: number) => {
    e.stopPropagation();
    setLocalError(null);
    onClearError();
    const nextFiles = selectedFiles.filter((_, i) => i !== idx);
    const nextRoles = selectedFiles
      .map((_, i) => panelRoles[i] || defaultRoleForIndex(i))
      .filter((_, i) => i !== idx);
    onSelectFiles(nextFiles, nextRoles);
    if (nextFiles.length === 0 && fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSwapPanels = (e: React.MouseEvent, fromIdx: number, toIdx: number) => {
    e.stopPropagation();
    if (toIdx < 0 || toIdx >= selectedFiles.length) return;
    const nextFiles = [...selectedFiles];
    const nextRoles = selectedFiles.map((_, i) => panelRoles[i] || defaultRoleForIndex(i));
    [nextFiles[fromIdx], nextFiles[toIdx]] = [nextFiles[toIdx], nextFiles[fromIdx]];
    [nextRoles[fromIdx], nextRoles[toIdx]] = [nextRoles[toIdx], nextRoles[fromIdx]];
    onSelectFiles(nextFiles, nextRoles);
  };

  const handleRoleChange = (idx: number, nextRole: string) => {
    const nextRoles = selectedFiles.map((_, i) => panelRoles[i] || defaultRoleForIndex(i));
    nextRoles[idx] = nextRole;
    onChangePanelRoles(nextRoles);
  };

  const displayError = localError || errorMessage;
  const isQuotaExhausted = Boolean(usage && usage.remaining_today <= 0);
  const isQuotaLow = Boolean(usage && usage.remaining_today > 0 && usage.remaining_today <= 25);
  const quotaResetLocal = usage?.reset_at_iso
    ? new Date(usage.reset_at_iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="space-y-9">
      {/* Soft Mint Studio Workspace Masthead */}
      <header className="pb-6 border-b border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-[66ch]">
          <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] type-sm font-medium mb-3">
            NAFDAC · Cosmetics &amp; Household Products Division
          </span>
          <h1 className="text-[var(--ink-primary)]">
            Vet cosmetic &amp; household labels
          </h1>
          <p className="mt-2.5 type-body text-[var(--ink-muted)] max-w-[58ch]">
            Upload a packaging proof, dieline, or label photograph to inspect mandatory NAFDAC declarations, origin claims, and ingredient disclosures against S.I. No. 79 of 2021.
          </p>
        </div>
        <p className="type-sm text-[var(--ink-muted)] tabular-nums shrink-0">
          65 verbatim Gazette clauses · PNG, JPG, WEBP, PDF
        </p>
      </header>

      {/* Architectural 12-Column Inspection Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-9 items-start">
        {/* Left 7 Columns: Soft Mint Studio Dropzone + Quota Ledger */}
        <div className="lg:col-span-7 space-y-7">
          <section aria-labelledby="upload-stage-heading" className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2
                  id="upload-stage-heading"
                  className="font-display-tight type-heading font-bold tracking-[-0.02em] text-[var(--ink-primary)]"
                >
                  Submit packaging artwork
                </h2>
                <span className="type-sm text-[var(--ink-muted)] tabular-nums">
                  {uploadMode === 'single'
                    ? 'Up to 4 panels per product · Max 10 MB each'
                    : 'Multi-SKU queue · Up to 10 products'}
                </span>
              </div>

              <div
                className="inline-flex p-1 rounded-full bg-[var(--surface-subtle)] border border-[var(--border-subtle)]"
                role="tablist"
                aria-label="Upload mode"
              >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={uploadMode === 'single'}
                    onClick={() => setUploadMode('single')}
                    className={`relative px-3.5 py-1.5 rounded-full type-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      uploadMode === 'single'
                        ? 'text-[var(--ink-primary)] font-semibold'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {uploadMode === 'single' && (
                      <motion.span
                        layoutId="upload-mode-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-full bg-[var(--surface-sheet)] shadow-2xs -z-0"
                      />
                    )}
                    <span className="relative z-10">Single product</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={uploadMode === 'batch'}
                    onClick={() => setUploadMode('batch')}
                    className={`relative px-3.5 py-1.5 rounded-full type-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      uploadMode === 'batch'
                        ? 'text-[var(--ink-primary)] font-semibold'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {uploadMode === 'batch' && (
                      <motion.span
                        layoutId="upload-mode-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-full bg-[var(--surface-sheet)] shadow-2xs -z-0"
                      />
                    )}
                    <span className="relative z-10">
                      Batch queue{batchItems.length > 0 ? ` (${batchItems.length})` : ''}
                    </span>
                  </button>
                </div>
            </div>

            {/* Product Category & Statutory Scope Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[var(--surface-sheet)] border border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="type-sm font-semibold text-[var(--ink-primary)] whitespace-nowrap">
                  Category
                </span>
                <div
                  className="inline-flex p-0.5 rounded-full bg-[var(--surface-subtle)] border border-[var(--border-subtle)]"
                  role="radiogroup"
                  aria-label="Product category"
                >
                  {(['Cosmetics', 'Household Products'] as ProductCategory[]).map((cat) => {
                    const active = productCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={isAnalyzing || isBatchRunning}
                        onClick={() => onChangeCategory(cat)}
                        className={`px-3 py-1 rounded-full text-[13px] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                          active
                            ? 'bg-[var(--accent-primary)] text-white font-semibold'
                            : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] font-medium'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>
              <span className="text-[12.5px] text-[var(--ink-muted)]">
                {productCategory === 'Cosmetics'
                  ? 'S.I. No. 79 of 2021 · Cosmetics Labelling Regulations'
                  : 'NAFDAC CHP Household & chemical labelling review'}
              </span>
            </div>

            {/* Proactive Low-Quota / Exhausted-Quota Heads-Up Banner */}
            {(isQuotaExhausted || isQuotaLow) && usage && (
              <div
                role="status"
                className={`px-4 py-3 rounded-xl border flex items-start gap-3 ${
                  isQuotaExhausted
                    ? 'bg-[var(--status-err-bg)] border-[var(--status-err-border)] text-[var(--status-err-ink)]'
                    : 'bg-[var(--status-warn-bg)] border-[var(--status-warn-border)] text-[var(--status-warn-ink)]'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="min-w-0 text-[13px] leading-snug">
                  <p className="font-semibold">
                    {isQuotaExhausted
                      ? `Daily AI vetting quota reached (${usage.requests_today}/${usage.daily_limit} scans used today)`
                      : `Low daily quota: ${usage.remaining_today} of ${usage.daily_limit} scans remaining today`}
                  </p>
                  <p className="mt-0.5 opacity-90">
                    {isQuotaExhausted
                      ? `Quota resets at midnight Pacific Time${
                          quotaResetLocal ? ` (${quotaResetLocal} local)` : ''
                        }. You can still edit archived dossiers or adjust your tier limit below.`
                      : `Prioritize urgent dossiers or adjust your configured daily limit in the quota ledger below${
                          quotaResetLocal ? ` (resets at ${quotaResetLocal} local)` : ''
                        }.`}
                  </p>
                </div>
              </div>
            )}

            {uploadMode === 'batch' ? (
              <BatchQueuePanel
                items={batchItems}
                isRunning={isBatchRunning}
                paceNotice={batchPaceNotice}
                usage={usage}
                onAddFiles={onAddBatchFiles}
                onRemoveItem={onRemoveBatchItem}
                onClearFinished={onClearFinishedBatch}
                onStartBatch={onStartBatch}
                onStopBatch={onStopBatch}
                onOpenReport={onOpenBatchReport}
              />
            ) : (
            <>

            {displayError && (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-[var(--status-err-bg)] border border-[var(--status-err-border)] flex items-start gap-3 text-[var(--status-err-ink)]"
              >
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="type-body font-semibold">Unable to process label</p>
                  <p className="mt-0.5 type-sm">{displayError}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLocalError(null);
                    onClearError();
                  }}
                  aria-label="Dismiss error"
                  className="p-1.5 rounded-full opacity-75 hover:opacity-100 hover:bg-black/5 transition-all duration-150"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {isAnalyzing ? (
              <div className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-7 shadow-[0_18px_42px_-28px_rgba(8,72,45,0.22)] dark:shadow-[0_24px_56px_-28px_rgba(0,0,0,0.75)]">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span className="w-10 h-10 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
                      <Loader2 className="w-5 h-5 animate-spin" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-display-tight type-heading font-bold text-[var(--ink-primary)]">
                        {productCategory === 'Household Products'
                          ? 'Auditing label against NAFDAC Household Protocol'
                          : 'Auditing label against the 2021 Gazette'}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 type-sm tabular-nums text-[var(--ink-muted)]">
                        <span className="truncate max-w-[240px]">{selectedFile?.name}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[var(--accent-ink)] font-semibold">
                          <Clock className="w-3.5 h-3.5" />
                          {formatElapsed(elapsedSeconds)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {progressPct}%
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onCancelAnalysis}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[var(--border-subtle)] hover:border-[var(--status-err-border)] text-[var(--ink-secondary)] hover:text-[var(--status-err-ink)] type-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel vetting</span>
                  </button>
                </div>

                {/* Smooth Asymptotic Live Progress Track */}
                <div
                  role="progressbar"
                  aria-valuenow={progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Label vetting progress"
                  className="mt-5 h-2 w-full rounded-full bg-[var(--accent-tint)]/75 dark:bg-[var(--surface-canvas)] overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-ink)] transition-[width] duration-300 ease-out"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {/* Live Artwork Specimen Thumbnail + 4-Step Checklist */}
                <div className="mt-6 flex flex-col sm:flex-row items-start gap-6">
                  {selectedFile && (
                    <div className="relative overflow-hidden w-full sm:w-36 shrink-0 rounded-xl bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] p-2.5 flex flex-col items-center justify-center">
                      {previewUrl && selectedFile.type !== 'application/pdf' ? (
                        <img
                          src={previewUrl}
                          alt="Label currently being vetted"
                          referrerPolicy="no-referrer"
                          className="w-full h-36 object-contain rounded-lg"
                        />
                      ) : (
                        <div className="h-36 flex flex-col items-center justify-center text-center px-2">
                          <FileText className="w-8 h-8 text-[var(--accent-ink)] mb-1.5" />
                          <span className="type-sm font-semibold text-[var(--ink-secondary)]">
                            PDF proof
                          </span>
                        </div>
                      )}
                      {/* Calm emerald optical scan sweep beam */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-transparent via-emerald-500/35 to-transparent border-b border-emerald-400/70 optical-scan-beam"
                      />
                    </div>
                  )}

                  <ol className="flex-1 space-y-3.5">
                    {analysisSteps.map((step, index) => {
                      const done = index < activeStepIndex;
                      const current = index === activeStepIndex;
                      return (
                        <li
                          key={step}
                          className={`flex items-start gap-3 type-body transition-opacity duration-200 ${
                            done || current
                              ? 'text-[var(--ink-primary)]'
                              : 'text-[var(--ink-muted)] opacity-50'
                          }`}
                        >
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border type-sm tabular-nums font-semibold mt-0.5 ${
                              done
                                ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white'
                                : current
                                ? 'bg-[var(--accent-tint)] border-[var(--accent-primary)] text-[var(--accent-ink)]'
                                : 'border-[var(--border-subtle)] text-[var(--ink-muted)]'
                            }`}
                          >
                            {done ? <Check className="w-3.5 h-3.5" /> : index + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>
            ) : (
              <div className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl overflow-hidden shadow-[0_18px_42px_-28px_rgba(8,72,45,0.2)] dark:shadow-[0_24px_56px_-28px_rgba(0,0,0,0.75)]">
                {/* Soft Mint Studio Dashed Dropzone */}
                <div className="p-4 sm:p-5">
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    aria-label="Upload product label file"
                    className={`relative rounded-xl border-[1.75px] border-dashed px-6 sm:px-10 py-11 sm:py-14 text-center cursor-pointer transition-all duration-200 ease-[var(--ease-snappy)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                      isDragging
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-tint)]/75 scale-[0.995]'
                        : selectedFile
                        ? 'border-[var(--accent-primary)]/45 bg-[var(--surface-page)]/70 hover:bg-[var(--surface-subtle)]/75'
                        : 'border-[var(--accent-primary)]/40 dark:border-emerald-400/35 bg-[var(--surface-page)]/55 hover:bg-[var(--accent-tint)]/35 hover:border-[var(--accent-primary)]/75'
                    }`}
                  >
                    {/* Subtle Studio Handwritten Annotation Cue */}
                    {selectedFiles.length === 0 && (
                      <span
                        aria-hidden="true"
                        className="hidden sm:block pointer-events-none absolute top-4 right-5 font-handwriting text-[22px] text-[var(--accent-ink)]/85 rotate-[6deg] select-none"
                      >
                        Drop front &amp; back panels
                      </span>
                    )}

                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".png,.jpg,.jpeg,.webp,.pdf"
                      onChange={(e) => {
                        void validateAndAdd(e.target.files, false);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="hidden"
                    />

                    {selectedFiles.length > 0 ? (
                      <div className="flex flex-col items-center">
                        <div
                          className={`grid gap-4 w-full justify-items-center mb-4 ${
                            selectedFiles.length === 1
                              ? 'grid-cols-1'
                              : selectedFiles.length === 2
                              ? 'grid-cols-2 max-w-lg'
                              : 'grid-cols-2 sm:grid-cols-4 max-w-2xl'
                          }`}
                        >
                          {selectedFiles.map((file, idx) => {
                            const url = previewUrls[idx];
                            const roleValue = panelRoles[idx] || defaultRoleForIndex(idx);
                            return (
                              <div key={`${file.name}-${idx}`} className="relative flex flex-col items-center">
                                {url && file.type !== 'application/pdf' ? (
                                  <div className="rounded-xl bg-[#E3ECD7] dark:bg-[#11241C] border border-[var(--border-subtle)] p-2.5">
                                    <img
                                      src={url}
                                      alt={`Selected label panel ${idx + 1} (${roleValue})`}
                                      referrerPolicy="no-referrer"
                                      className={`${
                                        selectedFiles.length === 1 ? 'max-h-60' : 'h-36 w-32'
                                      } max-w-full rounded-lg object-contain`}
                                    />
                                  </div>
                                ) : (
                                  <div className="w-32 h-36 rounded-xl border border-[var(--border-strong)] bg-[#E3ECD7] dark:bg-[#11241C] flex flex-col items-center justify-center p-3">
                                    <FileText className="w-8 h-8 text-[var(--accent-ink)] mb-1.5" />
                                    <span className="type-sm font-semibold text-[var(--ink-secondary)]">
                                      PDF proof
                                    </span>
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => handleRemoveAt(e, idx)}
                                  aria-label={`Remove ${file.name}`}
                                  className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[var(--ink-primary)] text-[var(--surface-sheet)] flex items-center justify-center shadow-xs hover:bg-[var(--status-err-ink)] hover:text-white transition-colors duration-150 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>

                                {selectedFiles.length > 1 ? (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="mt-2 flex items-center gap-1"
                                  >
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={(e) => handleSwapPanels(e, idx, idx - 1)}
                                      aria-label={`Move panel ${idx + 1} left`}
                                      title="Move left"
                                      className="p-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-sheet)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-30 cursor-pointer disabled:cursor-default"
                                    >
                                      <ArrowLeft className="w-3 h-3" />
                                    </button>
                                    <select
                                      value={roleValue}
                                      onChange={(e) => handleRoleChange(idx, e.target.value)}
                                      aria-label={`Panel ${idx + 1} role`}
                                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-sheet)] px-1.5 py-0.5 text-[12px] font-medium text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] cursor-pointer"
                                    >
                                      {PANEL_ROLE_OPTIONS.map((opt) => (
                                        <option key={opt} value={opt}>
                                          {opt}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={idx === selectedFiles.length - 1}
                                      onClick={(e) => handleSwapPanels(e, idx, idx + 1)}
                                      aria-label={`Move panel ${idx + 1} right`}
                                      title="Move right"
                                      className="p-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-sheet)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-30 cursor-pointer disabled:cursor-default"
                                    >
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <p className="mt-1.5 type-sm font-medium text-[var(--ink-primary)] max-w-[200px] truncate">
                                    {file.name}
                                  </p>
                                )}
                                <p className="text-[12px] tabular-nums text-[var(--ink-muted)] mt-0.5">
                                  {formatBytes(file.size)}
                                </p>
                              </div>
                            );
                          })}
                        </div>

                        {selectedFiles.length < MAX_FILES && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              fileInputRef.current?.click();
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[var(--accent-primary)]/45 bg-[var(--accent-tint)]/60 hover:bg-[var(--accent-tint)] text-[var(--accent-ink)] type-sm font-semibold transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add another panel ({selectedFiles.length}/{MAX_FILES})</span>
                          </button>
                        )}
                        {processingLabel && (
                          <p className="mt-2 type-sm text-[var(--accent-ink)] inline-flex items-center gap-1.5">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>{processingLabel}</span>
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center max-w-md mx-auto">
                        <div
                          className={`w-13 h-13 rounded-full flex items-center justify-center mb-4 transition-colors duration-150 ${
                            isDragging
                              ? 'bg-[var(--accent-primary)] text-white'
                              : 'bg-[var(--accent-tint)] text-[var(--accent-ink)]'
                          }`}
                        >
                          <Upload className="w-5 h-5" />
                        </div>
                        <p className="font-display-tight type-heading font-bold text-[var(--ink-primary)]">
                          {isDragging
                            ? 'Release packaging artwork to inspect'
                            : 'Drop, browse, or press Ctrl+V to paste'}
                        </p>
                        <p className="mt-2 type-body text-[var(--ink-muted)] max-w-[44ch]">
                          Upload a single full wrap, multi-page PDF dieline, or separate front, back, and carton photos (up to 4 panels) for clause-by-clause NAFDAC compliance review.
                        </p>
                        {processingLabel && (
                          <p className="mt-3 type-sm font-medium text-[var(--accent-ink)] inline-flex items-center gap-1.5">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>{processingLabel}</span>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Footer with Signature Dashed-Ring Primary Pill */}
                <div className="px-5 sm:px-6 py-4 bg-[var(--surface-subtle)]/55 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="type-sm text-[var(--ink-muted)] max-w-[44ch]">
                    Pre-registration placeholders for NAFDAC Reg. No., batch code, and date markings are recognized automatically.
                  </p>

                  <div
                    className={`inline-flex items-center justify-center rounded-full border-[1.6px] border-dashed p-[5px] self-start sm:self-auto transition-all duration-200 ${
                      selectedFile && !isAnalyzing
                        ? 'border-[var(--accent-primary)]/75 dark:border-emerald-400/65 hover:scale-[1.025]'
                        : 'border-[var(--border-strong)]/60 opacity-65'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={selectedFiles.length === 0 || isAnalyzing || isOptimizing}
                      onClick={onSubmitAnalysis}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full type-body font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.98] text-white transition-all duration-150 ease-[var(--ease-snappy)] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-sheet)]"
                    >
                      <span>Start label vetting</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
            </>
            )}
          </section>

          <UsageRateCard
            usage={usage}
            loading={usageLoading}
            onRefresh={onRefreshUsage}
            onUpdateLimits={onUpdateUsageLimits}
          />
        </div>

        {/* Right 5 Columns: Statutory Inspection Scope & Recent Inspections */}
        <aside className="lg:col-span-5 space-y-6">
          <section
            aria-labelledby="protocol-heading"
            className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.16)]"
          >
            <h2
              id="protocol-heading"
              className="font-display-tight type-heading font-bold tracking-[-0.02em] text-[var(--ink-primary)] pb-3.5 border-b border-[var(--border-subtle)]"
            >
              What each inspection verifies
            </h2>
            <dl className="divide-y divide-[var(--border-subtle)]">
              <div className="py-4">
                <dt className="type-body font-semibold text-[var(--ink-primary)]">
                  Origin and claim accuracy
                </dt>
                <dd className="mt-1 type-body text-[var(--ink-secondary)] max-w-[60ch]">
                  <RegulationLinkedText
                    text="Cross-checks brand geographical cues against the physical factory location (Regulation 3(4), Regulation 11(1)) and flags unsubstantiated therapeutic claims (Regulation 3(11))."
                    onSelectRegulation={onSelectRegulation}
                  />
                </dd>
              </div>
              <div className="py-4">
                <dt className="type-body font-semibold text-[var(--ink-primary)]">
                  Mandatory label declarations
                </dt>
                <dd className="mt-1 type-body text-[var(--ink-secondary)] max-w-[60ch]">
                  <RegulationLinkedText
                    text="Audits product identity (Regulation 4(1)), factory address (Regulation 7(1)), metric net content (Regulation 6(1)), batch number (Regulation 8), date markings (Regulation 9(1)), storage instructions (Regulation 10), and registration space (Regulation 12)."
                    onSelectRegulation={onSelectRegulation}
                  />
                </dd>
              </div>
              <div className="py-4">
                <dt className="type-body font-semibold text-[var(--ink-primary)]">
                  Ingredients and mandatory cautions
                </dt>
                <dd className="mt-1 type-body text-[var(--ink-secondary)] max-w-[60ch]">
                  <RegulationLinkedText
                    text="Reviews descending ingredient disclosures and hypersensitivity warnings (Regulation 5) alongside Second Schedule cautions for hair dyes, pressurized aerosols, and bath preparations."
                    onSelectRegulation={onSelectRegulation}
                  />
                </dd>
              </div>
              <div className="pt-4">
                <dt className="type-body font-semibold text-[var(--ink-primary)]">
                  Legibility and English language clarity
                </dt>
                <dd className="mt-1 type-body text-[var(--ink-secondary)] max-w-[60ch]">
                  <RegulationLinkedText
                    text="Flags spelling errors (Regulation 3(1)), missing metric unit symbols, English translation gaps (Regulation 3(12)), and low-contrast artwork panels (Regulation 3(2))."
                    onSelectRegulation={onSelectRegulation}
                  />
                </dd>
              </div>
            </dl>
          </section>

          {recentAnalyses.length > 0 && (
            <section
              aria-labelledby="recent-reports-heading"
              className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.16)]"
            >
              <div className="flex items-baseline justify-between pb-3.5 border-b border-[var(--border-subtle)]">
                <h2
                  id="recent-reports-heading"
                  className="font-display-tight type-heading font-bold tracking-[-0.02em] text-[var(--ink-primary)]"
                >
                  Recent inspections
                </h2>
                <button
                  type="button"
                  onClick={onViewAllHistory}
                  className="type-sm font-semibold text-[var(--accent-ink)] hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
                >
                  Open archive
                </button>
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {recentAnalyses.slice(0, 4).map((item) => {
                  const isCompliant = item.compliance_status === 'Compliant';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOpenAnalysis(item.id)}
                      className="w-full py-3.5 first:pt-3 last:pb-0 flex items-center justify-between gap-4 text-left group transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-lg"
                    >
                      <div className="min-w-0">
                        <p className="type-body font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-ink)] transition-colors duration-150 truncate">
                          {item.product_name}
                        </p>
                        <p className="type-sm text-[var(--ink-muted)] mt-0.5 tabular-nums">
                          {item.issues_count} {item.issues_count === 1 ? 'finding' : 'findings'} ·{' '}
                          {new Date(item.updated_at || item.created_at).toLocaleDateString(
                            undefined,
                            {
                              month: 'short',
                              day: 'numeric',
                            }
                          )}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full type-sm font-semibold whitespace-nowrap shrink-0 ${
                          isCompliant
                            ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok-ink)]'
                            : 'bg-[var(--status-err-bg)] text-[var(--status-err-ink)]'
                        }`}
                      >
                        {item.compliance_status}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
};
