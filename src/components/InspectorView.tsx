import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  FileText,
  Loader2,
  ShieldCheck,
  UploadCloud,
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
  'Cross-referencing brand origin against manufacturer address',
  'Screening ingredients, claims, and spelling accuracy',
  'Mapping deficiencies to Cosmetics Products Labelling Regulations, 2021',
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
  const [logoError, setLogoError] = useState(false);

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
      setLocalError('Unsupported format. Please choose a PNG, JPG, WEBP image, or PDF document.');
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setLocalError('File exceeds the 10 MB limit. Please upload a smaller image or PDF.');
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
    <div className="space-y-10">
      {/* Institutional Editorial Masthead */}
      <header className="pb-8 border-b border-stone-300/80 dark:border-stone-800">
        <div className="flex flex-col sm:flex-row sm:items-start gap-6">
          {!logoError ? (
            <img
              src="/static/nafdac-logo.png"
              alt="NAFDAC Official Seal"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-16 h-16 sm:w-[72px] sm:h-[72px] object-contain shrink-0 mt-0.5"
            />
          ) : (
            <div className="w-16 h-16 rounded-xl bg-[#0B4533] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-8 h-8" />
            </div>
          )}

          <div className="min-w-0 max-w-3xl">
            <p className="text-[13px] font-mono text-[#0B4533] dark:text-emerald-400 font-medium">
              NAFDAC · Cosmetics Products Labelling Regulations, 2021 (S.I. No. 79)
            </p>
            <h1 className="mt-2 text-3xl sm:text-[38px] font-semibold tracking-tight text-stone-950 dark:text-stone-50 leading-[1.15]">
              Cosmetics and Household Products Division AI Vetting Assistant
            </h1>
            <p className="mt-3.5 text-[15.5px] sm:text-base text-stone-800 dark:text-stone-200 leading-[1.72] max-w-[66ch]">
              Upload packaging artwork or a clear product label photograph to vet mandatory statutory declarations,
              country-of-origin accuracy, ingredient disclosures, and special product cautions prior to approval.
            </p>
          </div>
        </div>
      </header>

      {/* Main 12-Column Vetting Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 Columns: Upload Studio + Real-Time Quota Tracker */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl p-6 sm:p-9">
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-stone-950 dark:text-stone-50 tracking-tight">
              Submit Product Label Artwork
            </h2>
            <p className="mt-1.5 text-[15px] text-stone-700 dark:text-stone-300 leading-relaxed">
              Provide a sharp front or full-wrap packaging proof for line-by-line regulatory inspection.
            </p>
          </div>

          {/* Error Banner */}
          {displayError && (
            <div
              role="alert"
              className="mb-6 p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 flex items-start gap-3.5 text-rose-900 dark:text-rose-100"
            >
              <AlertCircle className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold">Unable to process label</p>
                <p className="mt-1 text-[14.5px] text-rose-900 dark:text-rose-100 leading-relaxed">{displayError}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLocalError(null);
                  onClearError();
                }}
                aria-label="Dismiss error"
                className="text-rose-600 hover:text-rose-900 dark:text-rose-400 dark:hover:text-rose-100 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Upload Zone or Analyzing State */}
          {isAnalyzing ? (
            <div className="py-9 px-6 sm:px-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#141311]">
              <div className="flex flex-wrap items-start justify-between gap-4 mb-7 pb-5 border-b border-stone-200/80 dark:border-stone-800">
                <div className="flex items-start gap-3.5 min-w-0">
                  <Loader2 className="w-5 h-5 text-[#0B4533] dark:text-emerald-400 animate-spin shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                      Vetting Label Against Official Gazette
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[13px] font-mono tabular-nums text-stone-600 dark:text-stone-400">
                      <span className="truncate max-w-[240px]">{selectedFile?.name}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#0B4533] dark:text-emerald-400 font-medium">
                        <Clock className="w-3.5 h-3.5" />
                        {formatElapsed(elapsedSeconds)}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onCancelAnalysis}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1B1A18] text-[13px] font-semibold text-stone-700 dark:text-stone-200 hover:text-rose-700 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel Vetting</span>
                </button>
              </div>

              <ol className="space-y-4">
                {ANALYSIS_STEPS.map((step, index) => {
                  const done = index < activeStepIndex;
                  const current = index === activeStepIndex;
                  return (
                    <li
                      key={step}
                      className={`flex items-start gap-3.5 text-[15px] leading-snug transition-opacity ${
                        done || current
                          ? 'text-stone-900 dark:text-stone-100'
                          : 'text-stone-400 dark:text-stone-600'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border text-xs font-mono mt-0.5 ${
                          done
                            ? 'bg-[#0B4533] border-[#0B4533] text-white'
                            : current
                            ? 'border-[#0B4533] text-[#0B4533] dark:border-emerald-400 dark:text-emerald-400'
                            : 'border-stone-300 dark:border-stone-700 text-stone-400 dark:text-stone-600'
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
            <>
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
                className={`relative rounded-xl border-2 border-dashed px-8 py-12 sm:py-14 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400 ${
                  isDragging
                    ? 'border-[#0B4533] bg-emerald-50/60 dark:border-emerald-400 dark:bg-emerald-950/30'
                    : 'border-stone-300 dark:border-stone-700 hover:border-[#0B4533]/70 dark:hover:border-emerald-500/70 bg-[#FBF9F5] dark:bg-[#141311]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.pdf"
                  onChange={(e) => validateAndPick(e.target.files?.[0])}
                  className="hidden"
                />

                {selectedFile ? (
                  <div className="flex flex-col items-center">
                    <div className="relative inline-block mb-5">
                      {previewUrl && selectedFile.type !== 'application/pdf' ? (
                        <img
                          src={previewUrl}
                          alt="Selected product label preview"
                          referrerPolicy="no-referrer"
                          className="max-h-64 max-w-full rounded-lg border border-stone-200 dark:border-stone-700 object-contain bg-white dark:bg-stone-900"
                        />
                      ) : (
                        <div className="w-36 h-44 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 flex flex-col items-center justify-center p-4">
                          <FileText className="w-10 h-10 text-[#0B4533] dark:text-emerald-400 mb-2" />
                          <span className="font-mono text-xs font-medium text-stone-700 dark:text-stone-300">
                            PDF Artwork
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={handleRemove}
                        aria-label="Remove selected file"
                        className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 flex items-center justify-center shadow-sm hover:bg-rose-700 dark:hover:bg-rose-500 dark:hover:text-white transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-[15px] font-semibold text-stone-950 dark:text-stone-50 max-w-md truncate">
                      {selectedFile.name}
                    </p>
                    <p className="mt-1.5 text-[13.5px] font-mono tabular-nums text-stone-700 dark:text-stone-300">
                      {formatBytes(selectedFile.size)} · Click to replace file
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <div className="w-14 h-14 rounded-xl bg-emerald-950/[0.06] dark:bg-emerald-400/10 border border-emerald-900/15 dark:border-emerald-400/20 flex items-center justify-center mb-5">
                      <UploadCloud className="w-7 h-7 text-[#0B4533] dark:text-emerald-400" />
                    </div>
                    <p className="text-[17px] font-semibold text-stone-950 dark:text-stone-50">
                      Drop label artwork here, or click to browse
                    </p>
                    <p className="mt-2 text-[15px] text-stone-700 dark:text-stone-300">
                      Supports packaging proofs, dielines, or clear label photographs
                    </p>
                    <p className="mt-5 text-[13px] font-mono text-stone-600 dark:text-stone-400 tabular-nums">
                      PNG · JPG · WEBP · PDF · Max 10 MB
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-[14px] text-stone-700 dark:text-stone-300 leading-relaxed max-w-md">
                  Pre-registration placeholders for NAFDAC Reg. No., Batch, and Date Markings are recognized
                  automatically.
                </p>
                <button
                  type="button"
                  disabled={!selectedFile || isAnalyzing}
                  onClick={onSubmitAnalysis}
                  className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl text-[15px] font-semibold bg-[#0B4533] hover:bg-[#0E5840] active:scale-[0.99] text-[#FBF9F5] transition-all whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#1B1A18]"
                >
                  <span>Start Label Vetting</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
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

        {/* Right 5 Columns: Vetting Protocol & Recent Vetting Reports */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl p-6 sm:p-7">
            <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50 mb-4 tracking-tight">
              Division Vetting Protocol
            </h2>
            <dl className="divide-y divide-stone-200/90 dark:divide-stone-800">
              <div className="py-4 first:pt-1">
                <dt className="text-[15px] font-semibold text-stone-950 dark:text-stone-50">
                  <span className="font-editorial text-[#0B4533] dark:text-emerald-400 mr-2">01.</span>
                  Origin &amp; Claim Integrity
                </dt>
                <dd className="mt-1.5 text-[14.5px] text-stone-800 dark:text-stone-200 leading-[1.68]">
                  <RegulationLinkedText
                    text="Cross-checks brand geographical cues against the physical factory address (Regulation 3(4), Regulation 11(1)) and flags unsubstantiated claims (Regulation 3(11))."
                    onSelectRegulation={onSelectRegulation}
                  />
                </dd>
              </div>
              <div className="py-4">
                <dt className="text-[15px] font-semibold text-stone-950 dark:text-stone-50">
                  <span className="font-editorial text-[#0B4533] dark:text-emerald-400 mr-2">02.</span>
                  Mandatory Labelling Particulars
                </dt>
                <dd className="mt-1.5 text-[14.5px] text-stone-800 dark:text-stone-200 leading-[1.68]">
                  <RegulationLinkedText
                    text="Verifies statement of identity (Regulation 4(1)), full factory address (Regulation 7(1)), metric net content (Regulation 6(1)), batch number (Regulation 8), date markings (Regulation 9(1)), storage conditions (Regulation 10), and NAFDAC Reg. No. (Regulation 12)."
                    onSelectRegulation={onSelectRegulation}
                  />
                </dd>
              </div>
              <div className="py-4">
                <dt className="text-[15px] font-semibold text-stone-950 dark:text-stone-50">
                  <span className="font-editorial text-[#0B4533] dark:text-emerald-400 mr-2">03.</span>
                  Ingredients &amp; Special Provisions
                </dt>
                <dd className="mt-1.5 text-[14.5px] text-stone-800 dark:text-stone-200 leading-[1.68]">
                  <RegulationLinkedText
                    text="Reviews descending ingredient lists and hypersensitivity alerts (Regulation 5) plus Second Schedule cautions for hair dyes, aerosols, and bath products."
                    onSelectRegulation={onSelectRegulation}
                  />
                </dd>
              </div>
              <div className="py-4 last:pb-1">
                <dt className="text-[15px] font-semibold text-stone-950 dark:text-stone-50">
                  <span className="font-editorial text-[#0B4533] dark:text-emerald-400 mr-2">04.</span>
                  Typography &amp; Legibility Audit
                </dt>
                <dd className="mt-1.5 text-[14.5px] text-stone-800 dark:text-stone-200 leading-[1.68]">
                  <RegulationLinkedText
                    text="Detects spelling errors (Regulation 3(1)), missing unit symbols (°C, mL, g), English language compliance (Regulation 3(12)), and background contrast issues (Regulation 3(2))."
                    onSelectRegulation={onSelectRegulation}
                  />
                </dd>
              </div>
            </dl>
          </section>

          {recentAnalyses.length > 0 && (
            <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl p-6 sm:p-7">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50 tracking-tight">
                  Recent Vetting Reports
                </h2>
                <button
                  type="button"
                  onClick={onViewAllHistory}
                  className="text-[13.5px] font-semibold text-[#0B4533] dark:text-emerald-400 hover:underline whitespace-nowrap"
                >
                  View archive
                </button>
              </div>
              <div className="divide-y divide-stone-200/90 dark:divide-stone-800">
                {recentAnalyses.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenAnalysis(item.id)}
                    className="w-full py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-4 text-left hover:opacity-80 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400 rounded-sm"
                  >
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-stone-950 dark:text-stone-50 truncate">
                        {item.product_name}
                      </p>
                      <p className="text-[13.5px] text-stone-700 dark:text-stone-300 mt-0.5 tabular-nums">
                        {item.issues_count} {item.issues_count === 1 ? 'finding' : 'findings'} ·{' '}
                        {new Date(item.updated_at || item.created_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </p>
                    </div>
                    <span
                      className={`text-[13.5px] font-semibold whitespace-nowrap shrink-0 ${
                        item.compliance_status === 'Compliant'
                          ? 'text-emerald-800 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {item.compliance_status}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
