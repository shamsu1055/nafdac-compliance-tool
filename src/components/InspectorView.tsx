import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  FileText,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { AnalysisSummary, UsageSnapshot } from '../../shared/types.ts';
import { RegulationLinkedText } from './RegulationLinkedText.tsx';
import { UsageRateCard } from './UsageRateCard.tsx';

interface InspectorViewProps {
  selectedFile: File | null;
  previewUrl: string | null;
  isAnalyzing: boolean;
  errorMessage: string | null;
  recentAnalyses: AnalysisSummary[];
  usage: UsageSnapshot | null;
  usageLoading: boolean;
  onSelectFile: (file: File | null) => void;
  onSubmitAnalysis: () => void;
  onCancelAnalysis: () => void;
  onOpenAnalysis: (id: string) => void;
  onViewAllHistory: () => void;
  onSelectRegulation: (section: string) => void;
  onClearError: () => void;
  onRefreshUsage: () => void;
  onUpdateUsageLimits: (payload: { daily_limit: number; rpm_limit: number }) => Promise<boolean>;
}

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);

const ANALYSIS_STEPS = [
  'Reading product artwork and extracting text declarations',
  'Cross-referencing brand origin against manufacturer location',
  'Screening ingredients, claims, and spelling accuracy',
  'Mapping findings to Cosmetics Products Labelling Regulations, 2021',
];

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
  selectedFile,
  previewUrl,
  isAnalyzing,
  errorMessage,
  recentAnalyses,
  usage,
  usageLoading,
  onSelectFile,
  onSubmitAnalysis,
  onCancelAnalysis,
  onOpenAnalysis,
  onViewAllHistory,
  onSelectRegulation,
  onClearError,
  onRefreshUsage,
  onUpdateUsageLimits,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (!isAnalyzing) {
      setActiveStepIndex(0);
      setElapsedSeconds(0);
      return;
    }
    const stepTimer = window.setInterval(() => {
      setActiveStepIndex((prev) => (prev < ANALYSIS_STEPS.length - 1 ? prev + 1 : prev));
    }, 1800);
    const clockTimer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => {
      window.clearInterval(stepTimer);
      window.clearInterval(clockTimer);
    };
  }, [isAnalyzing]);

  const validateAndPick = (file: File | undefined) => {
    setLocalError(null);
    onClearError();
    if (!file) return;

    if (!ACCEPTED_TYPES.has(file.type)) {
      setLocalError('Unsupported format. Choose a PNG, JPG, WEBP image, or PDF document.');
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setLocalError('File exceeds the 10 MB limit. Upload a smaller image or PDF.');
      return;
    }
    onSelectFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (isAnalyzing) return;
    validateAndPick(e.dataTransfer.files?.[0]);
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    setLocalError(null);
    onClearError();
    onSelectFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const displayError = localError || errorMessage;

  return (
    <div className="space-y-9">
      {/* Direct Workspace Masthead */}
      <header className="pb-6 border-b border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-[65ch]">
          <h2 className="type-display font-medium text-[var(--ink-primary)]">
            Vet cosmetic labels against the 2021 Gazette
          </h2>
          <p className="mt-2.5 type-body text-[var(--ink-secondary)] max-w-[58ch]">
            Upload a packaging proof, dieline, or label photograph to inspect mandatory NAFDAC declarations, origin claims, and ingredient disclosures.
          </p>
        </div>
        <p className="type-sm text-[var(--ink-muted)] tabular-nums shrink-0">
          Cosmetics Products Labelling Regulations, 2021 (S.I. No. 79)
        </p>
      </header>

      {/* Architectural 12-Column Inspection Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left 7 Columns: Live Artwork Stage + Quota Ledger */}
        <div className="lg:col-span-7 space-y-8">
          <section aria-labelledby="upload-stage-heading" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4">
              <h2
                id="upload-stage-heading"
                className="font-gazette type-heading font-medium tracking-[-0.015em] text-[var(--ink-primary)]"
              >
                Submit packaging artwork
              </h2>
              <span className="type-sm text-[var(--ink-muted)] tabular-nums">
                PNG, JPG, WEBP, PDF · Max 10 MB
              </span>
            </div>

            {displayError && (
              <div
                role="alert"
                className="p-4 rounded-xl bg-[var(--status-err-bg)] border border-[var(--status-err-border)] flex items-start gap-3 text-[var(--status-err-ink)]"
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
                  className="p-1 opacity-75 hover:opacity-100 transition-opacity duration-150"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {isAnalyzing ? (
              <div className="plinth-glow bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-xl p-6 sm:p-8 shadow-[0_18px_48px_-28px_rgba(0,0,0,0.45)] dark:shadow-[0_24px_56px_-26px_rgba(0,0,0,0.75)]">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-5 mb-6 border-b border-[var(--border-subtle)]">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <Loader2 className="w-5 h-5 text-[var(--accent-ink)] animate-spin shrink-0 mt-1" />
                    <div className="min-w-0">
                      <h3 className="font-gazette type-heading font-medium text-[var(--ink-primary)]">
                        Inspecting label against official Gazette provisions
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 type-sm tabular-nums text-[var(--ink-muted)]">
                        <span className="truncate max-w-[260px]">{selectedFile?.name}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[var(--accent-ink)] font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          {formatElapsed(elapsedSeconds)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onCancelAnalysis}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--status-err-border)] text-[var(--ink-secondary)] hover:text-[var(--status-err-ink)] type-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0"
                  >
                    <X className="w-4 h-4" />
                    <span>Cancel vetting</span>
                  </button>
                </div>

                <ol className="space-y-4">
                  {ANALYSIS_STEPS.map((step, index) => {
                    const done = index < activeStepIndex;
                    const current = index === activeStepIndex;
                    return (
                      <li
                        key={step}
                        className={`flex items-start gap-3.5 type-body transition-opacity duration-200 ${
                          done || current
                            ? 'text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] opacity-55'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border type-sm tabular-nums font-semibold mt-0.5 ${
                            done
                              ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white'
                              : current
                              ? 'border-[var(--accent-primary)] text-[var(--accent-ink)]'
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
            ) : (
              <div className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-xl overflow-hidden shadow-[0_18px_48px_-28px_rgba(0,0,0,0.35)] dark:shadow-[0_26px_60px_-28px_rgba(0,0,0,0.82)]">
                {/* Tactile Basalt Plinth Dieline Inspection Dropstage */}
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
                  className={`stage-frame plinth-glow px-6 sm:px-10 py-12 sm:py-16 text-center cursor-pointer transition-[background-color,box-shadow] duration-200 ease-[var(--ease-snappy)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-primary)] ${
                    isDragging
                      ? 'bg-[var(--accent-tint)] shadow-[inset_0_0_0_1.5px_var(--accent-ink)]'
                      : selectedFile
                      ? 'bg-[var(--surface-subtle)]/50 hover:bg-[var(--surface-subtle)]/80'
                      : 'bg-[var(--surface-sheet)] hover:bg-[var(--surface-subtle)]/55'
                  }`}
                >
                  {/* Precision top-right and bottom-left dieline corner marks complementing .stage-frame */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-[14px] right-[14px] w-[14px] h-[14px] border-t-[1.5px] border-r-[1.5px] transition-colors duration-150 ${
                      isDragging ? 'border-[var(--accent-ink)]' : 'border-[var(--border-strong)]'
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute bottom-[14px] left-[14px] w-[14px] h-[14px] border-b-[1.5px] border-l-[1.5px] transition-colors duration-150 ${
                      isDragging ? 'border-[var(--accent-ink)]' : 'border-[var(--border-strong)]'
                    }`}
                  />

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.pdf"
                    onChange={(e) => validateAndPick(e.target.files?.[0])}
                    className="hidden"
                  />

                  {selectedFile ? (
                    <div className="flex flex-col items-center">
                      <div className="relative inline-block mb-4">
                        {previewUrl && selectedFile.type !== 'application/pdf' ? (
                          <img
                            src={previewUrl}
                            alt="Selected product label preview"
                            referrerPolicy="no-referrer"
                            className="max-h-64 max-w-full rounded-lg border border-[var(--border-strong)] object-contain bg-[var(--surface-canvas)] p-2.5"
                          />
                        ) : (
                          <div className="w-36 h-44 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-canvas)] flex flex-col items-center justify-center p-4">
                            <FileText className="w-9 h-9 text-[var(--accent-ink)] mb-2" />
                            <span className="type-sm font-semibold text-[var(--ink-secondary)]">
                              PDF proof
                            </span>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={handleRemove}
                          aria-label="Remove selected file"
                          className="absolute -top-2.5 -right-2.5 w-7 h-7 rounded-full bg-[var(--ink-primary)] text-[var(--surface-sheet)] flex items-center justify-center shadow-xs hover:bg-[var(--status-err-ink)] hover:text-white transition-colors duration-150"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="type-body font-semibold text-[var(--ink-primary)] max-w-md truncate">
                        {selectedFile.name}
                      </p>
                      <p className="mt-1 type-sm tabular-nums text-[var(--ink-muted)]">
                        {formatBytes(selectedFile.size)} · Click to replace artwork
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center max-w-md mx-auto">
                      <div
                        className={`w-12 h-12 rounded-lg border flex items-center justify-center mb-5 transition-colors duration-150 ${
                          isDragging
                            ? 'border-[var(--accent-ink)] bg-[var(--accent-primary)] text-white'
                            : 'border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--accent-ink)]'
                        }`}
                      >
                        <Upload className="w-5 h-5" />
                      </div>
                      <p className="font-gazette type-heading font-medium text-[var(--ink-primary)]">
                        {isDragging
                          ? 'Release packaging artwork to inspect'
                          : 'Drop label artwork here, or browse files'}
                      </p>
                      <p className="mt-2 type-body text-[var(--ink-secondary)] max-w-[44ch]">
                        Provide a sharp front panel or full-wrap packaging proof for clause-by-clause review.
                      </p>
                    </div>
                  )}
                </div>

                {/* Action Bar Separated by 1px Hairline */}
                <div className="px-6 sm:px-8 py-4 bg-[var(--surface-subtle)]/55 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="type-sm text-[var(--ink-muted)] max-w-[46ch]">
                    Pre-registration placeholders for NAFDAC Reg. No., batch code, and date markings are recognized automatically.
                  </p>
                  <button
                    type="button"
                    disabled={!selectedFile || isAnalyzing}
                    onClick={onSubmitAnalysis}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg type-body font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:translate-y-px text-[#F5FAF7] border border-emerald-300/15 transition-[background-color,transform,opacity] duration-150 ease-[var(--ease-snappy)] whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-sheet)]"
                  >
                    <span>Start label vetting</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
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
        <aside className="lg:col-span-5 space-y-8 lg:pl-2">
          <section aria-labelledby="protocol-heading">
            <h2
              id="protocol-heading"
              className="font-gazette type-heading font-medium tracking-[-0.015em] text-[var(--ink-primary)] pb-3.5 border-b border-[var(--border-subtle)]"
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
              <div className="py-4">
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
            <section aria-labelledby="recent-reports-heading" className="pt-2">
              <div className="flex items-baseline justify-between pb-3.5 border-b border-[var(--border-subtle)]">
                <h2
                  id="recent-reports-heading"
                  className="font-gazette type-heading font-medium tracking-[-0.015em] text-[var(--ink-primary)]"
                >
                  Recent inspections
                </h2>
                <button
                  type="button"
                  onClick={onViewAllHistory}
                  className="type-sm font-semibold text-[var(--accent-ink)] hover:underline underline-offset-4 whitespace-nowrap"
                >
                  Open archive
                </button>
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {recentAnalyses.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenAnalysis(item.id)}
                    className="w-full py-3.5 flex items-center justify-between gap-4 text-left group transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-xs"
                  >
                    <div className="min-w-0">
                      <p className="type-body font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-ink)] transition-colors duration-150 truncate">
                        {item.product_name}
                      </p>
                      <p className="type-sm text-[var(--ink-muted)] mt-0.5 tabular-nums">
                        {item.issues_count} {item.issues_count === 1 ? 'finding' : 'findings'} ·{' '}
                        {new Date(item.updated_at || item.created_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </p>
                    </div>
                    <span
                      className={`type-sm font-semibold whitespace-nowrap shrink-0 ${
                        item.compliance_status === 'Compliant'
                          ? 'text-[var(--status-ok-ink)]'
                          : 'text-[var(--status-err-ink)]'
                      }`}
                    >
                      {item.compliance_status}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
};
